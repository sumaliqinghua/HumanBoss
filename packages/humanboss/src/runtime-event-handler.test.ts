import { describe, expect, it } from "vitest";
import { handlePaseoRuntimeEvent } from "./runtime-event-handler.js";

describe("handlePaseoRuntimeEvent", () => {
  it("resyncs projects before publishing a project update", async () => {
    const calls: string[] = [];

    await handlePaseoRuntimeEvent(
      { type: "project_update" },
      {
        syncPaseoProjects: async () => {
          calls.push("sync-projects");
        },
        reconcile: async () => {
          calls.push("reconcile");
        },
        publishAll: async () => {
          calls.push("publish");
        },
      },
    );

    expect(calls).toEqual(["sync-projects", "reconcile", "publish"]);
  });

  it("does not refetch projects for unrelated runtime events", async () => {
    const calls: string[] = [];

    await handlePaseoRuntimeEvent(
      { type: "runtime_event" },
      {
        syncPaseoProjects: async () => {
          calls.push("sync-projects");
        },
        reconcile: async () => {
          calls.push("reconcile");
        },
        publishAll: async () => {
          calls.push("publish");
        },
      },
    );

    expect(calls).toEqual(["reconcile", "publish"]);
  });
});
