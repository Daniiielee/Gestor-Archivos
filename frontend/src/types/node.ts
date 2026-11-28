export type NodeType = 'folder' | 'file';

export interface FileNode {
  id: string;
  name: string;
  type: NodeType;
  parentId: string | null; // null = raíz
  ancestors: string[]; // IDs desde la raíz hasta el padre
  ownerId: string;
  isDeleted: boolean;
  size?: number; // Tamaño del archivo en bytes
  mimeType?: string; // Tipo MIME del archivo
}