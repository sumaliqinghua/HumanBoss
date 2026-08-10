import { describe, expect, it } from "vitest";
import { loadHumanBossConfig } from "./config.js";

describe("loadHumanBossConfig", () => {
  it("uses local Paseo and HumanBoss paths without Plane credentials", () => {
    const config = loadHumanBossConfig({
      HUMANBOSS_PASEO_URL: "ws://127.0.0.1:6767",
      PASEO_HOME: "/tmp/paseo-home",
    });

    expect(config.paseo.url).toBe("ws://127.0.0.1:6767/ws");
    expect(config.statePath).toBe("/tmp/paseo-home/humanboss/state.v2.json");
    expect(config.artifactsRoot).toBe("/tmp/paseo-home/humanboss/tasks");
    expect(config.allowedOrigins).toContain("http://localhost:8081");
  });

  it("preserves an explicit Paseo WebSocket path", () => {
    const config = loadHumanBossConfig({
      HUMANBOSS_PASEO_URL: "ws://127.0.0.1:6767/ws",
    });

    expect(config.paseo.url).toBe("ws://127.0.0.1:6767/ws");
  });

  it("rejects a non-loopback listen address", () => {
    expect(() =>
      loadHumanBossConfig({
        HUMANBOSS_PASEO_URL: "ws://127.0.0.1:6767",
        HUMANBOSS_LISTEN: "0.0.0.0:6771",
      }),
    ).toThrow("loopback");
  });
});
