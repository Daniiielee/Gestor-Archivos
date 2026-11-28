import { Router, Request, Response } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { auth, db } from '../firebase';
import { AuthRequest, requireAuth, requireAdmin } from '../middleware/auth';
import { getSupabaseStorage } from '../supabase';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/users', async (_req: Request, res: Response) => {
  try {
    const users: any[] = [];
    let nextPageToken: string | undefined;

    do {
      const page = await auth.listUsers(1000, nextPageToken);
      for (const user of page.users) {
        users.push({
          uid: user.uid,
          email: user.email ?? null,
          disabled: user.disabled,
          isAdmin: user.customClaims?.admin === true,
          emailVerified: user.emailVerified,
          createdAt: user.metadata.creationTime,
        });
      }
      nextPageToken = page.pageToken;
    } while (nextPageToken);

    res.json({ users });
  } catch {
    res.status(500).json({ error: 'Error interno' });
  }
});

function validateUid(req: Request, res: Response): string | null {
  const uid = String(req.params.uid ?? '').trim();
  if (!uid) {
    res.status(400).json({ error: 'UID inválido' });
    return null;
  }
  return uid;
}

async function getUserOr404(uid: string, res: Response) {
  try {
    return await auth.getUser(uid);
  } catch (error: any) {
    if (error?.code === 'auth/user-not-found') {
      res.status(404).json({ error: 'Usuario inexistente' });
      return null;
    }
    throw error;
  }
}

adminRouter.post('/users/:uid/block', async (req: Request, res: Response) => {
  const uid = validateUid(req, res);
  if (!uid) return;

  try {
    const current = req as AuthRequest;
    if (uid === current.uid) {
      res.status(403).json({ error: 'No puedes bloquearte a ti mismo' });
      return;
    }

    const user = await getUserOr404(uid, res);
    if (!user) return;
    if (user.customClaims?.admin === true) {
      res.status(403).json({ error: 'No puedes bloquear a otro administrador' });
      return;
    }

    await auth.updateUser(uid, { disabled: true });
    await auth.revokeRefreshTokens(uid);
    await db.collection('blocked').doc(uid).set({ blockedAt: FieldValue.serverTimestamp() });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Error interno' });
  }
});

adminRouter.post('/users/:uid/unblock', async (req: Request, res: Response) => {
  const uid = validateUid(req, res);
  if (!uid) return;

  try {
    const user = await getUserOr404(uid, res);
    if (!user) return;

    await auth.updateUser(uid, { disabled: false });
    await db.collection('blocked').doc(uid).delete();
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Error interno' });
  }
});

adminRouter.delete('/users/:uid', async (req: Request, res: Response) => {
  const uid = validateUid(req, res);
  if (!uid) return;

  const fail = (step: string) => {
    res.status(500).json({ ok: false, step });
  };

  try {
    const current = req as AuthRequest;
    if (uid === current.uid) {
      res.status(403).json({ error: 'No puedes eliminarte a ti mismo' });
      return;
    }

    let user;
    try {
      user = await auth.getUser(uid);
    } catch (error: any) {
      if (error?.code === 'auth/user-not-found') {
        res.status(404).json({ error: 'Usuario inexistente' });
        return;
      }
      fail('lookup');
      return;
    }

    if (user.customClaims?.admin === true) {
      res.status(403).json({ error: 'No puedes eliminar a otro administrador' });
      return;
    }

    // (a) Bloquear primero, revocar tokens y marcar el bloqueo.
    try {
      await auth.updateUser(uid, { disabled: true });
      await auth.revokeRefreshTokens(uid);
      await db.collection('blocked').doc(uid).set({ blockedAt: FieldValue.serverTimestamp() });
    } catch {
      fail('block');
      return;
    }

    // (b) Consultar todos los nodos propiedad del usuario.
    let snapshot;
    try {
      snapshot = await db.collection('nodes').where('ownerId', '==', uid).get();
    } catch {
      fail('lookup_nodes');
      return;
    }

    const documents = snapshot.docs;

    // (c) Borrar archivos de Supabase en lotes de 100.
    const storagePaths = documents
      .map((doc) => doc.data().storagePath)
      .filter((value): value is string => typeof value === 'string' && value.length > 0);

    const storage = getSupabaseStorage();
    let partialFailures = 0;
    try {
      for (let i = 0; i < storagePaths.length; i += 100) {
        const batchPaths = storagePaths.slice(i, i + 100);
        const { error } = await storage.remove(batchPaths);
        if (error) partialFailures += batchPaths.length;
      }
    } catch {
      fail('storage');
      return;
    }

    if (partialFailures > 0) {
      res.status(500).json({ ok: false, step: 'storage', partialFailures });
      return;
    }

    // (d) Borrar documentos de nodes en lotes de máximo 400.
    try {
      for (let i = 0; i < documents.length; i += 400) {
        const batch = db.batch();
        for (const doc of documents.slice(i, i + 400)) {
          batch.delete(doc.ref);
        }
        await batch.commit();
      }
    } catch {
      fail('firestore');
      return;
    }

    // (e) Eliminar la identidad; conservar blocked/{uid}.
    try {
      await auth.deleteUser(uid);
    } catch {
      fail('auth_delete');
      return;
    }

    res.json({ ok: true });
  } catch {
    fail('internal');
  }
});
