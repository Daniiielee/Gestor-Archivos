import { useAuthStore } from '../store/authStore';

export default function Dashboard() {
  const { user, role, logout } = useAuthStore();

  return (
    <div className="p-8 space-y-4">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <p>Usuario: {user?.email}</p>
      <p>Rol: {role}</p>
      <p>Correo verificado: {user?.emailVerified ? 'Sí' : 'No'}</p>
      <button onClick={logout} className="bg-red-600 text-white rounded px-4 py-2">
        Cerrar sesión
      </button>
    </div>
  );
}