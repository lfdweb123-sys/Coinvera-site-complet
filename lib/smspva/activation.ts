import { act, actCall, actFailure, actOk, seg } from './api';
// Activation V2 de SMSPVA : les 25 méthodes de la documentation (https://docs.smspva.com/en/docs/api/), une fonction par méthode, mêmes chemins et mêmes paramètres.
// Les fonctions qui renvoient « data » lèvent une SpvError si la réponse n'est pas un succès (voir api.ts pour la classification définitive / incertaine).
// Voice : 0 = SMS (défaut), 1 = identifiant d'appelant (caller-ID), 2 = appel vocal.
export type Voice = 0 | 1 | 2;
export type ActNumber = { orderId: number; phoneNumber: string | number; countryCode: string; orderExpireIn: number; price?: number };
export type ActSms = { code: string; fullText: string };
export type ActOrder = { orderId: number; phoneNumber: string | number; countryCode: string; orderExpireIn: number; service?: string; country?: string; status?: string; sms?: ActSms | null };
const v = (voice?: Voice) => (voice ? { voice } : {});

// ---- Compte
export const getBalance = (): Promise<{ balance: string }> => actCall('GET', '/activation/balance');
export const getUserInfo = (): Promise<{ balance: string; name: string; karma: number }> => actCall('GET', '/activation/userinfo');
// ---- Données de référence
export const getOperators = (country: string): Promise<{ country: string; operators: string[] }> => actCall('GET', `/activation/operators/${seg(country)}`);
export const getConversions = (service: string): Promise<{ service: string; conversions: Record<string, unknown> }> => actCall('GET', `/activation/conversions/${seg(service)}`);
export const getMessageTypeSettings = (): Promise<{ country: string; service: string; operator: string; voice: number; caller: number; sms: number }[]> => actCall('GET', '/activation/countryservicesettings');
// ---- Disponibilité
export const getAllNumberCounts = (): Promise<{ operator: string; country: string; services: { service: string; total: number }[] }[]> => actCall('GET', '/activation/countnumbers');
export const getCountryNumberCounts = (country: string): Promise<{ operator: string; country: string; services: { service: string; total: number }[] }[]> => actCall('GET', `/activation/countnumbers/${seg(country)}`);
export type Compact = { Operator: string; Country: string; Services: Record<string, number>; Rating?: number; ServiceRatings?: Record<string, number> };
export const getAllNumberCountsCompact = (): Promise<Compact[]> => actCall('GET', '/activation/countnumberscompact');
export const getCountryNumberCountsCompact = (country: string): Promise<Compact[]> => actCall('GET', `/activation/countnumberscompact/${seg(country)}`);
// ---- Prix (USD)
export const getServicePrice = (country: string, service: string, voice?: Voice): Promise<{ service: string; serviceDescription: string; country: string; price: string; priceByOperators?: Record<string, unknown> }> => actCall('GET', `/activation/serviceprice/${seg(country)}/${seg(service)}`, { query: v(voice) });
export const getCountryOperatorPrices = (country: string, voice?: Voice): Promise<{ s: string; sd: string; c: string; p: string; po?: Record<string, unknown> }[]> => actCall('GET', `/activation/serviceprice/${seg(country)}`, { query: v(voice) });
export const getServicePrices = (service: string, voice?: Voice): Promise<{ scode: string; sname: string; clist: { ccode: string; cname: string; opers: unknown[] }[] }> => actCall('GET', `/activation/serviceprices/${seg(service)}`, { query: v(voice) });
export const getAllServicePrices = (voice?: Voice): Promise<{ service: string; serviceDescription: string; country: string; price: string }[]> => actCall('GET', '/activation/servicesprices', { query: v(voice) });
// ---- Commandes et résultats
/** Débite le compte à la réception du SMS ; un échec « aucun numéro » (501/502) est définitif. Pays : ISO 3166-2 en majuscules. */
export const getNumber = (country: string, service: string, voice?: Voice): Promise<ActNumber> => actCall('GET', `/activation/number/${seg(country)}/${seg(service)}`, { query: v(voice), op: 'buy' });
export const getNumberByOperator = (country: string, service: string, operator: string, voice?: Voice): Promise<ActNumber> => actCall('GET', `/activation/number/${seg(country)}/${seg(service)}/${seg(operator)}`, { query: v(voice), op: 'buy' });
/** Racheter un numéro déjà payé (chiffres nationaux, 5 à 15, sans indicatif ni +). HTTP 202 NUMBER_NOT_READY : attendre retryAfter secondes puis refaire LA MÊME demande (SpvError « number_not_ready »). */
export const repeatNumber = (number: string, service: string): Promise<ActNumber> => actCall('POST', `/activation/repeatnumber/${seg(number)}/${seg(service)}`, { op: 'buy' });
/** Après repeatNumber : { orderId, ready }. 202 PHONE_NOT_READY → attendre 5 s (SpvError « phone_not_ready »). */
export const getPhoneStatus = (orderId: number): Promise<{ orderId: number; ready: boolean }> => actCall('GET', `/activation/statusphone/${seg(orderId)}`);
export const startSms = (orderId: number): Promise<{ orderId: number; orderExpireIn: number }> => actCall('PUT', `/activation/startsms/${seg(orderId)}`);
/** Résultat (SMS, caller-ID ou appel vocal selon `voice` de la commande). 202 SMS_NOT_YET_RECEIVED → SpvError « sms_pending ». 407 = SMS reçu mais solde SMSPVA insuffisant pour le payer. */
export const receiveSms = (orderId: number, partnerKey?: string): Promise<{ sms: ActSms; orderId: number; orderExpireIn: number }> => actCall('GET', `/activation/sms/${seg(orderId)}`, { partnerKey });
export const getOrders = (): Promise<{ orders: ActOrder[] }> => actCall('GET', '/activation/orders');
export const getNumberStatus = (number: string, service: string): Promise<{ number: string; orderId: number; countryCode: string }> => actCall('GET', `/activation/numberstatus/${seg(number)}/${seg(service)}`);
// ---- Gestion des commandes
export const clearSms = (orderId: number): Promise<{ orderId: number; orderExpireIn: number }> => actCall('PUT', `/activation/clearsms/${seg(orderId)}`);
export const stopSms = (orderId: number): Promise<{ orderId: number }> => actCall('PUT', `/activation/stopsms/${seg(orderId)}`);
export const cancelOrder = (orderId: number): Promise<{ orderId: number }> => actCall('PUT', `/activation/cancelorder/${seg(orderId)}`);
export const blockNumber = (orderId: number): Promise<{ orderId: number }> => actCall('PUT', `/activation/blocknumber/${seg(orderId)}`);
export { act, actFailure, actOk };
