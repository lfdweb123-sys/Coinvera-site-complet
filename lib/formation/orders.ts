// Dossiers de création : brouillon chiffré, pièces, paiement depuis le portefeuille (fonds réservés, débités seulement à la transmission au prestataire), suivi et messages.
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { enc, dec } from '../apikey';
import { holds } from '../comms/money';
import { postEntry, readBal, writeBal, Line } from '../ledger';
import { notify } from '../audit';
import { alertAdmins } from '../admin-alert';
import { formationConfig, priceUnits } from './config';
import { docSlots, Dossier, FORM_VERSION, formId, Form } from './forms';
import { validate } from './validate';
import { CLIENT_EDIT, EDITABLE, NEXT, STATUS } from './status';
import { deleteFile, FileMeta, FILES_PER_ORDER, storeFile } from './files';

export const wallet = holds('formation', 'cf');
export const orderRef = (id: string) => db.doc(`formation_orders/${id}`);
const payRef = (id: string) => db.doc(`formation_payments/${id}`);
const MAX_OPEN = 5;
export const readData = (o: any): Dossier => (o.dataEnc ? JSON.parse(dec(o.dataEnc)) : { company: {}, people: [] });
const step = (status: string, by: string, note = '') => ({ at: Date.now(), status, by, ...(note ? { note } : {}) });

/** Lecture d'un dossier. `uid` null = administration. Un dossier d'un autre client est « introuvable ». */
export async function load(uid: string | null, id: string) {
  if (!/^[\w-]{1,200}$/.test(id)) throw new HttpError(404, 'not_found');
  const o = (await orderRef(id).get()).data();
  if (!o || (uid !== null && o.merchantId !== uid)) throw new HttpError(404, 'not_found');
  return { id, ...o } as any;
}
export function view(o: any, admin = false) {
  const form = formId(o.formId)!;
  const data = readData(o);
  return { id: o.id, formId: o.formId, country: form.countryName, title: form.title, status: o.status, createdAtMs: o.createdAtMs, updatedAtMs: o.updatedAtMs, formVersion: o.formVersion,
    paidUnits: o.paidUnits ?? 0, totalEur: o.totalEur ?? null, refundedUnits: o.refundedUnits ?? 0, data, files: (o.files ?? []) as FileMeta[], history: o.history ?? [], messages: o.messages ?? [],
    name: data.company.name1 || '', ...(admin ? { merchantId: o.merchantId, providerId: o.providerId ?? '', providerRef: o.providerRef ?? '', costUnits: o.costUnits ?? 0, money: o.money ?? '' } : {}) };
}
export async function listMine(uid: string) {
  return (await db.collection('formation_orders').where('merchantId', '==', uid).get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => b.createdAtMs - a.createdAtMs);
}
export async function create(uid: string, formKey: string, requestId: string) {
  const form = formId(formKey); if (!form) throw new HttpError(400, 'invalid_request');
  const c = await formationConfig(); if (!c.on) throw new HttpError(403, 'formation_disabled');
  if (!(await priceUnits(c, form.id))) throw new HttpError(409, 'formation_offer_unavailable');
  const id = `${uid}_${requestId}`;
  if ((await orderRef(id).get()).exists) return { id };
  if ((await listMine(uid)).filter(o => EDITABLE.includes(o.status)).length >= MAX_OPEN) throw new HttpError(409, 'formation_limit');
  const now = Date.now();
  await orderRef(id).set({ merchantId: uid, formId: form.id, formVersion: FORM_VERSION, status: 'draft', rev: 0, dataEnc: '', files: [], history: [step('draft', 'client')], messages: [], createdAtMs: now, updatedAtMs: now });
  return { id };
}
/** Applique une modification dans une transaction, uniquement si le statut le permet toujours. */
async function change(id: string, allowed: string[], fn: (o: any) => Record<string, unknown>, code = 'formation_locked') {
  return db.runTransaction(async tx => {
    const o = (await tx.get(orderRef(id))).data(); if (!o) throw new HttpError(404, 'not_found');
    if (!allowed.includes(o.status)) throw new HttpError(409, code);
    const patch = { ...fn(o), updatedAtMs: Date.now() };
    tx.update(orderRef(id), patch);
    return { ...o, ...patch, id } as any;
  });
}
/** Statut d'un brouillon recalculé après chaque enregistrement. Un dossier payé garde son statut. */
const draftStatus = (o: any, form: Form, data: Dossier, files: FileMeta[]) => {
  if (!EDITABLE.includes(o.status)) return { status: o.status };
  const status = validate(form, data, files).status;
  return { status, ...(status !== o.status ? { history: [...(o.history ?? []), step(status, 'client')].slice(-200) } : {}) };
};
export async function save(uid: string, id: string, data: Dossier) {
  const cur = await load(uid, id);
  if (new Set(data.people.map(p => p.id)).size !== data.people.length) throw new HttpError(400, 'invalid_request');
  const o = await change(cur.id, CLIENT_EDIT, x => ({ dataEnc: enc(JSON.stringify(data)), rev: (x.rev ?? 0) + 1, ...draftStatus(x, formId(x.formId)!, data, x.files ?? []) }));
  return view(o);
}
export async function upload(uid: string | null, id: string, slot: string, name: string, bytes: Buffer) {
  const cur = await load(uid, id), admin = uid === null, form = formId(cur.formId)!;
  if (admin) { if (slot !== 'final' || EDITABLE.includes(cur.status) || ['cancelled', 'rejected', 'refunded'].includes(cur.status)) throw new HttpError(409, 'formation_locked'); }
  else { if (!CLIENT_EDIT.includes(cur.status)) throw new HttpError(409, 'formation_locked'); if (!docSlots(form, readData(cur)).some(s => s.key === slot)) throw new HttpError(400, 'invalid_request'); }
  if ((cur.files ?? []).length >= FILES_PER_ORDER) throw new HttpError(409, 'formation_file_limit');
  const meta = await storeFile(cur.id, slot, name, bytes, admin ? 'admin' : 'client');
  const allowed = admin ? Object.keys(STATUS).filter(s => !EDITABLE.includes(s) && !['cancelled', 'rejected', 'refunded'].includes(s)) : CLIENT_EDIT;
  let replaced: FileMeta[] = [];
  const o = await change(cur.id, allowed, x => {
    replaced = admin ? [] : (x.files ?? []).filter((m: FileMeta) => m.key === slot && m.by === 'client');
    const files = [...(x.files ?? []).filter((m: FileMeta) => !replaced.some(r => r.id === m.id)), meta];
    return { files, rev: (x.rev ?? 0) + 1, ...draftStatus(x, formId(x.formId)!, readData(x), files) };
  }).catch(async e => { await deleteFile(cur.id, meta); throw e; });
  for (const r of replaced) await deleteFile(cur.id, r).catch(() => {});
  if (admin) await notify(o.merchantId, 'Nouveau document dans votre dossier', 'Un document a été déposé dans votre dossier de création d’entreprise.', `/dashboard/services/company-formation/${o.id}`);
  return view(o, admin);
}
export async function removeFile(uid: string, id: string, fileId: string) {
  const cur = await load(uid, id); let gone: FileMeta | undefined;
  const o = await change(cur.id, CLIENT_EDIT, x => {
    gone = (x.files ?? []).find((m: FileMeta) => m.id === fileId && m.by === 'client');
    if (!gone) throw new HttpError(404, 'not_found');
    const files = x.files.filter((m: FileMeta) => m.id !== fileId);
    return { files, rev: (x.rev ?? 0) + 1, ...draftStatus(x, formId(x.formId)!, readData(x), files) };
  });
  await deleteFile(cur.id, gone!).catch(() => {});
  return view(o);
}
export async function quote(uid: string, id: string) {
  const o = await load(uid, id), p = await priceUnits(await formationConfig(), o.formId);
  if (!p) throw new HttpError(409, 'formation_offer_unavailable');
  return { totalEur: p.totalEur, officialEur: p.officialEur, serviceEur: p.serviceEur, priceUnits: p.units, delay: p.delay };
}
export async function pay(uid: string, id: string, b: { maxUnits: number; termsAccepted: boolean }) {
  const cur = await load(uid, id);
  if (cur.paidUnits) return view(cur);   // double clic : déjà payé
  if (!b.termsAccepted) throw new HttpError(400, 'formation_terms_required');
  if (!EDITABLE.includes(cur.status)) throw new HttpError(409, 'formation_locked');
  if (validate(formId(cur.formId)!, readData(cur), cur.files ?? []).status !== 'ready_for_payment') throw new HttpError(409, 'formation_incomplete');
  const p = await priceUnits(await formationConfig(), cur.formId);
  if (!p) throw new HttpError(409, 'formation_offer_unavailable');
  if (p.units > b.maxUnits) throw new HttpError(409, 'price_changed');
  const paymentId = `${cur.id}_r${cur.rev ?? 0}`;
  await wallet.reserve(uid, paymentId, p.units, payRef(paymentId), { orderId: cur.id, costUnits: p.costUnits });
  const pm = (await payRef(paymentId).get()).data();
  if (pm?.money !== 'reserved') throw new HttpError(409, 'formation_locked');
  const rev = cur.rev ?? 0;
  let o: any;
  try {
    o = await change(cur.id, EDITABLE, x => {
      if ((x.rev ?? 0) !== rev) throw new HttpError(409, 'formation_incomplete');   // modifié pendant le paiement : on rend les fonds
      return { status: 'paid', paymentId, paidUnits: pm.chargeUnits, costUnits: pm.costUnits, totalEur: p.totalEur, money: 'reserved', termsAcceptedAtMs: Date.now(), paidAtMs: Date.now(), history: [...(x.history ?? []), step('paid', 'client')] };
    });
  } catch (e) {
    const now = (await orderRef(cur.id).get()).data();
    if (now?.paymentId !== paymentId) await wallet.finish(paymentId, payRef(paymentId), false);
    else return view({ id: cur.id, ...now });
    throw e;
  }
  const form = formId(o.formId)!;
  await alertAdmins('Nouveau dossier de création d’entreprise payé', [`${form.countryName}, ${form.title}. Montant : ${p.totalEur} €.`, 'Vérifiez le dossier dans l’administration avant de le transmettre.']);
  await notify(uid, 'Dossier payé', `Votre dossier ${form.countryName} (${form.title}) est enregistré. Il va être vérifié.`, `/dashboard/services/company-formation/${o.id}`);
  return view(o);
}
export async function cancel(uid: string, id: string) {
  const cur = await load(uid, id);
  const o = await change(cur.id, [...EDITABLE, 'paid'], x => ({ status: 'cancelled', history: [...(x.history ?? []), step('cancelled', 'client')] }), 'formation_not_cancellable');
  if (o.paymentId && (await wallet.finish(o.paymentId, payRef(o.paymentId), false))) await orderRef(o.id).set({ money: 'released' }, { merge: true });
  return view(o);
}
export async function resubmit(uid: string, id: string) {
  const cur = await load(uid, id);
  if (validate(formId(cur.formId)!, readData(cur), cur.files ?? []).status !== 'ready_for_payment') throw new HttpError(409, 'formation_incomplete');
  const o = await change(cur.id, ['additional_info'], x => ({ status: 'under_review', history: [...(x.history ?? []), step('under_review', 'client')] }));
  await alertAdmins('Dossier complété par le client', [`Dossier ${o.id}.`]);
  return view(o);
}
export async function message(uid: string | null, id: string, text: string, adminUid = '') {
  const cur = await load(uid, id), from = uid === null ? 'admin' : 'client';
  const o = await change(cur.id, Object.keys(STATUS), x => ({ messages: [...(x.messages ?? []), { at: Date.now(), from, text, ...(adminUid ? { by: adminUid } : {}) }].slice(-200) }));
  if (from === 'admin') await notify(o.merchantId, 'Message sur votre dossier', 'Coinvera vous a répondu dans votre dossier de création d’entreprise.', `/dashboard/services/company-formation/${o.id}`);
  else await alertAdmins('Message d’un client (création d’entreprise)', [`Dossier ${o.id}.`]);
  return view(o, from === 'admin');
}
// ---- Administration ----
export async function setStatus(id: string, to: string, b: { note?: string; providerId?: string; providerRef?: string; refundUnits?: number }) {
  const cur = await load(null, id);
  if (!(NEXT[cur.status] ?? []).includes(to)) throw new HttpError(409, 'formation_transition');
  const providerId = b.providerId || cur.providerId || '';
  if (to === 'submitted' && !providerId) throw new HttpError(400, 'formation_provider_required');
  if (to === 'documents_delivered' && !(cur.files ?? []).some((m: FileMeta) => m.key === 'final')) throw new HttpError(409, 'formation_documents_missing');
  if (to === 'submitted') await wallet.finish(cur.paymentId, payRef(cur.paymentId), true);   // le débit devient définitif avant d'engager le prestataire
  const o = await change(cur.id, [cur.status], x => ({ status: to, ...(providerId ? { providerId } : {}), ...(b.providerRef !== undefined ? { providerRef: b.providerRef } : {}), ...(to === 'submitted' ? { money: 'charged' } : {}), history: [...(x.history ?? []), step(to, 'admin', b.note)] }), 'formation_transition');
  if (to === 'rejected') await refund(o.id, b.refundUnits, 'rejected');
  const form = formId(o.formId)!;
  await notify(o.merchantId, `Dossier ${STATUS[to][1].toLowerCase()}`, `${form.countryName}, ${form.title}.${b.note ? ' ' + b.note : ''}`, `/dashboard/services/company-formation/${o.id}`);
  return view(await load(null, o.id), true);
}
/** Remboursement : fonds encore réservés = retour intégral ; déjà débités = montant choisi (la marge est rendue d'abord, puis le coût). Une seule fois. */
export async function refund(id: string, units?: number, finalStatus = 'refunded') {
  const o = await load(null, id);
  if (!o.paymentId) throw new HttpError(409, 'formation_refund_invalid');
  const ref = payRef(o.paymentId), pm = (await ref.get()).data();
  if (!pm) throw new HttpError(409, 'formation_refund_invalid');
  if (pm.money === 'reserved') {
    await wallet.finish(o.paymentId, ref, false);
    await orderRef(o.id).set({ money: 'released', refundedUnits: pm.chargeUnits, status: finalStatus, updatedAtMs: Date.now() }, { merge: true });
    return;
  }
  if (pm.money !== 'charged') return;   // déjà remboursé
  const amount = units ?? 0;
  if (!Number.isInteger(amount) || amount < 0 || amount > pm.chargeUnits) throw new HttpError(400, 'formation_refund_invalid');
  if (amount === 0) { if (finalStatus === 'refunded') throw new HttpError(400, 'formation_refund_invalid'); return; }
  await db.runTransaction(async tx => {
    const p = (await tx.get(ref)).data(); if (p?.money !== 'charged') return;
    const uid = p.merchantId as string, margin = p.chargeUnits - Math.min(p.chargeUnits, p.costUnits), fromMargin = Math.min(amount, margin), bal = await readBal(tx, uid);
    const lines: Line[] = [{ account: `merchant:${uid}:available`, dir: 'credit', amount }];
    if (fromMargin) lines.push({ account: 'platform:revenue', dir: 'debit', amount: fromMargin });
    if (amount > fromMargin) lines.push({ account: 'central:funds', dir: 'debit', amount: amount - fromMargin });
    postEntry(tx, `cf_refund_${o.paymentId}`, uid, 'formation_refund', lines, { orderId: o.paymentId });
    writeBal(tx, uid, { ...bal, available: bal.available + amount, formation_spent: Math.max(0, (bal.formation_spent ?? 0) - amount) });
    tx.update(ref, { money: 'refunded', refundedUnits: amount });
  });
  await orderRef(o.id).set({ money: 'refunded', refundedUnits: amount, status: finalStatus, updatedAtMs: Date.now() }, { merge: true });
}
/** Tâche périodique : répare un paiement resté en suspens (coupure entre la réservation et l'enregistrement du dossier). */
export async function sweepFormation() {
  const rows = (await db.collection('formation_payments').where('money', '==', 'reserved').get()).docs;
  let released = 0;
  for (const d of rows) {
    const p = d.data(); if (Date.now() - p.createdAtMs < 5 * 60_000) continue;
    const o = (await orderRef(p.orderId).get()).data();
    if (!o || o.paymentId !== d.id || ['cancelled', 'rejected', 'refunded'].includes(o.status)) { if (await wallet.finish(d.id, payRef(d.id), false)) released++; }
  }
  return { released };
}
