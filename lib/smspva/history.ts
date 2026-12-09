import { db } from '../firebase-admin';
import { audit } from '../audit';
// Effacement de l'historique REMBOURSÉ d'un utilisateur : les commandes et locations dont l'argent a déjà été remis sur le solde disparaissent des listes (utilisateur, administrateur, « Mes numéros »).
// Les documents ne sont jamais supprimés mais archivés : le journal comptable reste intact et une même référence ne peut jamais être rejouée (aucun double achat possible).
// Jamais touchées : commandes actives, en attente ou en vérification, et tout ce qui n'a pas été remboursé.
export async function archiveRefunded(uid: string, by?: string) {
  let n = 0;
  for (const col of ['smspva_orders', 'smspva_rentals']) {
    const s = await db.collection(col).where('merchantId', '==', uid).limit(1000).get();
    for (const d of s.docs) { const o = d.data() as any; if (o.status === 'failed' && o.refunded === true && !o.archived) { await d.ref.update({ archived: true, archivedAt: Date.now() }); n++; } }
  }
  if (by) await audit(by, 'smspva.clear_refunded', { merchantId: uid, archived: n }).catch(() => {});
  return n;
}
