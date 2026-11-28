import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { auth } from './firebase';
import { filesRouter } from './routes/files';

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Asigna el rol de administrador mediante Custom Claims
app.post('/api/set-admin', async (req, res) => {
  const secret = req.header('x-admin-secret');
  const { uid } = req.body ?? {};

  if (!secret || secret !== process.env.ADMIN_SECRET) {
    res.status(403).json({ error: 'No autorizado' });
    return;
  }
  if (!uid || typeof uid !== 'string') {
    res.status(400).json({ error: 'Falta el uid' });
    return;
  }

  try {
    await auth.setCustomUserClaims(uid, { admin: true });
    res.json({ ok: true, message: `Usuario ${uid} ahora es administrador` });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo asignar el rol' });
  }
});

app.use('/api/files', filesRouter);

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});