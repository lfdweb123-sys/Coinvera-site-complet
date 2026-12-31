// Contrôle de complétude et de cohérence d'un dossier. Utilisé par le navigateur (aide) et par le serveur (autorité : sans dossier complet, pas de paiement).
import { docSlots, Dossier, Field, Form, shown } from './forms';
export type Issue = { where: string; message: string };
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
export const cleanPhone = (v: string) => v.replace(/[\s().-]/g, '');
function fieldIssue(x: Field, raw: string | undefined): string | null {
  const v = (raw ?? '').trim();
  if (x.type === 'check') return x.required && v !== 'yes' ? 'à confirmer' : null;
  if (!v) return x.required ? 'obligatoire' : null;
  if (x.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'adresse e-mail invalide';
  if (x.type === 'phone' && !/^\+[1-9]\d{6,14}$/.test(cleanPhone(v))) return 'numéro invalide (commencez par l’indicatif, ex. +229)';
  if (x.type === 'date' && !isDate(v)) return 'date invalide';
  if (x.type === 'number' && !(Number.isFinite(Number(v)) && Number(v) >= 0)) return 'nombre invalide';
  if (x.type === 'country' && !/^[A-Z]{2}$/.test(v)) return 'pays à choisir';
  if (x.type === 'select' && !x.options!.some(o => o[0] === v)) return 'choix à faire';
  return null;
}
const age = (dob: string, now: number) => { const d = new Date(dob), n = new Date(now); let a = n.getUTCFullYear() - d.getUTCFullYear(); if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--; return a; };
export function validate(form: Form, d: Dossier, files: { key: string }[], now = Date.now()) {
  const info: Issue[] = [], docs: Issue[] = [], c = d.company, today = new Date(now).toISOString().slice(0, 10);
  for (const x of form.company) if (shown(x, c)) { const e = fieldIssue(x, c[x.key]); if (e) info.push({ where: x.label, message: e }); }
  d.people.forEach((pp, i) => {
    const who = `Personne ${i + 1}`, fields = pp.kind === 'company' ? form.corporate : form.person;
    for (const x of fields) if (shown(x, pp.data)) { const e = fieldIssue(x, pp.data[x.key]); if (e) info.push({ where: `${who} : ${x.label}`, message: e }); }
    if (!pp.director && !pp.shareholder) info.push({ where: who, message: 'choisissez au moins un rôle' });
    if (pp.kind === 'company' && pp.director) info.push({ where: who, message: `une société ne peut pas être ${form.directorLabel.toLowerCase()} dans ce dossier` });
    if (pp.shareholder && !(Number(pp.percent) > 0 && Number(pp.percent) <= 100)) info.push({ where: who, message: 'indiquez le pourcentage de parts' });
    if (pp.kind === 'individual') {
      if (isDate(pp.data.dob ?? '') && age(pp.data.dob, now) < 18) info.push({ where: who, message: 'la personne doit avoir au moins 18 ans' });
      if (isDate(pp.data.idExpiry ?? '') && pp.data.idExpiry <= today) info.push({ where: who, message: 'la pièce d’identité est expirée' });
      if (isDate(pp.data.idIssued ?? '') && pp.data.idIssued > today) info.push({ where: who, message: 'la date d’émission est dans le futur' });
    }
  });
  const holders = d.people.filter(x => x.shareholder), directors = d.people.filter(x => x.director && x.kind === 'individual');
  if (!holders.length) info.push({ where: form.shareholderLabel, message: 'ajoutez au moins une personne' });
  else if (Math.abs(holders.reduce((a, x) => a + (Number(x.percent) || 0), 0) - 100) > 0.01) info.push({ where: 'Répartition des parts', message: 'le total doit faire 100 %' });
  const needDirector = !(form.id === 'us_llc' && c.management === 'members');
  if (needDirector && !directors.length) info.push({ where: form.directorLabel, message: 'ajoutez au moins une personne physique' });
  const pct = (x: { percent: string }) => Number(x.percent) / 100;
  if (form.country === 'DE') {
    const cap = Number(c.capital), paid = Number(c.paidIn);
    if (c.capital && !Number.isInteger(cap)) info.push({ where: 'Capital social', message: 'nombre entier d’euros' });
    if (form.type === 'gmbh' && c.capital && cap < 25000) info.push({ where: 'Capital social', message: 'au moins 25 000 € pour une GmbH' });
    if (form.type === 'ug' && c.capital && (cap < 1 || cap >= 25000)) info.push({ where: 'Capital social', message: 'de 1 à 24 999 € pour une UG' });
    if (c.paidIn && c.capital) {
      if (paid > cap) info.push({ where: 'Montant versé', message: 'il dépasse le capital' });
      if (form.type === 'ug' && paid !== cap) info.push({ where: 'Montant versé', message: 'le capital d’une UG est versé en entier' });
      if (form.type === 'gmbh' && paid < Math.max(12500, cap / 4)) info.push({ where: 'Montant versé', message: 'au moins 12 500 € et le quart du capital' });
    }
    if (c.capital && holders.some(x => Math.abs(cap * pct(x) - Math.round(cap * pct(x))) > 1e-6)) info.push({ where: 'Répartition des parts', message: 'chaque part doit faire un nombre entier d’euros' });
    if (c.template === 'yes' && (d.people.filter(x => x.shareholder).length > 3 || directors.length > 1)) info.push({ where: 'Statuts simplifiés', message: 'réservés à 3 associés et 1 gérant au maximum' });
  }
  if (form.country === 'GB' && c.shareCount) {
    const n = Number(c.shareCount);
    if (!Number.isInteger(n) || n < 1) info.push({ where: 'Nombre d’actions', message: 'nombre entier à partir de 1' });
    else if (holders.some(x => Math.abs(n * pct(x) - Math.round(n * pct(x))) > 1e-6)) info.push({ where: 'Répartition des parts', message: 'chaque actionnaire doit recevoir un nombre entier d’actions' });
    if (c.shareValue && !(Number(c.shareValue) > 0)) info.push({ where: 'Valeur d’une action', message: 'supérieure à zéro' });
  }
  if (form.country === 'GB' && c.sic && !/^\d{5}$/.test(c.sic.trim())) info.push({ where: 'Code SIC', message: '5 chiffres' });
  if (form.country === 'EE' && c.capital && !(Number(c.capital) >= 0.01)) info.push({ where: 'Capital social', message: 'au moins 0,01 €' });
  if (form.id === 'ae_freezone' && c.legalForm === 'fze' && holders.length > 1) info.push({ where: 'Forme souhaitée', message: 'une Free Zone Establishment a un seul actionnaire' });
  const have = new Set(files.map(x => x.key));
  for (const s of docSlots(form, d)) if (s.required && !have.has(s.key)) docs.push({ where: s.label, message: 'document à ajouter' });
  return { info, docs, status: info.length ? 'information_required' : docs.length ? 'documents_required' : 'ready_for_payment' as const };
}
