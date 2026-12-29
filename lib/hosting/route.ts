import { z } from 'zod';
import { fail, HttpError } from '../auth';
import { error } from '../log';
import { HostError, HostUnknown } from './api';
/** Erreurs communes aux routes : jamais le message du fournisseur vers le navigateur. */
export function hostingFail(e: unknown) {
  if (e instanceof z.ZodError || e instanceof SyntaxError) return Response.json({ error: 'invalid_request' }, { status: 400 });
  if (e instanceof HostError || e instanceof HostUnknown) { error('hosting.provider', { message: (e as any).detail ?? e.message }); return fail(new HttpError(502, 'hosting_unavailable')); }
  return fail(e);
}
