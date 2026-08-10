export type CreateTaskBlockReason = "missing_project" | "missing_title";

export function getCreateTaskBlockReason(input: {
  projectId: string | null;
  title: string;
}): CreateTaskBlockReason | null {
  if (!input.projectId) return "missing_project";
  if (!input.title.trim()) return "missing_title";
  return null;
}

export function getCreateTaskBlockMessage(reason: CreateTaskBlockReason): string {
  if (reason === "missing_project") return "请先在 Paseo 创建或选择一个 Project";
  return "请输入目标标题";
}
