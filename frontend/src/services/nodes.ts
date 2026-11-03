import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import type { FileNode, NodeType } from '../types/node';

const nodesRef = collection(db, 'nodes');

interface CreateParams {
  name: string;
  type: NodeType;
  parent: FileNode | null; // carpeta actual (null = raíz)
  ownerId: string;
}

export function createNode({ name, type, parent, ownerId }: CreateParams) {
  return addDoc(nodesRef, {
    name: name.trim(),
    type,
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