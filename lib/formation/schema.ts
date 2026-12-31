// Formes acceptées par les routes : tailles bornées, clés simples.
import { z } from 'zod';
const Answers = z.record(z.string().regex(/^[A-Za-z0-9]{1,30}$/), z.string().max(2000)).refine(r => Object.keys(r).length <= 60);
export const DossierSchema = z.object({ company: Answers, people: z.array(z.object({ id: z.string().regex(/^[a-z0-9]{4,20}$/), kind: z.enum(['individual', 'company']), director: z.boolean(), shareholder: z.boolean(), percent: z.string().max(10), data: Answers })).max(10) });
