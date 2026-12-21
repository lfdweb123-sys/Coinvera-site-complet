'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, msg } from '@/lib/client';
/** Chargement d'une ressource authentifiée de la caisse, avec rechargement manuel. */
export function useApi<T = any>(path: string) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const load = useCallback(async () => { try { setData(await api(path)); setError(''); } catch (e) { setError(msg(e)); } setLoading(false); }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}
