import type { FileNode } from '../types/node';

interface Props {
  path: FileNode[];
  onNavigate: (index: number) => void; // -1 = raíz
}

export default function Breadcrumb({ path, onNavigate }: Props) {
  return (
    <nav className="flex flex-wrap items-center gap-1 text-sm">
      <button onClick={() => onNavigate(-1)} className="text-blue-600 hover:underline">
        Mi unidad
      </button>
      {path.map((folder, i) => (
        <span key={folder.id} className="flex items-center gap-1">
          <span className="text-gray-400">/</span>
          {i === path.length - 1 ? (
            <span className="font-medium">{folder.name}</span>
          ) : (
            <button onClick={() => onNavigate(i)} className="text-blue-600 hover:underline">
              {folder.name}
            </button>
          )}
        </span>
      ))}
    </nav>
  );
}