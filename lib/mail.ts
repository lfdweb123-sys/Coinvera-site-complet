import { esc } from './brevo';
import { SITE } from './site';
// E-mails transactionnels Coinvera : un seul gabarit pour tous (codes, notifications, reçus, support, alertes).
// Mise en page en tableaux et styles EN LIGNE (compatible Gmail, Outlook, mode sombre automatique) + un bloc <style> statique pour l'affichage mobile (sans donnée variable), une seule colonne fluide de 560 px max, aucun script.
// Tout texte venant de données (nom, message, titre) est échappé ici : jamais de HTML brut en entrée.
const T = (s: string) => esc(s).replace(/\r?\n/g, '<br>');
const C = { navy: '#0A1535', ink: '#111827', mut: '#5b6477', line: '#e3e8f2', soft: '#f6f8fc', ok: '#12b76a' };
const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;";
const DOCS = 'https://docs.coinvera.me';
export type MailRow = [label: string, value: string];
export function simpleEmail(p: { title: string; name?: string; highlight?: string; paragraphs?: string[]; rows?: MailRow[]; code?: string; link?: { href: string; label: string }; note?: string }) {
  const support = process.env.SUPPORT_EMAIL ? `<a href="mailto:${esc(process.env.SUPPORT_EMAIL)}" style="color:${C.navy};font-weight:600;">${esc(process.env.SUPPORT_EMAIL)}</a> ou ` : '';
  // Titre : la partie « highlight » (montant, état…) est mise en valeur en vert.
  let title = esc(p.title); const hl = p.highlight ? esc(p.highlight) : '';
  if (hl && title.includes(hl)) title = title.replace(hl, `<span style="color:${C.ok};">${hl}</span>`);
  const greet = `<p style="margin:0 0 14px;font-size:16px;color:${C.ink};">Bonjour${p.name ? ' ' + esc(p.name) : ''},</p>`;
  const paras = (p.paragraphs ?? []).map((x, i) => `<p style="margin:0 0 14px;font-size:${i === 0 ? 16 : 15}px;line-height:1.55;word-break:break-word;color:${i === 0 ? C.mut : C.ink};">${T(x)}</p>`).join('');
  const code = p.code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 18px;"><tr><td align="center" style="padding:16px 8px;background:${C.soft};border:1px solid ${C.line};border-radius:12px;font-family:Consolas,Menlo,'Courier New',monospace;font-size:32px;line-height:1.2;letter-spacing:6px;font-weight:700;color:${C.navy};">${esc(p.code)}</td></tr></table>` : '';
  const rows = p.rows?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 20px;background:${C.soft};border:1px solid ${C.line};border-radius:12px;border-collapse:separate;">${p.rows.map(([k, v], i) =>
    `<tr><td valign="top" style="padding:${i ? '12px' : '14px'} 16px 2px;${i ? `border-top:1px solid ${C.line};` : ''}font-size:12.5px;line-height:1.4;color:${C.mut};word-break:break-word;">${T(k)}</td></tr><tr><td valign="top" style="padding:0 16px ${i === p.rows!.length - 1 ? '14px' : '12px'};font-size:15px;line-height:1.45;font-weight:600;color:${C.ink};word-break:break-word;">${T(v)}</td></tr>`).join('')}</table>` : '';
  const btn = p.link ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;max-width:100%;"><tr><td align="center" bgcolor="${C.navy}" style="background:${C.navy};border-radius:10px;"><a href="${esc(p.link.href)}" style="display:block;padding:14px 24px;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;line-height:1.3;${FONT}word-break:break-word;">${esc(p.link.label)}</a></td></tr></table>` : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(p.title)}</title><style>
body,table,td{-webkit-text-size-adjust:100%;text-size-adjust:100%}img{border:0;max-width:100%}a{word-break:break-word}
@media only screen and (max-width:600px){
.em-o{padding:0!important}
.em-w{border-radius:0!important;border-left:0!important;border-right:0!important}
.em-p{padding-left:18px!important;padding-right:18px!important}
.em-h{font-size:22px!important}
}
</style></head>
<body style="margin:0;padding:0;background:#eef1f7;${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f7;"><tr><td class="em-o" align="center" style="padding:16px 8px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" class="em-w" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${C.line};border-radius:16px;overflow:hidden;border-collapse:separate;">
<tr><td class="em-p" style="background:${C.navy};padding:18px 22px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="width:40px;height:40px;"><img src="${SITE}/email/logo.png" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border:0;border-radius:10px;"></td><td style="padding-left:12px;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:.2px;${FONT}">Coinvera</td></tr></table></td></tr>
<tr><td class="em-p" style="padding:26px 22px 8px;${FONT}">
${greet}<h1 class="em-h" style="margin:0 0 16px;font-size:24px;line-height:1.25;color:${C.ink};word-break:break-word;">${title}</h1>
${paras}${code}${rows}${btn}
</td></tr>
<tr><td class="em-p" style="padding:0 22px 24px;${FONT}font-size:13.5px;line-height:1.6;color:${C.mut};">
<p style="margin:0 0 10px;">Une question ? Notre équipe vous répond : ${support}<a href="${SITE}/contact" style="color:${C.navy};font-weight:600;">formulaire de contact</a>.</p>
${(p.note ?? (p.code ? 'Ne communiquez jamais ce code : l’équipe Coinvera ne vous le demandera jamais.' : '')) ? `<p style="margin:0 0 10px;">${T(p.note ?? 'Ne communiquez jamais ce code : l’équipe Coinvera ne vous le demandera jamais.')}</p>` : ''}
<p style="margin:0;color:${C.ink};"><b>L’équipe Coinvera</b></p></td></tr>
<tr><td class="em-p" style="background:${C.navy};padding:18px 22px;${FONT}font-size:12.5px;line-height:1.7;color:#aab4cf;">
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
