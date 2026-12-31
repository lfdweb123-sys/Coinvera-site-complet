import { db } from './firebase-admin';
// Menus de la barre latérale des utilisateurs (/dashboard/…). Source unique : barre latérale, page d'administration et validation de l'API.
// L'ordre est celui de la barre latérale. « Overview », « Settings & profile » et « Contact support » ne se désactivent jamais (l'utilisateur doit pouvoir se connecter, régler son compte et nous écrire).
export const USER_GROUPS: { title: string; items: [string, string, string][] }[] = [
  { title: 'Vue d’ensemble', items: [['', 'Overview', 'dash'], ['/transactions', 'Transactions', 'tx'], ['/payments', 'Payment links', 'link'], ['/comptes-bancaires', 'Comptes bancaires', 'bal'], ['/compte-bloque', 'Compte bloqué', 'bal'], ['/mes-cartes', 'Mes cartes', 'pay'], ['/mes-numeros', 'Mes numéros', 'phone']] },
  { title: 'Trésorerie', items: [['/withdrawals', 'Crypto wallet', 'wd'], ['/retrait-momo', 'Retrait mobile money', 'wd'], ['/transferts', 'Transferts d’argent', 'send'], ['/cards', 'Virtuals cards standard', 'pay'], ['/carte-pro', 'Virtuals cards pro', 'pay'], ['/smspva', 'Vérification SMS', 'phone'], ['/numeros', 'Numéros WhatsApp et Telegram', 'phone'], ['/proxnum', 'Numéros virtuels · location', 'phone'], ['/esim', 'eSIM Pro', 'esim'], ['/balances', 'Balances', 'bal'], ['/reports', 'Reports', 'rep']] },
  { title: 'Messagerie', items: [['/envoi-sms', 'SMS sortants', 'send'], ['/sms-recus', 'SMS entrants', 'bell'], ['/numeros-dedies', 'Numéros SMS', 'phone']] },
  { title: 'Domaines et e-mail', items: [['/domaines', 'Noms de domaine', 'globe'], ['/emails-pro', 'E-mail professionnel', 'mail'], ['/webmail', 'Webmail', 'mail']] },
  { title: 'Services internationaux', items: [['/services', 'Tous les services', 'globe'], ['/services/tv', 'TV et streaming', 'globe'], ['/services/gift-cards', 'Cartes cadeaux', 'pay'], ['/services/orders', 'Mes commandes', 'tx'], ['/services/exchange', 'Échange crypto', 'wd'], ['/services/company-formation', 'Création d’entreprise', 'badge'], ['/services/live-translation', 'Appels traduits', 'phone'], ['/services/vpn', 'VPN', 'shie'], ['/services/dedicated-ip', 'IP fixes', 'globe'], ['/services/subscriptions', 'Mes abonnements', 'key'], ['/services/transactions', 'Transactions', 'tx']] },
  { title: 'Encaisser', items: [['/activate', 'Activate', 'badge'], ['/api', 'API & developers', 'key'], ['/woocommerce', 'Plugins', 'shop'], ['/webhooks', 'Webhooks', 'hook'], ['/caisse', 'La caisse', 'caisse']] },
  { title: 'Compte', items: [['/settings', 'Settings & profile', 'set'], ['/support', 'Contact support', 'help']] }];
export const LOCKED_MENUS = ['', '/settings', '/support'];
export const DISABLEABLE_MENUS = USER_GROUPS.flatMap(g => g.items.map(i => i[0])).filter(h => !LOCKED_MENUS.includes(h));
/** Menus désactivés par l'administrateur (suffixes de /dashboard). Illisible = aucun menu désactivé : une panne ne doit jamais couper le site. */
export async function disabledMenus(): Promise<string[]> {
  try { const d = (await db.doc('admin_settings/menus').get()).data(); return Array.isArray(d?.disabled) ? (d!.disabled as unknown[]).filter((x): x is string => typeof x === 'string' && DISABLEABLE_MENUS.includes(x)) : []; } catch { return []; }
}
