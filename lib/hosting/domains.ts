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
const itemIdOf = (tld: string, years = 1) => `hostingercom-domain-${tld.replace(/\./g, '')}-usd-${years}y`;
const YEARS = [1, 2, 3, 5, 10];
export async function ready() { const c = await hostingConfig(); if (!hostingReady(c)) throw new HttpError(503, 'hosting_unavailable'); return c; }

export async function search(name: string, c: HostingConfig, typed = '') {
  const tlds = [...new Set([...(typed ? [typed] : []), ...c.tlds])];
  const res = (await host('POST', '/api/domains/v1/availability', { domain: name, tlds, with_alternatives: false })) as { domain: string; is_available: boolean; is_premium: boolean; restriction: string | null }[];
  await catalog();
  return Promise.all(res.map(async r => {
    const tld = r.domain.slice(r.domain.indexOf('.') + 1), free = r.is_available && !r.is_premium && !r.restriction;
    // Toutes les durées vendues par le fournisseur sont proposées.
    const years = free ? (await Promise.all(YEARS.map(async n => { const i = await priceItem(itemIdOf(tld, n)); return i ? { years: n, priceUnits: hostingPrice(i.first_period_price, c).priceUnits, renewUnits: hostingPrice(i.price, c).priceUnits } : null; }))).filter((x): x is NonNullable<typeof x> => !!x) : [];
    return { domain: r.domain, available: years.length > 0, priceUnits: years[0]?.priceUnits ?? 0, renewUnits: years[0]?.renewUnits ?? 0, years };
  }));
}
/** Autres noms proches, proposés par le fournisseur. */
export async function suggestions(domain: string) {
  const r = await host('POST', '/api/domains/v1/availability/alternatives-from-domain', { domain, limit: 10 });
  return (Array.isArray(r) ? r : []).map(String).filter(d => DOMAIN.test(d));
}
export type Owner = { firstName: string; lastName: string; email: string; dial: string; phone: string; address: string; city: string; state: string; zip: string; country: string; organization: boolean };
const OK = ['completed'], KO = ['failed', 'cancelled', 'refunded', 'fraud_refund'];
/** Commande payante : succès confirmé → débit ; refus certain → retour ; tout le reste (202, en attente, réseau) → montant gardé, puis suivi automatique. */
export async function settle(id: string, run: () => Promise<any>): Promise<'done' | 'failed' | 'waiting'> {
  const ref = orderRef(id); let r: any;
  try { r = await run(); }
  catch (e) {
    if (e instanceof HostError) { await wallet.finish(id, ref, false, { status: 'failed', error: e.detail.slice(0, 300) }); return 'failed'; }
    return waiting(id, (e as Error).message);
  }
  const status = String(r?.status ?? '');
  if (!r?._accepted && OK.includes(status)) { await wallet.finish(id, ref, true, { status: 'done', providerOrderId: r.id ?? null, subscriptionId: r.subscription_id ?? null, providerTotalCents: r.total ?? null }); return 'done'; }
  if (KO.includes(status)) { await wallet.finish(id, ref, false, { status: 'failed', error: status }); return 'failed'; }
  await ref.set({ subscriptionId: r?.subscription_id ?? null, providerOrderId: r?.id ?? null }, { merge: true });
  return waiting(id, status || 'accepted');
}
async function waiting(id: string, why: string): Promise<'waiting'> {
  await orderRef(id).set({ status: 'waiting', error: why.slice(0, 300) }, { merge: true });
  return 'waiting';
}
/** Aucun renouvellement chez le fournisseur sans que le client ait payé : on coupe son renouvellement automatique. */
export async function stopAutoRenew(subscriptionId?: string | null) {
  if (!subscriptionId) return;
  try { await host('DELETE', `/api/billing/v1/subscriptions/${encodeURIComponent(subscriptionId)}/auto-renewal/disable`); }
  catch { await alertAdmins('Renouvellement automatique à couper', ['Coupez-le dans l’espace du fournisseur.'], [['Abonnement', subscriptionId]]); }
}

/** Profil de titulaire chez le fournisseur ; renvoie son identifiant. */
export async function whoisProfile(tld: string, o: Owner) {
  const p = await host('POST', '/api/domains/v1/whois', { tld, country: o.country, entity_type: o.organization ? 'organization' : 'individual',
    whois_details: { first_name: o.firstName, last_name: o.lastName, email: o.email, phone: `+${o.dial}.${o.phone}`, address: o.address, city: o.city, state: o.state, zip: o.zip } });
  return Number(p.id);
}
export const contacts = (id: number) => ({ owner_id: id, admin_id: id, billing_id: id, tech_id: id });
export async function buyDomain(uid: string, b: { domain: string; requestId: string; maxUnits: number; autoRenew: boolean; owner: Owner; years?: number }) {
  const c = await ready(), domain = b.domain.toLowerCase(); if (!DOMAIN.test(domain)) throw new HttpError(400, 'invalid_domain');
  const [name, ...rest] = domain.split('.'), tld = rest.join('.'), id = `d_${uid}_${b.requestId}`;
  const seen = (await orderRef(id).get()).data(); if (seen) return { status: seen.status as string };
  const found = (await search(name, { ...c, tlds: [tld] })).find(o => o.domain === domain);
  const offer = found?.years.find(y => y.years === (b.years ?? 1));
  if (!offer) throw new HttpError(409, 'domain_unavailable');
  if (offer.priceUnits > b.maxUnits) throw new HttpError(409, 'price_changed');
  const item = (await priceItem(itemIdOf(tld, offer.years)))!;
  // Le nom est réservé au client dans une transaction : deux achats simultanés ne peuvent pas s'écraser.
  await db.runTransaction(async tx => {
    const taken = (await tx.get(domainRef(domain))).data(); if (taken && taken.status !== 'failed') throw new HttpError(409, 'domain_unavailable');
    tx.set(domainRef(domain), { merchantId: uid, domain, status: 'pending', itemId: item.id, autoRenew: b.autoRenew, owner: b.owner, orderId: id, createdAtMs: Date.now() });
  });
  try { await wallet.reserve(uid, id, offer.priceUnits, orderRef(id), { kind: 'domain', domain, itemId: item.id, costUnits: hostingPrice(item.first_period_price, c).costUnits, status: 'processing' }); }
  catch (e) { await domainRef(domain).set({ status: 'failed' }, { merge: true }); throw e; }
  let whois: number;
  try { whois = await whoisProfile(tld, b.owner); }
  catch (e) {   // rien n'a encore été acheté : retour certain
    await wallet.finish(id, orderRef(id), false, { status: 'failed', error: (e instanceof HostError ? e.fields.join(', ') || e.detail : 'whois').slice(0, 300) });
    await domainRef(domain).set({ status: 'failed' }, { merge: true });
    throw new HttpError(409, e instanceof HostError ? 'contact_refused' : 'hosting_unavailable');
  }
  await orderRef(id).set({ whoisId: whois }, { merge: true });
  const res = await settle(id, () => host('POST', '/api/domains/v1/portfolio', { domain, item_id: item.id, ...(c.paymentMethodId ? { payment_method_id: c.paymentMethodId } : {}), domain_contacts: contacts(whois) }));
  await domainRef(domain).set({ status: res === 'done' ? 'active' : res === 'waiting' ? 'pending' : 'failed' }, { merge: true });
  if (res === 'done') await activated(uid, domain, (await orderRef(id).get()).data()?.subscriptionId);
  return { status: res };
}
/** Domaine enregistré : renouvellement du fournisseur coupé, informations relues, client prévenu. */
export async function activated(uid: string, domain: string, subscriptionId?: string | null) {
  await domainRef(domain).set({ status: 'active' }, { merge: true });
  await stopAutoRenew(subscriptionId); await refresh(domain); await notify(uid, 'Domaine enregistré', `${domain} est à vous.`);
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
  forwarding: async (d: string) => { try { const r = await host('GET', `/api/domains/v1/forwarding/${encodeURIComponent(d)}`); return r?.redirect_url ? { url: String(r.redirect_url), type: String(r.redirect_type) } : null; } catch (e) { if (e instanceof HostError && e.status === 404) return null; throw e; } },
  forward: (d: string, url: string, type: '301' | '302', exists: boolean) => (exists ? host('PUT', `/api/domains/v1/forwarding/${encodeURIComponent(d)}`, { redirect_type: type, redirect_url: url }) : host('POST', '/api/domains/v1/forwarding', { domain: d, redirect_type: type, redirect_url: url })),
  unforward: (d: string) => host('DELETE', `/api/domains/v1/forwarding/${encodeURIComponent(d)}`),
  moveOut: (d: string, email: string) => host('POST', `/api/domains/v1/move/outgoing/${encodeURIComponent(d)}`, { new_customer_email: email }),
  changeOwner: async (d: string, o: Owner) => host('PUT', '/api/domains/v1/whois/change', { domain: d, new_whois_id: await whoisProfile(d.slice(d.indexOf('.') + 1), o), change_for: ['owner', 'admin', 'billing', 'tech'] }),
  snapshots: async (d: string) => (((await host('GET', `/api/dns/v1/snapshots/${encodeURIComponent(d)}`)) ?? []) as any[]).slice(0, 20).map(x => ({ id: Number(x.id), reason: String(x.reason ?? ''), createdAt: String(x.created_at ?? '') })),
  restore: (d: string, id: number) => host('POST', `/api/dns/v1/snapshots/${encodeURIComponent(d)}/${id}/restore`, {}),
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
  // Un TXT peut porter plusieurs usages sur le même nom : on ne remplace que la même famille (SPF, DMARC).
  const family = (v: string) => /^"?v=(spf1|dmarc1)/i.exec(v)?.[1]?.toLowerCase() ?? v;
  for (const r of recs) {
    const k = `${r.type} ${r.name}`; let g = groups.get(k);
    if (!g) {
      const same = current.filter(x => x.type === r.type && x.name === r.name);
      const kept = !replace ? same : r.type === 'TXT' ? same.filter(x => !recs.some(n => n.type === 'TXT' && n.name === r.name && family(n.content) === family(x.content))) : [];
      g = { name: r.name, type: r.type, ttl: r.ttl, records: kept.map(x => ({ content: x.content })) }; groups.set(k, g);
    }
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
  await wallet.reserve(uid, id, price.priceUnits, orderRef(id), { kind: 'renewal', domain, itemId: item.id, costUnits: price.costUnits, expiresBefore: d.expiresAt ?? null, status: 'processing' });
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
export const mailRecords = (text: string): Rec[] => text.split('\n').map(l => l.split(';').map(x => x.trim())).filter(p => p.length >= 3 && TYPES.includes(p[0].toUpperCase())).map(p => {
  const ttl = p.length > 3 && /^\d+$/.test(p[p.length - 1]);   // la valeur peut elle-même contenir des « ; » (DMARC)
  return { type: p[0].toUpperCase(), name: p[1] || '@', content: p.slice(2, ttl ? -1 : undefined).join('; '), ttl: ttl ? Number(p[p.length - 1]) : 3600 };
});
/** Pose seul les enregistrements de messagerie sur un domaine acheté ici qui ne reçoit pas encore d'e-mails ailleurs. */
export async function autoMailDns(uid: string, domain: string) {
  const d = (await domainRef(domain).get()).data(); if (!d || d.merchantId !== uid || d.status !== 'active') return false;
  const recs = mailRecords((await hostingConfig()).mailDns), current = await zone(domain);
  const elsewhere = current.some(r => r.type === 'MX' && !recs.some(w => w.type === 'MX' && w.content.replace(/\.$/, '') === r.content.replace(/\.$/, '')));
  if (!recs.length || elsewhere) return false;   // messagerie déjà en place ailleurs : le client décide avec le bouton « Configurer »
  await setRecords(uid, domain, recs, true); return true;
}
