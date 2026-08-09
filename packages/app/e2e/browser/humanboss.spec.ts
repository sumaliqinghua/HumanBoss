import { test, expect } from "../support/fixtures";
import { getServerId } from "../support/helpers/server-id";
import { seedWorkspace } from "../support/helpers/seed-client";

test("HumanBoss keeps the Paseo workspace mounted across progress and sidecar errors", async ({
  page,
}) => {
  const seeded = await seedWorkspace({ repoPrefix: "humanboss-ui-" });
  let snapshotCalls = 0;
  let failSnapshot = false;
  let takeoverBody: unknown = null;
  const cors = { "Access-Control-Allow-Origin": "*" };
  const snapshot = (completed: number) => ({
    revision: completed,
    projects: [{ id: "project_1", name: "Project A", identifier: "APP", bound: true, binding: {} }],
    tasks: [
      {
        id: "task_1",
        planeProjectId: "project_1",
        planeWorkItemId: "wi_1",
        title: "Search",
        phase: "executing",
        startPolicy: { kind: "manual" },
        manualPaused: false,
        workspaceId: seeded.workspaceId,
        activeWriterAgentId: "agent_a",
        agentIds: ["agent_a", "agent_b"],
        branch: "humanboss/app-1",
        head: "abc123",
        checklist: {
          completed,
          total: 4,
          items: [{ text: "Build model", checked: true, children: [] }],
        },
        artifacts: {
          prd: null,
          plan: null,
          assumptions: null,
          review: null,
          checklist: { completed, total: 4, items: [] },
        },
        autoMerge: false,
        needsBoss: false,
        updatedAt: "2026-08-09T00:00:00.000Z",
      },
    ],
  });

  await page.route("http://127.0.0.1:6771/api/v1/snapshot", async (route) => {
    if (failSnapshot) {
      await route.abort();
      return;
    }
    snapshotCalls += 1;
    await route.fulfill({
      status: 200,
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify(snapshot(snapshotCalls === 1 ? 2 : 3)),
    });
  });
  await page.route("http://127.0.0.1:6771/api/v1/events", async (route) => {
    await route.fulfill({
      status: 200,
      headers: { ...cors, "Content-Type": "text/event-stream" },
      body: 'event: task_changed\ndata: {"taskId":"task_1","revision":3}\n\n',
    });
  });
  await page.route("http://127.0.0.1:6771/api/v1/tasks/task_1/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (route.request().url().endsWith("/takeover")) {
      takeoverBody = route.request().postDataJSON();
    }
    await route.fulfill({
      status: 200,
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  try {
    await page.goto(`/h/${encodeURIComponent(getServerId())}/humanboss`);
    await expect(page.getByText("Project A")).toBeVisible();
    const taskRow = page.getByTestId("task-row-task_1");
    await expect(taskRow.getByText("Search")).toBeVisible();
    await expect(taskRow.getByText("3/4")).toBeVisible();
    await expect(page.getByText("Build model")).toBeVisible();
    await expect(page.getByTestId("workspace-header-title")).toBeVisible();

    await page.getByTestId("takeover-input").fill("移动按钮");
    await page.getByTestId("takeover-task").click();
    await expect
      .poll(() => takeoverBody)
      .toEqual({
        fromAgentId: "agent_a",
        toAgentId: "agent_b",
        prompt: "移动按钮",
      });

    failSnapshot = true;
    await page.getByText("暂停", { exact: true }).click();
    await expect(page.getByText("HumanBoss sidecar 未运行")).toBeVisible();
    await expect(taskRow.getByText("Search")).toBeVisible();
    await expect(page.getByTestId("workspace-header-title")).toBeVisible();
  } finally {
    await seeded.cleanup();
  }
});
