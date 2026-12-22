import { db } from '../firebase-admin';
import { warn } from '../log';
import { rateLimit } from '../ratelimit';
import { getSettings } from '../settings';
import { liveRate } from '../fiat/rates';
import { sendWhatsAppTemplate, toE164Digits, WhatsAppError } from '../whatsapp';
import { whatsappRateUsd } from '../whatsapp-billing';
import { shopRef, type Shop } from './shop';
import { CAISSE_URL } from './url';
import type { FiatCur } from '../fiat/quote';
// Envoi automatique par le compte WhatsApp Business de Coinvera (le même que l'API des plugins).
// Payé par le marchand sur son portefeuille, seulement quand Meta confirme la livraison (webhook). Compte de test : gratuit.
export type WaKind = 'cod' | 'cart';   // cod : nouvelle commande, « payez ici » (modèle propre à la caisse, tarif utilitaire) ; cart : relance d'un paiement non terminé
export type WaResult = { sent: true } | { sent: false; reason: 'off' | 'phone' | 'funds' | 'limit' | 'config' | 'error'; detail?: string; code?: number };
export const waPrice = async (cur: FiatCur, kind: WaKind) => Math.max(1, Math.ceil(whatsappRateUsd(kind, await getSettings()) * (await liveRate(cur))));
const HOLD_MS = 48 * 3600_000;   // un message envoyé mais pas encore livré réserve son prix pendant 48 h au plus
type Holds = Record<string, { a: number; t: number }>;
const live = (h: Holds | undefined, now = Date.now()): Holds => Object.fromEntries(Object.entries(h ?? {}).filter(([, v]) => now - v.t < HOLD_MS));
/** Réserve le prix sur le portefeuille (solde moins messages en attente de livraison) : jamais d'envoi sans argent. */
async function hold(uid: string, key: string, price: number) {
  return db.runTransaction(async tx => { const s = (await tx.get(shopRef(uid))).data() ?? {}; const h = live(s.waHold);
    if ((s.balance ?? 0) - Object.values(h).reduce((n, v) => n + v.a, 0) < price) return false; tx.update(shopRef(uid), { waHold: { ...h, [key]: { a: price, t: Date.now() } } }); return true; });
}
/** Libère la réservation (échec) ou la rattache à l'identifiant du message WhatsApp (envoi réussi). */
async function release(uid: string, key: string, to?: string) {
  await db.runTransaction(async tx => { const h = live((await tx.get(shopRef(uid))).data()?.waHold); const v = h[key]; if (!v) return; delete h[key]; if (to) h[to] = v; tx.update(shopRef(uid), { waHold: h }); });
}
/** N'échoue jamais : une commande ou une relance ne doit pas être bloquée par WhatsApp. */
export async function sendOrderWa(orderId: string, o: { no: number; phone?: string | null }, shop: Shop, kind: WaKind): Promise<WaResult> {
  const key = 'h' + orderId + Date.now().toString(36); let held = false;
  try {
    if (shop.waAuto !== true) return { sent: false, reason: 'off' };   // option à cocher par le marchand, facturée à part
    const to = toE164Digits(o.phone ?? '', shop.cc); if (!to) return { sent: false, reason: 'phone' };
    const price = shop.tester ? 0 : await waPrice(shop.cur, kind);
    if (price) { held = await hold(shop.uid, key, price); if (!held) return { sent: false, reason: 'funds' }; }
    try { await rateLimit('cswa_' + shop.uid, 60, 3600); await rateLimit('cswato_' + to, 5, 86400); } catch { if (held) await release(shop.uid, key); return { sent: false, reason: 'limit' }; }   // protège le compte partagé et le destinataire
    const s = await getSettings(), url = `${CAISSE_URL}/p/${orderId}`;
    const r = await sendWhatsAppTemplate(to, kind === 'cod' ? s.whatsappCaissePayTemplate : s.whatsappCartTemplate, s.whatsappLang, kind === 'cod' ? [shop.name, String(o.no), url] : [shop.name, url]);
    if (r.id) { await db.doc(`whatsapp_messages/${r.id}`).set({ wallet: 'caisse', merchantId: shop.uid, category: kind, cur: shop.cur, amountLocal: price, orderNo: o.no, status: 'sent', createdAt: Date.now() }); if (held) await release(shop.uid, key, r.id); }
    return { sent: true };
  } catch (e) {
    warn('caisse.whatsapp_failed', { orderId, message: (e as Error).message });
    if (held) await release(shop.uid, key).catch(() => {});
    const w = e instanceof WhatsAppError ? e : null;
    return { sent: false, reason: w?.code === 'not_configured' ? 'config' : 'error', detail: (e as Error).message.slice(0, 300), code: w?.meta };
  }
}
