// Transfert d'un domaine acheté ailleurs : service de transfert acheté au catalogue, puis transfert lancé avec le code du client.
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { enc } from '../apikey';
import { catalog, host, priceItem } from './api';
import { hostingPrice } from './config';
import { contacts, DOMAIN, domainRef, orderRef, Owner, ready, settle, wallet, whoisProfile } from './domains';
import { followOrder } from './follow';

/** Service de transfert présent au catalogue pour cette extension ; absent = extension non transférable ici. */
export async function transferItem(tld: string) {
  const flat = tld.replace(/\./g, '');
  const hit = (await catalog()).flatMap(i => (i.prices ?? []).map(p => ({ i, p }))).find(({ i, p }) => p.currency === 'USD' && /transfer/i.test(`${i.name} ${p.id}`) && (new RegExp(`\\.${tld.replace(/\./g, '\\.')}(?![a-z.])`, 'i').test(i.name) || new RegExp(`-${flat}-`, 'i').test(p.id)));
  return hit ? priceItem(hit.p.id) : null;
}
export async function transferQuote(domain: string) {
  const c = await ready(); domain = domain.toLowerCase(); if (!DOMAIN.test(domain)) throw new HttpError(400, 'invalid_domain');
  const item = await transferItem(domain.slice(domain.indexOf('.') + 1));
  return item ? { domain, priceUnits: hostingPrice(item.first_period_price, c).priceUnits } : { domain, priceUnits: 0 };
}
export async function transferDomain(uid: string, b: { domain: string; code: string; requestId: string; maxUnits: number; autoRenew: boolean; owner: Owner }) {
  const c = await ready(), domain = b.domain.toLowerCase(); if (!DOMAIN.test(domain)) throw new HttpError(400, 'invalid_domain');
  const id = `t_${uid}_${b.requestId}`, tld = domain.slice(domain.indexOf('.') + 1);
  const seen = (await orderRef(id).get()).data(); if (seen) return { status: seen.status as string };
  const item = await transferItem(tld); if (!item) throw new HttpError(409, 'domain_unavailable');
  const price = hostingPrice(item.first_period_price, c); if (price.priceUnits > b.maxUnits) throw new HttpError(409, 'price_changed');
  const whois = await whoisProfile(tld, b.owner).catch(() => { throw new HttpError(409, 'contact_refused'); });   // avant tout paiement
  await db.runTransaction(async tx => {
    const taken = (await tx.get(domainRef(domain))).data(); if (taken && taken.status !== 'failed') throw new HttpError(409, 'domain_unavailable');
    tx.set(domainRef(domain), { merchantId: uid, domain, status: 'pending', itemId: item.id, autoRenew: b.autoRenew, owner: b.owner, orderId: id, createdAtMs: Date.now() });
  });
  try { await wallet.reserve(uid, id, price.priceUnits, orderRef(id), { kind: 'transfer', domain, itemId: item.id, costUnits: price.costUnits, whoisId: whois, codeEnc: enc(b.code), status: 'processing' }); }
  catch (e) { await domainRef(domain).set({ status: 'failed' }, { merge: true }); throw e; }
  const res = await settle(id, () => host('POST', '/api/billing/v1/orders', { ...(c.paymentMethodId ? { payment_method_id: c.paymentMethodId } : {}), items: [{ item_id: item.id, quantity: 1, metadata: { domain } }] }));
  if (res === 'failed') { await domainRef(domain).set({ status: 'failed' }, { merge: true }); await orderRef(id).set({ codeEnc: '' }, { merge: true }); return { status: res }; }
  if (res === 'done') { await orderRef(id).set({ status: 'transferring' }, { merge: true }); await followOrder(id); }
  return { status: res === 'done' ? 'transferring' : res };
}
/** Nouveau code après un refus : le service déjà payé est réutilisé. */
export async function transferCode(uid: string, domain: string, code: string) {
  const d = (await domainRef(domain.toLowerCase()).get()).data(); if (!d || d.merchantId !== uid) throw new HttpError(404, 'not_found');
  const o = (await orderRef(d.orderId).get()).data(); if (!o || o.kind !== 'transfer' || !o.needsCode) throw new HttpError(409, 'invalid_request');
  await orderRef(d.orderId).set({ codeEnc: enc(code), needsCode: false }, { merge: true }); await followOrder(d.orderId);
}
