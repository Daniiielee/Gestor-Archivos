import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { sendEmailVerification } from 'firebase/auth';
import { useAuthStore } from '../store/authStore';

export default function VerifyEmail() {
  const navigate = useNavigate();
  const { user, emailVerified, loading, logout, refreshUser } = useAuthStore();
  const [message, setMessage] = useState('');

  if (loading) return <p className="p-8">Cargando...</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (emailVerified) return <Navigate to="/dashboard" replace />;

  const handleResend = async () => {
    try {
      await sendEmailVerification(user);
      setMessage('Correo reenviado. Revisa también la carpeta de spam.');
    } catch {
      setMessage('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.');
    }
  };

  const handleCheck = async () => {
    await refreshUser();
    if (useAuthStore.getState().emailVerified) {
      navigate('/dashboard');
    } else {
      setMessage('Aún no aparece verificado. Abre el enlace del correo y vuelve a intentarlo.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-lg shadow w-96 space-y-4">
        <h1 className="text-2xl font-bold">Verifica tu correo</h1>
        <p className="text-sm">
          Enviamos un enlace a <strong>{user.email}</strong>. Debes verificarlo para acceder.
        </p>
        {message && <p className="text-sm text-blue-700">{message}</p>}
        <button onClick={handleCheck} className="w-full bg-blue-600 text-white rounded p-2">
          Ya verifiqué mi correo
        </button>
        <button onClick={handleResend} className="w-full border rounded p-2">
          Reenviar correo
        </button>
        <button onClick={logout} className="text-sm text-red-600">
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}