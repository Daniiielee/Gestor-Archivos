import { create } from 'zustand';

interface ClipboardState {
  ids: string[];
  mode: 'copy' | 'cut' | null;
  ownerId: string | null;
  setClipboard: (ids: string[], mode: 'copy' | 'cut', ownerId: string) => void;
  clear: () => void;
}

export const useClipboardStore = create<ClipboardState>((set) => ({
  ids: [],
  mode: null,
  ownerId: null,
  setClipboard: (ids, mode, ownerId) => set({ ids, mode, ownerId }),
  clear: () => set({ ids: [], mode: null, ownerId: null }),
}));
