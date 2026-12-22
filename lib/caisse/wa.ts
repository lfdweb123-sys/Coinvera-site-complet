import { db } from '../firebase-admin';
import { warn } from '../log';
import { rateLimit } from '../ratelimit';
import { getSettings } from '../settings';
import { liveRate } from '../fiat/rates';
import { sendWhatsAppTemplate, toE164Digits } from '../whatsapp';
import { whatsappRateUsd } from '../whatsapp-billing';
import { shopRef, type Shop } from './shop';
import { CAISSE_URL } from './url';
import type { FiatCur } from '../fiat/quote';
// Envoi automatique par le compte WhatsApp Business de Coinvera (le même que l'API des plugins).
// Payé par le marchand sur son portefeuille, seulement quand Meta confirme la livraison (webhook). Compte de test : gratuit.
export type WaKind = 'cod' | 'cart';   // cod : « commande reçue, confirmez ici » ; cart : relance d'un paiement non terminé
export type WaResult = { sent: true } | { sent: false; reason: 'off' | 'phone' | 'funds' | 'limit' | 'error' };
export const waPrice = async (cur: FiatCur, kind: WaKind) => Math.max(1, Math.ceil(whatsappRateUsd(kind, await getSettings()) * (await liveRate(cur))));
/** N'échoue jamais : une commande ou une relance ne doit pas être bloquée par WhatsApp. */
export async function sendOrderWa(orderId: string, o: { no: number; phone?: string | null }, shop: Shop, kind: WaKind): Promise<WaResult> {
  try {
    if (shop.waAuto === false) return { sent: false, reason: 'off' };
    const to = toE164Digits(o.phone ?? '', shop.cc); if (!to) return { sent: false, reason: 'phone' };
    const price = shop.tester ? 0 : await waPrice(shop.cur, kind);
    if (price && (((await shopRef(shop.uid).get()).data()?.balance ?? 0) < price)) return { sent: false, reason: 'funds' };
    try { await rateLimit('cswa_' + shop.uid, 60, 3600); await rateLimit('cswato_' + to, 5, 86400); } catch { return { sent: false, reason: 'limit' }; }   // protège le compte partagé et le destinataire
    const s = await getSettings(), url = `${CAISSE_URL}/p/${orderId}`;
    const r = await sendWhatsAppTemplate(to, kind === 'cod' ? s.whatsappCodTemplate : s.whatsappCartTemplate, s.whatsappLang, kind === 'cod' ? [shop.name, String(o.no), url] : [shop.name, url]);
    if (r.id) await db.doc(`whatsapp_messages/${r.id}`).set({ wallet: 'caisse', merchantId: shop.uid, category: kind, cur: shop.cur, amountLocal: price, orderNo: o.no, status: 'sent', createdAt: Date.now() });
    return { sent: true };
  } catch (e) { warn('caisse.whatsapp_failed', { orderId, message: (e as Error).message }); return { sent: false, reason: 'error' }; }
}
