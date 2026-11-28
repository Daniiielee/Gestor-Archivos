import { Router, Request, Response, NextFunction } from 'express';
import multer, { MulterError } from 'multer';
import archiver from 'archiver';
import { Readable } from 'stream';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../firebase';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { getSupabaseStorage } from '../supabase';

export const filesRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: (Number(process.env.MAX_FILE_MB) || 25) * 1024 * 1024 },
});

filesRouter.use(requireAuth);

function internalError(res: Response) {
  res.status(500).json({ error: 'Error interno' });
}

function sanitizeName(name: unknown): string {
  const value = typeof name === 'string' ? name : 'archivo';
  const cleaned = value
    .replace(/\.\./g, '')
    .replace(/[\/\\]/g, '_')
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
    .trim();
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : 'archivo';
}

filesRouter.post('/upload', (req: Request, res: Response, next: NextFunction) => {
  upload.single('file')(req, res, (error) => {
    if (error instanceof MulterError) {
      console.error('[files]', error.message);
      if (error.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Archivo demasiado grande' });
        return;
      }
      res.status(400).json({ error: 'Entrada inválida' });
      return;
    }
    if (error) {
      console.error('[files]', error instanceof Error ? error.message : error);
      next(error);
      return;
    }
    void handleUpload(req as AuthRequest, res);
  });
});

async function handleUpload(req: AuthRequest, res: Response) {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Falta el archivo' });
      return;
    }

    const uid = req.uid;
    const rawParentId = req.body?.parentId;
    const parentId = rawParentId === undefined || rawParentId === '' ? null : String(rawParentId);
    let ancestors: string[] = [];

    if (parentId) {
      const parent = await db.collection('nodes').doc(parentId).get();
      if (!parent.exists) {
        res.status(400).json({ error: 'La carpeta padre no existe' });
        return;
      }
      const data = parent.data();
      if (data?.type !== 'folder') {
        res.status(400).json({ error: 'parentId debe ser una carpeta' });
        return;
      }
      if (data.ownerId !== uid) {
        res.status(403).json({ error: 'La carpeta no pertenece al usuario' });
        return;
      }
      if (data.isDeleted !== false) {
        res.status(400).json({ error: 'La carpeta padre está borrada' });
        return;
      }
      ancestors = Array.isArray(data.ancestors) ? [...data.ancestors, parentId] : [parentId];
    }

    const id = db.collection('nodes').doc().id;
    const storagePath = `${uid}/${id}`;
    let uploaded = false;

    try {
      const storage = getSupabaseStorage();
      const { error: uploadError } = await storage.upload(storagePath, file.buffer, {
        contentType: file.mimetype,
        upsert: false,
      });
      if (uploadError) throw uploadError;
      uploaded = true;

      try {
        await db.collection('nodes').doc(id).create({
          name: file.originalname,
          type: 'file',
          parentId,
          ancestors,
          ownerId: uid,
          isDeleted: false,
          size: file.size,
          mimeType: file.mimetype,
          storagePath,
          createdAt: FieldValue.serverTimestamp(),
        });
      } catch (error) {
        if (uploaded) await storage.remove([storagePath]);
        console.error('[files]', error instanceof Error ? error.message : error);
        throw error;
      }

      res.status(201).json({ id });
    } catch (err) {
      console.error('[files]', err instanceof Error ? err.message : err);
      internalError(res);
    }
  } catch (err) {
    console.error('[files]', err instanceof Error ? err.message : err);
    internalError(res);
  }
}

filesRouter.get('/:id/download', async (req: Request, res: Response) => {
  try {
    const authReq = req as AuthRequest;
    const id = String(req.params.id);
    const nodeRef = await db.collection('nodes').doc(id).get();
    if (!nodeRef.exists) {
      res.status(404).json({ error: 'Archivo inexistente' });
      return;
    }

    const data = nodeRef.data();
    if (!data || data.isDeleted !== false || data.type !== 'file' || !data.storagePath) {
      res.status(404).json({ error: 'Archivo inexistente' });
      return;
    }
    if (!authReq.isAdmin && data.ownerId !== authReq.uid) {
      res.status(403).json({ error: 'Acceso denegado' });
      return;
    }

    const storage = getSupabaseStorage();
    const { data: signed, error } = await storage.createSignedUrl(data.storagePath, 60);
    if (error || !signed?.signedUrl) {
      internalError(res);
      return;
    }
    res.json({ url: signed.signedUrl });
  } catch (err) {
    console.error('[files]', err instanceof Error ? err.message : err);
    internalError(res);
  }
});

filesRouter.get('/:id/zip', async (req: Request, res: Response) => {
  try {
    const authReq = req as AuthRequest;
    const id = String(req.params.id);
    const folderRef = await db.collection('nodes').doc(id).get();
    if (!folderRef.exists) {
      res.status(404).json({ error: 'Carpeta inexistente' });
      return;
    }

    const folder = folderRef.data();
    if (!folder || folder.type !== 'folder' || folder.isDeleted !== false) {
      res.status(404).json({ error: 'Carpeta inexistente' });
      return;
    }
    if (!authReq.isAdmin && folder.ownerId !== authReq.uid) {
      res.status(403).json({ error: 'Acceso denegado' });
      return;
    }

    const snapshot = await db.collection('nodes')
      .where('ancestors', 'array-contains', id)
      .get();

    const ownerId = folder.ownerId as string;
    const deleted = new Set<string>();

    snapshot.forEach((doc) => {
      const data = doc.data();
      if (data.ownerId === ownerId && data.isDeleted === true) deleted.add(doc.id);
    });

    const active = new Map<string, any>();
    snapshot.forEach((doc) => {
      const data = doc.data();
      if (data.ownerId === ownerId && data.isDeleted === false) {
        active.set(doc.id, { id: doc.id, ...data });
      }
    });

    const resolvedPaths = new Map<string, string[]>();

    function buildPath(nodeId: string, visiting = new Set<string>): string[] | null {
      if (resolvedPaths.has(nodeId)) return resolvedPaths.get(nodeId)!;
      if (visiting.has(nodeId) || deleted.has(nodeId)) return null;
      visiting.add(nodeId);

      const node = active.get(nodeId);
      if (!node) return null;

      if (node.parentId === id) {
        const path = [sanitizeName(node.name)];
        resolvedPaths.set(nodeId, path);
        visiting.delete(nodeId);
        return path;
      }

      if (!node.parentId) return null;
      const parentPath = buildPath(node.parentId, visiting);
      if (!parentPath) return null;

      const path = [...parentPath, sanitizeName(node.name)];
      resolvedPaths.set(nodeId, path);
      visiting.delete(nodeId);
      return path;
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/zip');

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', () => {
      if (!res.headersSent) internalError(res);
      else res.destroy();
    });
    archive.pipe(res);

    const storage = getSupabaseStorage();
    for (const [nodeId, node] of active) {
      if (!Array.isArray(node.ancestors) || !node.ancestors.includes(id)) continue;

      const path = buildPath(nodeId);
      if (!path) continue;

      if (node.type === 'folder') {
        archive.append('', { name: path.join('/') + '/' });
      } else if (node.type === 'file' && node.storagePath) {
        const { data, error } = await storage.download(node.storagePath);
        if (error || !data) continue;
        const buffer = Buffer.from(await data.arrayBuffer());
        archive.append(Readable.from(buffer), { name: path.join('/') });
      }
    }

    void archive.finalize();
  } catch (err) {
    console.error('[files]', err instanceof Error ? err.message : err);
    if (!res.headersSent) internalError(res);
    else res.destroy();
  }
});
