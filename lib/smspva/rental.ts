import { rentCall, Query } from './api';
// API de location de numéros SMSPVA (https://smspva.com/api/rent.php) : les 23 méthodes de la documentation, une fonction par méthode.
// Toutes sont des GET sélectionnés par « method ». Succès = HTTP 200 ET JSON status = 1 (status 0 = échec, texte dans msg). Tous les prix sont en USD.
// Les méthodes qui débitent ou changent un état (create, create_multi, add_service_to_order, prolong, prolong_max, restore_user, delete) ne sont JAMAIS rejouées automatiquement.
export type Period = 'week' | 'month';
export type RentOrder = { id: number; scode: string; sname: string; state: number; pnumber: string; ccode: string; cname: string; hasnewsms: boolean; until: number; canprolong: boolean; canprolongmax: number; canprolonguntil: number; lastonline: number; provider: string };
export type RentCreated = { id: number; pnumber: string; ccode: string; service: string; until: number };
export type RentSms = { text: string; sender: string; date: number };
export type OperatorTariff = { price_day: number; day_step: number; procent: number; procent_days: number; total_price: number };
const d = async <T = any>(method: string, q: Query = {}, auth: boolean | 'optional' = true): Promise<T> => (await rentCall(method, q, auth)).data as T;
// ---- Données de référence (publiques)
export const getCountries = () => d<{ name: string; code: string; url_country_name: string; rent_switch_type: string; rent_avail_prolong: string }[]>('getcountries', {}, false);
export const getDefaultServices = () => d<{ name: string; service: string; priceForDay: string; img: string; DAYP: string; PROC: string }[]>('get_default_services', {}, false);
export const getCountriesByService = (p: { service: string; dtype: Period; dcount?: number; operatorPrices?: boolean }) => d<Record<string, { country: string; service: string; phoneAmount: number; totalCount: number; count: Record<string, number>; operator_prices?: Record<string, OperatorTariff>; catalogue_rate?: OperatorTariff & { operator: string } }>>('get_country_by_service', { service: p.service, dtype: p.dtype, dcount: p.dcount, operator_prices: p.operatorPrices ? 1 : undefined }, false);
// ---- Prix et disponibilité
export const getData = (p: { country: string; dtype?: Period; dcount?: number; extend?: boolean }) => d<{ services: { name: string; service: string; price_day: number; count: number; img: string; procent_days?: number; procent?: number; day_step?: number }[]; totalAmount: number }>('getdata', { country: p.country, dtype: p.dtype, dcount: p.dcount, extend: p.extend ? 1 : undefined }, 'optional');
export const getDataWithProviders = (p: { country: string; dtype?: Period; dcount?: number; extend?: boolean; operatorPrices?: boolean }) => d<{ services: { service: string; name: string; count: Record<string, number>; totalCount: number; operator_prices?: Record<string, OperatorTariff> }[]; totalAmount: number; allOperators?: string[] }>('getdataWithProviders', { country: p.country, dtype: p.dtype, dcount: p.dcount, extend: p.extend ? 1 : undefined, operator_prices: p.operatorPrices ? 1 : undefined }, 'optional');
export const getCount = (p: { country: string; dtype?: Period; dcount?: number }) => d('getcount', { country: p.country, dtype: p.dtype, dcount: p.dcount }, false);
export const getCountWithProviders = (p: { country: string; dtype?: Period; dcount?: number }) => d<Record<string, { Amount: Record<string, number>; Total: number }>>('getCountWithProviders', { country: p.country, dtype: p.dtype, dcount: p.dcount }, 'optional');
/** Passer dtype et dcount explicitement (les valeurs par défaut du serveur sont signalées comme à corriger). */
export const getCountMulti = (p: { country: string; services: string[]; dtype: Period; dcount: number }) => d<{ count: number }>('get_count_multi', { country: p.country, services: p.services.join(','), dtype: p.dtype, dcount: p.dcount }, false);
export const getDaysCanadaPaypal = () => d<{ Days: number; Amount: number }[]>('get_days_canada_paypal', {}, false);
export const getMinPaypalDays = (p: { country: string; service: string }) => d<{ Days: number; Status: number; Message: string }>('get_min_paypal_days', { country: p.country, service: p.service }, false);
// ---- Commandes et SMS
/** provider : code d'opérateur du catalogue ; omis ou « all_providers » = l'API choisit l'opérateur disponible au coût le plus élevé pour la durée. status 0 « NoNumbers » = aucun numéro (définitif). */
export const create = (p: { dtype: Period; dcount: number; country: string; service: string; provider?: string; partnerKey?: string }) => d<RentCreated>('create', { dtype: p.dtype, dcount: p.dcount, country: p.country, service: p.service, provider: p.provider, partner_key: p.partnerKey });
/** data = liste d'éléments : une commande par service, ou la chaîne « NoNumbers » pour un service sans numéro. */
export const createMulti = (p: { dtype: Period; dcount: number; country: string; services: string[]; provider?: string; partnerKey?: string }) => d<(RentCreated | string)[]>('create_multi', { dtype: p.dtype, dcount: p.dcount, country: p.country, services: p.services.join(','), provider: p.provider, partner_key: p.partnerKey });
export const addServiceToOrder = (p: { id: number; service: string; pnumber: string; rentDays?: number }) => d<{ id: number; pnumber: string; service: string; until: number }>('add_service_to_order', { id: p.id, service: p.service, pnumber: p.pnumber, rent_days: p.rentDays });
export const orders = () => d<RentOrder[]>('orders');
/** Obligatoire avant d'envoyer un SMS vers le numéro loué. */
export const activate = (id: number) => d<{ id: number }[]>('activate', { id });
export const getSms = (id: number) => d<{ SmsList: RentSms[]; OtherSms: unknown[] }>('sms', { id });
// ---- Gestion
/** Prix en USD d'une prolongation de `days` jours (lecture seule) : à appeler avant prolong / prolongMax. */
export const getProlongPrice = async (p: { id: number; days: number }) => Number((await d<{ price: number }>('get_prolong_price', { id: p.id, days: p.days })).price);
export const prolong = (p: { id: number; dtype: Period; dcount: number }) => rentCall('prolong', { id: p.id, dtype: p.dtype, dcount: p.dcount });
/** dtype vaut toujours « day » ; dcount de 1 à 6 jours, dans la limite canprolongmax de la commande. */
export const prolongMax = (p: { id: number; dcount: number }) => rentCall('prolong_max', { id: p.id, dtype: 'day', dcount: p.dcount });
export const deleteOrder = (id: number) => d<{ id: number }>('delete', { id });
// ---- Historique et restauration
export type RentHistory = { orderId: number; resourceCode: string; number: string; branchId: number; haveSms: boolean; isAvailForRestore: boolean; days: number; country: string; begin: number; end: number; closed: number };
export const getRentHistory = (p: { skip?: number; take?: number } = {}) => d<RentHistory[]>('get_rent_history', { skip: p.skip, take: p.take });
export const restoreUserPrecalc = (id: number) => d<{ orderid: number; ccode: string; scode: string; sname: string; pnumber: string; operator: string; outdays: number; prolongTo: number; price: number }>('restore_user_precalc', { id });
/** Débite le compte : jamais rejouée automatiquement. data.id = identifiant de la commande restaurée. */
export const restoreUser = (id: number) => d<{ id: number }>('restore_user', { id });
