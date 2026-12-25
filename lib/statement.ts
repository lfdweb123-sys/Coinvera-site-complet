import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
// Relevé de carte en PDF (A4), généré CÔTÉ SERVEUR à partir des données lues à la source : jamais à partir de valeurs envoyées par le navigateur.
// Seuls les 4 derniers chiffres de la carte y figurent (numéro complet et code de sécurité ne sont jamais écrits). Montants en USD, heures en UTC.
export type StatementTx = { id: string; at: string | null; type: string; merchant: string | null; status: string; amount: number | null; direction: 'in' | 'out'; reason?: string | null; channel?: string | null };
export type StatementInput = {
  kind: 'Virtuals cards pro' | 'Carte virtuelle standard'; reference: string; generatedAt: Date; truncated?: boolean;
  holder: string; email?: string | null;
  card: { id: string; product: string; last4: string | null; expiry: string | null; status: string; issuedAt: string | null; balance: number | null; currency: string; billing?: string | null; topupMonth?: number | null; spentMonth?: number | null };
  txs: StatementTx[];
};
const NAVY = rgb(0.039, 0.082, 0.208), BLUE = rgb(0.133, 0.333, 0.91), INK = rgb(0.067, 0.094, 0.153), MUT = rgb(0.357, 0.4, 0.467), LINE = rgb(0.89, 0.91, 0.949), SOFT = rgb(0.965, 0.973, 0.988), OK = rgb(0.07, 0.6, 0.35), BAD = rgb(0.8, 0.15, 0.15), WHITE = rgb(1, 1, 1);
const W = 595.28, H = 841.89, M = 40;
const STATUS: Record<string, string> = { active: 'Active', frozen: 'Gelée', pending: 'En création', terminated: 'Fermée', expired: 'Expirée', failed: 'Échouée' };
const TXS: Record<string, string> = { completed: 'Terminée', declined: 'Refusée', failed: 'Refusée', pending: 'En cours', processing: 'En cours', ok: 'Terminée' };
export const statusLabel = (s: string) => STATUS[s] ?? s;
export const txStatusLabel = (s: string) => TXS[s] ?? s;
export const statementHolder = (holder: string | null | undefined) => holder?.trim() || 'Titulaire du compte Coinvera';
export const statementExpiry = (expiry: string | null | undefined) => expiry?.trim() || 'Non communiquée';
export function statementMerchant(tx: Pick<StatementTx, 'merchant' | 'type'>) {
  const merchant = tx.merchant?.trim();
  if (merchant) return merchant;
  if (tx.type === 'Rechargement') return 'Solde Coinvera';
  if (tx.type === 'Émission de la carte') return 'Frais d’émission de la carte';
  if (tx.type === 'Frais de carte') return 'Frais de carte';
  return 'Détail non communiqué';
}
export const fmtNum = (n: number) => { const [i, f] = Math.abs(n).toFixed(2).split('.'); return `${n < 0 ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${f}`; };
export const fmtUsd = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? '—' : `${fmtNum(n)} USD`;
const dt = (iso: string | null | undefined, time = true) => { const t = Date.parse(iso ?? ''); if (!Number.isFinite(t)) return '—'; const d = new Date(t), p = (x: number) => String(x).padStart(2, '0'); return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}${time ? ` ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` : ''}`; };
// Totaux de la période : montants des opérations TERMINÉES uniquement (les refus et opérations en cours ne bougent pas le solde).
export function summarize(txs: StatementTx[]) {
  let inn = 0, out = 0, declined = 0, pending = 0;
  for (const t of txs) { if (txStatusLabel(t.status) === 'Refusée') declined++; else if (txStatusLabel(t.status) === 'En cours') pending++; else if (t.amount != null) { if (t.direction === 'in') inn += t.amount; else out += t.amount; } }
  return { count: txs.length, inn, out, declined, pending };
}
export async function buildStatement(s: StatementInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(); pdf.setTitle(`Relevé de carte ${s.card.last4 ? '****' + s.card.last4 : ''}`); pdf.setAuthor('Coinvera'); pdf.setProducer('Coinvera'); pdf.setCreationDate(s.generatedAt);
  const f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logo: Awaited<ReturnType<typeof pdf.embedPng>> | null = null; try { logo = await pdf.embedPng(await readFile(path.join(process.cwd(), 'public/email/logo.png'))); } catch { /* logo indisponible : repli sur le monogramme */ }
  const cache = new Map<string, string>();   // polices standard = jeu WinAnsi : tout autre caractère est remplacé par « ? » plutôt que de faire échouer le PDF
  const ok = (font: PDFFont, ch: string) => { const k = (font === b ? 'b' : 'f') + ch; let v = cache.get(k); if (v == null) { try { font.encodeText(ch); v = ch; } catch { v = '?'; } cache.set(k, v); } return v; };
  const clean = (font: PDFFont, t: string) => [...String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[    ]/g, ' ')].map(c => ok(font, c)).join('');
  const fit = (font: PDFFont, t: string, size: number, maxW: number) => { let x = clean(font, t); if (font.widthOfTextAtSize(x, size) <= maxW) return x; while (x.length > 1 && font.widthOfTextAtSize(x + '...', size) > maxW) x = x.slice(0, -1); return x + '...'; };
  const wrap = (font: PDFFont, t: string, size: number, maxW: number) => { const out: string[] = []; for (const para of clean(font, t).split(/\n/)) { let line = ''; for (const w of para.split(' ')) { const tryL = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(tryL, size) <= maxW) line = tryL; else { if (line) out.push(line); line = w; } } out.push(line); } return out; };
  const pages: PDFPage[] = [];
  const addPage = () => { const p = pdf.addPage([W, H]); pages.push(p); return p; };
  const text = (p: PDFPage, t: string, x: number, y: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; right?: boolean; maxW?: number } = {}) => {
    const font = o.font ?? f, size = o.size ?? 10; const v = o.maxW ? fit(font, t, size, o.maxW) : clean(font, t); const w = font.widthOfTextAtSize(v, size);
    p.drawText(v, { x: o.right ? x - w : x, y, size, font, color: o.color ?? INK });
  };
  // ----- page 1 : en-tête -----
  let p = addPage(); p.drawRectangle({ x: 0, y: H - 96, width: W, height: 96, color: NAVY });
  if (logo) p.drawImage(logo, { x: M, y: H - 70, width: 40, height: 40 }); else { p.drawRectangle({ x: M, y: H - 70, width: 40, height: 40, color: BLUE }); text(p, 'C', M + 14, H - 58, { font: b, size: 20, color: WHITE }); }
  text(p, 'Coinvera', M + 52, H - 56, { font: b, size: 20, color: WHITE }); text(p, s.kind, M + 52, H - 72, { size: 10, color: rgb(0.67, 0.71, 0.81) });
  text(p, 'RELEVÉ DE CARTE', W - M, H - 52, { font: b, size: 16, color: WHITE, right: true });
  text(p, `Référence ${s.reference}`, W - M, H - 68, { size: 9, color: rgb(0.67, 0.71, 0.81), right: true }); text(p, `Établi le ${dt(s.generatedAt.toISOString())} UTC`, W - M, H - 81, { size: 9, color: rgb(0.67, 0.71, 0.81), right: true });
  let y = H - 128;
  // ----- bloc titulaire / carte (deux colonnes) -----
  const full: [string, string][] = [['Titulaire', statementHolder(s.holder)], ...(s.email ? [['E-mail du compte', s.email] as [string, string]] : []), ['Identifiant de la carte', s.card.id]];
  const left: [string, string][] = [['Type de carte', s.card.product || 'Carte virtuelle'], ['Numéro de carte', s.card.last4 ? `**** **** **** ${s.card.last4}` : 'Non communiqué'], ['Expiration', statementExpiry(s.card.expiry)], ['Devise', s.card.currency || 'USD']];
  const right: [string, string][] = [['Statut', statusLabel(s.card.status)], ['Date d’émission', dt(s.card.issuedAt, false)], ['Solde actuel', fmtUsd(s.card.balance)], ...(s.card.topupMonth != null ? [['Recharges ce mois-ci', fmtUsd(s.card.topupMonth)] as [string, string]] : []), ...(s.card.spentMonth != null ? [['Dépenses ce mois-ci', fmtUsd(s.card.spentMonth)] as [string, string]] : [])];
  const colW = (W - 2 * M - 16) / 2, fullRows = full.map(([k, v]) => ({ k, lines: wrap(b, v, 9.5, W - 2 * M - 28 - 130) })), fh = fullRows.reduce((a, r) => a + Math.max(1, r.lines.length) * 12 + 7, 0);
  const rows = Math.max(left.length, right.length), bh = 34 + fh + 8 + rows * 19;
  p.drawRectangle({ x: M, y: y - bh, width: W - 2 * M, height: bh, color: SOFT, borderColor: LINE, borderWidth: 1 });
  text(p, 'INFORMATIONS DE LA CARTE', M + 14, y - 20, { font: b, size: 9, color: BLUE });
  let fy = y - 40; fullRows.forEach(r => { text(p, r.k, M + 14, fy, { size: 9, color: MUT }); r.lines.forEach((l, i) => text(p, l, W - M - 14, fy - i * 12, { font: b, size: 9.5, right: true })); fy -= Math.max(1, r.lines.length) * 12 + 7; });
  p.drawLine({ start: { x: M + 14, y: fy + 8 }, end: { x: W - M - 14, y: fy + 8 }, thickness: .5, color: LINE });
  const draw = (list: [string, string][], x0: number) => list.forEach(([k, v], i) => { const yy = fy - 8 - i * 19; text(p, k, x0, yy, { size: 9, color: MUT }); text(p, v, x0 + colW - 28, yy, { font: b, size: 9.5, right: true, maxW: colW - 28 - 90 }); });
  draw(left, M + 14); draw(right, M + 14 + colW + 2);
  y -= bh + 14;
  if (s.card.billing) { const lines = s.card.billing.split('\n').map(l => l.trim()).filter(Boolean), h = 34 + lines.length * 13; p.drawRectangle({ x: M, y: y - h, width: W - 2 * M, height: h, color: SOFT, borderColor: LINE, borderWidth: 1 }); text(p, 'ADRESSE DE FACTURATION DE LA CARTE', M + 14, y - 20, { font: b, size: 9, color: BLUE }); lines.forEach((l, i) => text(p, l, M + 14, y - 36 - i * 13, { size: 9.5 })); y -= h + 14; }
  // ----- résumé de la période -----
  const sm = summarize(s.txs), cw = (W - 2 * M - 3 * 10) / 4;
  const box = (i: number, label: string, v: string, col = INK) => { const x = M + i * (cw + 10); p.drawRectangle({ x, y: y - 50, width: cw, height: 50, color: WHITE, borderColor: LINE, borderWidth: 1 }); text(p, label, x + 10, y - 17, { size: 8.5, color: MUT, maxW: cw - 20 }); text(p, v, x + 10, y - 38, { font: b, size: 12, color: col, maxW: cw - 20 }); };
  box(0, 'Opérations', String(sm.count)); box(1, 'Entrées (terminées)', fmtUsd(sm.inn), OK); box(2, 'Sorties (terminées)', fmtUsd(-sm.out), INK); box(3, 'Paiements refusés', String(sm.declined), sm.declined ? BAD : INK);
  y -= 70;
  text(p, 'DÉTAIL DES OPÉRATIONS', M, y, { font: b, size: 9, color: BLUE }); y -= 10;
  // ----- tableau des opérations -----
  const cols = { date: M + 8, type: M + 92, merch: M + 190, stat: M + 370, amt: W - M - 8 };
  const head = (pg: PDFPage, yy: number) => { pg.drawRectangle({ x: M, y: yy - 22, width: W - 2 * M, height: 22, color: NAVY }); const o = { font: b, size: 8.5, color: WHITE }; text(pg, 'Date (UTC)', cols.date, yy - 15, o); text(pg, 'Opération', cols.type, yy - 15, o); text(pg, 'Marchand / détail', cols.merch, yy - 15, o); text(pg, 'Statut', cols.stat, yy - 15, o); text(pg, 'Montant (USD)', cols.amt, yy - 15, { ...o, right: true }); return yy - 22; };
  y = head(p, y);
  if (!s.txs.length) { p.drawRectangle({ x: M, y: y - 40, width: W - 2 * M, height: 40, borderColor: LINE, borderWidth: 1 }); text(p, 'Aucune opération enregistrée sur cette carte.', M + 12, y - 24, { size: 10, color: MUT }); y -= 40; }
  s.txs.forEach((t, i) => {
    const ml = wrap(f, statementMerchant(t), 8.5, 172).slice(0, 3), rh = 15 + ml.length * 10.5 + 11; if (y - rh < 70) { p = addPage(); y = head(p, H - M); }
    if (i % 2 === 0) p.drawRectangle({ x: M, y: y - rh, width: W - 2 * M, height: rh, color: SOFT });
    const st = txStatusLabel(t.status);
    text(p, dt(t.at), cols.date, y - 13, { size: 8.5 }); text(p, t.type, cols.type, y - 13, { size: 8.5, maxW: 94 }); ml.forEach((l, k) => text(p, l, cols.merch, y - 13 - k * 10.5, { size: 8.5 }));
    text(p, st, cols.stat, y - 13, { size: 8.5, font: b, color: st === 'Refusée' ? BAD : st === 'En cours' ? MUT : OK });
    const amt = t.amount == null ? '—' : `${t.direction === 'in' ? '+' : '-'}${fmtNum(Math.abs(t.amount))}`; text(p, amt, cols.amt, y - 13, { size: 9, font: b, right: true, color: st === 'Refusée' ? MUT : t.direction === 'in' ? OK : INK });
    const det = [`ID ${t.id}`, t.reason ? `Motif : ${t.reason}` : '', t.channel ? `Canal : ${t.channel}` : ''].filter(Boolean).join('  ·  '); text(p, det, cols.date, y - rh + 5, { size: 7, color: MUT, maxW: W - 2 * M - 16 });
    p.drawLine({ start: { x: M, y: y - rh }, end: { x: W - M, y: y - rh }, thickness: .5, color: LINE }); y -= rh;
  });
  // ----- notes (fin du document) -----
  const notes = [s.truncated ? 'Ce relevé est limité aux 1 000 opérations les plus récentes de la carte.' : '', 'Les montants sont en dollars américains (USD) ; les dates et heures sont en UTC. Les totaux ne comptent que les opérations terminées : les paiements refusés et les opérations en cours n’en font pas partie.', 'Relevé établi d’après les opérations communiquées par l’émetteur de la carte à la date indiquée ; le solde actuel est celui connu à cette date. Le numéro complet et le code de sécurité de la carte ne figurent jamais sur ce document.', 'Trois paiements refusés ferment définitivement la carte : gelez la carte si son solde est insuffisant, ou rechargez-la avant de payer.'].filter(Boolean);
  const nl = notes.flatMap(n => wrap(f, n, 8, W - 2 * M - 8).concat(['']));
  if (y - (nl.length * 11 + 30) < 60) { p = addPage(); y = H - M; }
  y -= 18; text(p, 'INFORMATIONS IMPORTANTES', M, y, { font: b, size: 9, color: BLUE }); y -= 14; nl.forEach(l => { text(p, l, M, y, { size: 8, color: MUT }); y -= 11; });
  // ----- pied de page sur chaque page -----
  pages.forEach((pg, i) => { pg.drawLine({ start: { x: M, y: 46 }, end: { x: W - M, y: 46 }, thickness: .5, color: LINE }); text(pg, 'Coinvera LLC · www.coinvera.me', M, 32, { size: 8, color: MUT }); text(pg, `${s.reference} · Page ${i + 1} / ${pages.length}`, W - M, 32, { size: 8, color: MUT, right: true }); });
  return pdf.save();
}
