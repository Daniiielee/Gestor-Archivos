import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../config/firebase';

export default function RecoverPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await sendPasswordResetEmail(auth, email);
    } catch {
      // No revelamos si el correo existe o no
    }
    setMessage('Si el correo está registrado, recibirás un enlace para restablecer la contraseña.');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <form onSubmit={handleSubmit} className="bg-white p-8 rounded-lg shadow w-96 space-y-4">
        <h1 className="text-2xl font-bold">Cambiar contraseña</h1>
        {message && <p className="text-green-700 text-sm">{message}</p>}
        <input className="w-full border rounded p-2" type="email" placeholder="Correo"
          value={email} onChange={(e) => setEmail(e.target.value)} required />
        <button className="w-full bg-blue-600 text-white rounded p-2">Enviar link</button>
        <Link className="text-blue-600 text-sm" to="/login">Volver</Link>
      </form>
    </div>
  );
}