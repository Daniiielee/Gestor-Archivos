import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import { auth } from './firebase';
import { filesRouter } from './routes/files';
import { adminRouter } from './routes/admin';
import { nodesRouter, copyHandler } from './routes/nodes';
import { requireAuth } from './middleware/auth';

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/set-admin', async (req, res) => {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_SET_ADMIN !== 'true') {
    res.status(404).json({ error: 'No encontrado' });
    return;
  }

  const secret = req.header('x-admin-secret');
  const expected = process.env.ADMIN_SECRET;
  if (!secret || !expected) {
    res.status(403).json({ error: 'No autorizado' });
    return;
  }

  const supplied = Buffer.from(secret, 'utf8');
  const required = Buffer.from(expected, 'utf8');
  const authorized = supplied.length === required.length && crypto.timingSafeEqual(supplied, required);
  if (!authorized) {
    res.status(403).json({ error: 'No autorizado' });
    return;
  }

  const { uid } = req.body ?? {};
  if (typeof uid !== 'string' || uid.trim().length === 0) {
    res.status(400).json({ error: 'Falta el uid' });
    return;
  }

  try {
    await auth.setCustomUserClaims(uid.trim(), { admin: true });
    res.json({ ok: true, message: `Usuario ${uid.trim()} ahora es administrador` });
  } catch {
    res.status(500).json({ error: 'No se pudo asignar el rol' });
  }
});

app.use('/api/files', filesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/nodes', nodesRouter);
app.post('/api/copy', requireAuth, copyHandler);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[error]', err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'Error interno' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});