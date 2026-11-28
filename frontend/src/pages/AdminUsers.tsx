import { useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAdminUsers } from '../hooks/useAdminUsers';
import { blockUser, unblockUser, deleteUser } from '../services/admin';

export default function AdminUsers() {
  const currentUid = useAuthStore((state) => state.user?.uid);
  const { users, loading, error, reload } = useAdminUsers();
  const [actionError, setActionError] = useState('');

  const act = async (action: () => Promise<unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setActionError('');
    try {
      await action();
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo completar la acción');
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Administración de usuarios</h1>
        <a href="/dashboard" className="text-blue-600">Volver al gestor</a>
      </div>
      {(error || actionError) && <p className="text-red-600 text-sm">{actionError || error}</p>}
      {loading ? <p>Cargando usuarios...</p> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse bg-white shadow">
            <thead>
              <tr className="text-left border-b">
                <th className="p-3">Email</th><th className="p-3">Verificado</th><th className="p-3">Estado</th><th className="p-3">Admin</th><th className="p-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const unavailable = user.isAdmin || user.uid === currentUid;
                return (
                  <tr key={user.uid} className="border-b">
                    <td className="p-3">{user.email ?? 'Sin email'}</td>
                    <td className="p-3">{user.emailVerified ? 'Sí' : 'No'}</td>
                    <td className="p-3">{user.disabled ? 'Bloqueado' : 'Activo'}</td>
                    <td className="p-3">{user.isAdmin ? 'Sí' : 'No'}</td>
                    <td className="p-3 flex gap-2">
                      {!unavailable && (user.disabled ? (
                        <button className="text-blue-600" onClick={() => void act(() => unblockUser(user.uid), `¿Desbloquear a ${user.email ?? user.uid}?`)}>Desbloquear</button>
                      ) : (
                        <button className="text-orange-700" onClick={() => void act(() => blockUser(user.uid), `¿Bloquear a ${user.email ?? user.uid}?`)}>Bloquear</button>
                      ))}
                      {!unavailable && (
                        <button className="text-red-600" onClick={() => void act(() => deleteUser(user.uid), `Confirmación explícita: ¿eliminar permanentemente a ${user.email ?? user.uid} y sus archivos?`)}>Eliminar</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
