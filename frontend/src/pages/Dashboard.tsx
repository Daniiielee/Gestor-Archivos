import { useState, type FormEvent } from 'react';
import { useAuthStore } from '../store/authStore';
import { useFiles } from '../hooks/useFiles';
import { createNode, renameNode, moveToTrash } from '../services/nodes';
import Breadcrumb from '../components/Breadcrumb';
import type { FileNode, NodeType } from '../types/node';

export default function Dashboard() {
  const { user, role, logout } = useAuthStore();
  const [path, setPath] = useState<FileNode[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const currentFolder = path.length > 0 ? path[path.length - 1] : null;
  const { files, loading, error: loadError } = useFiles(currentFolder?.id ?? null);

  const handleCreate = async (type: NodeType) => {
    if (!user || !name.trim()) return;
    setError('');
    try {
      await createNode({ name, type, parent: currentFolder, ownerId: user.uid });
      setName('');
    } catch {
      setError('No se pudo crear el elemento.');
    }
  };

  const handleRename = async (node: FileNode) => {
    const newName = window.prompt('Nuevo nombre', node.name)?.trim();
    if (!newName || newName === node.name) return;
    try {
      await renameNode(node.id, newName);
    } catch {
      setError('No se pudo renombrar.');
    }
  };

  const handleDelete = async (node: FileNode) => {
    if (!window.confirm(`¿Mover "${node.name}" a la papelera?`)) return;
    try {
      await moveToTrash(node.id);
    } catch {
      setError('No se pudo eliminar.');
    }
  };

  const openFolder = (node: FileNode) => {
    if (node.type === 'folder') setPath([...path, node]);
  };

  const navigateTo = (index: number) => setPath(path.slice(0, index + 1));

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-5">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Gestor de Archivos</h1>
          <p className="text-sm text-gray-600">
            {user?.email} · <span className="font-medium">{role === 'admin' ? 'Administrador' : 'Estándar'}</span>
          </p>
        </div>
        <button onClick={logout} className="bg-red-600 text-white rounded px-4 py-2 text-sm">
          Cerrar sesión
        </button>
      </header>

      <Breadcrumb path={path} onNavigate={navigateTo} />

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void handleCreate('folder');
        }}
        className="flex gap-2"
      >
        <input
          className="flex-1 border rounded p-2"
          placeholder="Nombre del nuevo elemento"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="bg-blue-600 text-white rounded px-4">Nueva carpeta</button>
        <button
          type="button"
          onClick={() => void handleCreate('file')}
          className="border rounded px-4"
        >
          Nuevo archivo
        </button>
      </form>

      {(error || loadError) && <p className="text-red-600 text-sm">{error || loadError}</p>}

      <ul className="bg-white rounded-lg shadow divide-y">
        {loading && <li className="p-4 text-gray-500">Cargando...</li>}
        {!loading && files.length === 0 && (
          <li className="p-4 text-gray-500">Esta carpeta está vacía.</li>
        )}
        {files.map((node) => (
          <li
            key={node.id}
            onDoubleClick={() => openFolder(node)}
            className={`flex items-center justify-between p-3 select-none ${
              node.type === 'folder' ? 'cursor-pointer hover:bg-gray-50' : ''
            }`}
          >
            <span>
              {node.type === 'folder' ? '📁' : '📄'} {node.name}
            </span>
            <span className="flex gap-3 text-sm">
              <button onClick={() => void handleRename(node)} className="text-blue-600">
                Renombrar
              </button>
              <button onClick={() => void handleDelete(node)} className="text-red-600">
                Eliminar
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}