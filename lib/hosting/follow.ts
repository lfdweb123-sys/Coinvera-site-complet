// Suivi automatique des commandes en attente chez le fournisseur : finalisation, relance de l'enregistrement, ou remboursement si rien n'a abouti.
import { db } from '../firebase-admin';
import { notify } from '../audit';
import { alertAdmins } from '../admin-alert';
import { warn } from '../log';
import { dec } from '../apikey';
import { host } from './api';
import { hostingConfig, hostingReady } from './config';
import { activated, contacts, domainRef, orderRef, refresh, stopAutoRenew, wallet, whoisProfile } from './domains';
import { activate, mailOrders, planRef } from './mail';

const GIVE_UP = 48 * 3600_000;
const enc = encodeURIComponent;
const done = (id: string, extra: Record<string, unknown> = {}) => wallet.finish(id, orderRef(id), true, { status: 'done', ...extra });
/** Rien n'a abouti après 48 h : remboursement, sauf si un abonnement payé existe chez le fournisseur (décision humaine). */
async function giveUp(id: string, o: any) {
  if (o.subscriptionId) {
    const sub = (((await host('GET', '/api/billing/v1/subscriptions')) ?? []) as any[]).find(s => s.id === o.subscriptionId);
    if (sub && sub.status !== 'cancelled') return alertOnce(id, o, 'payé chez le fournisseur mais jamais livré');
  }
  if (!(await wallet.finish(id, orderRef(id), false, { status: 'failed', error: 'not_delivered' }))) return;
  if (o.kind === 'domain') await domainRef(o.domain).set({ status: 'failed' }, { merge: true });
  if (o.kind === 'mail') await planRef(id).set({ status: 'failed' }, { merge: true });
  await notify(o.merchantId, 'Commande remboursée', `${o.domain} : la commande n’a pas abouti, le montant est revenu sur votre solde.`);
}
async function alertOnce(id: string, o: any, why: string) {
  if (o.alerted) return;
  await orderRef(id).set({ alerted: true }, { merge: true });
  await alertAdmins('Domaines : commande bloquée', ['Le suivi automatique ne peut pas conclure cette commande.'], [['Commande', id], ['Domaine', String(o.domain)], ['Raison', why]]);
}
async function followDomain(id: string, o: any, old: boolean) {
  const list = ((await host('GET', '/api/domains/v1/portfolio')) ?? []) as any[];
  const hit = list.find(x => String(x.domain ?? '').toLowerCase() === o.domain);
  if (hit?.status === 'active') { if (await done(id)) await activated(o.merchantId, o.domain, o.subscriptionId); return; }
  if (hit && ['pending_setup', 'failed'].includes(hit.status)) {
    // Payé mais pas encore enregistré : on lance l'enregistrement, sans nouveau paiement.
    const tries = Number(o.setupTries ?? 0); if (tries >= 3) return alertOnce(id, o, 'enregistrement refusé trois fois');
    await orderRef(id).set({ setupTries: tries + 1 }, { merge: true });
    const whois = Number(o.whoisId) || (await whoisProfile(o.domain.slice(o.domain.indexOf('.') + 1), (await domainRef(o.domain).get()).data()!.owner));
    await host('POST', `/api/domains/v1/portfolio/${enc(o.domain)}/setup`, { domain_contacts: contacts(whois) }); return;
  }
  if (hit) { if (!o.verifyNotified && ['pending_verification', 'requested'].includes(hit.status)) { await orderRef(id).set({ verifyNotified: true }, { merge: true }); await notify(o.merchantId, 'Vérification demandée', `${o.domain} : surveillez votre e-mail et votre téléphone, le registre demande une confirmation.`); } return; }
  if (old) await giveUp(id, o);
}
async function followMail(id: string, o: any, old: boolean) {
  const known = new Set<string>(o.knownOrders ?? []), linked = new Set((await db.collection('hosting_mail').get()).docs.map(d => d.data().mailOrderId).filter(Boolean));
  const hit = (await mailOrders()).filter(x => !known.has(x.id) && !linked.has(x.id) && Date.parse(x.created_at) >= o.createdAtMs - 300_000 && Date.parse(x.created_at) <= o.createdAtMs + 3600_000 && (!x.domain || String(x.domain?.name ?? x.domain) === o.domain))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0];
  if (hit) {
    if (!(await done(id))) return;
    await planRef(id).set({ mailOrderId: hit.id, status: 'setup', expiresAt: hit.expires_at ?? null, seats: hit.seats ?? null }, { merge: true });
    await stopAutoRenew(o.subscriptionId); await activate(o.merchantId, id).catch(() => {});
    await notify(o.merchantId, 'Offre e-mail prête', String(o.domain)); return;
  }
  if (old) await giveUp(id, o);
}
async function followRenewal(id: string, o: any, old: boolean) {
  let expires = '';
  if (o.kind === 'renewal') expires = String((await refresh(o.domain))?.expiresAt ?? '');
  else { const p = (await planRef(o.planId).get()).data(); expires = String((await mailOrders()).find(x => x.id === p?.mailOrderId)?.expires_at ?? ''); if (expires && Date.parse(expires) > Date.parse(o.expiresBefore ?? '')) await planRef(o.planId).set({ expiresAt: expires }, { merge: true }); }
  if (expires && Date.parse(expires) > Date.parse(o.expiresBefore ?? '')) { if (await done(id)) { await stopAutoRenew(o.subscriptionId); await notify(o.merchantId, 'Renouvellement effectué', String(o.domain)); } return; }
  if (old) await giveUp(id, { ...o, subscriptionId: null });
}
/** Transfert entrant : le service est payé, on lance (ou relance) le transfert puis on suit son état. */
async function followTransfer(id: string, o: any, old: boolean) {
  if (!o.started) {
    if (!o.codeEnc) return;
    try {
      await host('POST', '/api/domains/v1/transfers', { domain: o.domain, auth_code: dec(o.codeEnc), domain_contacts: contacts(Number(o.whoisId)) });
      await orderRef(id).set({ started: true, codeEnc: '', needsCode: false }, { merge: true });
    } catch (e) {
      await orderRef(id).set({ needsCode: true, codeEnc: '' }, { merge: true });
      await notify(o.merchantId, 'Code de transfert à corriger', `${o.domain} : vérifiez que le domaine est déverrouillé et saisissez de nouveau son code.`);
      warn('hosting.transfer_refused', { id, message: (e as Error).message });
    }
    return;
  }
  const t = await host('GET', `/api/domains/v1/transfers/${enc(o.domain)}`).catch(() => null);
  if (t?.status === 'completed') { await orderRef(id).set({ status: 'done' }, { merge: true }); await activated(o.merchantId, o.domain, o.subscriptionId); }
  else if (t && ['cancelled', 'error'].includes(t.status)) await alertOnce(id, o, `transfert ${t.status}`);
  else if (old && !t) await alertOnce(id, o, 'transfert sans nouvelle');
}
export async function followOrder(id: string) {
  const o = (await orderRef(id).get()).data(); if (!o) return;
  const old = Date.now() - o.createdAtMs > GIVE_UP;
  if (o.kind === 'transfer') { if (o.status === 'transferring' || (o.status === 'waiting' && o.money === 'charged')) await followTransfer(id, o, old); else if (o.status === 'waiting') await followTransferPayment(id, o, old); return; }
  if (!['waiting', 'manual'].includes(o.status) || o.money !== 'reserved') return;
  if (o.kind === 'domain') await followDomain(id, o, old);
  else if (o.kind === 'mail') await followMail(id, o, old);
  else await followRenewal(id, o, old);
}
/** Paiement du service de transfert resté en attente : on attend l'abonnement avant de lancer le transfert. */
async function followTransferPayment(id: string, o: any, old: boolean) {
  const subs = ((await host('GET', '/api/billing/v1/subscriptions')) ?? []) as any[];
  if (o.subscriptionId && subs.some(s => s.id === o.subscriptionId && s.status === 'active')) { if (await done(id, { status: 'transferring' })) await followTransfer(id, { ...o, money: 'charged' }, old); return; }
  if (old) await giveUp(id, o);
}
/** Commandes en attente (toutes, ou celles d'un client) et offres e-mail à activer. */
export async function sweepOrders(uid?: string) {
  if (!hostingReady(await hostingConfig())) return 0;
  const orders = (await db.collection('hosting_orders').where('status', 'in', ['waiting', 'manual', 'transferring']).get()).docs.filter(d => !uid || d.data().merchantId === uid);
  for (const d of orders.slice(0, 40)) await followOrder(d.id).catch(e => warn('hosting.follow_failed', { id: d.id, message: (e as Error).message }));
  const plans = (await db.collection('hosting_mail').where('status', '==', 'setup').get()).docs.filter(d => !uid || d.data().merchantId === uid);
  for (const d of plans.slice(0, 20)) await activate(d.data().merchantId, d.id).catch(() => {});
  return orders.length + plans.length;
}
