import crypto from 'node:crypto';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '@/lib/firebase-admin';
import { fail, requireUser } from '@/lib/auth';
import { toUnits } from '@/lib/money';
import { byMerchant } from '@/lib/serialize';
import { info } from '@/lib/log';
import { rateLimit } from '@/lib/ratelimit';
import { SITE } from '@/lib/site';
import { sendMail } from '@/lib/brevo';
import { simpleEmail, greetName } from '@/lib/mail';
const Body = z.object({ title: z.string().min(2).max(100), amount: z.number().min(1).max(50000), description: z.string().max(300).optional().default(''), customerName: z.string().trim().max(80).optional(), customerEmail: z.string().trim().email().max(200).optional().or(z.literal('').transform(() => undefined)) });
export async function GET(req: Request) {
  try { const u = await requireUser(req); const r = await byMerchant('payment_links', u.uid, req, (x: any) => !x.deleted); return Response.json({ ...r, items: r.items.map((x: any) => ({ ...x, url: `${SITE}/pay/${x.id}` })) }); } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('links_' + u.uid, 60, 3600); const b = Body.parse(await req.json()); const id = crypto.randomBytes(7).toString('base64url');
    await db.doc(`payment_links/${id}`).set({ merchantId: u.uid, title: b.title, description: b.description, amount: toUnits(b.amount), active: true, uses: 0, ...(b.customerEmail ? { customerEmail: b.customerEmail, customerName: b.customerName ?? '' } : {}), createdAt: FieldValue.serverTimestamp() });
    info('link.created', { linkId: id, merchantId: u.uid, amount: b.amount });
    // E-mail du client renseigné : le lien lui est envoyé automatiquement. Un échec d'envoi n'annule jamais le lien (il reste copiable) : l'utilisateur en est informé.
    let emailed: boolean | undefined;
    if (b.customerEmail && process.env.BREVO_API_KEY && process.env.SUPPORT_EMAIL) {
      const url = `${SITE}/pay/${id}`; const m = (await db.doc(`merchants/${u.uid}`).get().catch(() => null))?.data() as any; const from = String(m?.company || m?.businessName || m?.fullName || m?.name || m?.displayName || u.merchant?.company || u.merchant?.fullName || greetName('', (u as any).email) || 'Un commerçant Coinvera').trim().slice(0, 80);
      try { await sendMail(b.customerEmail, `Lien de paiement : ${b.title}`, simpleEmail({ title: `Paiement demandé par ${from}`, name: greetName(b.customerName, b.customerEmail), paragraphs: [`${from} vous invite à régler « ${b.title} ».`, ...(b.description ? [b.description] : [])], rows: [['Montant', `${b.amount.toFixed(2)} USD`]], link: { href: url, label: 'Payer maintenant' }, note: 'Vous choisissez votre moyen de paiement (carte ou crypto) sur une page sécurisée. Si vous ne reconnaissez pas cette demande, ignorez ce message.' })); emailed = true; await db.doc(`payment_links/${id}`).update({ customerEmail: b.customerEmail, emailedAt: FieldValue.serverTimestamp() }); }
      catch (e) { emailed = false; info('link.email_failed', { linkId: id, error: String((e as Error).message) }); }
    } else if (b.customerEmail) emailed = false;
    return Response.json({ id, url: `${SITE}/pay/${id}`, ...(emailed === undefined ? {} : { emailed }) }, { status: 201 });
  } catch (e) { return e instanceof Error && e.name === 'ZodError' ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
