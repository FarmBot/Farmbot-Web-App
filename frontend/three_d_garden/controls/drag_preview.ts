import React from "react";

// Let the active controls and their overlays update together without
// waiting for unrelated scene renders to finish.
export const createDragPreview = <T extends object>() => {
  let preview: T | undefined;
  const listeners = new Set<() => void>();
  const setPreview = (update: React.SetStateAction<T | undefined>) => {
    const next = typeof update == "function" ? update(preview) : update;
    if (next == preview) { return; }
    preview = next;
    listeners.forEach(listener => listener());
  };
  return {
    getSnapshot: () => preview,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setPreview,
  };
};

export type DragPreview<T extends object> = ReturnType<typeof createDragPreview<T>>;

export const useDragPreview = <T extends object>(store: DragPreview<T>) =>
  React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
