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
}
