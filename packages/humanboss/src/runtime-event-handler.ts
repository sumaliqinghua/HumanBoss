import type { PaseoRuntimeEvent } from "./paseo/gateway.js";

interface RuntimeEventDependencies {
  syncPaseoProjects(): Promise<void>;
  reconcile(): Promise<void>;
  publishAll(): Promise<void>;
}

export async function handlePaseoRuntimeEvent(
  event: PaseoRuntimeEvent,
  dependencies: RuntimeEventDependencies,
): Promise<void> {
  if (event.type === "project_update") {
    await dependencies.syncPaseoProjects();
  }
  await dependencies.reconcile();
  await dependencies.publishAll();
}
