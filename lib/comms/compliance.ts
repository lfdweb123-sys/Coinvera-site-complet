// Dossiers réglementaires des numéros : adresse, identité et pièces sont transmises au fournisseur, puis suivies jusqu'à la décision.
// Nous ne conservons que des références (identifiants et statut), jamais les fichiers ni le contenu des pièces.
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { SITE } from '../site';
import { warn } from '../log';
import { commsConfig, twilioReady } from './config';
import { ProviderError, twilio } from './providers';

export type Field = { key: string; label: string; help: string };
export type DocOption = { type: string; name: string; fields: Field[]; usesAddress: boolean };
export type DocReq = { key: string; name: string; description: string; options: DocOption[] };
export type Regulation = { sid: string; endUserType: 'individual' | 'business'; name: string; endUser: { type: string; fields: Field[] }; documents: DocReq[] };
export const dossierRef = (id: string) => db.doc(`comms_compliance/${id}`);
/** Nom du type de numéro dans les règles du fournisseur. */
export const regType = (t: string) => (t === 'tollfree' ? 'toll-free' : t);

const humanize = (k: string) => k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const fields = (o: any): Field[] => {
  const det = new Map<string, any>((o?.detailed_fields ?? []).map((f: any) => [String(f.machine_name), f]));
  const keys: string[] = [...new Set<string>([...(o?.fields ?? []).map(String), ...det.keys()])];
  return keys.filter(k => k !== 'address_sids').map(k => ({ key: k, label: String(det.get(k)?.friendly_name || humanize(k)), help: String(det.get(k)?.description ?? '') }));
};
export function normalize(r: any): Regulation {
  const eu = r.requirements?.end_user?.[0] ?? {};
  const documents = (r.requirements?.supporting_document ?? []).flat().map((d: any) => ({
    key: String(d.requirement_name ?? d.name), name: String(d.name ?? ''), description: String(d.description ?? ''),
    options: (d.accepted_documents ?? []).map((a: any) => ({ type: String(a.type), name: String(a.name ?? a.type), fields: fields(a),
      usesAddress: (a.fields ?? []).includes('address_sids') || (a.detailed_fields ?? []).some((f: any) => f.machine_name === 'address_sids') })),
  }));
  return { sid: String(r.sid), endUserType: r.end_user_type === 'business' ? 'business' : 'individual', name: String(r.friendly_name ?? ''), endUser: { type: String(eu.type ?? r.end_user_type), fields: fields(eu) }, documents };
}
export async function regulations(country: string, numberType: string): Promise<Regulation[]> {
  const r = await twilio(await commsConfig()).regulations(country, regType(numberType));
  return (r.results ?? []).map(normalize);
}
async function ready() { const c = await commsConfig(); if (!twilioReady(c)) throw new HttpError(503, 'numbers_unavailable'); return { c, t: twilio(c) }; }
const owned = async (uid: string, id: string) => { const d = (await dossierRef(id).get()).data(); if (!d || d.merchantId !== uid) throw new HttpError(404, 'not_found'); return d; };
const refused = (e: unknown): never => { if (e instanceof ProviderError) throw new HttpError(409, 'dossier_refused'); throw e; };
export const publicDossier = (id: string, d: any) => ({ id, country: d.country, type: d.numberType, endUserType: d.endUserType, status: d.status, failures: d.failures ?? [], documents: Object.entries(d.docs ?? {}).map(([key, v]: [string, any]) => ({ key, name: v.fileName || v.type })), createdAtMs: d.createdAtMs });

export type NewDossier = { requestId: string; country: string; type: string; endUserType: 'individual' | 'business'; address: { name: string; street: string; city: string; region: string; postalCode: string; country: string }; attributes: Record<string, string> };
/** Ouvre un dossier : adresse, titulaire et dossier réglementaire chez le fournisseur. Sans règle pour ce pays, l'adresse suffit. */
export async function createDossier(uid: string, o: NewDossier, email: string) {
  const id = `${uid}_${o.requestId}`, ref = dossierRef(id);
  const prior = (await ref.get()).data(); if (prior) return publicDossier(id, prior);
  const { c, t } = await ready();
  const rule = (await regulations(o.country, o.type)).find(r => r.endUserType === o.endUserType);
  const attrs: Record<string, string> = {};
  for (const f of rule?.endUser.fields ?? []) { const v = (o.attributes[f.key] ?? '').trim(); if (!v) throw new HttpError(400, 'dossier_incomplete'); attrs[f.key] = v; }
  try {
    const address = await t.createAddress({ CustomerName: o.address.name, Street: o.address.street, City: o.address.city, Region: o.address.region, PostalCode: o.address.postalCode, IsoCountry: o.address.country, FriendlyName: id.slice(0, 64) });
    let bundleSid = '', endUserSid = '';
    if (rule) {
      endUserSid = String((await t.createEndUser({ FriendlyName: id.slice(0, 64), Type: rule.endUser.type, Attributes: JSON.stringify(attrs) })).sid);
      bundleSid = String((await t.createBundle({ FriendlyName: id.slice(0, 64), Email: c.complianceEmail || email, RegulationSid: rule.sid, StatusCallback: `${SITE}/api/webhooks/twilio/bundle` })).sid);
      await t.assignItem(bundleSid, endUserSid);
    }
    const data = { merchantId: uid, country: o.country, numberType: o.type, endUserType: o.endUserType, regulationSid: rule?.sid ?? '', addressSid: String(address.sid), endUserSid, bundleSid, docs: {}, failures: [], status: rule ? 'draft' : 'approved', createdAtMs: Date.now() };
    await ref.create(data); return publicDossier(id, data);
  } catch (e) { return refused(e); }
}
export const FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
export const FILE_MAX = 4 * 1024 * 1024;
/** Ajoute ou remplace une pièce d'un dossier en préparation. */
export async function addDocument(uid: string, id: string, key: string, type: string, values: Record<string, string>, file: File | null) {
  const d = await owned(uid, id); if (d.status !== 'draft') throw new HttpError(409, 'dossier_locked');
  if (file && (!FILE_TYPES.includes(file.type) || file.size > FILE_MAX || !file.size)) throw new HttpError(400, 'invalid_file');
  const { t } = await ready();
  const rule = (await regulations(d.country, d.numberType)).find(r => r.sid === d.regulationSid);
  const option = rule?.documents.find(x => x.key === key)?.options.find(x => x.type === type); if (!option) throw new HttpError(400, 'invalid_request');
  const attrs: Record<string, unknown> = {};
  for (const f of option.fields) { const v = (values[f.key] ?? '').trim(); if (v) attrs[f.key] = v; }
  if (option.usesAddress) attrs.address_sids = [d.addressSid];
  try {
    const base = { FriendlyName: `${id}_${key}`.slice(0, 64), Type: type, Attributes: JSON.stringify(attrs) };
    const doc = file ? await t.uploadDocument(base, file, `piece.${file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : 'jpg'}`) : await t.createDocument(base);
    const old = d.docs?.[key];
    if (old?.assignmentSid) await t.unassignItem(d.bundleSid, old.assignmentSid).catch(() => {});
    const assignment = await t.assignItem(d.bundleSid, String(doc.sid));
    await dossierRef(id).set({ docs: { [key]: { sid: String(doc.sid), assignmentSid: String(assignment.sid), type, fileName: file ? String(file.name).slice(0, 80) : option.name } }, failures: [] }, { merge: true });
  } catch (e) { return refused(e); }
  return publicDossier(id, (await dossierRef(id).get()).data());
}
/** Contrôle automatique puis envoi à la vérification. Renvoie les points à corriger s'il y en a. */
export async function submitDossier(uid: string, id: string) {
  const d = await owned(uid, id);
  if (d.status !== 'draft') return publicDossier(id, d);
  const { t } = await ready();
  try {
    const ev = await t.evaluate(d.bundleSid);
    if (ev.status !== 'compliant') {
      const failures = (ev.results ?? []).filter((r: any) => r.passed === false).map((r: any) => String([r.friendly_name, r.failure_reason].filter(Boolean).join(' : ')).slice(0, 300)).slice(0, 15);
      await dossierRef(id).set({ failures }, { merge: true });
      return publicDossier(id, { ...d, failures });
    }
    await t.updateBundle(d.bundleSid, { Status: 'pending-review' });
    await dossierRef(id).set({ status: 'pending', failures: [], submittedAtMs: Date.now() }, { merge: true });
    return publicDossier(id, { ...d, status: 'pending', failures: [] });
  } catch (e) { return refused(e); }
}
export const bundleState = (s: string) => (s === 'twilio-approved' || s === 'provisionally-approved' ? 'approved' : s === 'twilio-rejected' ? 'rejected' : 'pending');
/** Relit la décision chez le fournisseur. Renvoie le nouveau statut s'il a changé. */
export async function refreshDossier(id: string) {
  const d = (await dossierRef(id).get()).data(); if (!d || d.status !== 'pending' || !d.bundleSid) return null;
  const { t } = await ready();
  const next = bundleState(String((await t.bundle(d.bundleSid)).status));
  if (next === 'pending') return null;
  await dossierRef(id).set({ status: next, decidedAtMs: Date.now() }, { merge: true });
  return { status: next, dossier: { ...d, status: next } };
}
export async function listDossiers(uid: string) {
  const s = await db.collection('comms_compliance').where('merchantId', '==', uid).get();
  return s.docs.map(d => publicDossier(d.id, d.data())).sort((a, b) => b.createdAtMs - a.createdAtMs);
}
export async function refreshBundle(bundleSid: string) {
  if (!/^BU[0-9a-fA-F]{32}$/.test(bundleSid)) return;
  const hit = (await db.collection('comms_compliance').where('bundleSid', '==', bundleSid).limit(1).get()).docs[0]; if (!hit) return;
  const { settleDossier } = await import('./numbers');
  await settleDossier(hit.id).catch(e => warn('comms.dossier_settle_failed', { id: hit.id, message: (e as Error).message }));
}
