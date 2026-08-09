// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HumanBossApi } from "./api";
import type { HumanBossSnapshot } from "./model";
import { HumanBossScreen } from "./humanboss-screen";

vi.mock("@/screens/workspace/workspace-screen", () => ({
  WorkspaceScreen: ({ workspaceId }: { workspaceId: string }) => (
    <div data-testid="workspace-screen">{workspaceId}</div>
  ),
}));

afterEach(cleanup);

describe("HumanBossScreen", () => {
  it("renders project tasks, restores selection, and delegates inquiry/takeover actions", async () => {
    const api = createApi();
    const view = render(
      <HumanBossScreen serverId="server_1" initialSnapshot={snapshot()} api={api} />,
    );

    expect(view.getByText("Project A")).toBeTruthy();
    expect(view.getByText("2/4")).toBeTruthy();
    expect(view.getByText("agent_a")).toBeTruthy();
    expect(view.getByText("humanboss/app-1")).toBeTruthy();
    expect(view.getByTestId("workspace-screen").textContent).toBe("workspace_a");

    fireEvent.click(view.getByTestId("project-tab-project_b"));
    expect(view.getByText("关联本地项目")).toBeTruthy();
    fireEvent.click(view.getByTestId("project-tab-project_a"));
    expect(view.getByTestId("task-row-task_a").getAttribute("aria-pressed")).toBe("true");

    fireEvent.change(view.getByTestId("inquiry-input"), { target: { value: "解释布局" } });
    fireEvent.click(view.getByTestId("create-inquiry"));
    expect(api.createInquiry).toHaveBeenCalledWith("task_a", "解释布局");
    expect(api.pauseTask).not.toHaveBeenCalled();

    fireEvent.change(view.getByTestId("takeover-input"), { target: { value: "移动按钮" } });
    fireEvent.click(view.getByTestId("takeover-task"));
    expect(api.takeOver).toHaveBeenCalledWith({
      taskId: "task_a",
      fromAgentId: "agent_a",
      toAgentId: "agent_b",
      prompt: "移动按钮",
    });
  });
});

function createApi(): HumanBossApi {
  return {
    getSnapshot: vi.fn(),
    bindProject: vi.fn(),
    createGoal: vi.fn(),
    updatePolicy: vi.fn(),
    startTask: vi.fn(),
    pauseTask: vi.fn(),
    resumeTask: vi.fn(),
    createInquiry: vi.fn(async () => ({ agentId: "agent_b" })),
    takeOver: vi.fn(),
    integrateTask: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
  };
}

function snapshot(): HumanBossSnapshot {
  return {
    revision: 1,
    projects: [
      { id: "project_a", name: "Project A", identifier: "APP", bound: true, binding: {} },
      { id: "project_b", name: "Project B", identifier: "WEB", bound: false, binding: null },
    ],
    tasks: [
      {
        id: "task_a",
        planeProjectId: "project_a",
        planeWorkItemId: "wi_a",
        title: "Search",
        phase: "executing",
        startPolicy: { kind: "manual" },
        manualPaused: false,
        workspaceId: "workspace_a",
        activeWriterAgentId: "agent_a",
        agentIds: ["agent_a", "agent_b"],
        branch: "humanboss/app-1",
        head: "abc123",
        checklist: {
          completed: 2,
          total: 4,
          items: [{ text: "Build model", checked: true, children: [] }],
        },
        artifacts: {
          prd: null,
          plan: null,
          assumptions: null,
          review: null,
          checklist: { completed: 2, total: 4, items: [] },
        },
        autoMerge: false,
        needsBoss: false,
        updatedAt: "2026-08-09T00:00:00.000Z",
      },
    ],
  };
}
