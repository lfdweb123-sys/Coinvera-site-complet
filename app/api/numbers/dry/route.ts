import { dryAll } from '@/lib/numbers/dry';
// Public : pays signalés en rupture de stock (au premier refus « aucun numéro libre »). Jamais mis en cache : le pays doit apparaître indisponible immédiatement pour tous.
export async function GET() {
  const h = { 'Cache-Control': 'no-store' };
  try { return Response.json({ dry: await dryAll() }, { headers: h }); } catch { return Response.json({ dry: {} }, { headers: h }); }
}
