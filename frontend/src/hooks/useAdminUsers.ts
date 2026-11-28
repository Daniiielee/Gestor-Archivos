import { useCallback, useEffect, useState } from 'react';
import { apiJson } from '../config/api';
import type { AdminUser } from '../types/user';

export function useAdminUsers() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiJson<{ users: AdminUser[] }>('/api/admin/users');
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar los usuarios');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  return { users, loading, error, reload };
}
