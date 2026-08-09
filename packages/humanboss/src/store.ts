import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { HumanBossStateSchema, createEmptyState, type HumanBossState } from "./domain.js";

export class HumanBossStore {
  private mutationTail: Promise<void> = Promise.resolve();

  constructor(readonly path: string) {}

  async read(): Promise<HumanBossState> {
    return this.readFromDisk();
  }

  mutate(mutator: (draft: HumanBossState) => void | Promise<void>): Promise<HumanBossState> {
    const operation = this.mutationTail.then(async () => {
      const current = await this.readFromDisk();
      const draft = structuredClone(current);
      await mutator(draft);
      draft.revision = current.revision + 1;
      const validated = HumanBossStateSchema.parse(draft);
      await writeJsonAtomic(this.path, validated);
      return validated;
    });

    this.mutationTail = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  private async readFromDisk(): Promise<HumanBossState> {
    let contents: string;
    try {
      contents = await readFile(this.path, "utf8");
    } catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") {
        return createEmptyState();
      }
      throw error;
    }
    return HumanBossStateSchema.parse(JSON.parse(contents));
  }
}

async function writeJsonAtomic(path: string, value: HumanBossState): Promise<void> {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true });
  const temporaryPath = join(
    directory,
    `.${basename(path)}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`,
  );
  try {
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    await rename(temporaryPath, path);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
