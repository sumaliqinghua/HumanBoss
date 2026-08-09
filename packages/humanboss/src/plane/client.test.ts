import { describe, expect, it, vi } from "vitest";
import { PlaneClient, PlaneRequestError } from "./client.js";

describe("PlaneClient", () => {
  it("creates a work item with API-key authentication and maps the response", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        id: "wi_1",
        sequence_id: 14,
        name: "修复登录",
        state: { id: "state_1" },
        labels: [{ id: "label_1" }],
      }),
    );
    const client = createClient(fetchImpl);

    const item = await client.createWorkItem("project_1", {
      name: "修复登录",
      descriptionHtml: "<p>目标</p>",
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "http://plane.local/api/v1/workspaces/acme/projects/project_1/work-items/",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          "X-API-Key": "secret",
        }),
        body: JSON.stringify({ name: "修复登录", description_html: "<p>目标</p>" }),
      }),
    );
    expect(item).toEqual({
      id: "wi_1",
      sequenceId: 14,
      name: "修复登录",
      stateId: "state_1",
      labelIds: ["label_1"],
    });
  });

  it("follows Plane cursor pagination for projects and work items", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          results: [{ id: "project_1", name: "App", identifier: "APP" }],
          next_cursor: "20:1:0",
          next_page_results: true,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          results: [{ id: "project_2", name: "API", identifier: "API" }],
          next_cursor: null,
          next_page_results: false,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          results: [{ id: "wi_1", sequence_id: 1, name: "One", state: null }],
          next_cursor: null,
          next_page_results: false,
        }),
      );
    const client = createClient(fetchImpl);

    await expect(client.listProjects()).resolves.toHaveLength(2);
    await expect(client.listWorkItems("project_1")).resolves.toEqual([
      { id: "wi_1", sequenceId: 1, name: "One", stateId: null, labelIds: [] },
    ]);
    expect(fetchImpl.mock.calls[1]?.[0]).toBe(
      "http://plane.local/api/v1/workspaces/acme/projects/?per_page=100&cursor=20%3A1%3A0",
    );
  });

  it("writes comments using Plane comment_html", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 201 }));
    const client = createClient(fetchImpl);

    await client.addComment("project_1", "wi_1", "<p>Merged abc123</p>");

    expect(fetchImpl).toHaveBeenCalledWith(
      "http://plane.local/api/v1/workspaces/acme/projects/project_1/work-items/wi_1/comments/",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ comment_html: "<p>Merged abc123</p>" }),
      }),
    );
  });

  it("fetches one work item by its stable Plane ID", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ id: "wi_1", sequence_id: 1, name: "One", state: "state_1" }),
    );
    const client = createClient(fetchImpl);

    await expect(client.getWorkItem("project_1", "wi_1")).resolves.toMatchObject({
      id: "wi_1",
      stateId: "state_1",
    });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      "http://plane.local/api/v1/workspaces/acme/projects/project_1/work-items/wi_1/",
    );
  });

  it("patches only the requested work item fields", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ id: "wi_1", sequence_id: 1, name: "Renamed", state: "state_2" }),
    );
    const client = createClient(fetchImpl);

    await client.updateWorkItem("project_1", "wi_1", {
      name: "Renamed",
      stateId: "state_2",
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "http://plane.local/api/v1/workspaces/acme/projects/project_1/work-items/wi_1/",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ state: "state_2", name: "Renamed" }),
      }),
    );
  });

  it("throws a safe error without exposing the API key", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ detail: "Permission denied" }, { status: 403 }),
    );
    const client = createClient(fetchImpl);

    const error = await client.listProjects().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PlaneRequestError);
    expect(error).toMatchObject({ status: 403, method: "GET" });
    expect(String(error)).toContain("Permission denied");
    expect(JSON.stringify(error)).not.toContain("secret");
  });
});

function createClient(fetchImpl: typeof fetch): PlaneClient {
  return new PlaneClient({
    baseUrl: "http://plane.local",
    apiKey: "secret",
    workspaceSlug: "acme",
    fetchImpl,
  });
}
