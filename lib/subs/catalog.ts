// Offres et prix. VPN : le fournisseur ne publie pas son tarif par API, l'administrateur saisit le coût mensuel de son contrat.
// IP fixes : produits, régions, durées et prix lus en direct chez le fournisseur.
import { HttpError } from '../auth';
import { sellUnits } from '../comms/pricing';
import { ipReady, vpnReady, type SubsConfig } from './config';
import { isp } from './providers';
export const VPN_MONTHS = [1, 3, 6, 12];
export const vpnPrice = (c: SubsConfig, months: number) => {
  if (!vpnReady(c)) throw new HttpError(503, 'subs_disabled');
  if (!VPN_MONTHS.includes(months)) throw new HttpError(409, 'subs_offer_unavailable');
  const costUnits = Math.ceil(c.vpnMonthlyUsd * 1e6) * months;
  return { costUnits, priceUnits: sellUnits(costUnits, Math.max(100, c.marginBps), c.minMarginUsd) };
};
export type IpOffer = { id: number; name: string; plans: { id: number; name: string }[]; locations: { id: number; name: string }[]; questions: { id: number; text: string; required: boolean }[] };
export async function ipOffers(c: SubsConfig): Promise<IpOffer[]> {
  if (!ipReady(c)) return [];
  return (await isp(c).products()).map(p => ({ id: Number(p.id), name: String(p.name ?? ''),
    plans: (p.plans ?? []).filter((x: any) => !(Number(x.min_quantity) > 1)).map((x: any) => ({ id: Number(x.id), name: String(x.name) })),   // vente à l'unité uniquement
    locations: (p.locations ?? []).flatMap((l: any) => (l.child_locations?.length ? l.child_locations.map((k: any) => ({ ...k, name: `${l.name} · ${k.name}` })) : [l]))
      .filter((l: any) => !l.out_of_stock && l.available_proxies_count !== 0).map((l: any) => ({ id: Number(l.id), name: String(l.name) })),
    questions: (p.questions ?? []).map((q: any) => ({ id: Number(q.id), text: String(q.text), required: !!q.is_required })) })).filter(p => p.plans.length && p.locations.length);
}
export type IpSel = { productId: number; planId: number; locationId: number };
export async function ipPrice(c: SubsConfig, s: IpSel, orderId?: string) {
  if (!ipReady(c)) throw new HttpError(503, 'subs_disabled');
  const j: any = await isp(c).pricing({ product_id: String(s.productId), product_plan_id: String(s.planId), product_location_id: String(s.locationId), quantity: '1', ...(orderId ? { order_id: orderId } : {}) });
  const usd = Number(j?.price_with_vat ?? j?.price);
  if (!Number.isFinite(usd) || usd <= 0) throw new HttpError(409, 'subs_offer_unavailable');
  const costUnits = Math.ceil(Math.round(usd * 1e8) / 100);
  return { costUnits, priceUnits: sellUnits(costUnits, Math.max(100, c.marginBps), c.minMarginUsd) };
}
