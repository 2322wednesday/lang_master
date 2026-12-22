// Resolves item ids (weak cards, mistakes) to plain labels for the Claude Code message. Content lives in
// lazy JSON chunks, so the names arrive asynchronously; callers keep working with ids until then
// (claudeCodeMessage falls back to the id for any name it does not have).
import { useEffect, useState } from 'react';
import { loadItems } from '../lib/content';
import { itemLabel } from './helpers';

export function useItemNames(ids: readonly string[]): Map<string, string> | undefined {
  const key = [...new Set(ids)].sort().join('\n');
  const [names, setNames] = useState<Map<string, string>>();

  useEffect(() => {
    if (!key) {
      setNames(new Map());
      return;
    }
    let alive = true;
    // loadItems settles every id on its own (missing content just stays out of the map)
    loadItems(key.split('\n')).then(
      (items) => {
        if (!alive) return;
        const next = new Map<string, string>();
        for (const [id, it] of items) next.set(id, itemLabel(it));
        setNames(next);
      },
      () => {
        if (alive) setNames(new Map());
      },
    );
    return () => {
      alive = false;
    };
  }, [key]);

  // while a new set loads, the previous names keep serving the ids they cover
  return names;
}
