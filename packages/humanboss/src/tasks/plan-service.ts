import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
  PlanDocumentSchema,
  flattenPlanItems,
  type PlanDocument,
  type PlanItemStatus,
} from "../domain.js";
import { ArtifactService } from "../artifacts/artifact-service.js";
import { parsePlanDocument } from "../artifacts/plan-parser.js";
import { HumanBossStore } from "../store.js";

export class PlanRevisionConflictError extends Error {
  constructor(
    readonly expected: number,
    readonly actual: number,
    readonly plan: PlanDocument,
  ) {
    super(`plan.json revision conflict: expected ${expected}, actual ${actual}`);
  }
}

export class PlanService {
  constructor(
    private readonly store: HumanBossStore,
    private readonly artifacts: ArtifactService,
  ) {}

  async read(taskId: string): Promise<ReturnType<typeof parsePlanDocument>> {
    const task = (await this.store.read()).tasks[taskId];
    if (!task) throw new Error(`Task ${taskId} does not exist`);
    const contents = await readFile(task.planPath, "utf8");
    return parsePlanDocument(contents);
  }

  async init(taskId: string, input: unknown): Promise<PlanDocument> {
    const plan = PlanDocumentSchema.parse(input);
    const task = (await this.store.read()).tasks[taskId];
    if (!task) throw new Error(`Task ${taskId} does not exist`);
    await this.artifacts.write(taskId, "plan.json", JSON.stringify(plan, null, 2) + "\n");
    return plan;
  }

  async setItem(
    taskId: string,
    itemId: string,
    status: PlanItemStatus,
    expectedRevision?: number,
  ): Promise<PlanDocument> {
    const parsed = await this.read(taskId);
    if (expectedRevision !== undefined && parsed.document.revision !== expectedRevision) {
      throw new PlanRevisionConflictError(
        expectedRevision,
        parsed.document.revision,
        parsed.document,
      );
    }
    const item = flattenPlanItems(parsed.document).find((candidate) => candidate.id === itemId);
    if (!item) throw new Error(`Plan item ${itemId} does not exist in task ${taskId}`);
    item.status = status;
    parsed.document.revision += 1;
    await this.artifacts.write(
      taskId,
      "plan.json",
      JSON.stringify(parsed.document, null, 2) + "\n",
    );
    return parsed.document;
  }
}

export const PlanItemSetSchema = z.object({
  status: z.enum(["todo", "in_progress", "done", "blocked", "waiting_boss", "rejected"]),
  expectedRevision: z.number().int().nonnegative().optional(),
});
