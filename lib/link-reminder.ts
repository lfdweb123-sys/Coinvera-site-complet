import { db } from './firebase-admin';
import { sendMail } from './brevo';
import { simpleEmail, greetName } from './mail';
import { SITE } from './site';
import { fromUnits } from './money';
import { info, warn } from './log';
export const REMIND_AFTER_MS = 30 * 60_000;
/** Rappel par e-mail (un seul par lien) au client dont le paiement d'un lien est resté inachevé. Uniquement si l'e-mail du client avait été renseigné à la création du lien. Ne lève jamais d'erreur. */
export async function remindAbandonedLink(tx: Record<string, any>, now = Date.now()): Promise<boolean> {
  try {
    const ref = String(tx.orderRef ?? ''); if (!ref.startsWith('link:') || tx.mode !== 'live' || tx.status !== 'pending') return false;
    const created = tx.createdAt?.toMillis?.() ?? 0; if (!created || now - created < REMIND_AFTER_MS) return false;
    const id = ref.slice(5), lr = db.doc(`payment_links/${id}`), l = (await lr.get()).data();
    if (!l || l.deleted || !l.active || !l.customerEmail || l.reminderSentAt) return false;
    if (!(await db.collection('transactions').where('orderRef', '==', ref).where('status', '==', 'paid').limit(1).get()).empty) return false;   // déjà payé
    if (!process.env.BREVO_API_KEY || !process.env.SUPPORT_EMAIL) return false;
    await lr.update({ reminderSentAt: now });   // marqué AVANT l'envoi : jamais deux rappels, même si le cron se chevauche
    const m = (await db.doc(`merchants/${l.merchantId}`).get().catch(() => null))?.data() as any;
    const from = String(m?.company || m?.businessName || m?.fullName || 'Un commerçant Coinvera').slice(0, 80);
    await sendMail(l.customerEmail, `Paiement non terminé : ${l.title}`, simpleEmail({ title: 'Votre paiement n’est pas terminé', name: greetName(l.customerName, l.customerEmail), paragraphs: [`Vous avez commencé à régler « ${l.title} » demandé par ${from}, mais le paiement n’a pas été terminé.`, 'Si vous souhaitez toujours payer, reprenez-le avec le bouton ci-dessous. Si c’est déjà fait ou si vous ne souhaitez plus payer, ignorez ce message.'], rows: [['Montant', `${Number(fromUnits(l.amount)).toFixed(2)} $`]], link: { href: `${SITE}/pay/${id}`, label: 'Reprendre mon paiement' }, note: 'Rappel envoyé une seule fois.' }));
    info('link.reminder_sent', { linkId: id }); return true;
  } catch (e) { warn('link.reminder_failed', { message: (e as Error).message }); return false; }
}
