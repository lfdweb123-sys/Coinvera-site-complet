import { emailCall, Query } from './api';
// API de location d'e-mails privés SMSPVA (https://smspva.com/api/rent_email.php) : les 14 méthodes de la documentation, une fonction par méthode (GET, « method » + « apikey »).
// Succès : JSON status = 1. status 0 = erreur (msg, errormsg, errorid) ; status 2 à la création = aucune boîte disponible (SpvError « no_mailbox »).
// ATTENTION : les paramètres viennent du SDK officiel ; la forme exacte de « data » n'a pas été vérifiée contre la documentation de chaque méthode : les fonctions renvoient donc « data » tel que reçu
// (ou la réponse entière s'il n'y en a pas), sans l'interpréter. create_order, buy_alias, prolong_order et restore_order DÉBITENT le compte et ne sont jamais rejouées automatiquement.
const d = async (method: string, q: Query = {}): Promise<any> => { const j = await emailCall(method, q); return j.data ?? j; };
// ---- Données de référence
export const getProviders = () => d('get_providers');
export const getData = (pcode?: string) => d('get_data', { pcode });
export const getCount = (pcode?: string) => d('get_count', { pcode });
// ---- Boîtes et messages
/** scode : code du service ; pcode : fournisseur (facultatif) ; dtype / dcount : type et nombre de périodes. Débite le compte. */
export const createOrder = (p: { scode: string; pcode?: string; dtype: string; dcount: number }) => d('create_order', { scode: p.scode, pcode: p.pcode, dtype: p.dtype, dcount: p.dcount });
export const getOrders = () => d('get_orders');
/** t, s, sq : filtres de la liste (type, saut, recherche) tels que définis par SMSPVA. */
export const getMails = (p: { orderId: number; t?: number; s?: number; sq?: string }) => d('get_mails', { orderid: p.orderId, t: p.t, s: p.s, sq: p.sq });
export const getMailBody = (p: { orderId: number; emailId: number }) => d('get_mail_body', { orderid: p.orderId, emailid: p.emailId });
// ---- Gestion des locations et des alias
export const buyAlias = (p: { orderId: number; aliasId: number }) => d('buy_alias', { orderid: p.orderId, aliasid: p.aliasId });
export const getMailsByAlias = (p: { orderId: number; aliasId: number; t?: number; s?: number; sq?: string }) => d('get_mails_by_alias', { orderid: p.orderId, aliasid: p.aliasId, t: p.t, s: p.s, sq: p.sq });
export const prolongOrder = (p: { orderId: number; dtype: string; dcount: number }) => d('prolong_order', { orderid: p.orderId, dtype: p.dtype, dcount: p.dcount });
export const cancelOrder = (orderId: number) => d('cancel_order', { orderid: orderId });
// ---- Archives et restauration
export const getArchivedOrders = () => d('get_archived_orders');
export const calcRestoreOrder = (orderId: number) => d('calc_restore_order', { orderid: orderId });
export const restoreOrder = (orderId: number) => d('restore_order', { orderid: orderId });
