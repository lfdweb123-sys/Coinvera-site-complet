// Repère un message d'une conversation sans se fier à sa position (l'écran et le serveur peuvent différer) : auteur, texte, et rang en partant de la fin.
export type HMsg = { r: 'u' | 'a'; t: string; at?: number; like?: boolean; x?: boolean };
export const normMsg = (s: string) => s.replace(/ …$/, '').trim();
/** nth = nombre de messages identiques (même auteur, même texte) situés APRÈS celui visé. Les messages jamais enregistrés (x) sont ignorés. */
export const nthFromEnd = (list: HMsg[], i: number) => list.slice(i + 1).filter(m => !m.x && m.r === list[i].r && normMsg(m.t) === normMsg(list[i].t)).length;
export function findMsg(list: HMsg[], r: 'u' | 'a', text: string, nth: number) {
  let left = nth; for (let i = list.length - 1; i >= 0; i--) if (!list[i].x && list[i].r === r && normMsg(list[i].t) === normMsg(text) && left-- === 0) return i;
  return -1;
}
/** Supprime un message de l'utilisateur avec la réponse qui le suit (une réponse sans sa question n'a pas de sens). */
export const dropExchange = <T extends HMsg>(list: T[], i: number): T[] => [...list.slice(0, i), ...list.slice(i + (list[i + 1]?.r === 'a' ? 2 : 1))];
