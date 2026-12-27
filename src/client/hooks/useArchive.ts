import { useCallback, useEffect, useState } from "react";
import {
  ARCHIVE_TTL_MS,
  getArchiveCache,
  loadArchive,
  type ArchiveData,
} from "../lib/archive";

export interface ArchiveState {
  data: ArchiveData | null;
  loading: boolean;
  refreshing: boolean;
  error: Error | null;
  reload: () => void;
}

/**
 * Shared read model for public pages. Hooks share one in-flight load, keep the
 * previous snapshot during a refresh, and ignore results from older mounts.
 */
export function useArchive(): ArchiveState {
  const [data, setData] = useState<ArchiveData | null>(() => getArchiveCache());
  const [loading, setLoading] = useState(!getArchiveCache());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const cached = getArchiveCache();
    if (cached) {
      setData(cached);
      setLoading(false);
      if (reloadKey === 0 && Date.now() - cached.loadedAt < ARCHIVE_TTL_MS) {
        setError(null);
        setRefreshing(false);
        return;
      }
    }
    const hasData = Boolean(cached);
    setLoading(!hasData);
    setRefreshing(hasData);
    setError(null);
    loadArchive(reloadKey > 0)
      .then((next) => {
        if (!active) return;
        setData(next);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason : new Error("公开影像档案暂时无法载入。"));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setRefreshing(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);
  return { data, loading, refreshing, error, reload };
}
