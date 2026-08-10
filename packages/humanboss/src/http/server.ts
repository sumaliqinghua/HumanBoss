import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { z } from "zod";
import type { ArtifactService } from "../artifacts/artifact-service.js";
import type { HumanBossStore } from "../store.js";
import {
  handleApiRoute,
  sendJson,
  type HumanBossHttpActions,
  type RouteContext,
} from "./routes.js";
import { SseHub } from "./sse-hub.js";

export interface HumanBossHttpServerOptions {
  hostname: "127.0.0.1" | "localhost";
  port: number;
  allowedOrigins: string[];
  store: HumanBossStore;
  artifacts: ArtifactService;
  actions: HumanBossHttpActions;
  snapshot: RouteContext["snapshot"];
  tasks: RouteContext["tasks"];
  plans: RouteContext["plans"];
}

export class HumanBossHttpServer {
  private readonly server: Server;
  private readonly sse = new SseHub();
  private listeningUrl: string | null = null;

  constructor(private readonly options: HumanBossHttpServerOptions) {
    this.server = createServer((request, response) => void this.handle(request, response));
  }

  get url(): string {
    if (!this.listeningUrl) throw new Error("HumanBoss HTTP server is not listening");
    return this.listeningUrl;
  }

  get sseClientCount(): number {
    return this.sse.clientCount;
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(this.options.port, this.options.hostname, () => {
        this.server.off("error", reject);
        resolve();
      });
    });
    const address = this.server.address();
    if (!address || typeof address === "string") throw new Error("HTTP listen address unavailable");
    this.listeningUrl = `http://${this.options.hostname}:${address.port}`;
  }

  async close(): Promise<void> {
    this.sse.close();
    if (!this.server.listening) return;
    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
    this.listeningUrl = null;
  }

  publishTaskChanged(taskId: string, revision: number): void {
    this.sse.publish("task_changed", { taskId, revision });
  }

  publishSnapshotChanged(revision: number): void {
    this.sse.publish("snapshot", { revision });
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      if (!isLoopbackHost(request.headers.host)) {
        sendJson(response, 403, { error: { code: "forbidden", message: "Forbidden Host" } });
        return;
      }
      const origin = request.headers.origin;
      if (origin && !isAllowedOrigin(origin, this.options.allowedOrigins)) {
        sendJson(response, 403, { error: { code: "forbidden", message: "Forbidden Origin" } });
        return;
      }
      if (origin) response.setHeader("Access-Control-Allow-Origin", origin);
      if (request.method === "OPTIONS") {
        response.writeHead(204, {
          "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        });
        response.end();
        return;
      }
      const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
      if (request.method === "GET" && pathname === "/api/v1/events") {
        this.sse.add(response, await this.options.actions.snapshot());
        return;
      }
      const handled = await handleApiRoute(request, response, {
        store: this.options.store,
        artifacts: this.options.artifacts,
        snapshot: this.options.snapshot,
        tasks: this.options.tasks,
        plans: this.options.plans,
        actions: this.options.actions,
        onTaskChanged: (taskId) => {
          void this.options.store.read().then((state) => {
            return this.publishTaskChanged(taskId, state.revision);
          });
        },
      });
      if (!handled) sendJson(response, 404, { error: { code: "not_found", message: "Not found" } });
    } catch (error) {
      if (error instanceof z.ZodError || error instanceof SyntaxError) {
        sendJson(response, 400, {
          error: { code: "invalid_request", message: "Invalid request body" },
        });
        return;
      }
      sendJson(response, 500, {
        error: {
          code: "action_failed",
          message: error instanceof Error ? error.message : "Action failed",
        },
      });
    }
  }
}

export function createHumanBossHttpServer(
  options: HumanBossHttpServerOptions,
): HumanBossHttpServer {
  return new HumanBossHttpServer(options);
}

function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  const hostname = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.split(":")[0];
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
}

function isAllowedOrigin(origin: string, allowedOrigins: string[]): boolean {
  if (allowedOrigins.includes(origin)) return true;
  try {
    const url = new URL(origin);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      (url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        url.hostname === "[::1]" ||
        url.hostname === "::1")
    );
  } catch {
    return false;
  }
}
