import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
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