// Noms de domaine : recherche, achat depuis le portefeuille, gestion, DNS, renouvellement, rappels.
import { promises as dns } from 'node:dns';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { notify } from '../audit';
import { alertAdmins } from '../admin-alert';
import { warn } from '../log';
import { holds } from '../comms/money';
import { catalog, host, HostError, priceItem } from './api';
import { HostingConfig, hostingConfig, hostingPrice, hostingReady } from './config';

export const wallet = holds('hosting', 'ho');
export const orderRef = (id: string) => db.doc(`hosting_orders/${id}`);
export const domainRef = (d: string) => db.doc(`hosting_domains/${d}`);
export const DOMAIN = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
/** Identifiant de prix du catalogue pour un an, au format documenté par le fournisseur. Absent du catalogue = extension non proposée. */
const itemIdOf = (tld: string) => `hostingercom-domain-${tld.replace(/\./g, '')}-usd-1y`;
export async function ready() { const c = await hostingConfig(); if (!hostingReady(c)) throw new HttpError(503, 'hosting_unavailable'); return c; }

export async function search(name: string, c: HostingConfig) {
  const res = (await host('POST', '/api/domains/v1/availability', { domain: name, tlds: c.tlds, with_alternatives: false })) as { domain: string; is_available: boolean; is_premium: boolean; restriction: string | null }[];
  await catalog();
  return Promise.all(res.map(async r => {
    const tld = r.domain.slice(r.domain.indexOf('.') + 1), item = await priceItem(itemIdOf(tld));
    const ok = r.is_available && !r.is_premium && !r.restriction && !!item;
    return { domain: r.domain, available: ok, priceUnits: ok ? hostingPrice(item!.first_period_price, c).priceUnits : 0, renewUnits: ok ? hostingPrice(item!.price, c).priceUnits : 0 };
  }));
}

export type Owner = { firstName: string; lastName: string; email: string; dial: string; phone: string; address: string; city: string; state: string; zip: string; country: string; organization: boolean };
const OK = ['completed'], KO = ['failed', 'cancelled', 'refunded', 'fraud_refund'];
/** Commande payante : succès confirmé → débit ; refus certain → retour ; tout le reste (202, en attente, réseau) → montant gardé et vérification manuelle. */
export async function settle(id: string, run: () => Promise<any>): Promise<'done' | 'failed' | 'manual'> {
  const ref = orderRef(id); let r: any;
  try { r = await run(); }
  catch (e) {
    if (e instanceof HostError) { await wallet.finish(id, ref, false, { status: 'failed', error: e.detail.slice(0, 300) }); return 'failed'; }
    return manual(id, (e as Error).message);
  }
  const status = String(r?.status ?? '');
  if (!r?._accepted && OK.includes(status)) { await wallet.finish(id, ref, true, { status: 'done', providerOrderId: r.id ?? null, subscriptionId: r.subscription_id ?? null, providerTotalCents: r.total ?? null }); return 'done'; }
  if (KO.includes(status)) { await wallet.finish(id, ref, false, { status: 'failed', error: status }); return 'failed'; }
  await ref.set({ subscriptionId: r?.subscription_id ?? null, providerOrderId: r?.id ?? null }, { merge: true });
  return manual(id, status || 'accepted');
}
async function manual(id: string, why: string): Promise<'manual'> {
  await orderRef(id).set({ status: 'manual', error: why.slice(0, 300) }, { merge: true });
  await alertAdmins('Domaines : commande à vérifier', ['Le paiement chez le fournisseur n’est pas confirmé. Vérifiez dans son espace, puis validez ou remboursez depuis l’admin.'], [['Commande', id], ['Raison', why.slice(0, 120)]]);
  return 'manual';
}
/** Aucun renouvellement chez le fournisseur sans que le client ait payé : on coupe son renouvellement automatique. */
export async function stopAutoRenew(subscriptionId?: string | null) {
  if (!subscriptionId) return;
  try { await host('DELETE', `/api/billing/v1/subscriptions/${encodeURIComponent(subscriptionId)}/auto-renewal/disable`); }
  catch { await alertAdmins('Renouvellement automatique à couper', ['Coupez-le dans l’espace du fournisseur.'], [['Abonnement', subscriptionId]]); }
}

export async function buyDomain(uid: string, b: { domain: string; requestId: string; maxUnits: number; autoRenew: boolean; owner: Owner }) {
  const c = await ready(), domain = b.domain.toLowerCase(); if (!DOMAIN.test(domain)) throw new HttpError(400, 'invalid_domain');
  const [name, ...rest] = domain.split('.'), tld = rest.join('.'), id = `d_${uid}_${b.requestId}`;
  if (!c.tlds.includes(tld)) throw new HttpError(400, 'domain_unavailable');
  const seen = (await orderRef(id).get()).data(); if (seen) return { status: seen.status as string };
  const offer = (await search(name, { ...c, tlds: [tld] })).find(o => o.domain === domain);
  if (!offer?.available) throw new HttpError(409, 'domain_unavailable');
  if (offer.priceUnits > b.maxUnits) throw new HttpError(409, 'price_changed');
  const item = (await priceItem(itemIdOf(tld)))!;
  // Le nom est réservé au client dans une transaction : deux achats simultanés ne peuvent pas s'écraser.
  await db.runTransaction(async tx => {
    const taken = (await tx.get(domainRef(domain))).data(); if (taken && taken.status !== 'failed') throw new HttpError(409, 'domain_unavailable');
    tx.set(domainRef(domain), { merchantId: uid, domain, status: 'pending', itemId: item.id, autoRenew: b.autoRenew, owner: b.owner, orderId: id, createdAtMs: Date.now() });
  });
  try { await wallet.reserve(uid, id, offer.priceUnits, orderRef(id), { kind: 'domain', domain, itemId: item.id, costUnits: hostingPrice(item.first_period_price, c).costUnits, status: 'processing' }); }
  catch (e) { await domainRef(domain).set({ status: 'failed' }, { merge: true }); throw e; }
  const o = b.owner; let whois: number;
  try {
    const p = await host('POST', '/api/domains/v1/whois', { tld, country: o.country, entity_type: o.organization ? 'organization' : 'individual',
      whois_details: { first_name: o.firstName, last_name: o.lastName, email: o.email, phone: `+${o.dial}.${o.phone}`, address: o.address, city: o.city, state: o.state, zip: o.zip } });
    whois = Number(p.id);
  } catch (e) {   // rien n'a encore été acheté : retour certain
    await wallet.finish(id, orderRef(id), false, { status: 'failed', error: (e instanceof HostError ? e.fields.join(', ') || e.detail : 'whois').slice(0, 300) });
    await domainRef(domain).set({ status: 'failed' }, { merge: true });
    throw new HttpError(409, e instanceof HostError ? 'contact_refused' : 'hosting_unavailable');
  }
  const res = await settle(id, () => host('POST', '/api/domains/v1/portfolio', { domain, item_id: item.id, ...(c.paymentMethodId ? { payment_method_id: c.paymentMethodId } : {}), domain_contacts: { owner_id: whois, admin_id: whois, billing_id: whois, tech_id: whois } }));
  await domainRef(domain).set({ status: res === 'done' ? 'active' : res === 'manual' ? 'pending' : 'failed' }, { merge: true });
  if (res === 'done') { await stopAutoRenew((await orderRef(id).get()).data()?.subscriptionId); await refresh(domain); await notify(uid, 'Domaine enregistré', `${domain} est à vous.`); }
  return { status: res };
}

export async function ownedDomain(uid: string, domain: string) {
  const d = (await domainRef(domain.toLowerCase()).get()).data();
  if (!d || d.merchantId !== uid || d.status !== 'active') throw new HttpError(404, 'not_found');
  return d;
}
const path = (domain: string, tail = '') => `/api/domains/v1/portfolio/${encodeURIComponent(domain)}${tail}`;
export async function refresh(domain: string) {
  try { const i = await host('GET', path(domain));
    const info = { registryStatus: i.status ?? null, expiresAt: i.expires_at ?? null, registeredAt: i.registered_at ?? null, nameServers: Object.values(i.name_servers ?? {}).filter(Boolean), locked: !!i.is_locked, lockable: !!i.is_lockable, privacy: !!i.is_privacy_protected, privacyAllowed: !!i.is_privacy_protection_allowed };
    await domainRef(domain).set({ ...info, syncedAt: Date.now() }, { merge: true }); return info;
  } catch (e) { warn('hosting.refresh_failed', { message: (e as Error).message }); return null; }
}
export const manage = {
  lock: (d: string, on: boolean) => host(on ? 'PUT' : 'DELETE', path(d, '/domain-lock')),
  privacy: (d: string, on: boolean) => host(on ? 'PUT' : 'DELETE', path(d, '/privacy-protection')),
  nameservers: (d: string, ns: string[]) => host('PUT', path(d, '/nameservers'), Object.fromEntries(ns.map((v, i) => [`ns${i + 1}`, v]))),
  authCode: async (d: string) => String((await host('GET', path(d, '/auth-code'))).auth_code ?? ''),
};

export type Rec = { type: string; name: string; content: string; ttl: number };
export const TYPES = ['A', 'AAAA', 'CNAME', 'ALIAS', 'MX', 'TXT', 'NS', 'SRV', 'CAA'];
const zonePath = (d: string) => `/api/dns/v1/zones/${encodeURIComponent(d)}`;
export async function zone(domain: string): Promise<Rec[]> {
  const z = (await host('GET', zonePath(domain))) as any[];
  return z.flatMap(g => (g.records ?? []).map((r: any) => ({ type: g.type, name: g.name, content: r.content, ttl: g.ttl })));
}
/** Copie de la zone avant chaque changement (le fournisseur garde aussi ses instantanés). */
async function backup(uid: string, domain: string, records: Rec[]) { await db.collection('hosting_dns_backups').add({ merchantId: uid, domain, records, createdAtMs: Date.now() }); }
/** Ajoute ou remplace l'ensemble (nom, type) concerné. `replace: false` conserve les valeurs déjà présentes. */
export async function setRecords(uid: string, domain: string, recs: Rec[], replace: boolean) {
  const current = await zone(domain); await backup(uid, domain, current);
  const groups = new Map<string, { name: string; type: string; ttl: number; records: { content: string }[] }>();
  for (const r of recs) {
    const k = `${r.type} ${r.name}`; let g = groups.get(k);
    if (!g) { g = { name: r.name, type: r.type, ttl: r.ttl, records: replace ? [] : current.filter(x => x.type === r.type && x.name === r.name).map(x => ({ content: x.content })) }; groups.set(k, g); }
    if (!g.records.some(x => x.content === r.content)) g.records.push({ content: r.content });
  }
  await host('PUT', zonePath(domain), { overwrite: true, zone: [...groups.values()] });
}
export async function removeRecord(uid: string, domain: string, r: Pick<Rec, 'type' | 'name' | 'content'>) {
  await backup(uid, domain, await zone(domain));
  await host('DELETE', zonePath(domain), { filters: [{ name: r.name, type: r.type, content: r.content }] });
}
/** Preuve de contrôle d'un domaine acheté ailleurs : enregistrement TXT propre à ce compte. */
export async function hasTxt(domain: string, value: string) {
  try { return (await dns.resolveTxt(domain)).some(parts => parts.join('') === value); } catch { return false; }
}

export async function renewDomain(uid: string, domain: string, maxUnits?: number) {
  const c = await ready(), d = await ownedDomain(uid, domain), item = await priceItem(d.itemId);
  if (!item) throw new HttpError(409, 'domain_unavailable');
  const o = (await orderRef(d.orderId).get()).data(); if (!o?.subscriptionId) throw new HttpError(409, 'renewal_manual');
  const price = hostingPrice(item.price, c); if (maxUnits !== undefined && price.priceUnits > maxUnits) throw new HttpError(409, 'price_changed');
  const { id, status } = await renewalId(`r_${domain}_${String(d.expiresAt).slice(0, 10)}`);
  if (status) return { status };
  await wallet.reserve(uid, id, price.priceUnits, orderRef(id), { kind: 'renewal', domain, itemId: item.id, costUnits: price.costUnits, status: 'processing' });
  const res = await settle(id, () => host('POST', `/api/billing/v1/subscriptions/${encodeURIComponent(o.subscriptionId)}/renew`, c.paymentMethodId ? { payment_method_id: c.paymentMethodId } : {}));
  if (res === 'done') { await stopAutoRenew(o.subscriptionId); await refresh(domain); }
  return { status: res };
}

/** Une seule commande par échéance ; un essai échoué (et remboursé) peut être relancé. */
export async function renewalId(base: string): Promise<{ id: string; status?: string }> {
  for (let i = 0; i < 5; i++) { const id = i ? `${base}_${i}` : base, o = (await orderRef(id).get()).data(); if (!o) return { id }; if (o.status !== 'failed') return { id, status: o.status }; }
  return { id: base, status: 'failed' };
}

/** Tâche planifiée : rappels d'expiration et renouvellement consenti. */
export async function sweepDomains(now = Date.now()) {
  const c = await hostingConfig(); if (!hostingReady(c)) return { reminded: 0, renewed: 0 };
  const s = await db.collection('hosting_domains').where('status', '==', 'active').get(); let reminded = 0, renewed = 0, synced = 0;
  for (const doc of s.docs) {
    const d = doc.data();
    if (synced < 10 && now - (d.syncedAt ?? 0) > 86_400_000) { synced++; const i = await refresh(d.domain); if (i) d.expiresAt = i.expiresAt; }
    const end = Date.parse(d.expiresAt ?? ''); if (!end) continue;
    const days = Math.max(0, Math.ceil((end - now) / 86_400_000));
    const step = [...c.notifyDays].sort((a, b) => a - b).find(x => days <= x); if (step === undefined) continue;
    const key = `${String(d.expiresAt).slice(0, 10)}_${step}`; if (d.remindedKey === key) continue;
    if (d.autoRenew && step <= 7 && days > 0) {
      try { if ((await renewDomain(d.merchantId, d.domain)).status === 'done') { renewed++; continue; } }
      catch (e) { await notify(d.merchantId, 'Renouvellement impossible', `${d.domain} : ${(e as HttpError).code === 'insufficient_balance' ? 'solde insuffisant' : 'à renouveler manuellement'}.`); }
    }
    await doc.ref.set({ remindedKey: key }, { merge: true }); reminded++;
    await notify(d.merchantId, days ? 'Votre domaine expire bientôt' : 'Votre domaine expire aujourd’hui', `${d.domain} : ${days ? `dans ${days} jour(s)` : 'renouvelez-le maintenant'}.`);
  }
  return { reminded, renewed };
}
/** Enregistrements de messagerie saisis par l'administrateur, une ligne par « type;nom;valeur;ttl ». */
export const mailRecords = (text: string): Rec[] => text.split('\n').map(l => l.split(';').map(x => x.trim())).filter(p => p.length >= 3 && TYPES.includes(p[0].toUpperCase())).map(p => ({ type: p[0].toUpperCase(), name: p[1] || '@', content: p[2], ttl: Number(p[3]) || 3600 }));
