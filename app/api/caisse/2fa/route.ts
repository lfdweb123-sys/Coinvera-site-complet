import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { dec, enc } from '@/lib/apikey';
import { matchTotpStep, newSecret, otpauth } from '@/lib/totp';
import { rateLimit } from '@/lib/ratelimit';
import { info, warn } from '@/lib/log';
import { requireCaisseUser, guard } from '@/lib/caisse/shop';
const B = z.object({ action: z.enum(['setup', 'enable', 'verify', 'disable']), code: z.string().regex(/^\d{6}$/).optional() });
export const POST = guard(async req => {
  const b = B.parse(await req.json()); const a = await requireCaisseUser(req, { mfa: false }); const ref = db.doc(`caisse_2fa/${a.uid}`), session = db.doc(`caisse_mfa/${a.uid}`);
  if (b.action !== 'verify' && !a.mfaOk) throw new HttpError(403, 'mfa_required');   // on ne touche à la 2FA qu'après l'avoir passée
  if (b.action === 'setup') {
    if (a.mfa.on) throw new HttpError(400, 'already_enabled'); if (!a.emailVerified) throw new HttpError(403, 'caisse_verify');
    const secret = newSecret(); await ref.set({ totpPending: enc(secret) }, { merge: true }); return Response.json({ secret, uri: otpauth(secret, a.email) });
  }
  await rateLimit('cs2fa_' + a.uid, 8, 600);
  const code = b.code ?? '', check = (stored: string) => { const step = matchTotpStep(dec(stored), code); if (step == null || step <= a.mfa.lastStep) { warn('caisse.2fa_invalid_code', { uid: a.uid, action: b.action }); throw new HttpError(400, 'code_invalid'); } return step; };   // un code déjà utilisé ne sert pas deux fois
  if (b.action === 'enable') {
    const pending = (await ref.get()).data()?.totpPending; if (a.mfa.on || !pending) throw new HttpError(400, 'setup_required');
    const step = check(pending); await ref.set({ totpSecret: pending, totpPending: FieldValue.delete(), lastStep: step }, { merge: true }); await session.set({ authTime: a.authTime }); info('caisse.2fa_enabled', { uid: a.uid });
  } else {
    if (!a.mfa.on || !a.mfa.secret) throw new HttpError(400, 'not_enabled');
    if (b.action === 'disable' && a.mfa.source !== 'caisse') throw new HttpError(409, 'caisse_2fa_coinvera');
    const step = check(a.mfa.secret);
    if (b.action === 'verify') { await ref.set({ lastStep: step }, { merge: true }); await session.set({ authTime: a.authTime }); }
    else { await ref.set({ totpSecret: FieldValue.delete(), lastStep: step }, { merge: true }); info('caisse.2fa_disabled', { uid: a.uid }); }
  }
  return Response.json({ ok: true });
});
