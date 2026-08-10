import {
  PlanDocumentSchema,
  flattenPlanItems,
  planProgress,
  type PlanDocument,
} from "../domain.js";

export interface PlanChecklistItem {
  id: string;
  text: string;
  status: string;
  kind: string;
  children: PlanChecklistItem[];
}

export interface PlanChecklist {
  items: PlanChecklistItem[];
  completed: number;
  total: number;
}

export interface ParsedPlan {
  document: PlanDocument;
  progress: { completed: number; total: number };
  waitingBoss: PlanDocument["milestones"][number]["items"][number] | null;
  nextItem: PlanDocument["milestones"][number]["items"][number] | null;
}

export function parsePlanDocument(contents: string): ParsedPlan {
  let raw: unknown;
  try {
    raw = JSON.parse(contents);
  } catch {
    throw new Error("plan.json contains invalid JSON");
  }
  const document = PlanDocumentSchema.parse(raw);
  const items = flattenPlanItems(document);
  return {
    document,
    progress: planProgress(document),
    waitingBoss:
      items.find((item) => item.kind === "boss_acceptance" && item.status === "waiting_boss") ??
      null,
    nextItem:
      items.find((item) => item.status === "in_progress" || item.status === "waiting_boss") ??
      items.find((item) => item.status === "todo") ??
      null,
  };
}

export function parsePlanChecklist(contents: string | null | undefined): PlanChecklist {
  if (!contents) return { items: [], completed: 0, total: 0 };
  const parsed = parsePlanDocument(contents);
  return {
    items: parsed.document.milestones.map((milestone) => ({
      id: milestone.id,
      text: milestone.title,
      status: milestone.items.every((item) => item.status === "done") ? "done" : "in_progress",
      kind: "milestone",
      children: milestone.items.map((item) => ({
        id: item.id,
        text: item.title,
        status: item.status,
        kind: item.kind,
        children: [],
      })),
    })),
    ...parsed.progress,
  };
}
