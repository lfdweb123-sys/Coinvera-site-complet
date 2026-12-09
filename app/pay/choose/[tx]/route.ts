import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase-admin';
import { createCollection, methodsFor, type Method } from '@/lib/collect';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { info, error } from '@/lib/log';
// Page de choix du moyen de paiement, présentée au client : carte (prestataire historique) ou crypto (ScarabPay). Le paiement n'est créé chez le prestataire QU'APRÈS ce choix.
// Un paiement n'a qu'un seul moyen : une fois créé, rouvrir la page renvoie vers le même (aucun double encaissement possible). Le choix passe par un lien (GET) et non un formulaire : le CSP « form-action 'self' » bloquerait la redirection vers la page du prestataire.
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
// Mise en page : feuille de style avec le jeton CSP de la requête (en-tête x-nonce posé par proxy.ts) : responsive, mode sombre selon l'appareil, aucune ressource tierce hormis les polices.
const CSS = `:root{color-scheme:light dark;--bg:#F4F7FB;--card:#fff;--ink:#0B1220;--mut:#5B6B82;--line:#E3E9F2;--brand:#2255E8;--soft:#F7F9FC;--ok:#0E9F6E;--warn:#B45309}
@media (prefers-color-scheme:dark){:root{--bg:#0A1020;--card:#111A2E;--ink:#EAF0FA;--mut:#9AA9C0;--line:#22304A;--soft:#0E1627;--brand:#6C97FF;--ok:#34D399;--warn:#FBBF24}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;min-height:100dvh;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased;display:flex;justify-content:center;padding:clamp(16px,6vw,56px) 16px calc(24px + env(safe-area-inset-bottom))}
.wrap{width:100%;max-width:480px;display:grid;gap:18px;align-content:start}
.brand{display:flex;align-items:center;justify-content:center;gap:10px;font:800 20px Manrope,Inter,sans-serif;letter-spacing:-.01em}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;box-shadow:0 12px 32px rgba(10,21,53,.08);overflow:hidden}
.sum{padding:26px 24px 22px;text-align:center;border-bottom:1px solid var(--line);background:var(--soft)}
.to{color:var(--mut);font-size:14px;overflow-wrap:anywhere}.to b{color:var(--ink);font-weight:600}
.amt{font:800 clamp(34px,11vw,46px)/1.1 Manrope,Inter,sans-serif;margin:8px 0 6px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.ttl{color:var(--mut);font-size:14px;overflow-wrap:anywhere}
.body{padding:22px 20px 20px}
h1{font-size:17px;margin:0 0 14px;font-weight:700}
.m{display:flex;align-items:center;gap:14px;min-height:76px;padding:16px;margin:0 0 12px;border:1.5px solid var(--line);border-radius:14px;background:var(--card);color:inherit;text-decoration:none;transition:border-color .15s,box-shadow .15s,transform .05s;-webkit-tap-highlight-color:transparent}
.m:hover{border-color:var(--brand);box-shadow:0 0 0 4px rgba(34,85,232,.12)}.m:active{transform:scale(.99)}
.m:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
.ic{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:rgba(34,85,232,.1);color:var(--brand)}
.tx{flex:1;min-width:0}.tx b{display:block;font-size:16px;font-weight:700}.tx span{display:block;color:var(--mut);font-size:13px;margin-top:2px;line-height:1.35}
.chev{flex:none;color:var(--mut)}
.note{display:flex;gap:8px;align-items:flex-start;color:var(--mut);font-size:12.5px;line-height:1.5;margin:6px 2px 0}.note svg{flex:none;margin-top:2px}
.foot{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px 14px;color:var(--mut);font-size:12px;text-align:center}.foot span{display:inline-flex;align-items:center;gap:6px}
.st{padding:36px 24px 32px;text-align:center}.st .bub{width:60px;height:60px;border-radius:50%;display:grid;place-items:center;margin:0 auto 16px}
.st h1{font-size:21px;margin:0 0 8px}.st p{margin:0;color:var(--mut);line-height:1.6;font-size:15px}
@media (max-width:420px){.sum{padding:22px 16px 18px}.body{padding:18px 14px 16px}.m{padding:14px;gap:12px}.ic{width:42px;height:42px}.tx b{font-size:15px}}
@media (prefers-reduced-motion:reduce){.m{transition:none}.m:active{transform:none}}`;
const I = {
  card: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>',
  crypto: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 8h4a2 2 0 0 1 0 4h-4m0 0h4.5a2 2 0 0 1 0 4H9.5M9.5 8v8M11 6.5V8m0 8v1.5m2.5-11V8m0 8v1.5"/></svg>',
  chev: '<svg class="chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  lock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  info: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  ok: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  warn: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V13M12 16.5h.01"/></svg>' };
const LOGO = '<svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="#2255E8"/><path d="M25.5 13.2A9 9 0 1 0 25.5 26.8" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><circle cx="27" cy="20" r="3.6" fill="#7FB0FF"/></svg>';
const page = (inner: string, nonce: string | null, s = 200) => new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><title>Paiement sécurisé | Coinvera</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@700;800&display=swap"><style${nonce ? ` nonce="${esc(nonce)}"` : ''}>${CSS}</style></head><body><main class="wrap"><div class="brand">${LOGO}<span>Coinvera</span></div>${inner}<div class="foot"><span>${I.lock}Paiement sécurisé</span><span>Opéré par Coinvera LLC</span></div></main></body></html>`, { status: s, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
const msgPage = (t: string, m: string, nonce: string | null, s = 404, good = false) => page(`<div class="card st" role="status"><div class="bub" style="background:${good ? 'rgba(14,159,110,.12)' : 'rgba(180,83,9,.12)'};color:var(--${good ? 'ok' : 'warn'})">${good ? I.ok : I.warn}</div><h1>${esc(t)}</h1><p>${esc(m)}</p></div>`, nonce, s);
const MAX_AGE_MS = 50 * 60_000;   // le filet planifié expire à 60 min les paiements sans moyen choisi
const opt = (href: string, icon: string, title: string, sub: string) => `<a class="m" href="${esc(href)}" rel="nofollow"><span class="ic">${icon}</span><span class="tx"><b>${esc(title)}</b><span>${esc(sub)}</span></span>${I.chev}</a>`;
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
  const { tx } = await params; const u = new URL(req.url); const nonce = req.headers.get('x-nonce');
  if (!/^[A-Za-z0-9]{10,40}$/.test(tx)) return msgPage('Paiement introuvable', 'Ce lien de paiement n’est pas valide.', nonce);
  try { await rateLimit('paychoose_' + ipOf(req), 30, 60); } catch { return msgPage('Trop de tentatives', 'Veuillez réessayer dans quelques instants.', nonce, 429); }
  const d = (await db.doc(`transactions/${tx}`).get()).data();
  if (!d || d.purpose) return msgPage('Paiement introuvable', 'Ce lien de paiement n’existe pas.', nonce);
  if (d.status === 'confirmed') return msgPage('Paiement déjà réglé', 'Ce paiement a déjà été confirmé. Vous pouvez fermer cette page.', nonce, 200, true);
  if (d.status !== 'pending') return msgPage('Paiement expiré', 'Ce paiement n’est plus disponible. Revenez sur le site marchand pour en créer un nouveau.', nonce, 410);
  if (d.checkoutUrl) return NextResponse.redirect(String(d.checkoutUrl), 303);
  const createdMs = d.createdAt?.toMillis?.() ?? 0; if (createdMs && Date.now() - createdMs > MAX_AGE_MS) return msgPage('Paiement expiré', 'Ce paiement n’est plus disponible. Revenez sur le site marchand pour en créer un nouveau.', nonce, 410);
  const amount = Number(d.amount) / 1e6, methods = methodsFor(d.mode, amount); const want = u.searchParams.get('method');
  if (!methods.length) { error('pay.no_method', { transactionId: tx }); return msgPage('Paiement momentanément indisponible', 'Aucun moyen de paiement n’est disponible pour le moment. Réessayez dans quelques instants.', nonce, 503); }
  const choice = (want === 'card' || want === 'crypto') && methods.includes(want) ? want : methods.length === 1 ? methods[0] : null;
  if (!choice) {
    const m = (await db.doc(`merchants/${d.merchantId}`).get().catch(() => null))?.data(); const who = String(m?.company || m?.fullName || '').trim().slice(0, 80);
    return page(`<div class="card"><div class="sum">${who ? `<div class="to">Paiement à <b>${esc(who)}</b></div>` : '<div class="to">Montant à payer</div>'}<div class="amt">${esc(usd(amount))}</div><div class="ttl">${esc(d.title)}</div></div>
<div class="body"><h1>Choisissez votre moyen de paiement</h1>${methods.includes('card') ? opt('?method=card', I.card, 'Carte bancaire', 'Visa ou Mastercard') : ''}${methods.includes('crypto') ? opt('?method=crypto', I.crypto, 'Crypto-monnaie', 'USDT, Bitcoin et autres cryptos') : ''}
<div class="note">${I.info}<span>Une fois le moyen choisi, il ne peut plus être changé pour ce paiement.</span></div></div></div>`, nonce);
  }
  try {
    const r = await start(tx, choice);
    if ('busy' in r) return msgPage('Paiement en préparation', 'Votre paiement se prépare. Patientez quelques secondes puis actualisez cette page.', nonce, 202);
    return NextResponse.redirect(r.url, 303);
  } catch (e) { error('pay.choose_failed', { transactionId: tx, method: choice, message: (e as Error).message }); return msgPage('Paiement indisponible', 'Impossible de démarrer ce moyen de paiement. Essayez l’autre moyen ou réessayez dans quelques instants.', nonce, 502); }
}
