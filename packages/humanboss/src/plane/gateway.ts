import type { PlaneProjectCacheEntry, PlaneWorkItemCacheEntry } from "../domain.js";

export type PlaneProjectSummary = PlaneProjectCacheEntry;
export type PlaneWorkItemSummary = PlaneWorkItemCacheEntry;

export interface PlaneGateway {
  listProjects(): Promise<PlaneProjectSummary[]>;
  listWorkItems(projectId: string): Promise<PlaneWorkItemSummary[]>;
  getWorkItem(projectId: string, workItemId: string): Promise<PlaneWorkItemSummary>;
  createWorkItem(
    projectId: string,
    input: { name: string; descriptionHtml?: string },
  ): Promise<PlaneWorkItemSummary>;
  updateWorkItem(
    projectId: string,
    workItemId: string,
    input: { stateId?: string; name?: string },
  ): Promise<PlaneWorkItemSummary>;
  addComment(projectId: string, workItemId: string, bodyHtml: string): Promise<void>;
}
