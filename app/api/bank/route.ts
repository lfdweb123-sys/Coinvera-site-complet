import { guard } from '@/lib/scarab/http';
import { getCustomer, customerView, refreshCustomer, myAccounts } from '@/lib/bank';
import { HttpError } from '@/lib/auth';
import { bankSettings } from '@/lib/bank/incoming';
// Page Comptes bancaires : dossier du client, comptes (état relu à la source) ; coordonnées visibles uniquement pour un compte actif.
export const GET = guard(async (_r, _c, u) => {
  const customer = await refreshCustomer(u.uid).catch(async e => { if (e instanceof HttpError && e.code === 'bank_not_enabled') throw e; return customerView(await getCustomer(u.uid)); });
  const accounts = customer ? await myAccounts(u.uid) : [];
  const s = await bankSettings();
  return Response.json({ customer, accounts, commission: { flat: s.flat, bps: s.bps } }, { headers: { 'Cache-Control': 'no-store' } });
}, { allowDisabled: true });
