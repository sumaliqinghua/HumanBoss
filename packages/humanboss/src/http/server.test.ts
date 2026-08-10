import { afterEach, describe, expect, it } from "vitest";
import { createHumanBossHttpServer, type HumanBossHttpServer } from "./server.js";

describe("HumanBoss HTTP origin policy", () => {
  let server: HumanBossHttpServer | undefined;

  afterEach(async () => {
    await server?.close();
  });

  it("accepts Paseo desktop and dynamic loopback origins but rejects external sites", async () => {
    server = createHumanBossHttpServer({
      hostname: "127.0.0.1",
      port: 0,
      allowedOrigins: ["paseo://app", "null"],
      store: undefined as never,
      artifacts: undefined as never,
      actions: undefined as never,
      snapshot: undefined as never,
      tasks: undefined as never,
      plans: undefined as never,
    });
    await server.listen();

    for (const origin of ["http://localhost:8082", "http://127.0.0.1:8089", "paseo://app"]) {
      const response = await fetch(`${server.url}/api/health`, { headers: { Origin: origin } });
      expect(response.status).toBe(200);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    }

    const external = await fetch(`${server.url}/api/health`, {
      headers: { Origin: "https://example.com" },
    });
    expect(external.status).toBe(403);
  });
});

describe("HumanBoss HTTP events", () => {
  let server: HumanBossHttpServer | undefined;

  afterEach(async () => {
    await server?.close();
  });

  it("publishes snapshot revisions without requiring any tasks", async () => {
    server = createHumanBossHttpServer({
      hostname: "127.0.0.1",
      port: 0,
      allowedOrigins: [],
      store: undefined as never,
      artifacts: undefined as never,
      actions: { snapshot: async () => ({ revision: 1, projects: [], tasks: [] }) } as never,
      snapshot: undefined as never,
      tasks: undefined as never,
      plans: undefined as never,
    });
    await server.listen();

    const events = await fetch(`${server.url}/api/v1/events`);
    const reader = events.body?.getReader();
    expect(reader).toBeDefined();

    const initial = await reader!.read();
    expect(new TextDecoder().decode(initial.value)).toContain("event: snapshot");

    server.publishSnapshotChanged(2);
    const update = await reader!.read();
    expect(new TextDecoder().decode(update.value)).toContain('data: {"revision":2}');

    await reader!.cancel();
  });
});
