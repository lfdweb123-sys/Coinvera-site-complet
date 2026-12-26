import { db } from '../firebase-admin';
import { warn } from '../log';
import { sendMail } from '../brevo';
import { simpleEmail, greetName } from '../mail';
import { fmtLocal } from '../fiat/quote';
import { pollCaissePays } from './pay';
import { pollPayouts } from './payout';
import { notifyShop } from './push';
import { sendOrderWa, type WaResult } from './wa';
import { CAISSE_URL } from './url';
import type { Shop } from './shop';
import { hasFeature } from './config';
const H = 3600_000;
// Rappels au client : 1 h, 24 h puis 72 h après la commande, par e-mail et par WhatsApp (payé par le marchand). Au plus 3, jamais pour une commande payée ou annulée.
const AFTER = [1 * H, 24 * H, 72 * H];
const canMail = (o: Record<string, any>) => !!(o.customer?.email && process.env.BREVO_API_KEY && process.env.SUPPORT_EMAIL);
/** WhatsApp automatique : commandes saisies par le marchand ; pour le catalogue public, seulement s'il le demande lui-même. */
const canWa = (o: Record<string, any>, manual: boolean) => !!o.customer?.phone && (manual || o.source === 'caisse');
export async function remindOrder(id: string, o: Record<string, any>, shop: Shop, manual = false) {
  const none = { email: false, wa: null as WaResult | null };
  if (!canMail(o) && !canWa(o, manual)) return none;
  const ref = db.doc(`caisse_orders/${id}`);
  await ref.update({ reminders: (o.reminders ?? 0) + 1, lastReminderAt: Date.now() });   // marqué AVANT l'envoi : jamais de doublon
  const wa = canWa(o, manual) ? await sendOrderWa(id, { no: o.no, phone: o.customer.phone }, shop, 'cart') : null;
  let email = false;
  if (canMail(o)) { await sendMail(o.customer.email, `Paiement en attente : ${shop.name}`, simpleEmail({ caisse: true, title: 'Votre paiement est en attente', name: greetName(o.customer.name, o.customer.email), paragraphs: [`${shop.name} attend le règlement de votre commande n° ${o.no}.`, 'Réglez en quelques secondes par mobile money. Si c’est déjà fait ou si vous ne souhaitez plus payer, ignorez ce message.'], rows: [['Montant', `${fmtLocal(o.total)} ${o.cur === 'XOF' ? 'FCFA' : 'NGN'}`], ['Boutique', shop.name]], link: { href: `${CAISSE_URL}/p/${id}`, label: 'Payer ma commande' } })); email = true; }
  if (manual && !email && !wa?.sent) await ref.update({ reminders: o.reminders ?? 0, lastReminderAt: o.lastReminderAt ?? 0 });   // rien parti : le marchand peut réessayer
  return { email, wa };
}
/** Tâches de la caisse, appelées par la tâche planifiée « paiements » déjà en place (aucun nouveau cron). */
export async function runCaisseCron(now = Date.now()) {
  let polled = 0, reminded = 0, subs = 0;
  try { await pollPayouts(); } catch (e) { warn('caisse.cron_payouts_failed', { message: (e as Error).message }); }
  try { polled = await pollCaissePays(); } catch (e) { warn('caisse.cron_poll_failed', { message: (e as Error).message }); }
  try {
    const orders = (await db.collection('caisse_orders').where('status', '==', 'unpaid').limit(300).get()).docs; const shops = new Map<string, Shop>();
    for (const d of orders) { const o = d.data(); const n = o.reminders ?? 0; if (n >= AFTER.length || (!o.customer?.email && !canWa(o, false)) || now - o.createdAt < AFTER[n] || now - (o.lastReminderAt ?? 0) < 30 * 60_000) continue;
      let s = shops.get(o.shopId); if (!s) { s = (await db.doc(`caisse_shops/${o.shopId}`).get()).data() as Shop; shops.set(o.shopId, s); } if (!s || s.status !== 'active' || (s.subUntil ?? 0) < now || !hasFeature(s.plan, 'reminders')) continue;   // relances automatiques : formules Pro et Business
      try { const r = await remindOrder(d.id, o, { ...s, uid: o.shopId }); if (r.email || r.wa?.sent) reminded++; } catch (e) { warn('caisse.remind_failed', { id: d.id, message: (e as Error).message }); } }
  } catch (e) { warn('caisse.cron_remind_failed', { message: (e as Error).message }); }
  try {   // abonnement : prévenir 3 jours avant l'échéance, puis à l'expiration (une fois chacun)
    const list = (await db.collection('caisse_shops').where('subUntil', '>', 0).limit(500).get()).docs;
    for (const d of list) { const s = d.data() as Shop & { subReminded?: number }; const left = s.subUntil - now; const stage = left <= 0 ? 2 : left <= 3 * 86400_000 ? 1 : 0; if (!stage || (s.subReminded ?? 0) >= stage) continue;
      await d.ref.update({ subReminded: stage }); subs++;
      await notifyShop(d.id, { title: stage === 2 ? 'Abonnement expiré' : 'Abonnement bientôt expiré', body: stage === 2 ? 'Votre abonnement a expiré : renouvelez-le pour continuer à créer des commandes. Votre portefeuille reste accessible.' : 'Votre abonnement expire dans moins de 3 jours. Renouvelez-le pour ne pas être interrompu.', url: '/app/abonnement', email: s.email, name: s.name }); }
  } catch (e) { warn('caisse.cron_subs_failed', { message: (e as Error).message }); }
  return { polled, reminded, subs };
}
