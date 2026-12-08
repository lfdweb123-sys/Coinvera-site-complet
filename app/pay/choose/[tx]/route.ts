import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase-admin';
import { createCollection, methodsFor, type Method } from '@/lib/collect';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { info, warn, error } from '@/lib/log';
// Page de choix du moyen de paiement, présentée au client : carte (prestataire historique) ou crypto (ScarabPay). Le paiement n'est créé chez le prestataire QU'APRÈS ce choix.
// Un paiement n'a qu'un seul moyen : une fois créé, rouvrir la page renvoie vers le même (aucun double encaissement possible). Le choix passe par un lien (GET) et non un formulaire : le CSP « form-action 'self' » bloquerait la redirection vers la page du prestataire.
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const shell = (inner: string, s = 200) => new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Paiement | Coinvera</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#F5F8FC;font-family:Inter,Arial,sans-serif;color:#0B1220;padding:16px"><div style="max-width:440px;width:100%;background:#fff;border:1px solid #E5EAF2;border-radius:16px;padding:32px;text-align:center"><div style="font-weight:800;font-size:22px;margin-bottom:14px">Coinvera</div>${inner}</div></body></html>`, { status: s, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
const msgPage = (t: string, m: string, s = 404) => shell(`<h1 style="font-size:22px;margin:0 0 10px">${esc(t)}</h1><p style="color:#64748B;line-height:1.6;margin:0">${esc(m)}</p>`, s);
const MAX_AGE_MS = 50 * 60_000;   // le filet planifié expire à 60 min les paiements sans moyen choisi
const btn = (href: string, title: string, sub: string, primary: boolean) => `<a href="${esc(href)}" rel="nofollow" style="display:block;text-decoration:none;text-align:left;margin:0 0 12px;padding:16px 18px;border-radius:12px;border:1px solid ${primary ? '#2563EB' : '#E5EAF2'};background:${primary ? '#2563EB' : '#fff'};color:${primary ? '#fff' : '#0B1220'}"><b style="display:block;font-size:17px">${esc(title)}</b><span style="font-size:13px;opacity:.8">${esc(sub)}</span></a>`;
const usd = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' });

/** Crée le paiement chez le prestataire du moyen choisi (une seule fois) et renvoie l'adresse de sa page de paiement. */
async function start(txId: string, method: Method): Promise<{ url: string } | { busy: true }> {
  const ref = db.doc(`transactions/${txId}`); const now = Date.now();
  const claim = await db.runTransaction(async tx => {
    const s = await tx.get(ref); const d = s.data(); if (!d) return 'gone' as const;
    if (d.checkoutUrl) return { url: String(d.checkoutUrl) };                       // déjà créé : même moyen, même page
    if (typeof d.processorChargeId === 'string' && d.processorChargeId) return 'gone' as const;   // ancien paiement sans adresse enregistrée : ne jamais en créer un second
    if (Number(d.choosingUntil) > now) return { busy: true as const };
    tx.update(ref, { choosingUntil: now + 30_000, updatedAt: FieldValue.serverTimestamp() }); return 'go' as const;
  });
  if (claim === 'gone') throw new Error('unavailable'); if (claim !== 'go') return claim;
  const d = (await ref.get()).data()!;
  try {
    const ch = await createCollection(d.mode, { txId, amount: d.amount / 1e6, title: d.title, customerEmail: d.customerEmail ?? undefined, method });
    await ref.update({ processorChargeId: ch.id, checkoutUrl: ch.checkoutUrl, method, choosingUntil: 0, updatedAt: FieldValue.serverTimestamp() });
    info('pay.method_chosen', { transactionId: txId, method, merchantId: d.merchantId }); return { url: ch.checkoutUrl };
  } catch (e) { await ref.update({ choosingUntil: 0 }).catch(() => {}); throw e; }
}

export async function GET(req: Request, { params }: { params: Promise<{ tx: string }> }) {
  const { tx } = await params; const u = new URL(req.url);
  if (!/^[A-Za-z0-9]{10,40}$/.test(tx)) return msgPage('Paiement introuvable', 'Ce lien de paiement n’est pas valide.');
  try { await rateLimit('paychoose_' + ipOf(req), 30, 60); } catch { return msgPage('Trop de tentatives', 'Veuillez réessayer dans quelques instants.', 429); }
  const d = (await db.doc(`transactions/${tx}`).get()).data();
  if (!d || d.purpose) return msgPage('Paiement introuvable', 'Ce lien de paiement n’existe pas.');
  if (d.status === 'confirmed') return msgPage('Paiement déjà réglé', 'Ce paiement a déjà été confirmé. Vous pouvez fermer cette page.', 200);
  if (d.status !== 'pending') return msgPage('Paiement expiré', 'Ce paiement n’est plus disponible. Revenez sur le site marchand pour en créer un nouveau.', 410);
  if (d.checkoutUrl) return NextResponse.redirect(String(d.checkoutUrl), 303);
  const createdMs = d.createdAt?.toMillis?.() ?? 0; if (createdMs && Date.now() - createdMs > MAX_AGE_MS) return msgPage('Paiement expiré', 'Ce paiement n’est plus disponible. Revenez sur le site marchand pour en créer un nouveau.', 410);
  const amount = Number(d.amount) / 1e6, methods = methodsFor(d.mode, amount); const want = u.searchParams.get('method');
  if (!methods.length) { error('pay.no_method', { transactionId: tx }); return msgPage('Paiement momentanément indisponible', 'Aucun moyen de paiement n’est disponible pour le moment. Réessayez dans quelques instants.', 503); }
  const choice = (want === 'card' || want === 'crypto') && methods.includes(want) ? want : methods.length === 1 ? methods[0] : null;
  if (!choice) return shell(`<h1 style="font-size:22px;margin:0 0 6px">Choisissez comment payer</h1><p style="color:#64748B;margin:0 0 20px;overflow-wrap:anywhere">${esc(d.title)} · <b style="color:#0B1220">${esc(usd(amount))}</b></p>${methods.includes('card') ? btn(`?method=card`, 'Payer par carte', 'Visa ou Mastercard', true) : ''}${methods.includes('crypto') ? btn(`?method=crypto`, 'Payer en crypto', 'USDT, Bitcoin et autres', !methods.includes('card')) : ''}<p style="color:#64748B;font-size:12px;line-height:1.5;margin:12px 0 0">Le moyen choisi ne pourra plus être changé pour ce paiement.</p>`);
  try {
    const r = await start(tx, choice);
    if ('busy' in r) return msgPage('Paiement en préparation', 'Votre paiement se prépare. Patientez quelques secondes puis actualisez cette page.', 202);
    return NextResponse.redirect(r.url, 303);
  } catch (e) { error('pay.choose_failed', { transactionId: tx, method: choice, message: (e as Error).message }); warn('pay.choose_failed_notice', { transactionId: tx }); return msgPage('Paiement indisponible', 'Impossible de démarrer ce moyen de paiement. Essayez l’autre moyen ou réessayez dans quelques instants.', 502); }
}
