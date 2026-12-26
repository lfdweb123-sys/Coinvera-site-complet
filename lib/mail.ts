import { esc, greetName, NAME_MARK } from './brevo';
import { CAISSE_URL } from './caisse/url';
import { SITE, SOCIALS, HELP as HELP_URL, STATUS as STATUS_URL, DOCS as DOCS_URL } from './site';
// E-mails transactionnels Coinvera : un seul gabarit pour tous (codes, notifications, reçus, support, alertes).
// Mise en page en tableaux et styles EN LIGNE (compatible Gmail, Outlook, mode sombre automatique) + un bloc <style> statique pour l'affichage mobile (sans donnée variable), une seule colonne fluide de 560 px max, aucun script.
// Tout texte venant de données (nom, message, titre) est échappé ici : jamais de HTML brut en entrée.
const T = (s: string) => esc(s).replace(/\r?\n/g, '<br>');
const C = { navy: '#0A1535', ink: '#111827', mut: '#5b6477', line: '#e3e8f2', soft: '#f6f8fc', ok: '#12b76a' };
const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;";
const DOCS = 'https://docs.coinvera.me';
export { greetName };
export type MailRow = [label: string, value: string];
/** E-mails de la caisse : sa marque et ses pages, aucun lien vers le site principal. */
const brandName = (caisse?: boolean) => (caisse ? 'La caisse' : 'Coinvera');
const logoUrl = (caisse?: boolean) => (caisse ? `${CAISSE_URL}/caisse-icon-192.png` : `${SITE}/email/logo.png`);
function caisseFooter(): string {
  const A = (path: string, label: string) => `<a href="${esc(CAISSE_URL + path)}" style="display:inline-block;margin:0 16px 6px 0;color:#dbe3f7;text-decoration:none;font-size:13.5px;">${label}</a>`;
  return `<tr><td class="em-p" style="background:${C.navy};padding:22px 24px;${FONT}"><p style="margin:0 0 10px;color:#ffffff;font-size:16px;font-weight:700;">La caisse</p><div>${A('/contact', 'Contact')}${A('/conditions', 'Conditions d’utilisation')}${A('/confidentialite', 'Confidentialité')}</div>
<p style="margin:10px 0 0;font-size:12px;line-height:1.65;color:#8c99bd;">Merci de ne pas répondre directement à ce message.<br>© ${new Date().getUTCFullYear()} Coinvera LLC. Tous droits réservés.</p></td></tr>`;
}
/** Pied de page commun à tous les e-mails : marque, contact, ressources, légal, réseaux, mention légale. Colonnes sur ordinateur, blocs empilés sur mobile (classes em-f / em-fc). */
function emailFooter(): string {
  const support = process.env.SUPPORT_EMAIL || 'support@coinvera.me';
  const A = (href: string, label: string) => `<a href="${esc(href)}" style="display:inline-block;padding:3px 0;color:#dbe3f7;text-decoration:none;font-size:13.5px;line-height:1.5;">${esc(label)}</a>`;
  const col = (title: string, links: string[]) => `<td class="em-fc" valign="top" width="33%" style="padding:0 12px 0 0;"><div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;font-weight:700;color:#7f8db3;margin:0 0 6px;">${title}</div>${links.join('<br>')}</td>`;
  const soc = SOCIALS.filter(s => s.url).map(s => `<a href="${esc(s.url)}" style="display:inline-block;margin:0 8px 8px 0;padding:7px 14px;border:1px solid #33427a;border-radius:99px;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;">${esc(s.label)}</a>`).join('');
  return `<tr><td class="em-p" style="background:${C.navy};padding:26px 24px 22px;${FONT}">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 6px;"><tr><td style="width:28px;height:28px;"><img src="${SITE}/email/logo.png" width="28" height="28" alt="" style="display:block;width:28px;height:28px;border-radius:7px;"></td><td style="padding-left:10px;color:#ffffff;font-size:17px;font-weight:700;${FONT}">Coinvera</td></tr></table>
<p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#aab4cf;max-width:420px;">Plateforme de paiement : cartes, cryptomonnaies, numéros virtuels et eSIM.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="em-f" style="width:100%;margin:0 0 18px;"><tr>
${col('Contact', [A(`mailto:${support}`, support), A(`${SITE}/contact`, 'Formulaire de contact'), A(SITE, 'www.coinvera.me')])}
${col('Ressources', [A(HELP_URL, 'Centre d’aide'), A(DOCS_URL, 'Documentation'), A(STATUS_URL, 'État des services')])}
${col('Légal', [A(`${SITE}/terms`, 'Conditions d’utilisation'), A(`${SITE}/privacy`, 'Confidentialité'), A(`${SITE}/refund-policy`, 'Remboursement')])}</tr></table>
${soc ? `<div style="margin:0 0 6px;">${soc}</div>` : ''}
<div style="border-top:1px solid #24315a;margin:12px 0 14px;"></div>
<p style="margin:0;font-size:12px;line-height:1.65;color:#8c99bd;">Vous recevez cet e-mail car vous avez un compte ou une demande en cours sur Coinvera. Merci de ne pas répondre directement à ce message : écrivez-nous via le formulaire de contact.<br>© ${new Date().getUTCFullYear()} Coinvera LLC. Tous droits réservés.</p></td></tr>`;
}
export function simpleEmail(p: { title: string; name?: string; highlight?: string; paragraphs?: string[]; rows?: MailRow[]; code?: string; link?: { href: string; label: string }; note?: string; caisse?: boolean }) {
  const brand = brandName(p.caisse), codeNote = `Ne communiquez jamais ce code : l’équipe ${brand} ne vous le demandera jamais.`;
  // Titre : la partie « highlight » (montant, état…) est mise en valeur en vert.
  let title = esc(p.title); const hl = p.highlight ? esc(p.highlight) : '';
  if (hl && title.includes(hl)) title = title.replace(hl, `<span style="color:${C.ok};">${hl}</span>`);
  const greet = `<p class="em-g" style="margin:0 0 12px;font-size:14px;color:${C.ink};">Bonjour ${p.name ? esc(p.name) : NAME_MARK},</p>`;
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
.em-f td.em-fc{display:block!important;width:100%!important;padding:0 0 16px!important}
}
</style></head>
<body style="margin:0;padding:0;background:#eef1f7;-webkit-text-size-adjust:100%;text-size-adjust:100%;${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f7;"><tr><td class="em-o" align="center" style="padding:16px 8px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" class="em-w" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${C.line};border-radius:16px;overflow:hidden;border-collapse:separate;">
<tr><td class="em-p" style="background:${C.navy};padding:14px 20px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="width:32px;height:32px;"><img src="${logoUrl(p.caisse)}" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border:0;border-radius:8px;"></td><td style="padding-left:10px;color:#ffffff;font-size:18px;font-weight:700;letter-spacing:.2px;${FONT}">${brand}</td></tr></table></td></tr>
<tr><td class="em-p" style="padding:20px 20px 6px;${FONT}">
${greet}<h1 class="em-h" style="margin:0 0 12px;font-size:21px;line-height:1.25;color:${C.ink};word-break:break-word;">${title}</h1>
${paras}${code}${rows}${btn}
</td></tr>
<tr><td class="em-p" style="padding:0 20px 20px;${FONT}font-size:12px;line-height:1.55;color:${C.mut};">
${(p.note ?? (p.code ? codeNote : '')) ? `<p class="em-n" style="margin:0 0 8px;">${T(p.note ?? codeNote)}</p>` : ''}
<p style="margin:0;color:${C.ink};"><b>L’équipe ${brand}</b></p></td></tr>
${p.caisse ? caisseFooter() : emailFooter()}
</table></td></tr></table></body></html>`;
}
export function codeEmail(p: { name: string; code: string; purpose: 'verify' | 'reset'; caisse?: boolean }) {
  const verify = p.purpose === 'verify';
  return { subject: `${p.code} est votre code ${brandName(p.caisse)}`, html: simpleEmail({ title: verify ? 'Vérifiez votre adresse e-mail' : 'Réinitialisez votre mot de passe', name: p.name || undefined, code: p.code, caisse: p.caisse,
    paragraphs: [verify ? 'Voici votre code pour confirmer votre adresse e-mail.' : 'Voici votre code pour réinitialiser votre mot de passe.', 'Ce code est valable 10 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.'] }) };
}
// Notification du tableau de bord envoyée aussi par e-mail.
export function notificationEmail(p: { title: string; body: string; name?: string }) {
  return { subject: p.title.slice(0, 150), html: simpleEmail({ title: p.title, name: p.name, paragraphs: [p.body || 'Consultez votre tableau de bord pour le détail.'], link: { href: `${SITE}/dashboard`, label: 'Ouvrir mon tableau de bord' }, note: 'Cet e-mail reprend une notification de votre tableau de bord Coinvera.' }) };
}

/**
 * E-mail d'information envoyé par l'administration (annonce, nouveauté, message personnalisé).
 * Design pro : bandeau, titre, texte, bouton facultatif, puis pied de page complet avec toutes les coordonnées du site. Texte de l'administrateur toujours échappé ; lien accepté seulement en https.
 */
export function announcementEmail(p: { title: string; message: string; button?: { label: string; href: string } }) {
  const paras = p.message.replace(/\r\n/g, '\n').split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  const body = paras.map(x => `<p class="em-t" style="margin:0 0 14px;font-size:15px;line-height:1.6;word-break:break-word;color:${C.ink};">${T(x)}</p>`).join('');
  const okLink = p.button && /^https:\/\/[^\s"'<>]+$/i.test(p.button.href) && p.button.label.trim();
  const btn = okLink ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 22px;max-width:100%;"><tr><td align="center" bgcolor="${C.navy}" style="background:${C.navy};border-radius:9px;"><a class="em-b" href="${esc(p.button!.href)}" style="display:inline-block;padding:13px 22px;font-size:14.5px;font-weight:700;color:#ffffff;text-decoration:none;${FONT}">${esc(p.button!.label.trim())}</a></td></tr></table>` : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(p.title)}</title><style>
body,table,td{-webkit-text-size-adjust:100%;text-size-adjust:100%}img{border:0;max-width:100%}a{word-break:break-word}
@media only screen and (max-width:600px){.em-o{padding:0!important}.em-w{border-radius:0!important;border-left:0!important;border-right:0!important}.em-p{padding-left:16px!important;padding-right:16px!important}.em-h{font-size:21px!important}.em-t{font-size:14.5px!important}.em-b{font-size:14px!important;display:block!important}.em-f td.em-fc{display:block!important;width:100%!important;padding:0 0 16px!important}}
</style></head>
<body style="margin:0;padding:0;background:#eef1f7;${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f7;"><tr><td class="em-o" align="center" style="padding:20px 8px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" class="em-w" style="width:100%;max-width:600px;background:#ffffff;border:1px solid ${C.line};border-radius:16px;overflow:hidden;border-collapse:separate;">
<tr><td class="em-p" style="background:${C.navy};padding:18px 24px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="width:36px;height:36px;"><img src="${SITE}/email/logo.png" width="36" height="36" alt="" style="display:block;width:36px;height:36px;border-radius:9px;"></td><td style="padding-left:12px;color:#ffffff;font-size:20px;font-weight:700;${FONT}">Coinvera</td></tr></table></td></tr>
<tr><td class="em-p" style="padding:28px 24px 8px;${FONT}">
<p style="margin:0 0 6px;font-size:14px;color:${C.mut};">Bonjour ${NAME_MARK},</p>
<h1 class="em-h" style="margin:0 0 18px;font-size:24px;line-height:1.25;color:${C.ink};word-break:break-word;">${esc(p.title)}</h1>
${body}${btn}
<p style="margin:4px 0 22px;font-size:14px;color:${C.ink};">À bientôt,<br><b>L’équipe Coinvera</b></p></td></tr>
${emailFooter()}
</table></td></tr></table></body></html>`;
}
