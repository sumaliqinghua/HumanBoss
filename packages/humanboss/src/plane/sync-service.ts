import type { PlaneCache } from "../domain.js";
import type { HumanBossStore } from "../store.js";
import type { PlaneGateway } from "./gateway.js";

export interface PlaneSyncResult {
  cache: PlaneCache;
  stale: boolean;
}

export interface PlaneSyncServiceOptions {
  gateway: PlaneGateway;
  store: HumanBossStore;
  now?: () => Date;
}

export class PlaneSyncService {
  private readonly gateway: PlaneGateway;
  private readonly store: HumanBossStore;
  private readonly now: () => Date;

  constructor(options: PlaneSyncServiceOptions) {
    this.gateway = options.gateway;
    this.store = options.store;
    this.now = options.now ?? (() => new Date());
  }

  async refreshOrCached(): Promise<PlaneSyncResult> {
    try {
      const projects = await this.gateway.listProjects();
      const workItemEntries = await Promise.all(
        projects.map(
          async (project) => [project.id, await this.gateway.listWorkItems(project.id)] as const,
        ),
      );
      const cache: PlaneCache = {
        projects: Object.fromEntries(projects.map((project) => [project.id, project])),
        workItemsByProject: Object.fromEntries(
          workItemEntries.map(([projectId, workItems]) => [
            projectId,
            Object.fromEntries(workItems.map((workItem) => [workItem.id, workItem])),
          ]),
        ),
        fetchedAt: this.now().toISOString(),
      };
      await this.store.mutate((state) => {
        state.planeCache = cache;
      });
      return { cache, stale: false };
    } catch (error) {
      const cache = (await this.store.read()).planeCache;
      if (cache.fetchedAt === null) {
        throw error;
      }
      return { cache, stale: true };
    }
  }
}
