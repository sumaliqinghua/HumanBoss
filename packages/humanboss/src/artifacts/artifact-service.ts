import { lstat, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parsePlanChecklist, type PlanChecklist } from "./plan-parser.js";
import { extractResponseArtifacts } from "./response-artifacts.js";

const DEFAULT_FILE_NAMES = ["PRD.md", "plan.json", "assumptions.md", "review.md"] as const;
type ArtifactFileName = (typeof DEFAULT_FILE_NAMES)[number];

export interface TextArtifact {
  path: ArtifactFileName;
  content: string;
  updatedAt: string;
}

export interface ArtifactSnapshot {
  prd: TextArtifact | null;
  plan: TextArtifact | null;
  assumptions: TextArtifact | null;
  review: TextArtifact | null;
  checklist: PlanChecklist;
}

export interface ArtifactServiceOptions {
  artifactsRoot: string;
}

export class ArtifactConflictError extends Error {}

export class ArtifactService {
  private readonly artifactsRoot: string;

  constructor(options: ArtifactServiceOptions) {
    this.artifactsRoot = resolve(options.artifactsRoot);
  }

  getTaskDirectory(taskId: string): string {
    return join(this.artifactsRoot, validateTaskId(taskId));
  }

  async write(taskId: string, path: string, content: string): Promise<void> {
    const fileName = validateArtifactPath(path);
    const directory = this.getTaskDirectory(taskId);
    await mkdir(directory, { recursive: true });
    const target = join(directory, fileName);
    await rejectSymbolicLink(target);
    await writeFile(target, content, "utf8");
  }

  async remove(taskId: string, path: string): Promise<void> {
    const fileName = validateArtifactPath(path);
    const target = join(this.getTaskDirectory(taskId), fileName);
    await rejectSymbolicLink(target);
    await rm(target, { force: true });
  }

  async writeResponse(taskId: string, response: string): Promise<void> {
    for (const artifact of extractResponseArtifacts(response)) {
      await this.write(taskId, artifact.path, artifact.content);
    }
  }

  async read(
    taskId: string,
    options: { workspaceDirectory?: string | null } = {},
  ): Promise<ArtifactSnapshot> {
    const artifactDirectory = this.getTaskDirectory(taskId);
    const readByName = (fileName: ArtifactFileName) =>
      readPreferredArtifact(fileName, options.workspaceDirectory, artifactDirectory);
    const [prd, plan, assumptions, review] = await Promise.all([
      readByName("PRD.md"),
      readByName("plan.json"),
      readByName("assumptions.md"),
      readByName("review.md"),
    ]);
    return {
      prd,
      plan,
      assumptions,
      review,
      checklist: parsePlanChecklist(plan?.content),
    };
  }

  async materializeToWorkspace(taskId: string, workspaceDirectory: string): Promise<void> {
    const sourceDirectory = this.getTaskDirectory(taskId);
    const pendingWrites: Array<{ target: string; content: string }> = [];

    for (const fileName of DEFAULT_FILE_NAMES) {
      const source = await readArtifact(join(sourceDirectory, fileName), fileName);
      if (!source) {
        continue;
      }
      const target = join(resolve(workspaceDirectory), fileName);
      await rejectSymbolicLink(target);
      const existing = await readOptionalFile(target);
      if (existing !== null && existing !== source.content) {
        throw new ArtifactConflictError(
          `Workspace artifact ${fileName} differs from the approved planning artifact`,
        );
      }
      if (existing === null) {
        pendingWrites.push({ target, content: source.content });
      }
    }

    await mkdir(resolve(workspaceDirectory), { recursive: true });
    await Promise.all(
      pendingWrites.map(({ target, content }) => writeFile(target, content, "utf8")),
    );
  }
}

async function readPreferredArtifact(
  fileName: ArtifactFileName,
  workspaceDirectory: string | null | undefined,
  artifactDirectory: string,
): Promise<TextArtifact | null> {
  if (workspaceDirectory) {
    const workspaceArtifact = await readArtifact(
      join(resolve(workspaceDirectory), fileName),
      fileName,
    );
    if (workspaceArtifact) {
      return workspaceArtifact;
    }
  }
  return readArtifact(join(artifactDirectory, fileName), fileName);
}

async function readArtifact(
  path: string,
  fileName: ArtifactFileName,
): Promise<TextArtifact | null> {
  let fileStatus;
  try {
    fileStatus = await lstat(path);
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
  if (fileStatus.isSymbolicLink()) {
    throw new Error(`Artifact ${fileName} must not be a symbolic link`);
  }
  if (!fileStatus.isFile()) {
    return null;
  }
  const [content, metadata] = await Promise.all([readFile(path, "utf8"), stat(path)]);
  return {
    path: fileName,
    content,
    updatedAt: metadata.mtime.toISOString(),
  };
}

async function readOptionalFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function rejectSymbolicLink(path: string): Promise<void> {
  try {
    const fileStatus = await lstat(path);
    if (fileStatus.isSymbolicLink()) {
      throw new Error(`Artifact path ${path} must not be a symbolic link`);
    }
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return;
    }
    throw error;
  }
}

function validateArtifactPath(path: string): ArtifactFileName {
  if (!(DEFAULT_FILE_NAMES as readonly string[]).includes(path)) {
    throw new Error(`Unsupported artifact path: ${path}`);
  }
  return path as ArtifactFileName;
}

function validateTaskId(taskId: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(taskId)) {
    throw new Error("Task ID contains unsafe path characters");
  }
  return taskId;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
