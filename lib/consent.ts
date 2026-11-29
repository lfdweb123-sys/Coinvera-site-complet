// Consentement aux cookies de mesure d'audience (Google Tag Manager). Sans accord explicite, rien n'est autorisé : le mode de consentement de Google (Consent Mode v2) reste sur « refusé ».
// Essentiels (toujours actifs, sans consentement) : session, sécurité, thème, langue, choix de cookies.
export const CONSENT_KEY = 'cv_consent', SNOOZE_KEY = 'cv_consent_snooze', CONSENT_TTL = 180 * 86_400_000;
export type Consent = { v: 1; a: boolean; at: number };
// Choix valable 6 mois, puis la question est reposée.
export function readConsent(raw: string | null, now = Date.now()): Consent | null {
  try { const c = JSON.parse(raw ?? 'null'); return c && c.v === 1 && typeof c.a === 'boolean' && typeof c.at === 'number' && now - c.at < CONSENT_TTL && c.at <= now + 60_000 ? c : null; } catch { return null; }
}
export const consentValue = (a: boolean, now = Date.now()) => JSON.stringify({ v: 1, a, at: now } satisfies Consent);
// Exécuté dans <head> AVANT Google Tag Manager : tout est refusé par défaut ; un accord déjà donné est rétabli avant le chargement des balises.
export const CONSENT_SCRIPT = `(function(){try{window.dataLayer=window.dataLayer||[];function g(){dataLayer.push(arguments)}window.gtag=g;var a=false;try{var c=JSON.parse(localStorage.getItem('${CONSENT_KEY}')||'null');a=!!(c&&c.v===1&&c.a===true&&Date.now()-c.at<${CONSENT_TTL}&&c.at<=Date.now()+60000)}catch(e){}var s=a?'granted':'denied';g('consent','default',{ad_storage:s,analytics_storage:s,ad_user_data:s,ad_personalization:s,functionality_storage:'granted',security_storage:'granted',wait_for_update:500})}catch(e){}})();`;
