// Soldes manquants dans la liste des cartes standard : la liste du prestataire renvoie `balance: null` quand la valeur n'a pas pu être lue (cache de 60 s, « jamais un faux zéro »).
// Dans ce cas on relit la carte une par une, comme le fait le panneau « Gérer » (qui, lui, affichait bien le solde). Au plus `max` lectures par chargement, en parallèle ;
// une lecture qui échoue laisse `balance` à null (affiché « — ») sans jamais bloquer la liste.
export type Readable = { id: number | string; status?: string; balance: string | number | null; pending?: string | number | null };
export async function fillBalances<T extends Readable>(cards: T[], read: (id: T['id']) => Promise<{ balance: any; pending?: any }>, max = 8): Promise<number> {
  const todo = cards.filter(c => (c.balance == null || c.balance === '') && !['closed', 'expired', 'issuing'].includes(String(c.status))).slice(0, max);
  const res = await Promise.allSettled(todo.map(c => read(c.id)));
  let n = 0;
  res.forEach((r, i) => { if (r.status !== 'fulfilled' || r.value.balance == null || r.value.balance === '' || !Number.isFinite(Number(r.value.balance))) return; todo[i].balance = r.value.balance; if (r.value.pending != null) todo[i].pending = r.value.pending; n++; });
  return n;
}
