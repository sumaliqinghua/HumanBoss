import { useCallback, useEffect, useState } from "react";
import type { HumanBossApi } from "./api";
import type { HumanBossSnapshot } from "./model";

export function useHumanBossSnapshot(api: HumanBossApi, initial?: HumanBossSnapshot) {
  const [snapshot, setSnapshot] = useState<HumanBossSnapshot | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setSnapshot(await api.getSnapshot());
      setError(null);
    } catch {
      setError("HumanBoss sidecar 未运行");
    }
  }, [api]);

  useEffect(() => {
    if (!initial) void reload();
    return api.subscribe((revision) => {
      if (!snapshot || revision > snapshot.revision) void reload();
    });
  }, [api, initial, reload, snapshot]);

  return { snapshot, error, reload };
}
