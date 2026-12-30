// Catalogue réel des fournisseurs, sous une forme unique, et calcul du prix. Aucun produit n'est inventé : ce qui n'est pas renvoyé par un fournisseur n'est pas affiché.
// Les noms des fournisseurs ne sortent jamais vers le client : la source est désignée par une lettre.
import { HttpError } from '../auth';
import { sellUnits } from '../comms/pricing';
import { budpayReady, isOff, reloadlyReady, type TvConfig } from './config';
import { budpay, BUDPAY_OPERATORS, giftcards, utilities } from './providers';
import { perUsd } from './fx';

export type Source = 'g' | 'r' | 'b';   // g : carte cadeau · r : facture TV · b : TV Nigeria
export const PROVIDER_OF: Record<Source, string> = { g: 'reloadly_giftcards', r: 'reloadly_utilities', b: 'budpay' };
export type Operator = { source: Source; id: string; name: string; logo?: string; currency: string; min?: number; max?: number; bouquets: boolean; validates: boolean; off?: boolean };
export type Gift = { id: string; name: string; brand: string; logo?: string; country: string; currency: string; amounts: number[]; min?: number; max?: number; netflix: boolean; tv: boolean; off?: boolean };
const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
export const TV_BRAND = /canal|dstv|gotv|startimes|star times|netflix|showmax/i;

const giftOf = (p: any, country: string): Gift => {
  const brand = String(p?.brand?.brandName ?? p?.brand?.name ?? p?.productName ?? ''), name = String(p?.productName ?? p?.name ?? brand);
  const fixed = p?.denominationType === 'FIXED';
  return { id: String(p?.productId ?? p?.id), name, brand, logo: Array.isArray(p?.logoUrls) ? p.logoUrls[0] : undefined, country, currency: String(p?.recipientCurrencyCode ?? ''),
    amounts: fixed ? (p?.fixedRecipientDenominations ?? []).map(num).filter(Boolean) : [], min: fixed ? undefined : num(p?.minRecipientDenomination) || undefined, max: fixed ? undefined : num(p?.maxRecipientDenomination) || undefined,
    netflix: /netflix/i.test(name + ' ' + brand), tv: TV_BRAND.test(name + ' ' + brand) };
};
export async function gifts(c: TvConfig, country: string, all = false): Promise<Gift[]> {
  if (!reloadlyReady(c)) return [];
  return (await giftcards(c).products(country)).map(p => ({ ...giftOf(p, country), off: isOff(c, 'g', p?.productId ?? p?.id, country) }))
    .filter(g => (all || !g.off) && (g.amounts.length || (g.min && g.max))).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
export async function operators(c: TvConfig, country: string, all = false): Promise<Operator[]> {
  const out: Operator[] = [];
  const jobs: Promise<unknown>[] = [];
  if (reloadlyReady(c)) jobs.push(utilities(c).billers(country).then(list => { for (const b of list) {
    const intl = !!b.internationalAmountSupported;
    out.push({ source: 'r', id: String(b.id), name: String(b.name), currency: String((intl ? b.internationalTransactionCurrencyCode : b.localTransactionCurrencyCode) ?? 'USD'),
      min: num(intl ? b.minInternationalTransactionAmount : b.minLocalTransactionAmount) || undefined, max: num(intl ? b.maxInternationalTransactionAmount : b.maxLocalTransactionAmount) || undefined, bouquets: false, validates: false });
  } }));
  if (country === 'NG' && budpayReady(c)) for (const o of BUDPAY_OPERATORS) out.push({ source: 'b', id: o.id, name: o.name, currency: 'NGN', bouquets: true, validates: true });
  const done = await Promise.allSettled(jobs);
  if (!out.length && done.some(d => d.status === 'rejected')) throw new HttpError(502, 'tv_unavailable');
  return out.map(o => ({ ...o, off: isOff(c, o.source, o.id, country) })).filter(o => all || !o.off);
}
export async function bouquets(c: TvConfig, provider: string) {
  if (!budpayReady(c) || !BUDPAY_OPERATORS.some(o => o.id === provider)) throw new HttpError(404, 'tv_offer_unavailable');
  return (await budpay(c).packages(provider)).map(p => ({ code: String(p.code ?? p.variationCode ?? ''), name: String(p.name ?? ''), amount: num(p.amount) })).filter(p => p.code && p.name && p.amount);
}

export type Selection = { source: Source; id: string; country: string; amount?: number; code?: string };
export type Priced = { source: Source; id: string; country: string; title: string; bouquet: string; localAmount: number; localCurrency: string; fxRate: number; baseUnits: number; providerFeeUnits: number; costUnits: number; feeUnits: number; priceUnits: number; netflix: boolean; useLocal: boolean; code: string };
const units = (usd: number) => Math.ceil(Math.round(usd * 1e8) / 100);   // millionièmes de dollar, arrondis au-dessus

/** Prix calculé côté serveur à partir de l'offre relue chez le fournisseur : rien de ce que le navigateur envoie n'est cru, hormis le choix. */
export async function price(c: TvConfig, s: Selection): Promise<Priced> {
  const gone = () => new HttpError(409, 'tv_offer_unavailable'), bad = () => new HttpError(400, 'tv_amount_invalid');
  if (isOff(c, s.source, s.id, s.country)) throw gone();
  let title = '', bouquet = '', local = 0, currency = '', fx = 1, base = 0, fee = 0, netflix = false, useLocal = false;
  if (s.source === 'g') {
    if (!reloadlyReady(c)) throw new HttpError(503, 'tv_disabled');
    const p: any = await giftcards(c).product(Number(s.id)); if (!p || (p.country?.isoName && p.country.isoName !== s.country && !p.global)) throw gone();
    const g = giftOf(p, s.country); title = g.name; netflix = g.netflix; currency = g.currency; local = num(s.amount);
    let sender = 0;
    if (p.denominationType === 'FIXED') {
      if (!g.amounts.includes(local)) throw bad();
      const map = p.fixedRecipientToSenderDenominationsMap ?? {}; const key = Object.keys(map).find(k => Number(k) === local); sender = key ? num(map[key]) : 0;
    } else {
      if (!g.min || !g.max || local < g.min || local > g.max) throw bad();
      sender = local * (num(p.maxSenderDenomination) / num(p.maxRecipientDenomination));
    }
    if (!sender || !Number.isFinite(sender)) throw gone();
    const rate = await perUsd(String(p.senderCurrencyCode ?? 'USD'));
    base = units(sender / rate); fee = units(num(p.senderFee) / rate); fx = local / (sender / rate);
  } else if (s.source === 'r') {
    if (!reloadlyReady(c)) throw new HttpError(503, 'tv_disabled');
    const b: any = (await utilities(c).billers(s.country)).find(x => String(x.id) === s.id); if (!b) throw gone();
    title = String(b.name); useLocal = !b.internationalAmountSupported;
    currency = String((useLocal ? b.localTransactionCurrencyCode : b.internationalTransactionCurrencyCode) ?? '');
    const min = num(useLocal ? b.minLocalTransactionAmount : b.minInternationalTransactionAmount), max = num(useLocal ? b.maxLocalTransactionAmount : b.maxInternationalTransactionAmount);
    local = num(s.amount); if (!currency || !local || (min && local < min) || (max && local > max)) throw bad();
    fx = await perUsd(currency); base = units(local / fx);
    const f = num(useLocal ? b.localTransactionFee : b.internationalTransactionFee), fc = String((useLocal ? b.localTransactionFeeCurrencyCode : b.internationalTransactionFeeCurrencyCode) ?? currency);
    fee = f ? units(f / await perUsd(fc)) : 0;
  } else {
    const pack = (await bouquets(c, s.id)).find(x => x.code === s.code); if (!pack) throw gone();
    title = BUDPAY_OPERATORS.find(o => o.id === s.id)!.name; bouquet = pack.name; local = pack.amount; currency = 'NGN'; fx = await perUsd('NGN'); base = units(local / fx);
  }
  const costUnits = base + fee, priceUnits = sellUnits(costUnits, Math.max(100, c.marginBps), c.minMarginUsd);
  return { source: s.source, id: s.id, country: s.country, title, bouquet, localAmount: local, localCurrency: currency, fxRate: Math.round(fx * 10_000) / 10_000, baseUnits: base, providerFeeUnits: fee, costUnits, feeUnits: priceUnits - costUnits, priceUnits, netflix, useLocal, code: s.code ?? '' };
}
