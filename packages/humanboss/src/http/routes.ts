import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { PlanItemSetSchema } from "../tasks/plan-service.js";
import { StartPolicySchema } from "../domain.js";
import type { HumanBossStore } from "../store.js";
import type { ArtifactService } from "../artifacts/artifact-service.js";
import type { SnapshotService } from "../tasks/snapshot-service.js";
import type { TaskService } from "../tasks/task-service.js";
import type { PlanService } from "../tasks/plan-service.js";

export interface HumanBossHttpActions {
  snapshot(): Promise<unknown>;
  createProject(input: {
    id: string;
    name: string;
    repoPath: string;
    mainBranch: string;
    paseoServerId: string;
  }): Promise<unknown>;
  createTask(input: {
    projectId: string;
    title: string;
    description?: string;
    startPolicy?: z.infer<typeof StartPolicySchema>;
    autoMerge?: boolean;
  }): Promise<unknown>;
  startTask(taskId: string): Promise<unknown>;
  taskPlan(taskId: string): Promise<unknown>;
  taskContext(taskId: string): Promise<unknown>;
  taskNext(taskId: string): Promise<unknown>;
  taskSessions(taskId: string): Promise<unknown>;
  taskWorkspaces(taskId: string): Promise<unknown>;
  initPlan(taskId: string, body: unknown): Promise<unknown>;
  setPlanItem(
    taskId: string,
    itemId: string,
    body: z.infer<typeof PlanItemSetSchema>,
  ): Promise<unknown>;
  attachWorkspace(taskId: string, workspaceId: string): Promise<unknown>;
  integrateTask(taskId: string): Promise<unknown>;
}

export interface RouteContext {
  store: HumanBossStore;
  artifacts: ArtifactService;
  snapshot: SnapshotService;
  tasks: TaskService;
  plans: PlanService;
  actions: HumanBossHttpActions;
  onTaskChanged(taskId: string): void;
}

const ProjectSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  repoPath: z.string().trim().min(1),
  mainBranch: z.string().trim().min(1),
  paseoServerId: z.string().trim().min(1),
});
const TaskSchema = z.object({
  projectId: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().optional(),
  startPolicy: StartPolicySchema.optional(),
  autoMerge: z.boolean().optional(),
});
const PlanItemBodySchema = PlanItemSetSchema;

// oxlint-disable-next-line eslint(complexity)
export async function handleApiRoute(
  request: IncomingMessage,
  response: ServerResponse,
  context: RouteContext,
): Promise<boolean> {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, { ok: true });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/api/v1/snapshot") {
    sendJson(response, 200, await context.actions.snapshot());
    return true;
  }
  if (request.method === "POST" && url.pathname === "/api/v1/projects") {
    sendJson(
      response,
      201,
      await context.actions.createProject(ProjectSchema.parse(await readJson(request))),
    );
    return true;
  }
  if (request.method === "POST" && url.pathname === "/api/v1/tasks") {
    sendJson(
      response,
      201,
      await context.actions.createTask(TaskSchema.parse(await readJson(request))),
    );
    return true;
  }

  const taskMatch =
    /^\/api\/v1\/tasks\/([^/]+)(?:\/(plan|context|next|sessions|workspaces|start))?$/.exec(
      url.pathname,
    );
  if (taskMatch) {
    const taskId = taskMatch[1]!;
    const subresource = taskMatch[2];
    if (request.method === "GET" && !subresource) {
      const snapshot = (await context.actions.snapshot()) as { tasks: Array<{ id: string }> };
      const task = snapshot.tasks.find((candidate) => candidate.id === taskId);
      if (!task)
        return (
          sendJson(response, 404, { error: { code: "not_found", message: "Task not found" } }), true
        );
      sendJson(response, 200, task);
      return true;
    }
    if (request.method === "GET" && subresource === "plan")
      return (sendJson(response, 200, await context.actions.taskPlan(taskId)), true);
    if (request.method === "GET" && subresource === "context")
      return (sendJson(response, 200, await context.actions.taskContext(taskId)), true);
    if (request.method === "GET" && subresource === "next")
      return (sendJson(response, 200, await context.actions.taskNext(taskId)), true);
    if (request.method === "GET" && subresource === "sessions")
      return (sendJson(response, 200, await context.actions.taskSessions(taskId)), true);
    if (request.method === "GET" && subresource === "workspaces")
      return (sendJson(response, 200, await context.actions.taskWorkspaces(taskId)), true);
    if (request.method === "POST" && subresource === "start") {
      sendJson(response, 200, await context.actions.startTask(taskId));
      context.onTaskChanged(taskId);
      return true;
    }
  }

  const initPlan = /^\/api\/v1\/tasks\/([^/]+)\/plan$/.exec(url.pathname);
  if (request.method === "POST" && initPlan) {
    sendJson(response, 200, await context.actions.initPlan(initPlan[1]!, await readJson(request)));
    context.onTaskChanged(initPlan[1]!);
    return true;
  }
  const itemSet = /^\/api\/v1\/tasks\/([^/]+)\/plan\/items\/([^/]+)$/.exec(url.pathname);
  if (request.method === "PATCH" && itemSet) {
    sendJson(
      response,
      200,
      await context.actions.setPlanItem(
        itemSet[1]!,
        itemSet[2]!,
        PlanItemBodySchema.parse(await readJson(request)),
      ),
    );
    context.onTaskChanged(itemSet[1]!);
    return true;
  }
  const attach = /^\/api\/v1\/tasks\/([^/]+)\/workspaces\/([^/]+)$/.exec(url.pathname);
  if (request.method === "POST" && attach) {
    sendJson(response, 200, await context.actions.attachWorkspace(attach[1]!, attach[2]!));
    context.onTaskChanged(attach[1]!);
    return true;
  }
  const integrate = /^\/api\/v1\/tasks\/([^/]+)\/integrate$/.exec(url.pathname);
  if (request.method === "POST" && integrate) {
    sendJson(response, 202, await context.actions.integrateTask(integrate[1]!));
    context.onTaskChanged(integrate[1]!);
    return true;
  }
  return false;
}

export function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_048_576) throw new Error("Request body is too large");
    chunks.push(buffer);
  }
  return chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
