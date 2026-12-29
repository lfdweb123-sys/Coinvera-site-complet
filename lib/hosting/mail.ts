// E-mail professionnel : offres choisies par l'administrateur, achat, rattachement d'un domaine, adresses, alias, redirections, webmail.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { enc, dec } from '../apikey';
import { notify } from '../audit';
import { alertAdmins } from '../admin-alert';
import { catalog, host, HostError, mailApi, priceItem } from './api';
import { HostingConfig, hostingPrice } from './config';
import { warn } from '../log';
import { autoMailDns, DOMAIN, domainRef, hasTxt, orderRef, ready, renewalId, settle, stopAutoRenew, wallet } from './domains';

export const planRef = (id: string) => db.doc(`hosting_mail/${id}`);
/** Référence d'une offre envoyée au navigateur : l'identifiant du catalogue fournisseur n'en sort jamais. */
export const offerKey = (itemId: string) => crypto.createHash('sha256').update(itemId).digest('hex').slice(0, 16);
/** Offres choisies par l'administrateur ; sans choix, toutes les offres e-mail du catalogue. */
export async function planList(c: HostingConfig) {
  if (c.plans.length) return c.plans;
  return (await catalog()).filter(i => /mail/i.test(`${i.category} ${i.name}`)).flatMap(i => (i.prices ?? []).filter(p => p.currency === 'USD' && p.price > 0).map(p => ({ itemId: p.id, label: i.name.replace(/hostinger\s*/gi, '').trim() || 'E-mail professionnel' })));
}
export async function offers(c: HostingConfig) {
  const out = await Promise.all((await planList(c)).map(async p => { const i = await priceItem(p.itemId); return i ? { itemId: offerKey(p.itemId), label: p.label, priceUnits: hostingPrice(i.first_period_price, c).priceUnits, renewUnits: hostingPrice(i.price, c).priceUnits, period: i.period, periodUnit: i.period_unit } : null; }));
  return out.filter((x): x is NonNullable<typeof x> => !!x);
}
export const verifyToken = (uid: string, domain: string) => 'coinvera-verify=' + crypto.createHash('sha256').update(`${uid}:${domain}:${process.env.API_SECRET_ENC_KEY ?? ''}`).digest('hex').slice(0, 32);
/** Le domaine doit appartenir à ce client : acheté ici, ou prouvé par un enregistrement TXT. */
export async function assertDomain(uid: string, domain: string) {
  if (!DOMAIN.test(domain)) throw new HttpError(400, 'invalid_domain');
  const mine = (await domainRef(domain).get()).data();
  if (mine && mine.status !== 'failed') { if (mine.merchantId !== uid) throw new HttpError(403, 'domain_not_verified'); return; }
  if (!(await hasTxt(domain, verifyToken(uid, domain)))) throw new HttpError(409, 'domain_not_verified');
}
export const mailOrders = async () => ((await host('GET', '/api/mail/v1/orders?per_page=100&sort=-created_at'))?.data ?? []) as any[];

export async function buyPlan(uid: string, b: { itemId: string; domain: string; requestId: string; maxUnits: number; autoRenew: boolean }) {
  const c = await ready(), domain = b.domain.toLowerCase(), id = `m_${uid}_${b.requestId}`;
  const seen = (await orderRef(id).get()).data(); if (seen) return { status: seen.status as string };
  const plan = (await planList(c)).find(p => offerKey(p.itemId) === b.itemId), item = plan && (await priceItem(plan.itemId));
  if (!plan || !item) throw new HttpError(409, 'plan_unavailable');
  await assertDomain(uid, domain);
  const price = hostingPrice(item.first_period_price, c); if (price.priceUnits > b.maxUnits) throw new HttpError(409, 'price_changed');
  const used = (await db.collection('hosting_mail').where('domain', '==', domain).get()).docs.some(d => d.data().status !== 'failed'); if (used) throw new HttpError(409, 'domain_in_use');
  // Un seul achat d'offre à la fois : la nouvelle commande est reconnue par différence avant / après.
  const lock = db.doc('hosting_locks/mail'), l = (await lock.get()).data();
  if (l && l.until > Date.now()) throw new HttpError(429, 'rate_limited');
  await lock.set({ until: Date.now() + 90_000 });
  try {
    const before = new Set((await mailOrders()).map(o => o.id));
    await wallet.reserve(uid, id, price.priceUnits, orderRef(id), { kind: 'mail', domain, itemId: item.id, label: plan.label, costUnits: price.costUnits, status: 'processing' });
    await planRef(id).set({ merchantId: uid, domain, label: plan.label, itemId: item.id, status: 'pending', autoRenew: b.autoRenew, orderId: id, createdAtMs: Date.now() });
    const res = await settle(id, () => host('POST', '/api/billing/v1/orders', { ...(c.paymentMethodId ? { payment_method_id: c.paymentMethodId } : {}), items: [{ item_id: item.id, quantity: 1, metadata: { domain } }] }));
    if (res !== 'done') { await orderRef(id).set({ knownOrders: [...before].slice(0, 200) }, { merge: true }); if (res === 'failed') await planRef(id).set({ status: 'failed' }, { merge: true }); return { status: res }; }
    await stopAutoRenew((await orderRef(id).get()).data()?.subscriptionId);
    const fresh = (await mailOrders()).filter(o => !before.has(o.id));
    if (fresh.length === 1) await planRef(id).set({ mailOrderId: fresh[0].id, status: 'setup', expiresAt: fresh[0].expires_at ?? null, seats: fresh[0].seats ?? null }, { merge: true });
    else await alertAdmins('E-mail : commande à rattacher', ['La nouvelle offre n’a pas pu être identifiée automatiquement.'], [['Commande', id], ['Domaine', domain]]);
    if (fresh.length === 1) await activate(uid, id).catch(() => {});
    return { status: 'done' };
  } finally { await lock.set({ until: 0 }); }
}

export async function ownedPlan(uid: string, id: string, active = true) {
  const p = (await planRef(id).get()).data();
  if (!p || p.merchantId !== uid) throw new HttpError(404, 'not_found');
  if (active && p.status !== 'active') throw new HttpError(409, 'plan_not_ready');
  return p as Record<string, any>;
}
/** Rattache le domaine à l'offre (définitif chez le fournisseur). */
export async function activate(uid: string, id: string) {
  await ready(); const p = await ownedPlan(uid, id, false);
  if (p.status === 'active') return;
  if (p.status !== 'setup' || !p.mailOrderId) throw new HttpError(409, 'plan_not_ready');
  await assertDomain(uid, p.domain);
  try { await host('POST', `/api/mail/v1/orders/${encodeURIComponent(p.mailOrderId)}/setup`, { domain: p.domain }); }
  catch (e) {
    if (!(e instanceof HostError)) throw e;
    // Domaine externe : le fournisseur peut demander sa propre preuve ; on la montre au client et on réessaie seul ensuite.
    const v = await host('POST', '/api/mail/v1/domains/verify-ownership', { domain: p.domain }).catch(() => null);
    if (v && !v.is_verified && v.txt_record) await planRef(id).set({ verifyRecord: typeof v.txt_record === 'string' ? v.txt_record : JSON.stringify(v.txt_record) }, { merge: true });
    throw new HttpError(409, 'domain_pending_verification');
  }
  await planRef(id).set({ status: 'active', verifyRecord: '' }, { merge: true });
  await autoMailDns(uid, p.domain).catch(e => warn('hosting.mail_dns_failed', { message: (e as Error).message }));
}

const base = (p: any) => `/api/mail/v1/orders/${encodeURIComponent(p.mailOrderId)}`;
const all = async (url: string) => ((await host('GET', url + '?per_page=100'))?.data ?? []) as any[];
export async function details(p: any) {
  const [quota, boxes, aliases, forwarders, autoreplies, catchalls] = await Promise.all([host('GET', base(p) + '/plan'), all(base(p) + '/mailboxes'), all(base(p) + '/aliases'), all(base(p) + '/forwarders'), all(base(p) + '/autoreplies').catch(() => []), all(base(p) + '/catchalls').catch(() => [])]);
  return { quota: { mailboxStorage: quota?.mailbox?.storage_quota ?? null, aliases: quota?.domain?.alias_quota ?? null, forwarders: quota?.domain?.forwarder_quota ?? null, mailboxes: quota?.domain?.mailbox_quota ?? p.seats ?? null, imap: !!quota?.domain?.is_imap_enabled, pop3: !!quota?.domain?.is_pop3_enabled },
    mailboxes: boxes.map(b => ({ id: b.id, address: b.address, status: b.status, used: b.usage?.storage_used ?? null, quota: b.usage?.storage_quota ?? null })),
    aliases: aliases.map(a => ({ id: a.id, address: a.address, mailbox: a.mailbox?.address })),
    forwarders: forwarders.map(f => ({ id: f.id, mailbox: f.mailbox?.address, destination: f.destination, confirmed: !!f.is_confirmed, keepCopy: !!f.is_keep_copy_enabled })),
    autoreplies: autoreplies.map(a => ({ id: a.id, mailbox: a.mailbox?.address, subject: a.subject, body: a.body, startsAt: a.starts_at ?? '', endsAt: a.ends_at ?? '' })),
    catchallAllowed: !!quota?.domain?.is_catchall_enabled, catchalls: catchalls.map(a => ({ id: a.id, mailbox: a.mailbox?.address, confirmed: !!a.is_confirmed })) };
}
export async function mailboxOf(p: any, mailboxId: string) {
  const b = (await all(base(p) + '/mailboxes')).find(x => x.id === mailboxId); if (!b) throw new HttpError(404, 'not_found'); return b as { id: string; address: string };
}
/** Vérifie que l'identifiant d'un alias ou d'une redirection appartient bien à cette offre. */
async function inPlan(p: any, kind: 'aliases' | 'forwarders' | 'autoreplies' | 'catchalls', id: string) { if (!(await all(`${base(p)}/${kind}`)).some(x => x.id === id)) throw new HttpError(404, 'not_found'); }
const refused = (e: unknown) => { if (e instanceof HostError) throw new HttpError(409, 'mail_refused'); throw e; };
export type BoxAction = { action: 'create'; localPart: string; password: string } | { action: 'password'; mailboxId: string; password: string } | { action: 'delete'; mailboxId: string }
  | { action: 'autoreply'; mailboxId: string; subject: string; body: string; displayName?: string; startsAt?: string; endsAt?: string } | { action: 'unautoreply'; id: string }
  | { action: 'catchall'; mailboxId: string } | { action: 'uncatchall'; id: string } | { action: 'catchallResend'; id: string } | { action: 'forwardResend'; id: string } | { action: 'keepCopy'; id: string; on: boolean }
  | { action: 'alias'; mailboxId: string; localPart: string } | { action: 'unalias'; id: string } | { action: 'forward'; mailboxId: string; destination: string; keepCopy: boolean } | { action: 'unforward'; id: string };
/** Les mots de passe ne sont ni enregistrés ni journalisés. */
export async function boxAction(p: any, a: BoxAction) {
  const box = (id: string) => `/api/mail/v1/mailboxes/${encodeURIComponent(id)}`;
  try {
    if (a.action === 'create') await host('POST', base(p) + '/mailboxes', { local_part: a.localPart, password: a.password });
    else if (a.action === 'unalias') { await inPlan(p, 'aliases', a.id); await host('DELETE', `/api/mail/v1/aliases/${encodeURIComponent(a.id)}`); }
    else if (a.action === 'unforward') { await inPlan(p, 'forwarders', a.id); await host('DELETE', `/api/mail/v1/forwarders/${encodeURIComponent(a.id)}`); }
    else if (a.action === 'unautoreply') { await inPlan(p, 'autoreplies', a.id); await host('DELETE', `/api/mail/v1/autoreplies/${encodeURIComponent(a.id)}`); }
    else if (a.action === 'uncatchall') { await inPlan(p, 'catchalls', a.id); await host('DELETE', `/api/mail/v1/catchalls/${encodeURIComponent(a.id)}`); }
    else if (a.action === 'catchallResend') { await inPlan(p, 'catchalls', a.id); await host('POST', `/api/mail/v1/catchalls/${encodeURIComponent(a.id)}/confirmation/resend`); }
    else if (a.action === 'forwardResend') { await inPlan(p, 'forwarders', a.id); await host('POST', `/api/mail/v1/forwarders/${encodeURIComponent(a.id)}/confirmation/resend`); }
    else if (a.action === 'keepCopy') { await inPlan(p, 'forwarders', a.id); await host('PATCH', `/api/mail/v1/forwarders/${encodeURIComponent(a.id)}/keep-copy`, { is_keep_copy_enabled: a.on }); }
    else { await mailboxOf(p, a.mailboxId);
      if (a.action === 'autoreply') {
        // Une seule réponse automatique par boîte : on remplace celle qui existe.
        const box_ = (await mailboxOf(p, a.mailboxId)).address, old = (await all(base(p) + '/autoreplies')).find(x => x.mailbox?.address === box_);
        const data = { subject: a.subject, body: a.body, ...(a.displayName ? { display_name: a.displayName } : {}), ...(a.startsAt ? { starts_at: a.startsAt } : {}), ...(a.endsAt ? { ends_at: a.endsAt } : {}) };
        if (old) await host('PUT', `/api/mail/v1/autoreplies/${encodeURIComponent(old.id)}`, data); else await host('POST', box(a.mailboxId) + '/autoreplies', data);
      }
      else if (a.action === 'catchall') await host('POST', box(a.mailboxId) + '/catchalls');
      else if (a.action === 'password') await host('PATCH', box(a.mailboxId) + '/password', { password: a.password });
      else if (a.action === 'delete') await host('DELETE', box(a.mailboxId));
      else if (a.action === 'alias') await host('POST', box(a.mailboxId) + '/aliases', { local_part: a.localPart });
      else await host('POST', box(a.mailboxId) + '/forwarders', { destination: a.destination, is_keep_copy_enabled: a.keepCopy }); }
  } catch (e) { refused(e); }
}

/** Jeton de webmail propre à l'offre (donc à un seul client), chiffré. */
async function mailToken(planId: string, p: any) {
  const ref = db.doc(`hosting_mail_tokens/${planId}`), t = (await ref.get()).data();
  if (t?.tokenEnc) return dec(t.tokenEnc);
  const r = await host('POST', base(p) + '/api-tokens', { name: 'Coinvera webmail', scope: { has_all_mailboxes: true, mailbox_ids: [] } });
  await ref.set({ merchantId: p.merchantId, tokenEnc: enc(String(r.token)), tokenId: r.id, createdAtMs: Date.now() });
  return String(r.token);
}
export async function webmail(uid: string, planId: string, mailboxId: string) {
  await ready(); const p = await ownedPlan(uid, planId), box = await mailboxOf(p, mailboxId);
  const token = await mailToken(planId, p);
  // L'API mail a son propre identifiant de boîte : on le retrouve par l'adresse.
  const res = ((await mailApi(token, 'GET', '/me'))?.data?.mailboxes ?? []).find((m: any) => String(m.address).toLowerCase() === box.address.toLowerCase());
  if (!res) throw new HttpError(404, 'not_found');
  const root = `/mailboxes/${encodeURIComponent(res.resourceId)}`;
  return { address: box.address, call: (method: string, path: string, body?: unknown, raw = false) => mailApi(token, method, root + path, body, raw) };
}

export async function renewPlan(uid: string, id: string, maxUnits?: number) {
  const c = await ready(), p = await ownedPlan(uid, id), item = await priceItem(p.itemId);
  const o = (await orderRef(p.orderId).get()).data(); if (!item || !o?.subscriptionId) throw new HttpError(409, 'renewal_manual');
  const price = hostingPrice(item.price, c); if (maxUnits !== undefined && price.priceUnits > maxUnits) throw new HttpError(409, 'price_changed');
  const { id: rid, status } = await renewalId(`rm_${id}_${String(p.expiresAt).slice(0, 10)}`); if (status) return { status };
  await wallet.reserve(uid, rid, price.priceUnits, orderRef(rid), { kind: 'mail_renewal', domain: p.domain, itemId: item.id, costUnits: price.costUnits, expiresBefore: p.expiresAt ?? null, planId: id, status: 'processing' });
  const res = await settle(rid, () => host('POST', `/api/billing/v1/subscriptions/${encodeURIComponent(o.subscriptionId)}/renew`, c.paymentMethodId ? { payment_method_id: c.paymentMethodId } : {}));
  if (res === 'done') { await stopAutoRenew(o.subscriptionId); const fresh = (await mailOrders()).find(x => x.id === p.mailOrderId); if (fresh?.expires_at) await planRef(id).set({ expiresAt: fresh.expires_at }, { merge: true }); }
  return { status: res };
}

/** Tâche planifiée : rappels d'expiration des offres e-mail et renouvellement consenti. */
export async function sweepMail(now = Date.now()) {
  const s = await db.collection('hosting_mail').where('status', '==', 'active').get(); let reminded = 0;
  if (!s.docs.length) return { reminded };
  const c = await ready().catch(() => null); if (!c) return { reminded };
  for (const doc of s.docs) {
    const p = doc.data(), end = Date.parse(p.expiresAt ?? ''); if (!end) continue;
    const days = Math.max(0, Math.ceil((end - now) / 86_400_000)), step = [...c.notifyDays].sort((a, b) => a - b).find(x => days <= x); if (step === undefined) continue;
    const key = `${String(p.expiresAt).slice(0, 10)}_${step}`; if (p.remindedKey === key) continue;
    if (p.autoRenew && step <= 7 && days > 0) { try { if ((await renewPlan(p.merchantId, doc.id)).status === 'done') continue; } catch { /* le rappel ci-dessous informe le client */ } }
    await doc.ref.set({ remindedKey: key }, { merge: true }); reminded++;
    await notify(p.merchantId, 'Votre offre e-mail expire bientôt', `${p.domain} : ${days ? `dans ${days} jour(s)` : 'aujourd’hui'}.`);
  }
  return { reminded };
}

export const LOGS = ['inbound', 'outbound', 'action', 'access'] as const;
/** Journaux du domaine : messages reçus et envoyés, actions et connexions. Sans adresse IP ni détail technique inutile. */
export async function logs(p: any, kind: typeof LOGS[number], page: number) {
  const r = await host('GET', `${base(p)}/logs/${kind}?per_page=25&page=${page}`);
  return { pages: Math.max(1, Math.ceil((r?.meta?.total ?? 0) / 25)), items: ((r?.data ?? []) as any[]).map(x => ({
    at: String(x.timestamp ?? x.created_at ?? x.login_time ?? ''), who: String(x.account ?? ''), from: String(x.from ?? ''), to: String(x.rcpt ?? ''), what: String(x.action ?? x.protocol ?? ''), status: String(x.status ?? x.response_status ?? x.result ?? ''), spam: !!x.is_spam })) };
}
