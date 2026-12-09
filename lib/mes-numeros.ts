import { db } from './firebase-admin';
import { warn } from './log';
import { view as fsimView } from './numbers/orders';
import { view as proxView } from './proxnum/orders';
import { smspvaEnabled } from './smspva/api';
import { view as spvView, syncMine as syncSpv } from './smspva/orders';
import { syncMine as syncRent, view as rentView } from './smspva/rentals';
// « Mes numéros » : tous les numéros commandés ou loués par l'utilisateur, tous fournisseurs confondus, en lecture seule.
//   Sources : SMSPVA (vérification, rachat, attribués), SMSPVA location (semaine / mois), WhatsApp & Telegram, ProxNum (virtuels et locations).
//   Les commandes SMSPVA sont mises à jour avant l'affichage (même mécanique paresseuse que leurs pages) ; l'échec d'une mise à jour n'empêche jamais l'affichage.
export type MyNumber = { id: string; source: 'smspva' | 'smspva_rental' | 'whatsapp_telegram' | 'proxnum'; type: 'verification' | 'rental' | 'virtual'; typeLabel: string; service: string | null; country: string | null; phone: string | null; code: string | null; status: 'pending' | 'active' | 'done' | 'failed'; statusLabel: string; priceUsd: number; createdAt: number; expiresAt: number | null; refunded: boolean; href: string };
const LABEL = { pending: 'En cours', active: 'Active', done: 'Terminée', failed: 'Remboursée' } as const;
const ms = (v: any): number => v?.toMillis ? v.toMillis() : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : 0;
const norm = (s: string): MyNumber['status'] => /fail|cancel|refund/.test(s) ? 'failed' : /^(received|done|expired|completed|finished|closed)$/.test(s) ? 'done' : /^(active|confirmed)$/.test(s) ? 'active' : 'pending';   // « waiting » (code attendu) = en cours
const mine = async (col: string, uid: string) => (await db.collection(col).where('merchantId', '==', uid).limit(500).get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(o => !o.archived);   // « archived » : historique remboursé effacé par l'utilisateur ou l'administrateur
const phoneOf = (p: any) => (p ? String(p).startsWith('+') ? String(p) : '+' + String(p) : null);
export async function listMyNumbers(uid: string): Promise<MyNumber[]> {
  if (smspvaEnabled()) await Promise.allSettled([syncSpv(uid), syncRent(uid)]);
  const [a, b, c, d] = await Promise.all(['smspva_orders', 'smspva_rentals', 'fivesim_orders', 'proxnum_orders'].map(col => mine(col, uid).catch(e => { warn('mes_numeros.read_failed', { col, error: String((e as Error).message) }); return [] as any[]; })));
  const out: MyNumber[] = [];
  for (const o of a) { const v: any = spvView(o.id, o); out.push({ id: o.id, source: 'smspva', type: 'verification', typeLabel: 'WhatsApp et SMS · vérification', service: v.serviceName ?? null, country: v.countryName ?? null, phone: phoneOf(v.phone), code: v.code ?? null, status: norm(v.status), statusLabel: '', priceUsd: Number(v.priceUsd) || 0, createdAt: ms(o.requestedAt) || ms(o.createdAt), expiresAt: v.expiresAt ?? null, refunded: !!v.refunded, href: '/dashboard/smspva' }); }
  for (const o of b.filter(x => x.kind === 'rent')) { const v = rentView(o.id, o); out.push({ id: o.id, source: 'smspva_rental', type: 'rental', typeLabel: `WhatsApp et SMS · location ${o.dcount} ${o.dtype === 'week' ? 'sem.' : 'mois'}`, service: v.serviceName, country: v.countryName, phone: v.phone, code: v.messages?.[0]?.text?.slice(0, 80) ?? null, status: norm(v.status), statusLabel: '', priceUsd: Number(v.priceUsd) || 0, createdAt: ms(o.requestedAt) || ms(o.createdAt), expiresAt: v.until, refunded: !!v.refunded, href: '/dashboard/smspva' }); }
  for (const o of c) { const v: any = fsimView(o.id, o); out.push({ id: o.id, source: 'whatsapp_telegram', type: 'verification', typeLabel: 'WhatsApp et telegram 1', service: v.serviceName ?? null, country: v.countryName ?? null, phone: phoneOf(v.phone), code: v.code ?? null, status: norm(v.status), statusLabel: '', priceUsd: Number(v.priceUsd) || 0, createdAt: ms(o.requestedAt) || ms(o.createdAt), expiresAt: v.expiresAt ?? null, refunded: !!v.refunded, href: '/dashboard/numeros' }); }
  for (const o of d.filter(x => x.kind !== 'extend')) { const v: any = proxView(o.id, o); out.push({ id: o.id, source: 'proxnum', type: o.kind === 'rental' ? 'rental' : 'virtual', typeLabel: o.kind === 'rental' ? 'WhatsApp et telegram 2 · location' : 'WhatsApp et telegram 2', service: v.serviceName ?? null, country: v.countryName ?? null, phone: phoneOf(v.phone), code: v.code ?? null, status: norm(String(v.status)), statusLabel: '', priceUsd: Number(v.total) || 0, createdAt: ms(o.createdAtMs) || ms(o.createdAt), expiresAt: typeof v.expiresAt === 'number' ? v.expiresAt : null, refunded: !!v.refunded, href: '/dashboard/proxnum' }); }
  for (const n of out) n.statusLabel = LABEL[n.status];
  return out.sort((x, y) => y.createdAt - x.createdAt);
}
