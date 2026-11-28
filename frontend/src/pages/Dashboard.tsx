import { useEffect, useState, type FormEvent, type ChangeEvent } from 'react';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuthStore } from '../store/authStore';
import { useClipboardStore } from '../store/clipboardStore';
import { useFiles } from '../hooks/useFiles';
import { useAdminUsers } from '../hooks/useAdminUsers';
import { createFolder, renameNode, moveToTrash, restoreNode, moveNodes, copyNodes, permanentDelete } from '../services/nodes';
import { downloadNode, uploadFile } from '../services/files';
import Breadcrumb from '../components/Breadcrumb';
import type { FileNode } from '../types/node';

export default function Dashboard() {
  const { user, role, logout } = useAuthStore();
  const { users } = useAdminUsers();
  const clipboard = useClipboardStore();
  const [unitOwnerId, setUnitOwnerId] = useState(user?.uid ?? '');
  const [path, setPath] = useState<FileNode[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [uploadStatus, setUploadStatus] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<FileNode[]>([]);
  const [searchError, setSearchError] = useState('');
  const [trashView, setTrashView] = useState(false);
  const [trashNodes, setTrashNodes] = useState<FileNode[]>([]);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [trashError, setTrashError] = useState('');

  const currentFolder = path.length > 0 ? path[path.length - 1] : null;
  const ownUnit = unitOwnerId === user?.uid;
  const { files, loading, error: loadError } = useFiles(currentFolder?.id ?? null, unitOwnerId);

  useEffect(() => {
    setSelected(new Set());
  }, [unitOwnerId, currentFolder?.id, user?.uid]);

  useEffect(() => {
    if (!unitOwnerId) return;
    const q = query(collection(db, 'nodes'), where('ownerId', '==', unitOwnerId), where('isDeleted', '==', true));
    const unsubscribe = onSnapshot(q, (snap) => {
      const deleted = snap.docs.map((item) => ({ id: item.id, ...item.data() }) as FileNode);
      const deletedIds = new Set(deleted.map((node) => node.id));
      setDeletedIds(deletedIds);
      setTrashNodes(deleted.filter((node) =>
        !node.ancestors?.some((ancestor) => deletedIds.has(ancestor)),
      ));
      setTrashError('');
    }, (err) => setTrashError(err.message.includes('index') ? 'Firestore requiere un índice para esta consulta.' : 'No se pudo cargar la papelera.'));
    return unsubscribe;
  }, [unitOwnerId]);

  useEffect(() => {
    if (!unitOwnerId) return;
    const constraints = [
      where('ownerId', '==', unitOwnerId),
      where('isDeleted', '==', false),
      ...(currentFolder ? [where('ancestors', 'array-contains', currentFolder.id)] : []),
    ];
    const unsubscribe = onSnapshot(query(collection(db, 'nodes'), ...constraints), (snap) => {
      const active = snap.docs.map((item) => ({ id: item.id, ...item.data() }) as FileNode);
      const term = search.trim().toLocaleLowerCase();
      setSearchResults(active.filter((node) =>
        (!term || node.name.toLocaleLowerCase().includes(term))
        && !node.ancestors?.some((ancestor) => deletedIds.has(ancestor)),
      ).sort((a, b) => a.name.localeCompare(b.name)));
      setSearchError('');
    }, (err) => setSearchError(err.message.includes('index') ? 'Firestore requiere un índice para esta consulta.' : 'No se pudo buscar.'));
    return unsubscribe;
  }, [unitOwnerId, currentFolder?.id, search, deletedIds]);

  const changeUnit = (ownerId: string) => {
    clipboard.clear();
    setUnitOwnerId(ownerId);
    setPath([]);
  };

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !ownUnit || !name.trim()) return;
    setError('');
    try {
      await createFolder({ name, parent: currentFolder, ownerId: user.uid });
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la carpeta.');
    }
  };

  const handleUploads = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!ownUnit) return;
    for (const file of selectedFiles) {
      setUploadStatus((current) => ({ ...current, [file.name]: 'Subiendo...' }));
      try {
        await uploadFile(file, currentFolder?.id ?? null);
        setUploadStatus((current) => ({ ...current, [file.name]: 'Completado' }));
      } catch (err) {
        setUploadStatus((current) => ({ ...current, [file.name]: err instanceof Error ? err.message : 'Error' }));
      }
    }
  };

  const toggleSelected = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const copySelected = (mode: 'copy' | 'cut') => {
    if (!ownUnit || selected.size === 0) return;
    clipboard.setClipboard([...selected], mode, unitOwnerId);
  };

  const paste = async () => {
    if (!ownUnit || clipboard.mode === null || clipboard.ownerId !== unitOwnerId || clipboard.ids.length === 0) return;
    setError('');
    try {
      if (clipboard.mode === 'copy') await copyNodes(clipboard.ids, currentFolder?.id ?? null);
      else await moveNodes(clipboard.ids, currentFolder?.id ?? null);
      clipboard.clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo pegar.');
    }
  };

  const handleRename = async (node: FileNode) => {
    if (!ownUnit) return;
    const newName = window.prompt('Nuevo nombre', node.name)?.trim();
    if (!newName || newName === node.name) return;
    try { await renameNode(node.id, newName); } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo renombrar.'); }
  };

  const handleDelete = async (node: FileNode) => {
    if (!window.confirm(`¿Mover "${node.name}" a la papelera?`)) return;
    try { await moveToTrash(node.id); } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo eliminar.'); }
  };

  const openFolder = (node: FileNode) => {
    if (node.type === 'folder') setPath([...path, node]);
  };

  const navigateSearchResult = async (node: FileNode) => {
    setSearch('');
    const targetId = node.type === 'folder' ? node.id : node.parentId;
    if (!targetId) {
      setPath([]);
      return;
    }
    const chain: FileNode[] = [];
    let currentId: string | null = targetId;
    const guard = new Set<string>();
    while (currentId && !guard.has(currentId)) {
      guard.add(currentId);
      const snap = await getDoc(doc(db, 'nodes', currentId));
      if (!snap.exists()) break;
      chain.unshift({ id: snap.id, ...snap.data() } as FileNode);
      currentId = chain[0].parentId;
    }
    setPath(chain);
  };

  const navigateTo = (index: number) => setPath(index < 0 ? [] : path.slice(0, index + 1));

  const formatSize = (size?: number) => size === undefined ? '' : size < 1024 * 1024
    ? `${(size / 1024).toFixed(1)} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5">
      <header className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold">Gestor de Archivos</h1><p className="text-sm text-gray-600">{user?.email} · {role === 'admin' ? 'Administrador' : 'Estándar'}</p></div>
        <div className="flex gap-3">
          {role === 'admin' && <a href="/admin/users" className="border rounded px-4 py-2 text-sm">Usuarios</a>}
          <button onClick={logout} className="bg-red-600 text-white rounded px-4 py-2 text-sm">Cerrar sesión</button>
        </div>
      </header>

      {role === 'admin' && (
        <label className="flex items-center gap-2 text-sm">Unidad:
          <select className="border rounded p-2" value={unitOwnerId} onChange={(e) => changeUnit(e.target.value)}>
            {user && <option value={user.uid}>Mi unidad ({user.email})</option>}
            {users.filter((item) => item.uid !== user?.uid).map((item) => <option key={item.uid} value={item.uid}>{item.email ?? item.uid}</option>)}
          </select>
        </label>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        <button className={`border rounded px-3 py-2 ${trashView ? '' : 'bg-gray-100'}`} onClick={() => setTrashView(false)}>Unidad</button>
        <button className={`border rounded px-3 py-2 ${trashView ? 'bg-gray-100' : ''}`} onClick={() => setTrashView(true)}>Papelera</button>
      </div>

      {!trashView && <>
        <Breadcrumb items={path} onNavigate={navigateTo} />

        <input className="w-full border rounded p-2" placeholder="Buscar en esta carpeta y sus subcarpetas" value={search} onChange={(e) => setSearch(e.target.value)} />
        {searchError && <p className="text-red-600 text-sm">{searchError}</p>}
        {search.trim() && searchResults.length > 0 && (
          <div className="border rounded bg-white p-2"><p className="text-sm text-gray-600 mb-2">Resultados</p>{searchResults.map((node) => (
            <button key={node.id} className="block w-full text-left px-2 py-1 hover:bg-gray-50" onClick={() => void navigateSearchResult(node)}>{node.type === 'folder' ? '📁' : '📄'} {node.name}</button>
          ))}</div>
        )}

        {ownUnit && <div className="space-y-3">
          <form onSubmit={handleCreateFolder} className="flex gap-2">
            <input className="flex-1 border rounded p-2" placeholder="Nombre de la carpeta" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="bg-blue-600 text-white rounded px-4">Nueva carpeta</button>
          </form>
          <label className="inline-block border rounded px-4 py-2 cursor-pointer">Subir archivos<input type="file" multiple className="hidden" onChange={(e) => void handleUploads(e)} /></label>
          {Object.entries(uploadStatus).map(([filename, status]) => <p key={filename} className="text-sm">{filename}: {status}</p>)}
          <div className="flex flex-wrap gap-2">
            <button disabled={selected.size === 0} className="border rounded px-3 py-1 disabled:opacity-40" onClick={() => copySelected('copy')}>Copiar</button>
            <button disabled={selected.size === 0} className="border rounded px-3 py-1 disabled:opacity-40" onClick={() => copySelected('cut')}>Cortar</button>
            <button disabled={clipboard.mode === null || clipboard.ownerId !== unitOwnerId} className="border rounded px-3 py-1 disabled:opacity-40" onClick={() => void paste()}>Pegar</button>
          </div>
        </div>}

        {(error || loadError) && <p className="text-red-600 text-sm">{error || loadError}</p>}

        <ul className="bg-white rounded-lg shadow divide-y">
          {loading && <li className="p-4 text-gray-500">Cargando...</li>}
          {!loading && files.length === 0 && <li className="p-4 text-gray-500">Esta carpeta está vacía.</li>}
          {files.map((node) => (
            <li key={node.id} onDoubleClick={() => openFolder(node)} className={`flex items-center justify-between p-3 ${node.type === 'folder' ? 'cursor-pointer hover:bg-gray-50' : ''}`}>
              <span className="flex items-center gap-2">
                {ownUnit && <input type="checkbox" checked={selected.has(node.id)} onChange={() => toggleSelected(node.id)} />}
                {node.type === 'folder' ? '📁' : '📄'} {node.name}
                {node.type === 'file' && <small className="text-gray-500">{formatSize(node.size)}</small>}
              </span>
              <span className="flex gap-3 text-sm">
                <button onClick={() => void downloadNode(node).catch((err) => setError(err.message))} className="text-green-700">Descargar</button>
                {ownUnit && <button onClick={() => void handleRename(node)} className="text-blue-600">Renombrar</button>}
                <button onClick={() => void handleDelete(node)} className="text-red-600">Papelera</button>
              </span>
            </li>
          ))}
        </ul>
      </>}

      {trashView && <>
        <h2 className="text-xl font-semibold">Papelera</h2>
        {trashError && <p className="text-red-600 text-sm">{trashError}</p>}
        <ul className="bg-white rounded-lg shadow divide-y">
          {trashNodes.length === 0 && <li className="p-4 text-gray-500">La papelera está vacía.</li>}
          {trashNodes.map((node) => (
            <li key={node.id} className="flex items-center justify-between p-3">
              <span>{node.type === 'folder' ? '📁' : '📄'} {node.name}</span>
              <span className="flex gap-3 text-sm">
                {ownUnit && <button className="text-blue-600" onClick={() => void restoreNode(node).catch((err) => setTrashError(err.message))}>Restaurar</button>}
                {ownUnit && <button className="text-red-600" onClick={() => { if (window.confirm(`¿Eliminar definitivamente "${node.name}"?`)) void permanentDelete(node.id).catch((err) => setTrashError(err.message)); }}>Eliminar definitivamente</button>}
              </span>
            </li>
          ))}
        </ul>
      </>}
    </div>
  );
}