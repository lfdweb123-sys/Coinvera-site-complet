'use client';
import { clearAllDrafts } from '@/lib/draft';
import { CARD_ERR } from './cards/errors';
import { SCARAB_ERR } from './scarab/errors';
import { PX_ERR } from './proxnum/errors';
import { ES_ERR } from './esim/errors';
import { FIAT_ERR } from './fiat/errors';
import { CAISSE_ERR } from './caisse/errors';
import { TRANSFER_ERR } from './scarab/transfer-errors';
import { COMMS_ERR } from './comms/errors';
import { HOSTING_ERR } from './hosting/errors';
import { TV_ERR } from './tv/errors';
import { EXCHANGE_ERR } from './exchange/errors';
import { SUBS_ERR } from './subs/errors';
import { FORMATION_ERR } from './formation/errors';
import { TRANSLATE_ERR } from './calls/errors';
import React from "react";
import { useCallback, useEffect, useRef, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, onAuthStateChanged, signOut, User } from 'firebase/auth';
const app = getApps()[0] ?? initializeApp({ apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'missing-key', authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: (process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '').split(':')[1] });   // nécessaire aux notifications ; contenu dans l'appId (1:<expéditeur>:web:…)
export const auth = getAuth(app);
// Télécharge un fichier protégé (PDF…) : appel authentifié, puis enregistrement via un lien temporaire ; le nom vient de l'en-tête Content-Disposition.
export async function downloadFile(path: string) {
  const t = await auth.currentUser?.getIdToken();
  const r = await fetch(path, { headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}) } });
  if (!r.ok) { const j = await r.json().catch(() => ({})); const e: any = new Error(j.error || 'error'); e.status = r.status; if (typeof j.providerError === 'string') e.providerError = j.providerError; throw e; }
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'releve.pdf', url = URL.createObjectURL(await r.blob()), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
// Page admin « Vente pour un client » : les seuls appels d'achat partent au nom du client (le serveur revérifie tout).
let actingFor: string | null = null;
export const setActingFor = (uid: string | null) => { actingFor = uid; };
const ACT_PATHS = /^\/api\/(balance|cards|scarab|esim|numbers|smspva|proxnum)([/?]|$)/;
export async function api(path: string, init: RequestInit = {}, retried = false): Promise<any> {
  const act = actingFor && ACT_PATHS.test(path) ? actingFor : null;   // fixé au moment du clic, avant toute attente
  const t = await auth.currentUser?.getIdToken();
  const r = await fetch(path, { ...init, headers: { ...(typeof FormData !== 'undefined' && init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(act ? { 'x-act-for': act } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    // Action sensible protégée par l'empreinte (option du compte) : on la demande, puis on rejoue la requête une seule fois.
    if (j.error === 'login_method_disabled') { try { sessionStorage.setItem('cv_method_off', '1'); } catch { /* ignoré */ } }
    if (j.error === 'passkey_confirm_required' && !retried && !path.startsWith('/api/auth/passkey')) { const { confirmWithPasskey } = await import('@/lib/passkey-client'); await confirmWithPasskey(); return api(path, init, true); }
    if (j.error === 'account_locked' && typeof window !== 'undefined') { try { if (!sessionStorage.getItem('cv_locked')) { sessionStorage.setItem('cv_locked', '1'); window.location.reload(); } } catch { /* ignoré */ } }   // compte verrouillé : on recharge, le tableau de bord affiche alors la page de verrouillage
    const e: any = new Error(j.error || 'error'); e.status = r.status; throw e;
  }
  return j;
}
// Session réellement invalide (jeton refusé ou compte désactivé) : seule situation où l'on déconnecte. Une panne serveur (5xx) ne doit jamais déconnecter.
export const isAuthFailure = (e: any) => e?.status === 401 || e?.message === 'account_disabled';
export const ERR: Record<string, string> = { email_exists: 'Un compte existe déjà avec cette adresse e-mail.', account_locked: 'Votre compte est verrouillé par sécurité. Contactez le support.', access_denied: 'Accès refusé.', captcha_invalid: 'La vérification anti-robot a échoué ou a expiré. Réessayez.', captcha_unavailable: 'Vérification anti-robot momentanément indisponible. Réessayez dans un instant.', insufficient_balance: 'Solde disponible insuffisant.', amount_out_of_limits: 'Montant hors des limites autorisées.', unsupported_coin_or_network: 'Cryptomonnaie ou réseau non pris en charge.',
  license_already_issued: 'Votre licence a déjà été émise puis supprimée : contactez le support pour en obtenir une nouvelle.',
  login_method_disabled: 'Cette méthode de connexion est désactivée sur votre compte.', method_in_use: 'Vous êtes connecté avec cette méthode : reconnectez-vous avec une autre pour la désactiver.', last_method: 'Il doit rester au moins une façon de vous connecter (méthode active ou empreinte).',
  passkey_confirm_required: 'Confirmez avec l’empreinte d’un appareil enregistré, ou désactivez cette option dans Paramètres › Connexion par empreinte.', passkey_confirm_cancelled: 'Confirmation par empreinte annulée.', passkey_none: 'Aucun appareil enregistré : activez d’abord l’empreinte sur cet appareil.',
  recent_login_required: 'Pour votre sécurité, reconnectez-vous puis réessayez (connexion récente requise).', passkey_limit: 'Maximum 5 appareils : retirez-en un avant d’en ajouter un autre.', passkey_exists: 'Cet appareil est déjà enregistré.', passkey_invalid: 'La vérification de l’empreinte a échoué. Réessayez.', passkey_unknown: 'Aucune empreinte enregistrée pour cet appareil. Connectez-vous avec votre mot de passe, puis activez-la dans Paramètres.', passkey_challenge_invalid: 'La demande a expiré. Réessayez.',
  twofa_required: 'Activez la double authentification (Paramètres → Double authentification) pour retirer vos fonds ou modifier votre adresse de retrait.', mfa_setup_required: 'Activez d’abord la double authentification (menu Sécurité).', rate_limited: 'Trop de tentatives, réessayez plus tard.', numbers_unavailable: 'Les numéros sont momentanément indisponibles : réessayez plus tard. Vous n’avez pas été débité.', numbers_disabled: 'Ce service n’est pas encore activé.', rental_prolong_too_long: 'La durée demandée dépasse la limite de prolongation de ce numéro : choisissez une durée plus courte.', rental_not_prolongable: 'Cette location ne peut plus être prolongée.', ref_in_use: 'Cette demande est déjà utilisée : réessayez.', merchant_not_found: 'Aucun utilisateur ne correspond à cet e-mail, numéro de compte ou identifiant.', merchant_ambiguous: 'Plusieurs utilisateurs correspondent : précisez.', not_refundable: 'Cette commande ne peut pas être remboursée.', smspva_disabled: 'Ce service n’est pas encore activé.', no_free_phones: 'Aucun numéro libre pour ce pays en ce moment : choisissez un autre pays ou un autre opérateur. Vous n’avez pas été débité.', reuse_unavailable: 'Ce numéro ne peut plus être réutilisé. Vous n’avez pas été débité.', invalid_service: 'Service inconnu.', invalid_forwarding: 'Numéro de renvoi invalide : choisissez le pays puis saisissez le numéro tel qu’il se compose dans ce pays.', forwarding_rejected: 'Le numéro de renvoi a été refusé : vérifiez le pays et le numéro. Vous n’avez pas été débité.', rating_blocked: 'Votre note est tombée à zéro : les achats sont bloqués pendant 24 heures, puis la note revient à 96.', invalid_country: 'Pays inconnu.', order_pending: 'Commande en cours de traitement : réessayez dans un instant.', human_required: 'Vérification de sécurité requise : rechargez la page pour la passer.', ai_not_configured: 'Coinvera AI n’est pas encore disponible.', ai_unavailable: 'Coinvera AI est momentanément indisponible. Réessayez dans un instant.', ai_busy: 'Coinvera AI est très sollicité. Réessayez dans un instant.', email_not_verified: 'Vérifiez votre adresse email.', account_disabled: 'Compte désactivé.', invalid_request: 'Données invalides.', invalid_phone: 'Numéro mobile money invalide pour ce pays.', amount_too_low: 'Montant trop faible pour cet opérateur.', amount_too_high: 'Montant trop élevé pour cet opérateur.', invalid_method: 'Choisissez un opérateur disponible.', momo_disabled: 'Le retrait mobile money n’est pas disponible pour le moment.', fiat_unavailable: 'Le service mobile money est momentanément indisponible. Réessayez plus tard.', provider_busy: 'Le service est très sollicité : réessayez dans quelques minutes.', fx_unavailable: 'Le taux de change est momentanément indisponible. Réessayez dans quelques minutes.', price_changed: 'Le taux a changé : vérifiez le nouveau montant avant de confirmer.', momo_already_failed: 'Cette demande a échoué : recommencez une nouvelle demande.', too_many_keys: 'Nombre maximal de clés atteint.', unsafe_url: 'URL non autorisée (https public requis).', invalid_address: 'Adresse invalide pour ce réseau : vérifiez-la (faute de frappe ?).', address_required: 'Enregistrez d’abord une adresse de retrait.', code_invalid: 'Code incorrect.', already_activated: 'Votre compte est déjà activé.', protected_admin: 'Cet administrateur est protégé.', email_in_use: 'Cette adresse e-mail est déjà utilisée.', activation_required: 'Activez d’abord votre compte.', code_expired: 'Code expiré : demandez-en un nouveau.', too_many_attempts: 'Trop d’essais : demandez un nouveau code.', too_soon: 'Patientez avant de redemander un code.', mfa_required: 'Vérification en deux étapes requise.', network_unavailable: 'Le réseau est momentanément injoignable. Réessayez.', tx_already_used: 'Cette transaction a déjà été utilisée.', quote_unavailable: 'Cours indisponible, réessayez dans un instant.', currency_unavailable: 'Cette cryptomonnaie n’est pas disponible.', mail_failed: 'Envoi de l’e-mail impossible. Réessayez.', already_enabled: 'Déjà activé.', setup_required: 'Relancez la configuration.' };
export const msg = (e: any) => ERR[e?.message] ?? CARD_ERR[e?.message] ?? SCARAB_ERR[e?.message] ?? FIAT_ERR[e?.message] ?? CAISSE_ERR[e?.message] ?? TRANSFER_ERR[e?.message] ?? COMMS_ERR[e?.message] ?? HOSTING_ERR[e?.message] ?? TV_ERR[e?.message] ?? EXCHANGE_ERR[e?.message] ?? SUBS_ERR[e?.message] ?? FORMATION_ERR[e?.message] ?? TRANSLATE_ERR[e?.message] ?? PX_ERR[e?.message] ?? ES_ERR[e?.message] ?? ('Une erreur est survenue. Réessayez.' + (e?.message && e.message !== 'error' ? ` (code : ${e.message})` : ''));
// Chargement initial compte globalement : le tableau de bord n'affiche rien tant que toutes les donnees de la page ne sont pas arrivees.
let pending = 0; const subs = new Set<() => void>(); const bump = (d: number) => { pending += d; subs.forEach(f => f()); };
export function usePending() { const [n, setN] = useState(pending); useEffect(() => { const f = () => setN(pending); subs.add(f); f(); return () => { subs.delete(f); }; }, []); return n; }
export function useData<T = any>(path: string) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const counted = useRef(false), done = useRef(false);
  const load = useCallback(async () => {
    if (!done.current && !counted.current) { counted.current = true; bump(1); }
    setLoading(true); try { setData(await api(path)); setError(''); } catch (e) { setError(msg(e)); }
    setLoading(false); setReady(true); if (counted.current && !done.current) { done.current = true; bump(-1); }
  }, [path]);
  useEffect(() => () => { if (counted.current && !done.current) { done.current = true; bump(-1); } }, []);
  useEffect(() => { const u = onAuthStateChanged(auth, x => { if (x) load(); }); return u; }, [load]);
  return { data, error, loading, ready, reload: load };
}
export const Skel = () => <div style={{ display: 'grid', gap: 10 }}><div className="skel" /><div className="skel" style={{ width: '70%' }} /><div className="skel" style={{ width: '85%' }} /></div>;

export function useAuthUser() {
  const [st, setSt] = useState<{ ready: boolean; user: User | null }>({ ready: false, user: null });
  useEffect(() => onAuthStateChanged(auth, user => setSt({ ready: true, user })), []);
  return st;
}
export async function pub(path: string, body: unknown) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'error'); return j;
}
export const IDLE_KEY = 'cv_last_activity';
export const touchSession = () => { try { localStorage.setItem(IDLE_KEY, String(Date.now())); } catch {} };
// Déconnexion totale : le serveur révoque d'abord TOUS les jetons de l'utilisateur (le jeton actuel est refusé immédiatement, y compris s'il avait été copié ailleurs),
// puis la session locale est effacée. Même sans réseau, la session locale est toujours fermée.
export async function logout() {
  try { const { leavePush } = await import('./push-client'); await leavePush('main'); } catch {}
  try { const t = await auth.currentUser?.getIdToken(); if (t) await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` }, keepalive: true }); } catch {}
  try { await signOut(auth); } catch {}
  try { clearAllDrafts(); } catch {}
  try { localStorage.removeItem(IDLE_KEY); Object.keys(localStorage).filter(k => k.startsWith('firebase:')).forEach(k => localStorage.removeItem(k)); } catch {}
  try { indexedDB.deleteDatabase('firebaseLocalStorageDb'); } catch {}
}
