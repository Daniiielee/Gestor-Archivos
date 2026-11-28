import { useState, type FormEvent, type ChangeEvent } from 'react';
import { useAuthStore } from '../store/authStore';
import { useFiles } from '../hooks/useFiles';
import { useAdminUsers } from '../hooks/useAdminUsers';
import { createFolder, renameNode, moveToTrash } from '../services/nodes';
import { downloadNode, uploadFile } from '../services/files';
import Breadcrumb from '../components/Breadcrumb';
import type { FileNode } from '../types/node';

export default function Dashboard() {
  const { user, role, logout } = useAuthStore();
  const { users } = useAdminUsers();
  const [unitOwnerId, setUnitOwnerId] = useState(user?.uid ?? '');
  const [path, setPath] = useState<FileNode[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [uploadStatus, setUploadStatus] = useState<Record<string, string>>({});

  const currentFolder = path.length > 0 ? path[path.length - 1] : null;
  const ownUnit = unitOwnerId === user?.uid;
  const { files, loading, error: loadError } = useFiles(currentFolder?.id ?? null, unitOwnerId);

  const changeUnit = (ownerId: string) => {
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
    } catch {
      setError('No se pudo crear la carpeta.');
    }
  };

  const handleUploads = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!ownUnit) return;

    for (const file of selected) {
      setUploadStatus((current) => ({ ...current, [file.name]: 'Subiendo...' }));
      try {
        await uploadFile(file, currentFolder?.id ?? null);
        setUploadStatus((current) => ({ ...current, [file.name]: 'Completado' }));
      } catch (err) {
        setUploadStatus((current) => ({
          ...current,
          [file.name]: err instanceof Error ? err.message : 'Error',
        }));
      }
    }
  };

  const handleRename = async (node: FileNode) => {
    if (!ownUnit) return;
    const newName = window.prompt('Nuevo nombre', node.name)?.trim();
    if (!newName || newName === node.name) return;
    try { await renameNode(node.id, newName); } catch { setError('No se pudo renombrar.'); }
  };

  const handleDelete = async (node: FileNode) => {
    if (!window.confirm(`¿Mover "${node.name}" a la papelera?`)) return;
    try { await moveToTrash(node.id); } catch { setError('No se pudo eliminar.'); }
  };

  const openFolder = (node: FileNode) => {
    if (node.type === 'folder') setPath([...path, node]);
  };

  const navigateTo = (index: number) => setPath(index < 0 ? [] : path.slice(0, index + 1));

  const formatSize = (size?: number) => size === undefined
    ? ''
    : size < 1024 * 1024
      ? `${(size / 1024).toFixed(1)} KB`
      : `${(size / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Gestor de Archivos</h1>
          <p className="text-sm text-gray-600">{user?.email} · {role === 'admin' ? 'Administrador' : 'Estándar'}</p>
        </div>
        <div className="flex gap-3">
          {role === 'admin' && (
            <a href="/admin/users" className="border rounded px-4 py-2 text-sm">Usuarios</a>
          )}
          <button onClick={logout} className="bg-red-600 text-white rounded px-4 py-2 text-sm">Cerrar sesión</button>
        </div>
      </header>

      {role === 'admin' && (
        <label className="flex items-center gap-2 text-sm">
          Unidad:
          <select className="border rounded p-2" value={unitOwnerId} onChange={(e) => changeUnit(e.target.value)}>
            {user && <option value={user.uid}>Mi unidad ({user.email})</option>}
            {users.filter((item) => item.uid !== user?.uid).map((item) => (
              <option key={item.uid} value={item.uid}>{item.email ?? item.uid}</option>
            ))}
          </select>
        </label>
      )}

      <Breadcrumb items={path} onNavigate={navigateTo} />

      {ownUnit && (
        <div className="space-y-3">
          <form onSubmit={handleCreateFolder} className="flex gap-2">
            <input className="flex-1 border rounded p-2" placeholder="Nombre de la carpeta" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="bg-blue-600 text-white rounded px-4">Nueva carpeta</button>
          </form>
          <label className="inline-block border rounded px-4 py-2 cursor-pointer">
            Subir archivos
            <input type="file" multiple className="hidden" onChange={(e) => void handleUploads(e)} />
          </label>
          {Object.entries(uploadStatus).map(([filename, status]) => (
            <p key={filename} className="text-sm">{filename}: {status}</p>
          ))}
        </div>
      )}

      {(error || loadError) && <p className="text-red-600 text-sm">{error || loadError}</p>}

      <ul className="bg-white rounded-lg shadow divide-y">
        {loading && <li className="p-4 text-gray-500">Cargando...</li>}
        {!loading && files.length === 0 && <li className="p-4 text-gray-500">Esta carpeta está vacía.</li>}
        {files.map((node) => (
          <li key={node.id} onDoubleClick={() => openFolder(node)} className={`flex items-center justify-between p-3 ${node.type === 'folder' ? 'cursor-pointer hover:bg-gray-50' : ''}`}>
            <span>
              {node.type === 'folder' ? '📁' : '📄'} {node.name}
              {node.type === 'file' && <small className="ml-2 text-gray-500">{formatSize(node.size)}</small>}
            </span>
            <span className="flex gap-3 text-sm">
              {node.type === 'file' || node.type === 'folder' ? (
                <button onClick={() => void downloadNode(node).catch((err) => setError(err.message))} className="text-green-700">Descargar</button>
              ) : null}
              {ownUnit && <button onClick={() => void handleRename(node)} className="text-blue-600">Renombrar</button>}
              <button onClick={() => void handleDelete(node)} className="text-red-600">Papelera</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}