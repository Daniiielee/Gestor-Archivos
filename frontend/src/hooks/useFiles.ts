import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import type { FileNode } from '../types/node';

interface Result {
  key: string;
  files: FileNode[];
  error: string;
}

export function useFiles(folderId: string | null, ownerId: string) {
  const [result, setResult] = useState<Result | null>(null);
  const key = `${ownerId}:${folderId ?? 'root'}`;

  useEffect(() => {
    if (!ownerId) return;

    const unsubscribe = onSnapshot(
      query(
        collection(db, 'nodes'),
        where('ownerId', '==', ownerId),
        where('parentId', '==', folderId),
        where('isDeleted', '==', false),
      ),
      (snap) => {
        const files = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as FileNode)
          .sort((a, b) =>
            a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1,
          );
        setResult({ key, files, error: '' });
      },
      () => setResult({ key, files: [], error: 'No se pudo cargar el contenido de la carpeta.' }),
    );

    return unsubscribe;
  }, [ownerId, folderId, key]);

  const isCurrent = result?.key === key;
  return {
    files: isCurrent ? result.files : [],
    loading: !isCurrent,
    error: isCurrent ? result.error : '',
  };
}