// Journal des notifications reçues des fournisseurs, lu par l'administration.
import { db } from '../firebase-admin';
import { warn } from '../log';
export async function logEvent(provider: string, kind: string, o: { ref: string; status: string; error?: string }) {
  try { await db.collection('comms_events').add({ provider, kind, ref: o.ref.slice(0, 80), status: o.status.slice(0, 40), error: (o.error ?? '').slice(0, 80), createdAtMs: Date.now() }); }
  catch (e) { warn('comms.event_log_failed', { message: (e as Error).message }); }
}
/** Nettoyage : 60 jours d'historique suffisent au suivi. */
export async function purgeEvents(now = Date.now()) {
  const s = await db.collection('comms_events').where('createdAtMs', '<', now - 60 * 86_400_000).limit(300).get();
  await Promise.all(s.docs.map(d => d.ref.delete()));
}
