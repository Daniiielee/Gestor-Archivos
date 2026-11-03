import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where, type QueryConstraint } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuthStore } from '../store/authStore';
import type { FileNode } from '../types/node';

interface Result {
  key: string;
  files: FileNode[];
  error: string;
}

export function useFiles(currentFolderId: string | null) {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const [result, setResult] = useState<Result | null>(null);
  const key = currentFolderId ?? 'root';

  useEffect(() => {
    if (!user) return;

    const constraints: QueryConstraint[] = [
      where('parentId', '==', currentFolderId),
      where('isDeleted', '==', false),
    ];
    if (role !== 'admin') constraints.push(where('ownerId', '==', user.uid));

    const unsubscribe = onSnapshot(
      query(collection(db, 'nodes'), ...constraints),
      (snap) => {
        const files = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as FileNode)
          .sort((a, b) =>
            a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1,
          );
        setResult({ key, files, error: '' });
      },
      (err) => {
        console.error(err);
        setResult({ key, files: [], error: 'No se pudo cargar el contenido de la carpeta.' });
      },
    );

    return unsubscribe;
  }, [user, role, currentFolderId, key]);

  const isCurrent = result?.key === key;
  return {
    files: isCurrent ? result.files : [],
    loading: !isCurrent,
    error: isCurrent ? result.error : '',
  };
}