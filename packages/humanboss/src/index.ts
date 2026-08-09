import { ArtifactService } from "./artifacts/artifact-service.js";
import { ArtifactWatchService } from "./artifacts/artifact-watch-service.js";
import { loadHumanBossConfig } from "./config.js";
import { createHumanBossHttpServer } from "./http/server.js";
import { IntegrationService } from "./integration/integration-service.js";
import { LocalGitGateway } from "./integration/git-gateway.js";
import { PaseoDaemonAdapter, PaseoDaemonClientDriver } from "./paseo/daemon-adapter.js";
import { PlaneClient } from "./plane/client.js";
import { PlaneSyncService } from "./plane/sync-service.js";
import { ProjectBindingService } from "./projects/project-binding-service.js";
import { HumanBossStore } from "./store.js";
import { GoalService } from "./tasks/goal-service.js";
import { TaskScheduler } from "./tasks/scheduler.js";
import { SessionService } from "./tasks/session-service.js";

async function main(): Promise<void> {
  const config = loadHumanBossConfig(process.env);
  const store = new HumanBossStore(config.statePath);
  await store.read();

  const plane = new PlaneClient(config.plane);
  await new PlaneSyncService({ gateway: plane, store }).refreshOrCached();

  const paseo = new PaseoDaemonAdapter(
    new PaseoDaemonClientDriver({
      url: config.paseo.url,
      clientId: "humanboss-sidecar",
      clientType: "cli",
    }),
  );
  await paseo.connect();

  const artifacts = new ArtifactService({ artifactsRoot: config.artifactsRoot });
  const git = new LocalGitGateway();
  const projectBindings = new ProjectBindingService({
    store,
    paseo,
    planeWorkspaceSlug: config.plane.workspaceSlug,
  });
  const goals = new GoalService({ store, plane, paseo, artifacts });
  const sessions = new SessionService({ store, paseo, git });
  const scheduler = new TaskScheduler({ store, artifacts, paseo, git, plane });
  const integration = new IntegrationService({
    store,
    paseo,
    git,
    plane,
    onTaskMerged: async () => scheduler.reconcileAll(),
  });

  await scheduler.reconcileAll();
  const startupState = await store.read();
  await Promise.all(
    Object.keys(startupState.projects).map((projectId) => integration.reconcileProject(projectId)),
  );

  const http = createHumanBossHttpServer({
    hostname: config.listen.hostname,
    port: config.listen.port,
    allowedOrigins: config.allowedOrigins,
    store,
    artifacts,
    actions: {
      bindProject: (input) => projectBindings.bind(input),
      unbindProject: (projectId) => projectBindings.unbind(projectId),
      createGoal: async (input) => {
        const result = await goals.createGoal(input);
        const task = (await store.read()).tasks[result.taskId];
        await artifactWatcher.watch({
          taskId: result.taskId,
          workspaceDirectory: task?.taskWorkspaceCwd,
        });
        return result;
      },
      updatePolicy: async (taskId, input) => {
        return store.mutate((state) => {
          const task = state.tasks[taskId];
          if (!task) throw new Error(`Task ${taskId} does not exist`);
          if (input.startPolicy) task.startPolicy = input.startPolicy;
          if (input.autoMerge !== undefined) task.autoMerge = input.autoMerge;
          task.updatedAt = new Date().toISOString();
        });
      },
      startTask: (taskId, agentId) => goals.startExecution(taskId, agentId),
      pauseTask: (taskId) => sessions.pause(taskId),
      resumeTask: (taskId, agentId) => sessions.resume(taskId, agentId),
      createInquiry: (taskId, prompt) => sessions.createInquiry(taskId, prompt),
      takeOver: (input) => sessions.takeOver(input),
      integrateTask: async (taskId) => {
        const result = await integration.enqueue(taskId);
        const task = (await store.read()).tasks[taskId];
        if (task) await integration.reconcileProject(task.planeProjectId);
        return result;
      },
      getAgent: (agentId) => paseo.getAgent(agentId).catch(() => null),
      getHead: (cwd) => git.getHead(cwd).catch(() => null),
    },
  });
  const publishRevision = async (taskId: string) => {
    const state = await store.mutate(() => undefined);
    http.publishTaskChanged(taskId, state.revision);
  };
  const artifactWatcher = new ArtifactWatchService({
    artifacts,
    onTaskChanged: (taskId) => publishRevision(taskId),
  });
  await Promise.all(
    Object.values(startupState.tasks).map((task) =>
      artifactWatcher.watch({
        taskId: task.id,
        workspaceDirectory: task.taskWorkspaceCwd,
      }),
    ),
  );
  const unsubscribePaseo = paseo.subscribe((event) => {
    if (event.type === "agent_update" && event.agentId) {
      void store.read().then((current) => {
        const taskId = current.sessions[event.agentId]?.taskId;
        return taskId ? publishRevision(taskId) : undefined;
      });
    }
  });

  await http.listen();
  const stopScheduler = scheduler.start();
  process.stdout.write(`HumanBoss listening at ${http.url}\n`);

  const shutdown = async () => {
    stopScheduler();
    unsubscribePaseo();
    artifactWatcher.stop();
    await http.close();
    await paseo.close();
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown startup error";
  process.stderr.write(`HumanBoss failed to start: ${message.slice(0, 500)}\n`);
  process.exitCode = 1;
});
