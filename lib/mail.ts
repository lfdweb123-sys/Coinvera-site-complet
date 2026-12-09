import { esc } from './brevo';
import { SITE } from './site';
// E-mails transactionnels Coinvera : un seul gabarit pour tous (codes, notifications, reçus, support, alertes).
// Mise en page en tableaux et styles EN LIGNE (compatible Gmail, Outlook, mode sombre automatique) + un bloc <style> statique pour l'affichage mobile (sans donnée variable), une seule colonne fluide de 560 px max, aucun script.
// Tout texte venant de données (nom, message, titre) est échappé ici : jamais de HTML brut en entrée.
const T = (s: string) => esc(s).replace(/\r?\n/g, '<br>');
const C = { navy: '#0A1535', ink: '#111827', mut: '#5b6477', line: '#e3e8f2', soft: '#f6f8fc', ok: '#12b76a' };
const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;";
const DOCS = 'https://docs.coinvera.me';
/** Nom affiché après « Bonjour » : le nom enregistré ; à défaut, la partie avant « @ » de l'e-mail, mise en forme (jean.dupont → Jean Dupont). */
export function greetName(name?: unknown, email?: unknown): string | undefined {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (n) return n.slice(0, 80);
  const l = typeof email === 'string' ? email.split('@')[0] : '';
  const w = l.replace(/[._\-+]+/g, ' ').replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  return w ? w.replace(/(^|\s)\p{L}/gu, c => c.toUpperCase()).slice(0, 40) : undefined;
}
export type MailRow = [label: string, value: string];
export function simpleEmail(p: { title: string; name?: string; highlight?: string; paragraphs?: string[]; rows?: MailRow[]; code?: string; link?: { href: string; label: string }; note?: string }) {
  const support = process.env.SUPPORT_EMAIL ? `<a href="mailto:${esc(process.env.SUPPORT_EMAIL)}" style="color:${C.navy};font-weight:600;">${esc(process.env.SUPPORT_EMAIL)}</a> ou ` : '';
  // Titre : la partie « highlight » (montant, état…) est mise en valeur en vert.
  let title = esc(p.title); const hl = p.highlight ? esc(p.highlight) : '';
  if (hl && title.includes(hl)) title = title.replace(hl, `<span style="color:${C.ok};">${hl}</span>`);
  const greet = `<p class="em-g" style="margin:0 0 12px;font-size:14px;color:${C.ink};">Bonjour${p.name ? ' ' + esc(p.name) : ''},</p>`;
  const paras = (p.paragraphs ?? []).map((x, i) => `<p class="em-t" style="margin:0 0 12px;font-size:14px;line-height:1.5;word-break:break-word;color:${i === 0 ? C.mut : C.ink};">${T(x)}</p>`).join('');
  const code = p.code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 18px;"><tr><td class="em-c" align="center" style="padding:12px 8px;background:${C.soft};border:1px solid ${C.line};border-radius:10px;font-family:Consolas,Menlo,'Courier New',monospace;font-size:26px;line-height:1.2;letter-spacing:5px;font-weight:700;color:${C.navy};">${esc(p.code)}</td></tr></table>` : '';
  const rows = p.rows?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 20px;background:${C.soft};border:1px solid ${C.line};border-radius:12px;border-collapse:separate;">${p.rows.map(([k, v], i) =>
    `<tr><td class="em-k" valign="top" style="padding:${i ? '10px' : '12px'} 14px 1px;${i ? `border-top:1px solid ${C.line};` : ''}font-size:12px;line-height:1.4;color:${C.mut};word-break:break-word;">${T(k)}</td></tr><tr><td class="em-v" valign="top" style="padding:0 14px ${i === p.rows!.length - 1 ? '12px' : '10px'};font-size:14px;line-height:1.4;font-weight:600;color:${C.ink};word-break:break-word;">${T(v)}</td></tr>`).join('')}</table>` : '';
  const btn = p.link ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;max-width:100%;"><tr><td align="center" bgcolor="${C.navy}" style="background:${C.navy};border-radius:9px;"><a class="em-b" href="${esc(p.link.href)}" style="display:block;padding:12px 20px;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;line-height:1.3;${FONT}word-break:break-word;">${esc(p.link.label)}</a></td></tr></table>` : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(p.title)}</title><style>
body,table,td{-webkit-text-size-adjust:100%;text-size-adjust:100%}img{border:0;max-width:100%}a{word-break:break-word}
@media only screen and (max-width:600px){
.em-o{padding:0!important}
.em-w{border-radius:0!important;border-left:0!important;border-right:0!important}
.em-p{padding-left:16px!important;padding-right:16px!important}
.em-h{font-size:19px!important}
.em-g,.em-t{font-size:13.5px!important}
.em-c{font-size:23px!important;letter-spacing:4px!important;padding:10px 6px!important}
.em-k{font-size:11.5px!important}.em-v{font-size:13.5px!important}
.em-b{font-size:13.5px!important;padding:11px 14px!important}
.em-n{font-size:11.5px!important}
}
</style></head>
<body style="margin:0;padding:0;background:#eef1f7;-webkit-text-size-adjust:100%;text-size-adjust:100%;${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f7;"><tr><td class="em-o" align="center" style="padding:16px 8px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" class="em-w" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${C.line};border-radius:16px;overflow:hidden;border-collapse:separate;">
<tr><td class="em-p" style="background:${C.navy};padding:14px 20px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="width:32px;height:32px;"><img src="${SITE}/email/logo.png" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border:0;border-radius:8px;"></td><td style="padding-left:10px;color:#ffffff;font-size:18px;font-weight:700;letter-spacing:.2px;${FONT}">Coinvera</td></tr></table></td></tr>
<tr><td class="em-p" style="padding:20px 20px 6px;${FONT}">
${greet}<h1 class="em-h" style="margin:0 0 12px;font-size:21px;line-height:1.25;color:${C.ink};word-break:break-word;">${title}</h1>
${paras}${code}${rows}${btn}
</td></tr>
<tr><td class="em-p" style="padding:0 20px 20px;${FONT}font-size:12px;line-height:1.55;color:${C.mut};">
<p class="em-n" style="margin:0 0 8px;">Une question ? Notre équipe vous répond : ${support}<a href="${SITE}/contact" style="color:${C.navy};font-weight:600;">formulaire de contact</a>.</p>
${(p.note ?? (p.code ? 'Ne communiquez jamais ce code : l’équipe Coinvera ne vous le demandera jamais.' : '')) ? `<p class="em-n" style="margin:0 0 8px;">${T(p.note ?? 'Ne communiquez jamais ce code : l’équipe Coinvera ne vous le demandera jamais.')}</p>` : ''}
<p style="margin:0;color:${C.ink};"><b>L’équipe Coinvera</b></p></td></tr>
<tr><td class="em-p" style="background:${C.navy};padding:14px 20px;${FONT}font-size:11.5px;line-height:1.7;color:#aab4cf;">
<a href="${SITE}" style="color:#ffffff;text-decoration:none;font-weight:700;">www.coinvera.me</a> &nbsp;·&nbsp; <a href="${DOCS}" style="color:#aab4cf;">Documentation</a> &nbsp;·&nbsp; <a href="${SITE}/terms" style="color:#aab4cf;">Conditions</a> &nbsp;·&nbsp; <a href="${SITE}/privacy" style="color:#aab4cf;">Confidentialité</a><br>
© ${new Date().getUTCFullYear()} Coinvera LLC. Tous droits réservés.</td></tr>
</table></td></tr></table></body></html>`;
}
export function codeEmail(p: { name: string; code: string; purpose: 'verify' | 'reset' }) {
  const verify = p.purpose === 'verify';
  return { subject: `${p.code} est votre code Coinvera`, html: simpleEmail({ title: verify ? 'Vérifiez votre adresse e-mail' : 'Réinitialisez votre mot de passe', name: p.name || undefined, code: p.code,
    paragraphs: [verify ? 'Voici votre code pour confirmer votre adresse e-mail.' : 'Voici votre code pour réinitialiser votre mot de passe.', 'Ce code est valable 10 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.'] }) };
}
// Notification du tableau de bord envoyée aussi par e-mail.
export function notificationEmail(p: { title: string; body: string; name?: string }) {
  return { subject: p.title.slice(0, 150), html: simpleEmail({ title: p.title, name: p.name, paragraphs: [p.body || 'Consultez votre tableau de bord pour le détail.'], link: { href: `${SITE}/dashboard`, label: 'Ouvrir mon tableau de bord' }, note: 'Cet e-mail reprend une notification de votre tableau de bord Coinvera.' }) };
}
