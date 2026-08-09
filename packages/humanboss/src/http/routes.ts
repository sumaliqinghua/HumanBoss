import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { ArtifactService } from "../artifacts/artifact-service.js";
import { StartPolicySchema, type TaskPhase } from "../domain.js";
import { HumanBossStore } from "../store.js";
import { projectTaskPhase } from "../tasks/phase.js";

export interface HumanBossHttpActions {
  bindProject(input: {
    planeProjectId: string;
    paseoServerId: string;
    repoPath: string;
    mainBranch: string;
  }): Promise<unknown>;
  unbindProject(planeProjectId: string): Promise<unknown>;
  createGoal(input: {
    projectId: string;
    title: string;
    description?: string;
    startPolicy: z.infer<typeof StartPolicySchema>;
    autoMerge?: boolean;
  }): Promise<unknown>;
  updatePolicy(
    taskId: string,
    input: { startPolicy?: z.infer<typeof StartPolicySchema>; autoMerge?: boolean },
  ): Promise<unknown>;
  startTask(taskId: string, agentId?: string): Promise<unknown>;
  pauseTask(taskId: string): Promise<unknown>;
  resumeTask(taskId: string, agentId?: string): Promise<unknown>;
  createInquiry(taskId: string, prompt: string): Promise<unknown>;
  takeOver(input: {
    taskId: string;
    fromAgentId: string;
    toAgentId: string;
    prompt: string;
  }): Promise<unknown>;
  integrateTask(taskId: string): Promise<unknown>;
  getAgent?: (agentId: string) => Promise<{ status: string; requiresAttention: boolean } | null>;
  getHead?: (cwd: string) => Promise<string | null>;
}

export interface RouteContext {
  store: HumanBossStore;
  artifacts: ArtifactService;
  actions: HumanBossHttpActions;
  onTaskChanged(taskId: string): void;
}

const BindSchema = z.object({
  paseoServerId: z.string().trim().min(1),
  repoPath: z.string().trim().min(1),
  mainBranch: z.string().trim().min(1),
});
const GoalSchema = z.object({
  projectId: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().optional(),
  startPolicy: StartPolicySchema,
  autoMerge: z.boolean().optional(),
});
const PolicySchema = z
  .object({ startPolicy: StartPolicySchema.optional(), autoMerge: z.boolean().optional() })
  .refine((value) => value.startPolicy !== undefined || value.autoMerge !== undefined);
const AgentSchema = z.object({ agentId: z.string().trim().min(1).optional() });
const InquirySchema = z.object({ prompt: z.string().trim().min(1) });
const TakeoverSchema = z.object({
  fromAgentId: z.string().trim().min(1),
  toAgentId: z.string().trim().min(1),
  prompt: z.string().trim().min(1),
});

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
    sendJson(response, 200, await buildSnapshot(context));
    return true;
  }

  if (await handleProjectRoute(request, response, context, url.pathname)) return true;
  if (request.method === "POST" && url.pathname === "/api/v1/goals") {
    sendJson(
      response,
      201,
      await context.actions.createGoal(GoalSchema.parse(await readJson(request))),
    );
    return true;
  }
  return handleTaskRoute(request, response, context, url.pathname);
}

export async function buildSnapshot(
  context: Pick<RouteContext, "store" | "artifacts" | "actions">,
) {
  const state = await context.store.read();
  const projects = Object.values(state.planeCache.projects).map((project) => ({
    id: project.id,
    name: project.name,
    identifier: project.identifier,
    bound: Boolean(state.projects[project.id]),
    binding: state.projects[project.id] ?? null,
  }));
  const tasks = await Promise.all(
    Object.values(state.tasks).map(async (task) => {
      const workItem =
        state.planeCache.workItemsByProject[task.planeProjectId]?.[task.planeWorkItemId];
      const artifacts = await context.artifacts.read(task.id, {
        workspaceDirectory: task.taskWorkspaceCwd,
      });
      const writerAgent =
        task.activeWriterAgentId && context.actions.getAgent
          ? await context.actions.getAgent(task.activeWriterAgentId)
          : null;
      const integration = task.integrationJobId
        ? state.integrationJobs[task.integrationJobId]
        : undefined;
      const dependencySatisfied =
        task.startPolicy.kind !== "afterTaskMerged" ||
        isPredecessorMerged(task.startPolicy.predecessorTaskId, state);
      const head =
        task.taskWorkspaceCwd && context.actions.getHead
          ? await context.actions.getHead(task.taskWorkspaceCwd)
          : null;
      const phase: TaskPhase = projectTaskPhase({
        task,
        writerAgent,
        integrationStatus: integration?.status ?? null,
        dependencySatisfied,
        hasPlan: Boolean(artifacts.plan),
        hasReview: Boolean(artifacts.review),
        hasCodeChanges: false,
        gitVerifiedMerged: integration?.status === "merged" && Boolean(integration.mergeCommit),
      });
      return {
        id: task.id,
        planeProjectId: task.planeProjectId,
        planeWorkItemId: task.planeWorkItemId,
        title: workItem?.name ?? task.planeWorkItemId,
        phase,
        startPolicy: task.startPolicy,
        manualPaused: task.manualPaused,
        workspaceId: task.taskWorkspaceId ?? task.planningWorkspaceId,
        activeWriterAgentId: task.activeWriterAgentId,
        agentIds: task.agentIds,
        branch: task.taskBranch ?? null,
        head,
        checklist: artifacts.checklist,
        artifacts,
        autoMerge: task.autoMerge,
        needsBoss: phase === "needs_boss" || phase === "failed",
        updatedAt: task.updatedAt,
      };
    }),
  );
  return { revision: state.revision, projects, tasks };
}

async function handleProjectRoute(
  request: IncomingMessage,
  response: ServerResponse,
  context: RouteContext,
  pathname: string,
): Promise<boolean> {
  const bind = /^\/api\/v1\/projects\/([^/]+)\/bind$/.exec(pathname);
  if (request.method === "POST" && bind) {
    const body = BindSchema.parse(await readJson(request));
    sendJson(
      response,
      200,
      await context.actions.bindProject({ planeProjectId: bind[1]!, ...body }),
    );
    return true;
  }
  const unbind = /^\/api\/v1\/projects\/([^/]+)\/binding$/.exec(pathname);
  if (request.method === "DELETE" && unbind) {
    sendJson(response, 200, await context.actions.unbindProject(unbind[1]!));
    return true;
  }
  return false;
}

async function handleTaskRoute(
  request: IncomingMessage,
  response: ServerResponse,
  context: RouteContext,
  pathname: string,
): Promise<boolean> {
  const match =
    /^\/api\/v1\/tasks\/([^/]+)\/(policy|start|pause|resume|inquiries|takeover|integrate)$/.exec(
      pathname,
    );
  if (!match) return false;
  const taskId = match[1]!;
  const action = match[2]!;
  const result = await executeTaskAction(request, context, taskId, action);
  if (result === NOT_HANDLED) return false;
  context.onTaskChanged(taskId);
  sendJson(response, 200, result ?? { ok: true });
  return true;
}

const NOT_HANDLED = Symbol("not-handled");

async function executeTaskAction(
  request: IncomingMessage,
  context: RouteContext,
  taskId: string,
  action: string,
): Promise<unknown | typeof NOT_HANDLED> {
  if (action === "policy" && request.method === "PATCH") {
    return context.actions.updatePolicy(taskId, PolicySchema.parse(await readJson(request)));
  }
  if (request.method !== "POST") return NOT_HANDLED;
  switch (action) {
    case "start":
      return context.actions.startTask(taskId, AgentSchema.parse(await readJson(request)).agentId);
    case "pause":
      return context.actions.pauseTask(taskId);
    case "resume":
      return context.actions.resumeTask(taskId, AgentSchema.parse(await readJson(request)).agentId);
    case "inquiries":
      return context.actions.createInquiry(
        taskId,
        InquirySchema.parse(await readJson(request)).prompt,
      );
    case "takeover":
      return context.actions.takeOver({
        taskId,
        ...TakeoverSchema.parse(await readJson(request)),
      });
    case "integrate":
      return context.actions.integrateTask(taskId);
    default:
      return NOT_HANDLED;
  }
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
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function isPredecessorMerged(
  predecessorTaskId: string,
  state: Awaited<ReturnType<HumanBossStore["read"]>>,
): boolean {
  const predecessor = state.tasks[predecessorTaskId];
  const job = predecessor?.integrationJobId
    ? state.integrationJobs[predecessor.integrationJobId]
    : undefined;
  return job?.status === "merged" && Boolean(job.mergeCommit);
}
