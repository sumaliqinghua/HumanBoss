import { describe, expect, it } from "vitest";
import { resolveHumanBossServerId } from "./sidebar-route";

describe("resolveHumanBossServerId", () => {
  it("keeps HumanBoss reachable from non-host routes after a project is created", () => {
    expect(
      resolveHumanBossServerId({
        routeServerId: null,
        activeWorkspaceServerId: null,
        localServerId: null,
        hosts: [{ serverId: "local-dev" }],
      }),
    ).toBe("local-dev");
  });

  it("prefers the current route before fallback host state", () => {
    expect(
      resolveHumanBossServerId({
        routeServerId: "route-host",
        activeWorkspaceServerId: "workspace-host",
        localServerId: "local-host",
        hosts: [{ serverId: "first-host" }],
      }),
    ).toBe("route-host");
  });
});
