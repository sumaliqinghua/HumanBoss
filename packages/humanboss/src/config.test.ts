import { describe, expect, it } from "vitest";
import { loadHumanBossConfig } from "./config.js";

describe("loadHumanBossConfig", () => {
  it("requires Plane credentials and keeps all listeners on loopback", () => {
    expect(() => loadHumanBossConfig({})).toThrow("PLANE_API_TOKEN");

    const config = loadHumanBossConfig({
      PLANE_API_URL: "http://127.0.0.1:8000",
      PLANE_API_TOKEN: "secret",
      PLANE_WORKSPACE_SLUG: "acme",
      HUMANBOSS_PASEO_URL: "ws://127.0.0.1:6768",
      PASEO_HOME: "/tmp/paseo-home",
    });

    expect(config.listen).toEqual({ hostname: "127.0.0.1", port: 6771 });
    expect(config.allowedOrigins).toEqual(["http://localhost:8081", "http://127.0.0.1:8081"]);
    expect(config.statePath).toBe("/tmp/paseo-home/humanboss/state.json");
    expect(config.artifactsRoot).toBe("/tmp/paseo-home/humanboss/tasks");
  });

  it("rejects public listeners and non-WebSocket Paseo URLs", () => {
    const baseEnvironment = {
      PLANE_API_URL: "http://127.0.0.1:8000",
      PLANE_API_TOKEN: "secret",
      PLANE_WORKSPACE_SLUG: "acme",
      HUMANBOSS_PASEO_URL: "ws://127.0.0.1:6768",
    };

    expect(() =>
      loadHumanBossConfig({ ...baseEnvironment, HUMANBOSS_LISTEN: "0.0.0.0:6771" }),
    ).toThrow("loopback");
    expect(() =>
      loadHumanBossConfig({ ...baseEnvironment, HUMANBOSS_PASEO_URL: "http://127.0.0.1:6768" }),
    ).toThrow("ws:// or wss://");
  });

  it("normalizes and deduplicates configured browser origins", () => {
    const config = loadHumanBossConfig({
      PLANE_API_URL: "https://plane.example.com/",
      PLANE_API_TOKEN: "secret",
      PLANE_WORKSPACE_SLUG: "acme",
      HUMANBOSS_PASEO_URL: "wss://paseo.example.com",
      HUMANBOSS_ALLOWED_ORIGINS: "http://localhost:8081, http://localhost:8081, null",
    });

    expect(config.plane.baseUrl).toBe("https://plane.example.com");
    expect(config.allowedOrigins).toEqual(["http://localhost:8081", "null"]);
  });
});
