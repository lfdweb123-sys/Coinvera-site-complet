export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** Nom affiché après « Bonjour » : le nom enregistré ; à défaut, la partie avant « @ » de l'e-mail, mise en forme (jean.dupont → Jean Dupont). */
export function greetName(name?: unknown, email?: unknown): string | undefined {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (n) return n.slice(0, 80);
  const l = typeof email === 'string' ? email.split('@')[0] : '';
  const w = l.replace(/[._\-+]+/g, ' ').replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  return w ? w.replace(/(^|\s)\p{L}/gu, c => c.toUpperCase()).slice(0, 40) : undefined;
}
/** Repère remplacé à l'envoi par le nom du destinataire : ainsi AUCUN e-mail ne part sans nom, même quand l'appelant n'en fournit pas. */
export const NAME_MARK = '%%NAME%%';
async function recipientName(to: string): Promise<string> {
  const e = to.trim().toLowerCase();
  try {
    const { db, adminAuth } = await import('./firebase-admin');
    const q = await db.collection('merchants').where('email', '==', e).limit(1).get();
    const m = q.docs[0]?.data(); const n = [m?.fullName, m?.name, m?.displayName, m?.businessName].find(x => typeof x === 'string' && x.trim());
    if (typeof n === 'string') return n.trim().slice(0, 80);
    const u = await adminAuth.getUserByEmail(e).catch(() => null); if (u?.displayName?.trim()) return u.displayName.trim().slice(0, 80);
  } catch { /* repli sur l'adresse */ }
  return greetName('', e) ?? 'cher utilisateur';
}
export type MailAttachment = { name: string; content: Buffer };
// `attachments` : joints envoyés tels quels (base64 dans la requête) ; rien n'est écrit sur disque.
export async function sendMail(to: string, subject: string, html: string, attachments?: MailAttachment[], replyTo?: { email: string; name?: string }) {
  if (html.includes(NAME_MARK)) html = html.split(NAME_MARK).join(esc(await recipientName(to)));
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', signal: AbortSignal.timeout(attachments?.length ? 20_000 : 10_000),
    headers: { 'api-key': process.env.BREVO_API_KEY!, 'content-type': 'application/json' },
    body: JSON.stringify({ sender: { email: process.env.SUPPORT_EMAIL, name: 'Coinvera' }, to: [{ email: to }], subject, htmlContent: html, ...(replyTo ? { replyTo } : {}), ...(attachments?.length ? { attachment: attachments.map(a => ({ name: a.name, content: a.content.toString('base64') })) } : {}) }) });
  if (!r.ok) throw new Error('brevo_' + r.status);
}
