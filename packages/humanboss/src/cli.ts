#!/usr/bin/env node
import { readFile } from "node:fs/promises";

const baseUrl = process.env.HUMANBOSS_URL ?? "http://127.0.0.1:6771";
const args = process.argv.slice(2);
const json = args.includes("--json");
const positional = args.filter((arg) => arg !== "--json");

// oxlint-disable-next-line eslint(complexity)
async function main(): Promise<void> {
  const [area, command, id, extra] = positional;
  if (!area) return usage();
  if (area === "task" && command === "list") return output(await request("/api/v1/snapshot"));
  if (area === "task" && id && command === "show")
    return output(await request(`/api/v1/tasks/${id}`));
  if (area === "task" && id && command === "plan")
    return output(await request(`/api/v1/tasks/${id}/plan`));
  if (area === "task" && id && command === "context")
    return output(await request(`/api/v1/tasks/${id}/context`));
  if (area === "task" && id && command === "next")
    return output(await request(`/api/v1/tasks/${id}/next`));
  if (area === "session" && command === "list" && id === "--task")
    return output(await request(`/api/v1/tasks/${extra}/sessions`));
  if (area === "workspace" && command === "list" && id === "--task")
    return output(await request(`/api/v1/tasks/${extra}/workspaces`));
  if (area === "workspace" && command === "attach" && id === "--task") {
    const workspaceId = positional[4];
    return output(await request(`/api/v1/tasks/${extra}/workspaces/${workspaceId}`, "POST"));
  }
  if (area === "plan" && command === "init" && id) {
    const fileIndex = positional.indexOf("--file");
    if (fileIndex < 0 || !positional[fileIndex + 1])
      throw new Error("plan init requires --file <path>");
    return output(
      await request(
        `/api/v1/tasks/${id}/plan`,
        "POST",
        JSON.parse(await readFile(positional[fileIndex + 1]!, "utf8")),
      ),
    );
  }
  if (area === "plan" && command === "item" && id === "set") {
    const taskId = positional[3];
    const itemId = positional[4];
    const statusIndex = positional.indexOf("--status");
    if (!taskId || !itemId || statusIndex < 0 || !positional[statusIndex + 1])
      throw new Error("plan item set requires <taskId> <itemId> --status <status>");
    const revisionIndex = positional.indexOf("--expected-revision");
    const body = {
      status: positional[statusIndex + 1],
      ...(revisionIndex >= 0 ? { expectedRevision: Number(positional[revisionIndex + 1]) } : {}),
    };
    return output(await request(`/api/v1/tasks/${taskId}/plan/items/${itemId}`, "PATCH", body));
  }
  return usage();
}

async function request(path: string, method = "GET", body?: unknown): Promise<unknown> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${path}`, init);
  const payload = await response.json();
  if (!response.ok)
    throw new Error(payload?.error?.message ?? `HumanBoss request failed (${response.status})`);
  return payload;
}

function output(value: unknown): void {
  if (json) {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) process.stdout.write(`${formatRow(item)}\n`);
    return;
  }
  if (value && typeof value === "object" && "tasks" in value) {
    for (const task of (value as { tasks: unknown[] }).tasks)
      process.stdout.write(`${formatRow(task)}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function formatRow(value: unknown): string {
  if (!value || typeof value !== "object") return String(value);
  const row = value as Record<string, unknown>;
  return [row.id, row.title ?? row.name ?? "", row.phase ?? row.status ?? ""]
    .filter(Boolean)
    .join("\t");
}

function usage(): void {
  process.stdout.write(
    `HumanBoss CLI\n\n  humanboss task list|show|plan|context|next\n  humanboss session list --task <taskId>\n  humanboss workspace list --task <taskId>\n  humanboss workspace attach --task <taskId> <workspaceId>\n  humanboss plan init <taskId> --file <plan.json>\n  humanboss plan item set <taskId> <itemId> --status <status> [--expected-revision <n>]\n`,
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Unknown error"}\n`);
  process.exitCode = 1;
});
