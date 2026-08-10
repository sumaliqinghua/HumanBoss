export interface HumanBossHostCandidate {
  serverId: string;
}

export function resolveHumanBossServerId(input: {
  routeServerId: string | null;
  activeWorkspaceServerId: string | null;
  localServerId: string | null;
  hosts: readonly HumanBossHostCandidate[];
}): string | null {
  return (
    normalizeServerId(input.routeServerId) ??
    normalizeServerId(input.activeWorkspaceServerId) ??
    normalizeServerId(input.localServerId) ??
    normalizeServerId(input.hosts[0]?.serverId ?? null)
  );
}

function normalizeServerId(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}
