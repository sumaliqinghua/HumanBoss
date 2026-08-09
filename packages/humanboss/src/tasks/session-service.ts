import type { TaskBinding } from "../domain.js";
import type { GitGateway } from "../integration/git-gateway.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";

export interface SessionServiceOptions {
  store: HumanBossStore;
  paseo: PaseoGateway;
  git: GitGateway;
  now?: () => Date;
}

export class SessionService {
  private readonly store: HumanBossStore;
  private readonly paseo: PaseoGateway;
  private readonly git: GitGateway;
  private readonly now: () => Date;

  constructor(options: SessionServiceOptions) {
    this.store = options.store;
    this.paseo = options.paseo;
    this.git = options.git;
    this.now = options.now ?? (() => new Date());
  }

  async createInquiry(taskId: string, prompt: string): Promise<{ agentId: string }> {
    const task = requireTask((await this.store.read()).tasks[taskId], taskId);
    const workspaceId = requireWorkspace(task);
    const cwd = requireWorkspaceCwd(task);
    const agentId = await this.paseo.createAgent({
      provider: "codex",
      workspaceId,
      cwd,
      title: `问询 ${taskId}`,
      purpose: "inquiry",
      initialPrompt: [
        "你是当前任务的独立问询 Agent。只解释和分析，不修改任何文件。",
        `请先读取 ${task.artifactDirectory} 中的 PRD、Plan、Assumptions、review，以及当前 Workspace 的 Git diff。`,
        `老板的问题：${prompt}`,
      ].join("\n"),
      labels: { "humanboss.task-id": taskId },
    });
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const current = requireTask(draft.tasks[taskId], taskId);
      current.agentIds.push(agentId);
      current.updatedAt = timestamp;
      draft.sessions[agentId] = {
        agentId,
        taskId,
        workspaceId,
        purpose: "inquiry",
        createdAt: timestamp,
        lastActivityAt: timestamp,
      };
    });
    return { agentId };
  }

  async pause(taskId: string): Promise<void> {
    const timestamp = this.now().toISOString();
    const paused = await this.store.mutate((draft) => {
      const task = requireTask(draft.tasks[taskId], taskId);
      task.manualPaused = true;
      task.updatedAt = timestamp;
    });
    const writer = paused.tasks[taskId]!.activeWriterAgentId;
    if (!writer) return;
    const agent = await this.paseo.getAgent(writer);
    if (agent.status !== "running") return;
    try {
      await this.paseo.cancelAndWait(writer);
    } catch (error) {
      await this.recordError(taskId, error);
      throw error;
    }
  }

  async resume(taskId: string, agentId?: string): Promise<void> {
    const state = await this.store.read();
    const task = requireTask(state.tasks[taskId], taskId);
    const selected = agentId ?? task.activeWriterAgentId;
    if (!selected || !task.agentIds.includes(selected)) {
      throw new Error(`Task ${taskId} has no resumable Agent`);
    }
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const current = requireTask(draft.tasks[taskId], taskId);
      current.manualPaused = false;
      current.activeWriterAgentId = selected;
      current.lastError = null;
      current.updatedAt = timestamp;
    });
    try {
      await this.paseo.send(
        selected,
        "老板已恢复任务。请重新读取 plan.md、任务 artifacts 和当前 Git 状态后继续剩余 checklist。",
      );
    } catch (error) {
      await this.store.mutate((draft) => {
        const current = requireTask(draft.tasks[taskId], taskId);
        current.manualPaused = true;
        current.lastError = safeError(error);
        current.updatedAt = this.now().toISOString();
      });
      throw error;
    }
  }

  async takeOver(input: {
    taskId: string;
    fromAgentId: string;
    toAgentId: string;
    prompt: string;
  }): Promise<void> {
    const initial = await this.store.read();
    const task = requireTask(initial.tasks[input.taskId], input.taskId);
    if (task.activeWriterAgentId !== input.fromAgentId) {
      throw new Error(`Agent ${input.fromAgentId} is not the current writer`);
    }
    if (!task.agentIds.includes(input.toAgentId)) {
      throw new Error(`Agent ${input.toAgentId} is not attached to Task ${input.taskId}`);
    }
    const cwd = requireWorkspaceCwd(task);
    try {
      await this.paseo.cancelAndWait(input.fromAgentId);
    } catch (error) {
      await this.recordError(input.taskId, error);
      throw error;
    }
    const [branch, head, status, diffSummary] = await Promise.all([
      this.git.getBranch(cwd),
      this.git.getHead(cwd),
      this.git.getStatusPorcelain(cwd),
      this.git.getDiffSummary(cwd),
    ]);
    const timestamp = this.now().toISOString();
    await this.store.mutate((draft) => {
      const current = requireTask(draft.tasks[input.taskId], input.taskId);
      if (current.activeWriterAgentId !== input.fromAgentId) {
        throw new Error(
          `Task ${input.taskId} writer changed to ${current.activeWriterAgentId ?? "none"}`,
        );
      }
      current.activeWriterAgentId = input.toAgentId;
      current.manualPaused = false;
      current.lastError = null;
      current.updatedAt = timestamp;
      const session = draft.sessions[input.toAgentId];
      if (session) session.lastActivityAt = timestamp;
    });
    try {
      await this.paseo.send(
        input.toAgentId,
        [
          "你现在持有此任务的写入权。请读取 PRD.md、plan.md、assumptions.md 和 review.md 后继续。",
          `Branch: ${branch}`,
          `HEAD: ${head}`,
          "Porcelain status:",
          status || "(clean)",
          "Diff summary:",
          diffSummary || "(empty)",
          "老板的修改指令:",
          input.prompt,
        ].join("\n"),
      );
    } catch (error) {
      await this.recordError(input.taskId, error);
      throw error;
    }
  }

  private async recordError(taskId: string, error: unknown): Promise<void> {
    await this.store.mutate((draft) => {
      const task = requireTask(draft.tasks[taskId], taskId);
      task.lastError = safeError(error);
      task.updatedAt = this.now().toISOString();
    });
  }
}

function requireTask(task: TaskBinding | undefined, taskId: string): TaskBinding {
  if (!task) throw new Error(`Task ${taskId} does not exist`);
  return task;
}

function requireWorkspace(task: TaskBinding): string {
  if (!task.taskWorkspaceId) throw new Error(`Task ${task.id} has no task Workspace`);
  return task.taskWorkspaceId;
}

function requireWorkspaceCwd(task: TaskBinding): string {
  if (!task.taskWorkspaceCwd) throw new Error(`Task ${task.id} has no Worktree directory`);
  return task.taskWorkspaceCwd;
}

function safeError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 1_000);
}
