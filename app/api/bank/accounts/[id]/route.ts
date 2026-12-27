import { guard, idOf } from '@/lib/scarab/http';
import { depositsOf } from '@/lib/bank';
import { bankSettings, creditStates } from '@/lib/bank/incoming';
import { centsToUsd } from '@/lib/scarab/pricing';
// Virements reçus sur un compte du demandeur (propriété vérifiée avant tout appel).
export const GET = guard(async (_r, ctx, u) => {
  const list = await depositsOf(u.uid, await idOf(ctx)), [states, s] = await Promise.all([creditStates(u.uid), bankSettings()]);
  const deposits = list.map(x => { const d = states.get(x.id); return { ...x, credit: d?.status === 'credited' ? { net: centsToUsd(d.netMinor), fee: centsToUsd(d.feeMinor) } : null, pending: d?.status === 'pending' }; });
  return Response.json({ deposits, commission: { flat: s.flat, bps: s.bps } }, { headers: { 'Cache-Control': 'no-store' } });
}, { allowDisabled: true });
