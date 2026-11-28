import { Router, Request, Response } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../firebase';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { getSupabaseStorage } from '../supabase';

export const nodesRouter = Router();
nodesRouter.use(requireAuth);

type NodeData = Record<string, any> & { id: string };

function bad(res: Response, status: number, message: string) {
  res.status(status).json({ error: message });
}

async function getDestination(destinationId: unknown, uid: string) {
  if (destinationId === null || destinationId === undefined || destinationId === '') {
    return { id: null, ancestors: [] as string[] };
  }
  if (typeof destinationId !== 'string') return null;
  const doc = await db.collection('nodes').doc(destinationId).get();
  if (!doc.exists) return null;
  const data = doc.data();
  if (!data || data.ownerId !== uid || data.type !== 'folder' || data.isDeleted !== false) return null;
  return { id: destinationId, ancestors: Array.isArray(data.ancestors) ? data.ancestors as string[] : [] };
}

async function getSelected(ids: unknown, uid: string) {
  if (!Array.isArray(ids) || ids.length === 0) return null;
  const validIds = ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
  if (validIds.length === 0) return null;

  const unique = [...new Set(validIds)];
  const docs = await db.getAll(...unique.map((id) => db.collection('nodes').doc(id)));
  const selected = new Map<string, NodeData>();
  for (const doc of docs) {
    if (!doc.exists) continue;
    const data = doc.data();
    if (!data || data.ownerId !== uid || data.isDeleted !== false) continue;
    selected.set(doc.id, { id: doc.id, ...data });
  }
  if (selected.size === 0) return null;

  const roots = [...selected.values()].filter((node) =>
    !node.ancestors?.some((ancestor: string) => selected.has(ancestor)),
  );
  return roots;
}

async function getTree(rootId: string, uid: string) {
  const root = await db.collection('nodes').doc(rootId).get();
  if (!root.exists) return null;
  const rootData = root.data();
  if (!rootData || rootData.ownerId !== uid || rootData.isDeleted !== false) return null;

  const nodes = new Map<string, NodeData>([[rootId, { id: rootId, ...rootData }]]);
  const snapshot = await db.collection('nodes').where('ancestors', 'array-contains', rootId).get();
  snapshot.forEach((doc) => {
    const data = doc.data();
    if (data.ownerId === uid && data.isDeleted === false) {
      nodes.set(doc.id, { id: doc.id, ...data });
    }
  });
  return nodes;
}

function destinationOf(root: NodeData, destination: { id: string | null; ancestors: string[] }) {
  return {
    parentId: destination.id,
    ancestors: destination.id ? [...destination.ancestors, destination.id] : [],
  };
}

nodesRouter.post('/move', async (req: Request, res: Response) => {
  const authReq = req as AuthRequest;
  try {
    const roots = await getSelected(req.body?.ids, authReq.uid);
    if (!roots) return bad(res, 400, 'Selección inválida');

    const destination = await getDestination(req.body?.destinationId, authReq.uid);
    if (!destination) return bad(res, 400, 'Destino inválido');

    const updates = new Map<string, { parentId: string | null; ancestors: string[] }>();

    for (const root of roots) {
      if (destination.id === root.id || (destination.id && root.ancestors?.includes(destination.id))) {
        return bad(res, 400, 'No puedes mover una carpeta dentro de sí misma');
      }

      const tree = await getTree(root.id, authReq.uid);
      if (!tree) return bad(res, 400, 'Nodo inválido');
      if (destination.id && tree.has(destination.id)) {
        return bad(res, 400, 'No puedes mover una carpeta dentro de sí misma');
      }
      const rootPosition = destinationOf(root, destination);
      updates.set(root.id, rootPosition);

      for (const [nodeId, node] of tree) {
        if (nodeId === root.id) continue;
        if (!Array.isArray(node.ancestors)) continue;
        const rootIndex = node.ancestors.indexOf(root.id);
        if (rootIndex < 0) continue;
        const tail = node.ancestors.slice(rootIndex + 1);
        updates.set(nodeId, {
          parentId: node.parentId,
          ancestors: [...rootPosition.ancestors, root.id, ...tail],
        });
      }
    }

    // El padre inmediato de cada descendiente debe apuntar al nuevo camino.
    // Los árboles se recalculan preservando relaciones antiguas.
    for (const [nodeId, update] of updates) {
      if (nodeId === updates.keys().next().value) continue;
      void update;
    }

    // Recorre nuevamente los árboles para ajustar parentId y evitar referencias antiguas.
    const finalUpdates = new Map(updates);
    for (const root of roots) {
      const tree = await getTree(root.id, authReq.uid);
      if (!tree) continue;
      const rootUpdate = finalUpdates.get(root.id)!;
      const childrenByParent = new Map<string, NodeData[]>();
      for (const node of tree.values()) {
        if (node.id === root.id) continue;
        const parentId = typeof node.parentId === 'string' ? node.parentId : '';
        if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, []);
        childrenByParent.get(parentId)!.push(node);
      }

      const queue: Array<{ node: NodeData; ancestors: string[] }> = [{
        node: root,
        ancestors: rootUpdate.ancestors,
      }];
      while (queue.length) {
        const current = queue.shift()!;
        const children = childrenByParent.get(current.node.id) ?? [];
        for (const child of children) {
          const ancestors = [...current.ancestors, current.node.id];
          finalUpdates.set(child.id, { parentId: current.node.id, ancestors });
          queue.push({ node: child, ancestors });
        }
      }
    }

    let position = 0;
    const entries = [...finalUpdates.entries()].sort((a, b) => a[1].ancestors.length - b[1].ancestors.length);
    for (let i = 0; i < entries.length; i += 400) {
      const batch = db.batch();
      for (const [nodeId, update] of entries.slice(i, i + 400)) {
        batch.update(db.collection('nodes').doc(nodeId), update);
      }
      await batch.commit();
      position += entries.slice(i, i + 400).length;
    }

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Error interno' });
  }
});

async function copyTree(req: Request, res: Response) {
  const authReq = req as AuthRequest;
  try {
    const roots = await getSelected(req.body?.ids, authReq.uid);
    if (!roots) return bad(res, 400, 'Selección inválida');

    const destination = await getDestination(req.body?.destinationId, authReq.uid);
    if (!destination) return bad(res, 400, 'Destino inválido');

    const newIds: string[] = [];
    const createdDocs: string[] = [];
    const uploadedPaths: string[] = [];

    try {
      const storage = getSupabaseStorage();

      for (const root of roots) {
        if (destination.id === root.id || (destination.id && root.ancestors?.includes(destination.id))) {
          return bad(res, 400, 'No puedes copiar una carpeta dentro de sí misma');
        }

        const tree = await getTree(root.id, authReq.uid);
        if (!tree) return bad(res, 400, 'Nodo inválido');
        if (destination.id && tree.has(destination.id)) {
          return bad(res, 400, 'No puedes copiar una carpeta dentro de sí misma');
        }

        const oldToNew = new Map<string, string>();
        const newAncestors = new Map<string, string[]>();
        const ordered = [...tree.values()].sort((a, b) =>
          (a.ancestors?.length ?? 0) - (b.ancestors?.length ?? 0),
        );

        for (const node of ordered) {
          const newId = db.collection('nodes').doc().id;
          oldToNew.set(node.id, newId);
          newIds.push(newId);

          let parentId: string | null;
          let ancestors: string[];
          if (node.id === root.id) {
            parentId = destination.id;
            ancestors = destination.id ? [...destination.ancestors, destination.id] : [];
          } else {
            const parentIdOld = typeof node.parentId === 'string' ? node.parentId : null;
            if (parentIdOld && oldToNew.has(parentIdOld)) {
              parentId = oldToNew.get(parentIdOld)!;
              ancestors = [...(newAncestors.get(parentIdOld) ?? []), parentId];
            } else {
              parentId = destination.id;
              ancestors = destination.id ? [...destination.ancestors, destination.id] : [];
            }
          }
          newAncestors.set(node.id, ancestors);

          let storagePath: string | undefined;
          if (node.type === 'file' && node.storagePath) {
            storagePath = `${authReq.uid}/${newId}`;
            const downloaded = await storage.download(node.storagePath);
            if (downloaded.error || !downloaded.data) throw new Error('storage_download');
            const buffer = Buffer.from(await downloaded.data.arrayBuffer());
            const uploaded = await storage.upload(storagePath, buffer, {
              contentType: node.mimeType,
              upsert: false,
            });
            if (uploaded.error) throw new Error('storage_upload');
            uploadedPaths.push(storagePath);
          }

          const document: Record<string, any> = {
            name: node.name,
            type: node.type,
            parentId,
            ancestors,
            ownerId: authReq.uid,
            isDeleted: false,
            size: node.size,
            mimeType: node.mimeType,
            createdAt: FieldValue.serverTimestamp(),
          };
          if (storagePath) document.storagePath = storagePath;

          await db.collection('nodes').doc(newId).create(document);
          createdDocs.push(newId);
        }
      }

      res.json({ ids: newIds });
    } catch {
      if (createdDocs.length) {
        const batch = db.batch();
        for (const id of createdDocs) batch.delete(db.collection('nodes').doc(id));
        await batch.commit().catch(() => undefined);
      }
      if (uploadedPaths.length) {
        await storageRemove(uploadedPaths);
      }
      res.status(500).json({ ok: false, step: 'copy' });
    }
  } catch {
    res.status(500).json({ ok: false, step: 'copy' });
  }
}

async function storageRemove(paths: string[]) {
  if (!paths.length) return;
  try {
    const storage = getSupabaseStorage();
    for (let i = 0; i < paths.length; i += 100) {
      await storage.remove(paths.slice(i, i + 100));
    }
  } catch {
    // La compensación es mejor esfuerzo.
  }
}

nodesRouter.post('/copy', copyTree);

export async function copyHandler(req: Request, res: Response) {
  return copyTree(req, res);
}

nodesRouter.delete('/:id/permanent', async (req: Request, res: Response) => {
  const authReq = req as AuthRequest;
  try {
    const id = String(req.params.id);
    if (!id) return bad(res, 400, 'UID inválido');

    const root = await db.collection('nodes').doc(id).get();
    if (!root.exists) return bad(res, 404, 'Nodo inexistente');
    const rootData = root.data();
    if (!rootData || rootData.ownerId !== authReq.uid) return bad(res, 403, 'Acceso denegado');
    if (rootData.isDeleted !== true) return bad(res, 400, 'El nodo no está en la papelera');

    const docs = new Map<string, any>([[root.id, root]]);
    const snapshot = await db.collection('nodes').where('ancestors', 'array-contains', id).get();
    snapshot.forEach((doc) => {
      const data = doc.data();
      if (data.ownerId === authReq.uid) docs.set(doc.id, doc);
    });

    const storagePaths = [...docs.values()].map((doc) => doc.data().storagePath)
      .filter((path): path is string => typeof path === 'string' && path.length > 0);

    try {
      const storage = getSupabaseStorage();
      for (let i = 0; i < storagePaths.length; i += 100) {
        const { error } = await storage.remove(storagePaths.slice(i, i + 100));
        if (error) {
          res.status(500).json({ ok: false, step: 'storage' });
          return;
        }
      }
    } catch {
      res.status(500).json({ ok: false, step: 'storage' });
      return;
    }

    try {
      const refs = [...docs.values()];
      for (let i = 0; i < refs.length; i += 400) {
        const batch = db.batch();
        for (const doc of refs.slice(i, i + 400)) batch.delete(doc.ref);
        await batch.commit();
      }
    } catch {
      res.status(500).json({ ok: false, step: 'firestore' });
      return;
    }

    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, step: 'internal' });
  }
});
