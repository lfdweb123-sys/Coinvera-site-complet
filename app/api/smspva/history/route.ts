import { guard } from '@/lib/smspva/guard';
import { archiveRefunded } from '@/lib/smspva/history';
// L'utilisateur efface SON historique remboursé (jamais celui d'un autre).
export const DELETE = guard(async (_req, _c, u) => Response.json({ archived: await archiveRefunded(u.uid) }));
