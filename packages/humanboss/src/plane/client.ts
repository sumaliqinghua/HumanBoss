import { z } from "zod";
import type { PlaneGateway, PlaneProjectSummary, PlaneWorkItemSummary } from "./gateway.js";

const ProjectResponseSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    identifier: z.string().min(1),
  })
  .passthrough();

const StateResponseSchema = z.union([
  z.string().min(1),
  z.object({ id: z.string().min(1) }).passthrough(),
  z.null(),
]);

const LabelResponseSchema = z.union([
  z.string().min(1),
  z.object({ id: z.string().min(1) }).passthrough(),
]);

const WorkItemResponseSchema = z
  .object({
    id: z.string().min(1),
    sequence_id: z.number().int().nonnegative(),
    name: z.string().min(1),
    state: StateResponseSchema.optional().default(null),
    priority: z.string().optional(),
    labels: z.array(LabelResponseSchema).optional().default([]),
    updated_at: z.string().datetime().optional(),
  })
  .passthrough();

export interface PlaneClientOptions {
  baseUrl: string;
  apiKey: string;
  workspaceSlug: string;
  fetchImpl?: typeof fetch;
}

export class PlaneRequestError extends Error {
  constructor(
    readonly status: number,
    readonly method: string,
    readonly path: string,
    detail: string,
  ) {
    super(`Plane ${method} ${path} failed (${status}): ${detail}`);
    this.name = "PlaneRequestError";
  }
}

export class PlaneClient implements PlaneGateway {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly workspaceSlug: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PlaneClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.workspaceSlug = options.workspaceSlug;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  listProjects(): Promise<PlaneProjectSummary[]> {
    return this.listAll(
      `/api/v1/workspaces/${encodeURIComponent(this.workspaceSlug)}/projects/`,
      ProjectResponseSchema,
      mapProject,
    );
  }

  listWorkItems(projectId: string): Promise<PlaneWorkItemSummary[]> {
    return this.listAll(this.workItemsPath(projectId), WorkItemResponseSchema, mapWorkItem);
  }

  async getWorkItem(projectId: string, workItemId: string): Promise<PlaneWorkItemSummary> {
    const raw = await this.requestJson(
      "GET",
      `${this.workItemsPath(projectId)}${encodeURIComponent(workItemId)}/`,
    );
    return mapWorkItem(WorkItemResponseSchema.parse(raw));
  }

  async createWorkItem(
    projectId: string,
    input: { name: string; descriptionHtml?: string },
  ): Promise<PlaneWorkItemSummary> {
    const raw = await this.requestJson("POST", this.workItemsPath(projectId), {
      name: input.name,
      ...(input.descriptionHtml !== undefined ? { description_html: input.descriptionHtml } : {}),
    });
    return mapWorkItem(WorkItemResponseSchema.parse(raw));
  }

  async updateWorkItem(
    projectId: string,
    workItemId: string,
    input: { stateId?: string; name?: string },
  ): Promise<PlaneWorkItemSummary> {
    const raw = await this.requestJson(
      "PATCH",
      `${this.workItemsPath(projectId)}${encodeURIComponent(workItemId)}/`,
      {
        ...(input.stateId !== undefined ? { state: input.stateId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
      },
    );
    return mapWorkItem(WorkItemResponseSchema.parse(raw));
  }

  async addComment(projectId: string, workItemId: string, bodyHtml: string): Promise<void> {
    await this.request(
      "POST",
      `${this.workItemsPath(projectId)}${encodeURIComponent(workItemId)}/comments/`,
      { comment_html: bodyHtml },
    );
  }

  private async listAll<TRaw, TMapped>(
    path: string,
    itemSchema: z.ZodType<TRaw>,
    mapItem: (raw: TRaw) => TMapped,
  ): Promise<TMapped[]> {
    const results: TMapped[] = [];
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({ per_page: "100" });
      if (cursor !== null) {
        query.set("cursor", cursor);
      }
      const raw = await this.requestJson("GET", `${path}?${query.toString()}`);
      if (Array.isArray(raw)) {
        results.push(...z.array(itemSchema).parse(raw).map(mapItem));
        break;
      }
      const page = z
        .object({
          results: z.array(itemSchema),
          next_cursor: z.string().nullable().optional(),
          next_page_results: z.boolean().optional(),
        })
        .passthrough()
        .parse(raw);
      results.push(...page.results.map(mapItem));
      cursor = page.next_page_results === false ? null : (page.next_cursor ?? null);
    } while (cursor !== null);
    return results;
  }

  private workItemsPath(projectId: string): string {
    return `/api/v1/workspaces/${encodeURIComponent(this.workspaceSlug)}/projects/${encodeURIComponent(projectId)}/work-items/`;
  }

  private async requestJson(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await this.request(method, path, body);
    return response.json();
  }

  private async request(method: string, path: string, body?: unknown): Promise<Response> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": this.apiKey,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      throw new PlaneRequestError(response.status, method, path, await readErrorDetail(response));
    }
    return response;
  }
}

function mapProject(raw: z.infer<typeof ProjectResponseSchema>): PlaneProjectSummary {
  return { id: raw.id, name: raw.name, identifier: raw.identifier };
}

function mapWorkItem(raw: z.infer<typeof WorkItemResponseSchema>): PlaneWorkItemSummary {
  return {
    id: raw.id,
    sequenceId: raw.sequence_id,
    name: raw.name,
    stateId: typeof raw.state === "string" ? raw.state : (raw.state?.id ?? null),
    ...(raw.priority !== undefined ? { priority: raw.priority } : {}),
    labelIds: raw.labels.map((label) => (typeof label === "string" ? label : label.id)),
    ...(raw.updated_at !== undefined ? { updatedAt: raw.updated_at } : {}),
  };
}

async function readErrorDetail(response: Response): Promise<string> {
  const text = await response.text();
  if (!text) {
    return response.statusText || "Unknown error";
  }
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    for (const key of ["detail", "message", "error"]) {
      if (typeof parsed[key] === "string") {
        return parsed[key];
      }
    }
  } catch {
    return text.slice(0, 1_000);
  }
  return text.slice(0, 1_000);
}
