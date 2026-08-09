import type { ProjectBinding } from "../domain.js";
import type { PaseoGateway } from "../paseo/gateway.js";
import { HumanBossStore } from "../store.js";

export interface ProjectBindingServiceOptions {
  store: HumanBossStore;
  paseo: PaseoGateway;
  planeWorkspaceSlug: string;
  now?: () => Date;
}

export class ProjectBindingService {
  private readonly store: HumanBossStore;
  private readonly paseo: PaseoGateway;
  private readonly planeWorkspaceSlug: string;
  private readonly now: () => Date;

  constructor(options: ProjectBindingServiceOptions) {
    this.store = options.store;
    this.paseo = options.paseo;
    this.planeWorkspaceSlug = requireValue(options.planeWorkspaceSlug, "planeWorkspaceSlug");
    this.now = options.now ?? (() => new Date());
  }

  async bind(input: {
    planeProjectId: string;
    paseoServerId: string;
    repoPath: string;
    mainBranch: string;
  }): Promise<ProjectBinding> {
    const planeProjectId = requireValue(input.planeProjectId, "planeProjectId");
    const paseoServerId = requireValue(input.paseoServerId, "paseoServerId");
    const repoPath = requireValue(input.repoPath, "repoPath");
    const mainBranch = requireValue(input.mainBranch, "mainBranch");
    const current = await this.store.read();
    const project = current.planeCache.projects[planeProjectId];
    if (!project) {
      throw new Error(`Plane Project ${planeProjectId} is missing from the synchronized cache`);
    }

    const planningWorkspaceId = await this.paseo.ensureProjectWorkspace({
      repoPath,
      title: project.name,
    });
    const timestamp = this.now().toISOString();
    const saved = await this.store.mutate((state) => {
      if (!state.planeCache.projects[planeProjectId]) {
        throw new Error(`Plane Project ${planeProjectId} is missing from the synchronized cache`);
      }
      const existing = state.projects[planeProjectId];
      state.projects[planeProjectId] = {
        id: planeProjectId,
        planeWorkspaceSlug: this.planeWorkspaceSlug,
        planeProjectId,
        paseoServerId,
        repoPath,
        mainBranch,
        planningWorkspaceId,
        integrationLockJobId: existing?.integrationLockJobId ?? null,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };
    });
    return saved.projects[planeProjectId];
  }

  async unbind(planeProjectIdInput: string): Promise<void> {
    const planeProjectId = requireValue(planeProjectIdInput, "planeProjectId");
    await this.store.mutate((state) => {
      const hasTasks = Object.values(state.tasks).some(
        (task) => task.planeProjectId === planeProjectId,
      );
      if (hasTasks) {
        throw new Error(`Project ${planeProjectId} still has tasks`);
      }
      const hasIntegrationJobs = Object.values(state.integrationJobs).some(
        (job) =>
          job.projectId === planeProjectId && (job.status === "queued" || job.status === "running"),
      );
      if (hasIntegrationJobs) {
        throw new Error(`Project ${planeProjectId} still has integration jobs`);
      }
      delete state.projects[planeProjectId];
    });
  }
}

function requireValue(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${field} must not be empty`);
  }
  return trimmed;
}
