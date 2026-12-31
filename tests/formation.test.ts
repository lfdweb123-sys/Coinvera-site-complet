import { beforeEach, describe, expect, it, vi } from 'vitest';
// Création d'entreprise : prix plancher, complétude, chiffrement des pièces, débit unique, remboursements, accès réservé au client. Aucun appel réel.
const { store, bal, ledger } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>, ledger: [] as any[] }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; }, delete: async () => { delete store[p]; } });
  const query = (name: string, f: [string, any][]): any => ({ where: (k: string, _o: string, v: any) => query(name, [...f, [k, v]]),
    get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(name + '/') && f.every(([k, v]) => store[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => ({ ...store[p] }) })) }) });
  return { db: { doc, collection: (n: string) => query(n, []), runTransaction: async (f: any) => f({ get: (r: any) => r.get(), create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: (_t: any, id: string, _m: string, type: string, lines: any[]) => { ledger.push({ id, type, lines }); } }));
vi.mock('@/lib/apikey', () => ({ enc: (s: string) => 'enc:' + Buffer.from(s).toString('base64'), dec: (s: string) => Buffer.from(s.slice(4), 'base64').toString() }));
vi.mock('@/lib/audit', () => ({ notify: async () => {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/tv/fx', () => ({ perUsd: async () => 0.8 }));

import { priceEur } from '@/lib/formation/config';
import { docSlots, formId, FORMS } from '@/lib/formation/forms';
import { validate } from '@/lib/formation/validate';
import { readFile } from '@/lib/formation/files';
import { cancel, create, load, pay, refund, save, setStatus, upload, view } from '@/lib/formation/orders';

process.env.API_SECRET_ENC_KEY = 'a'.repeat(64);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(900_000, 7)]);
const person = { id: 'pers0001', kind: 'individual' as const, director: true, shareholder: true, percent: '100', data: { firstName: 'Ada', lastName: 'K', dob: '1990-01-01', nationality: 'BJ', residence: 'BJ', street: 'Rue 1', city: 'Porto-Novo', addressCountry: 'BJ', email: 'a@b.co', phone: '+22990000000', idType: 'passport', idNumber: 'X1', idCountry: 'BJ', idIssued: '2024-01-01', idExpiry: '2034-01-01', serviceAddress: 'Rue 1, Porto-Novo' } };
const company = { name1: 'Ada Ltd', activity: 'Logiciel', description: 'Sites web', sector: 'Informatique', sic: '62012', jurisdiction: 'england_wales', needAddress: 'yes', registeredEmail: 'a@b.co', shareCount: '100', shareValue: '1', contactEmail: 'a@b.co', contactPhone: '+22990000000', localTrade: 'no', international: 'yes', employees: 'no', accounting: 'no', taxHelp: 'no' };
const dossier = () => ({ company: { ...company }, people: [{ ...person, data: { ...person.data } }] });
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]; for (const k of Object.keys(bal)) delete bal[k]; ledger.length = 0; bal.available = 2_000_000_000;
  store['formation_settings/config'] = { on: true, offers: { gb_ltd: { active: true, officialEur: 120, providerEur: 200, coinveraEur: 100, delay: '' } } };
});
const ID = 'u1_req-00000001';
async function ready() {
  await create('u1', 'gb_ltd', 'req-00000001'); await save('u1', ID, dossier());
  for (const s of docSlots(formId('gb_ltd')!, dossier()).filter(s => s.required)) await upload('u1', ID, s.key, 'piece.pdf', PDF);
}
const PRICE = 750_000_000;   // 600 € au taux 0,8

describe('prix', () => {
  it('ne descend jamais sous 600 € et garde au moins 1 %', () => {
    const c = (providerEur: number, coinveraEur = 0) => ({ on: true, offers: { gb_ltd: { active: true, officialEur: 100, providerEur, coinveraEur, delay: '' } } });
    expect(priceEur(c(50), 'gb_ltd')!.totalEur).toBe(600);
    const big = priceEur(c(900), 'gb_ltd')!; expect(big.totalEur).toBeGreaterThanOrEqual(Math.ceil(1000 / 0.99));
    expect(priceEur(c(0), 'gb_ltd')).toBeNull();
  });
});
describe('formulaires', () => {
  it('a un identifiant de formulaire unique et des clés sans doublon', () => {
    expect(new Set(FORMS.map(f => f.id)).size).toBe(FORMS.length);
    for (const f of FORMS) for (const list of [f.company, f.person, f.corporate]) expect(new Set(list.map(x => x.key)).size).toBe(list.length);
  });
  it('refuse les parts incohérentes, les pièces expirées et les mineurs', () => {
    const d = dossier(); d.people[0].percent = '60'; d.people[0].data.idExpiry = '2020-01-01'; d.people[0].data.dob = '2015-01-01';
    const m = validate(formId('gb_ltd')!, d, []).info.map(i => i.message).join('|');
    expect(m).toContain('100 %'); expect(m).toContain('expirée'); expect(m).toContain('18 ans');
  });
  it('applique le capital minimum allemand', () => {
    const d = { company: { capital: '1000', paidIn: '500' }, people: dossier().people };
    expect(validate(formId('de_gmbh')!, d, []).info.map(i => i.message).join('|')).toContain('25 000');
    expect(validate(formId('de_ug')!, d, []).info.map(i => i.message).join('|')).toContain('versé en entier');
  });
});
describe('dossier', () => {
  it('chiffre les pièces, refuse un faux PDF et cache le dossier aux autres', async () => {
    await ready(); const o = await load('u1', ID);
    expect(o.status).toBe('ready_for_payment'); expect(o.dataEnc).not.toContain('Ada');
    const m = o.files[0]; expect(m.chunks).toBe(2); expect((await readFile(ID, m)).equals(PDF)).toBe(true);
    expect(Buffer.from(store[`formation_chunks/${ID}_${m.id}_0`].data).includes(Buffer.from('%PDF'))).toBe(false);
    await expect(upload('u1', ID, 'company.translation', 'x.pdf', Buffer.from('<html>'))).rejects.toMatchObject({ code: 'formation_file_type' });
    await expect(load('u2', ID)).rejects.toMatchObject({ status: 404 });
  });
  it('ne fait pas payer un dossier incomplet ni au-dessus du prix accepté', async () => {
    await create('u1', 'gb_ltd', 'req-00000001'); await save('u1', ID, dossier());
    await expect(pay('u1', ID, { maxUnits: PRICE, termsAccepted: true })).rejects.toMatchObject({ code: 'formation_incomplete' });
    for (const s of docSlots(formId('gb_ltd')!, dossier()).filter(s => s.required)) await upload('u1', ID, s.key, 'p.pdf', PDF);
    await expect(pay('u1', ID, { maxUnits: 1, termsAccepted: true })).rejects.toMatchObject({ code: 'price_changed' });
    await expect(pay('u1', ID, { maxUnits: PRICE, termsAccepted: false })).rejects.toMatchObject({ code: 'formation_terms_required' });
    expect(bal.available).toBe(2_000_000_000);
  });
  it('débite une seule fois, rend tout si annulé avant vérification', async () => {
    await ready();
    await pay('u1', ID, { maxUnits: PRICE, termsAccepted: true }); await pay('u1', ID, { maxUnits: PRICE, termsAccepted: true });
    expect(bal).toMatchObject({ available: 2_000_000_000 - PRICE, formation_reserved: PRICE });
    await expect(save('u1', ID, dossier())).rejects.toMatchObject({ code: 'formation_locked' });
    expect((await cancel('u1', ID)).status).toBe('cancelled');
    expect(bal).toMatchObject({ available: 2_000_000_000, formation_reserved: 0 });
  });
  it('débite à la transmission, exige les documents finaux, rembourse au plus une fois', async () => {
    await ready(); await pay('u1', ID, { maxUnits: PRICE, termsAccepted: true });
    await expect(setStatus(ID, 'submitted', {})).rejects.toMatchObject({ code: 'formation_transition' });
    await setStatus(ID, 'under_review', {}); await expect(setStatus(ID, 'submitted', {})).rejects.toMatchObject({ code: 'formation_provider_required' });
    await setStatus(ID, 'submitted', { providerId: 'p1' });
    const cost = Math.ceil(320 / 0.8 * 1e6);
    expect(ledger.at(-1).lines).toContainEqual({ account: 'platform:revenue', dir: 'credit', amount: PRICE - cost });
    await expect(cancel('u1', ID)).rejects.toMatchObject({ code: 'formation_not_cancellable' });
    await setStatus(ID, 'processing', {}); await setStatus(ID, 'registered', {});
    await expect(setStatus(ID, 'documents_delivered', {})).rejects.toMatchObject({ code: 'formation_documents_missing' });
    await upload(null, ID, 'final', 'certificat.pdf', PDF); expect((await setStatus(ID, 'documents_delivered', {})).status).toBe('documents_delivered');
    await expect(refund(ID, PRICE + 1)).rejects.toMatchObject({ code: 'formation_refund_invalid' });
    await refund(ID, 100_000_000); await refund(ID, 100_000_000);
    expect(bal.available).toBe(2_000_000_000 - PRICE + 100_000_000);
    expect(view(await load('u1', ID)).status).toBe('refunded');
  });
});
