// Prix de vente = coût réel du fournisseur + marge (jamais moins que la marge minimale). Pur.
const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const EXT = '^{}\\[~]|€';
/** Nombre de segments facturés : GSM-7 160 puis 153 ; sinon Unicode 70 puis 67. */
export function segments(body: string) {
  let gsm = 0; for (const ch of body) { if (GSM.includes(ch)) gsm += 1; else if (EXT.includes(ch)) gsm += 2; else { const n = body.length; return n <= 70 ? 1 : Math.ceil(n / 67); } }
  return gsm <= 160 ? 1 : Math.ceil(gsm / 153);
}
export const sellUnits = (costUnits: number, marginBps: number, minMarginUsd: number) => costUnits + Math.max(Math.round(minMarginUsd * 1e6), Math.ceil((costUnits * marginBps) / 10_000));
export const E164 = /^\+[1-9]\d{6,14}$/;
export const cleanPhone = (s: string) => { const d = s.replace(/[\s().-]/g, '').replace(/^00/, '+'); return d.startsWith('+') ? d : '+' + d; };
