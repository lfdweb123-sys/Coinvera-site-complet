'use client';
import { startAuthentication, startRegistration, browserSupportsWebAuthn, platformAuthenticatorIsAvailable } from '@simplewebauthn/browser';
import { signInWithCustomToken } from 'firebase/auth';
import { api, auth, pub } from '@/lib/client';
// Empreinte / visage / code de l'appareil : disponible sur téléphone (navigateur ou PWA installée) et ordinateurs équipés.
export async function passkeySupported() { try { return browserSupportsWebAuthn() && await platformAuthenticatorIsAvailable(); } catch { return false; } }
const cancelled = (e: any) => e?.name === 'NotAllowedError' || e?.name === 'AbortError';
export const passkeyCancelled = cancelled;
export async function addPasskey(name: string) {
  const { options, challengeId } = await api('/api/auth/passkey/register-options', { method: 'POST' });
  const response = await startRegistration({ optionsJSON: options });
  await api('/api/auth/passkey/register', { method: 'POST', body: JSON.stringify({ challengeId, name, response }) });
  try { localStorage.setItem('cv_pk', '1'); } catch { /* indicateur facultatif */ }
}
export async function loginWithPasskey() {
  const { options, challengeId } = await pub('/api/auth/passkey/login-options', {});
  const response = await startAuthentication({ optionsJSON: options });
  const { token } = await pub('/api/auth/passkey/login', { challengeId, response });
  await signInWithCustomToken(auth, token);
  try { localStorage.setItem('cv_pk', '1'); } catch { /* indicateur facultatif */ }
}

/** Confirme avec l'empreinte d'un appareil du compte (ouvre 5 minutes pour les actions sensibles) ; lève 'passkey_confirm_cancelled' si l'utilisateur annule. */
export async function confirmWithPasskey() {
  const { options, challengeId } = await api('/api/auth/passkey/confirm-options', { method: 'POST' });
  let response; try { response = await startAuthentication({ optionsJSON: options }); } catch (e: any) { if (cancelled(e)) throw new Error('passkey_confirm_cancelled'); throw e; }
  await api('/api/auth/passkey/confirm', { method: 'POST', body: JSON.stringify({ challengeId, response }) });
}
export const isStandalone = () => { try { return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; } };
