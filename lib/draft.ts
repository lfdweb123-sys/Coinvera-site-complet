// Brouillons de formulaire conservés dans le navigateur de l'utilisateur (jamais envoyés au serveur) : survivent à l'actualisation de la page et au retour sur la page.
// Garde-fous : durée de vie limitée (24 h), champs texte autorisés seulement (pas de photos), supprimés à l'envoi réussi et à la déconnexion.
const PREFIX = 'cv_draft:', TTL = 24 * 3_600_000;
const store = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
export function loadDraft(key: string, allowed: string[], now = Date.now()): { values: Record<string, string>; step: number } | null {
  const s = store(); if (!s) return null;
  try {
    const d = JSON.parse(s.getItem(PREFIX + key) ?? 'null'); if (!d || typeof d.at !== 'number' || now - d.at > TTL) { s.removeItem(PREFIX + key); return null; }
    const values: Record<string, string> = {}; for (const k of allowed) if (typeof d.v?.[k] === 'string') values[k] = d.v[k];
    return { values, step: Number.isInteger(d.step) && d.step >= 0 ? d.step : 0 };
  } catch { return null; }
}
export function saveDraft(key: string, allowed: string[], values: Record<string, unknown>, step: number, now = Date.now()) {
  const s = store(); if (!s) return;
  const v: Record<string, string> = {}; for (const k of allowed) if (typeof values[k] === 'string') v[k] = values[k] as string;
  try { s.setItem(PREFIX + key, JSON.stringify({ at: now, step, v })); } catch { /* stockage plein ou indisponible : on continue sans brouillon */ }
}
export const clearDraft = (key: string) => { try { store()?.removeItem(PREFIX + key); } catch { /* rien */ } };
export function clearAllDrafts() { const s = store(); if (!s) return; try { Object.keys(s).filter(k => k.startsWith(PREFIX)).forEach(k => s.removeItem(k)); } catch { /* rien */ } }
