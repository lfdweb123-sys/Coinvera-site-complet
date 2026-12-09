import { db } from './firebase-admin';
// Menus de la barre latérale des utilisateurs (/dashboard/…). Source unique : barre latérale, page d'administration et validation de l'API.
// L'ordre est celui de la barre latérale. « Overview », « Settings & Profile » et « Contact Support » ne se désactivent jamais (l'utilisateur doit pouvoir se connecter, régler son compte et nous écrire).
export const USER_GROUPS: { title: string; items: [string, string, string][] }[] = [
  { title: 'Vue d’ensemble', items: [['', 'Overview', 'dash'], ['/transactions', 'Transactions', 'tx'], ['/payments', 'Payment Links', 'link']] },
  { title: 'Trésorerie', items: [['/withdrawals', 'Crypto Wallet', 'wd'], ['/cards', 'Virtuals cards standard', 'pay'], ['/carte-pro', 'Virtuals cards pro', 'pay'], ['/mes-cartes', 'Mes cartes', 'pay'], ['/smspva', 'SMSPVA numbers', 'phone'], ['/numeros', 'WhatsApp & Telegram numbers', 'phone'], ['/proxnum', 'ProxNum', 'phone'], ['/esim', 'eSIM', 'esim'], ['/mes-numeros', 'Mes numéros', 'phone'], ['/balances', 'Balances', 'bal'], ['/reports', 'Reports', 'rep']] },
  { title: 'Encaisser', items: [['/activate', 'Activate', 'badge'], ['/api', 'API & Developers', 'key'], ['/woocommerce', 'Plugins', 'shop'], ['/webhooks', 'Webhooks', 'hook']] },
  { title: 'Compte', items: [['/settings', 'Settings & Profile', 'set'], ['/support', 'Contact Support', 'help']] }];
export const LOCKED_MENUS = ['', '/settings', '/support'];
export const DISABLEABLE_MENUS = USER_GROUPS.flatMap(g => g.items.map(i => i[0])).filter(h => !LOCKED_MENUS.includes(h));
/** Menus désactivés par l'administrateur (suffixes de /dashboard). Illisible = aucun menu désactivé : une panne ne doit jamais couper le site. */
export async function disabledMenus(): Promise<string[]> {
  try { const d = (await db.doc('admin_settings/menus').get()).data(); return Array.isArray(d?.disabled) ? (d!.disabled as unknown[]).filter((x): x is string => typeof x === 'string' && DISABLEABLE_MENUS.includes(x)) : []; } catch { return []; }
}
