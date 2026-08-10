import { ArtifactService } from "./artifacts/artifact-service.js";
import { ArtifactWatchService } from "./artifacts/artifact-watch-service.js";
import { loadHumanBossConfig } from "./config.js";
import { createHumanBossHttpServer } from "./http/server.js";
import { PaseoDaemonAdapter, PaseoDaemonClientDriver } from "./paseo/daemon-adapter.js";
import { HumanBossStore } from "./store.js";
import { GitGateway } from "./integration/git-gateway.js";
import { IntegrationService } from "./integration/integration-service.js";
import { PlanRevisionConflictError, PlanService } from "./tasks/plan-service.js";
import { SnapshotService } from "./tasks/snapshot-service.js";
import { TaskService } from "./tasks/task-service.js";
import { handlePaseoRuntimeEvent } from "./runtime-event-handler.js";

async function main(): Promise<void> {
  const config = loadHumanBossConfig(process.env);
  const store = new HumanBossStore(config.statePath);
  await store.read();
  const paseo = new PaseoDaemonAdapter(
    new PaseoDaemonClientDriver({
      url: config.paseo.url,
      clientId: "humanboss-sidecar",
      clientType: "cli",
    }),
  );
  process.stdout.write(`HumanBoss: connecting to Paseo at ${config.paseo.url}\n`);
  await paseo.connect();
  process.stdout.write("HumanBoss: Paseo connected\n");

  const artifacts = new ArtifactService({ artifactsRoot: config.artifactsRoot });
  const tasks = new TaskService(store, paseo, artifacts);
  const clearedTaskIds = await tasks.clearTasksMissingPlan();
  if (clearedTaskIds.length > 0) {
    process.stdout.write(
      `HumanBoss: cleared ${clearedTaskIds.length} pre-release task(s) without plan.json\n`,
    );
  }
  const clearedFailedTaskIds = await tasks.clearPreReleaseFailedTasks();
  if (clearedFailedTaskIds.length > 0) {
    process.stdout.write(
      `HumanBoss: cleared ${clearedFailedTaskIds.length} pre-release failed task(s)\n`,
    );
  }
  process.stdout.write("HumanBoss: syncing Paseo projects\n");
  await tasks.syncPaseoProjects();
  process.stdout.write("HumanBoss: Paseo projects synced\n");
  const plans = new PlanService(store, artifacts);
  const snapshots = new SnapshotService(store, paseo);
  const integration = new IntegrationService(store, paseo, new GitGateway(), async () =>
    tasks.startReadyDependencies(),
  );
  await integration.reconcile();
  const http = createHumanBossHttpServer({
    hostname: config.listen.hostname,
    port: config.listen.port,
    allowedOrigins: config.allowedOrigins,
    store,
    artifacts,
    snapshot: snapshots,
    tasks,
    plans,
    actions: {
      snapshot: () => snapshots.build(),
      createProject: (input) => tasks.createProject(input),
      createTask: (input) => tasks.createTask(input),
      startTask: (taskId) => tasks.startTask(taskId),
      taskPlan: async (taskId) => (await plans.read(taskId)).document,
      taskContext: async (taskId) => {
        const snapshot = await snapshots.build();
        const task = snapshot.tasks.find((candidate) => candidate.id === taskId);
        if (!task) throw new Error(`Task ${taskId} does not exist`);
        return task;
      },
      taskNext: async (taskId) => {
        const plan = await plans.read(taskId);
        return { nextItem: plan.nextItem, waitingBoss: plan.waitingBoss, progress: plan.progress };
      },
      taskSessions: async (taskId) => {
        const snapshot = await snapshots.build();
        const task = snapshot.tasks.find((candidate) => candidate.id === taskId);
        if (!task) throw new Error(`Task ${taskId} does not exist`);
        return task.sessions;
      },
      taskWorkspaces: async (taskId) => {
        const snapshot = await snapshots.build();
        const task = snapshot.tasks.find((candidate) => candidate.id === taskId);
        if (!task) throw new Error(`Task ${taskId} does not exist`);
        return task.workspaces;
      },
      initPlan: (taskId, plan) => plans.init(taskId, plan),
      setPlanItem: (taskId, itemId, body) =>
        plans.setItem(taskId, itemId, body.status, body.expectedRevision),
      attachWorkspace: (taskId, workspaceId) => tasks.attachWorkspace(taskId, workspaceId),
      integrateTask: (taskId) => integration.enqueue(taskId),
    },
  });
  const publishAll = async () => {
    const state = await store.read();
    http.publishSnapshotChanged(state.revision);
    for (const taskId of Object.keys(state.tasks)) http.publishTaskChanged(taskId, state.revision);
  };
  const artifactWatcher = new ArtifactWatchService({
    artifacts,
    onTaskChanged: () => publishAll(),
  });
  const initial = await store.read();
  await Promise.all(
    Object.values(initial.tasks).map((task) => artifactWatcher.watch({ taskId: task.id })),
  );
  const unsubscribe = paseo.subscribe((event) => {
    void handlePaseoRuntimeEvent(event, {
      syncPaseoProjects: () => tasks.syncPaseoProjects(),
      reconcile: () => integration.reconcile(),
      publishAll,
    });
  });

  await http.listen();
  process.stdout.write(`HumanBoss listening at ${http.url}\n`);
  const shutdown = async () => {
    unsubscribe();
    artifactWatcher.stop();
    await http.close();
    await paseo.close();
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

main().catch((error: unknown) => {
  if (error instanceof PlanRevisionConflictError) {
    process.stderr.write(`${error.message}\n`);
  } else {
    const message = error instanceof Error ? error.message : "Unknown startup error";
    process.stderr.write(`HumanBoss failed to start: ${message.slice(0, 500)}\n`);
  }
  process.exitCode = 1;
});
