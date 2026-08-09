import { mkdir, watch, type FSWatcher } from "node:fs";
import { promisify } from "node:util";
import type { ArtifactSnapshot } from "./artifact-service.js";
import { ArtifactService } from "./artifact-service.js";

const mkdirAsync = promisify(mkdir);
const WATCHED_FILES = new Set(["PRD.md", "plan.json", "assumptions.md", "review.md"]);

export interface ArtifactWatchServiceOptions {
  artifacts: ArtifactService;
  onTaskChanged: (taskId: string, snapshot: ArtifactSnapshot) => void | Promise<void>;
  debounceMs?: number;
}

interface WatchedTask {
  workspaceDirectory: string | null;
  snapshotSignature: string;
  watchers: FSWatcher[];
  timer: ReturnType<typeof setTimeout> | null;
}

export class ArtifactWatchService {
  private readonly artifacts: ArtifactService;
  private readonly onTaskChanged: ArtifactWatchServiceOptions["onTaskChanged"];
  private readonly debounceMs: number;
  private readonly tasks = new Map<string, WatchedTask>();

  constructor(options: ArtifactWatchServiceOptions) {
    this.artifacts = options.artifacts;
    this.onTaskChanged = options.onTaskChanged;
    this.debounceMs = options.debounceMs ?? 100;
  }

  async watch(input: { taskId: string; workspaceDirectory?: string | null }): Promise<void> {
    this.stopTask(input.taskId);
    const artifactDirectory = this.artifacts.getTaskDirectory(input.taskId);
    await mkdirAsync(artifactDirectory, { recursive: true });
    const snapshot = await this.artifacts.read(input.taskId, {
      workspaceDirectory: input.workspaceDirectory,
    });
    const watched: WatchedTask = {
      workspaceDirectory: input.workspaceDirectory ?? null,
      snapshotSignature: snapshotSignature(snapshot),
      watchers: [],
      timer: null,
    };
    this.tasks.set(input.taskId, watched);
    watched.watchers.push(this.watchDirectory(input.taskId, artifactDirectory));
    if (input.workspaceDirectory && input.workspaceDirectory !== artifactDirectory) {
      watched.watchers.push(this.watchDirectory(input.taskId, input.workspaceDirectory));
    }
  }

  stop(): void {
    for (const taskId of this.tasks.keys()) {
      this.stopTask(taskId);
    }
  }

  private watchDirectory(taskId: string, directory: string): FSWatcher {
    return watch(directory, (_eventType, fileName) => {
      if (fileName && !WATCHED_FILES.has(fileName.toString())) {
        return;
      }
      this.scheduleRefresh(taskId);
    });
  }

  private scheduleRefresh(taskId: string): void {
    const watched = this.tasks.get(taskId);
    if (!watched) {
      return;
    }
    if (watched.timer) {
      clearTimeout(watched.timer);
    }
    watched.timer = setTimeout(() => {
      watched.timer = null;
      void this.refresh(taskId);
    }, this.debounceMs);
  }

  private async refresh(taskId: string): Promise<void> {
    const watched = this.tasks.get(taskId);
    if (!watched) {
      return;
    }
    const snapshot = await this.artifacts.read(taskId, {
      workspaceDirectory: watched.workspaceDirectory,
    });
    const signature = snapshotSignature(snapshot);
    if (signature === watched.snapshotSignature) {
      return;
    }
    watched.snapshotSignature = signature;
    await this.onTaskChanged(taskId, snapshot);
  }

  private stopTask(taskId: string): void {
    const watched = this.tasks.get(taskId);
    if (!watched) {
      return;
    }
    if (watched.timer) {
      clearTimeout(watched.timer);
    }
    for (const watcher of watched.watchers) {
      watcher.close();
    }
    this.tasks.delete(taskId);
  }
}

function snapshotSignature(snapshot: ArtifactSnapshot): string {
  return JSON.stringify(snapshot);
}
