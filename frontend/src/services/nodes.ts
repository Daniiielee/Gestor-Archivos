import { addDoc, collection, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { apiFetch, apiJson } from '../config/api';
import type { FileNode } from '../types/node';

const nodesRef = collection(db, 'nodes');

interface CreateFolderParams {
  name: string;
  parent: FileNode | null;
  ownerId: string;
}

export function createFolder({ name, parent, ownerId }: CreateFolderParams) {
  return addDoc(nodesRef, {
    name: name.trim(),
    type: 'folder',
    parentId: parent ? parent.id : null,
    ancestors: parent ? [...parent.ancestors, parent.id] : [],
    ownerId,
    isDeleted: false,
    createdAt: serverTimestamp(),
  });
}

export function renameNode(id: string, newName: string) {
  return updateDoc(doc(db, 'nodes', id), { name: newName.trim() });
}

// Papelera lógica: no se borra el documento
export function moveToTrash(id: string) {
  return updateDoc(doc(db, 'nodes', id), { isDeleted: true });
}

export function moveNodes(ids: string[], destinationId: string | null) {
  return apiFetch('/api/nodes/move', {
    method: 'POST',
    body: JSON.stringify({ ids, destinationId }),
  });
}

export function copyNodes(ids: string[], destinationId: string | null) {
  return apiJson<{ ids: string[] }>('/api/copy', {
    method: 'POST',
    body: JSON.stringify({ ids, destinationId }),
  });
}

export async function restoreNode(node: FileNode) {
  const nodeRef = doc(db, 'nodes', node.id);
  if (node.parentId) {
    const parentRef = doc(db, 'nodes', node.parentId);
    const parent = await getDoc(parentRef);
    if (parent.exists()) {
      const data = parent.data();
      if (data.type === 'folder' && data.isDeleted === false) {
        const ancestors = Array.isArray(data.ancestors) ? [...data.ancestors, parent.id] : [parent.id];
        await updateDoc(nodeRef, { isDeleted: false, parentId: parent.id, ancestors });
        return;
      }
    }
  }
  await updateDoc(nodeRef, { isDeleted: false, parentId: null, ancestors: [] });
}

export function permanentDelete(id: string) {
  return apiFetch(`/api/nodes/${encodeURIComponent(id)}/permanent`, { method: 'DELETE' });
}