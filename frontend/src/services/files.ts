import { apiFetch, apiJson } from '../config/api';
import type { FileNode } from '../types/node';

export async function uploadFile(file: globalThis.File, parentId?: string | null) {
  const form = new FormData();
  form.append('file', file);
  if (parentId) form.append('parentId', parentId);
  await apiFetch('/api/files/upload', { method: 'POST', body: form });
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function downloadNode(node: FileNode) {
  if (node.type === 'file') {
    const { url } = await apiJson<{ url: string }>(`/api/files/${encodeURIComponent(node.id)}/download`);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = node.name;
    anchor.click();
    return;
  }

  const response = await apiFetch(`/api/files/${encodeURIComponent(node.id)}/zip`);
  saveBlob(await response.blob(), `${node.name}.zip`);
}
