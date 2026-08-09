import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";

const DEFAULT_ALLOWED_ORIGINS = ["http://localhost:8081", "http://127.0.0.1:8081"];

const EnvironmentSchema = z.object({
  PLANE_API_URL: z.url(),
  PLANE_API_TOKEN: z.string().trim().min(1),
  PLANE_WORKSPACE_SLUG: z.string().trim().min(1),
  HUMANBOSS_PASEO_URL: z.url(),
  PASEO_HOME: z.string().trim().min(1).optional(),
  HUMANBOSS_LISTEN: z.string().trim().min(1).optional(),
  HUMANBOSS_ALLOWED_ORIGINS: z.string().optional(),
});

export interface HumanBossConfig {
  listen: {
    hostname: "127.0.0.1" | "localhost";
    port: number;
  };
  allowedOrigins: string[];
  plane: {
    baseUrl: string;
    apiKey: string;
    workspaceSlug: string;
  };
  paseo: {
    url: string;
  };
  statePath: string;
  artifactsRoot: string;
}

export function loadHumanBossConfig(environment: NodeJS.ProcessEnv): HumanBossConfig {
  const parsed = EnvironmentSchema.parse(environment);
  const listen = parseListenAddress(parsed.HUMANBOSS_LISTEN ?? "127.0.0.1:6771");
  const paseoHome = resolve(parsed.PASEO_HOME ?? join(homedir(), ".paseo"));
  const planeApiUrl = requireProtocol(parsed.PLANE_API_URL, ["http:", "https:"], "PLANE_API_URL");
  const paseoUrl = requireProtocol(
    parsed.HUMANBOSS_PASEO_URL,
    ["ws:", "wss:"],
    "HUMANBOSS_PASEO_URL",
  );

  return {
    listen,
    allowedOrigins: parseAllowedOrigins(parsed.HUMANBOSS_ALLOWED_ORIGINS),
    plane: {
      baseUrl: stripTrailingSlashes(planeApiUrl),
      apiKey: parsed.PLANE_API_TOKEN,
      workspaceSlug: parsed.PLANE_WORKSPACE_SLUG,
    },
    paseo: {
      url: paseoUrl,
    },
    statePath: join(paseoHome, "humanboss", "state.json"),
    artifactsRoot: join(paseoHome, "humanboss", "tasks"),
  };
}

function parseListenAddress(value: string): HumanBossConfig["listen"] {
  const separator = value.lastIndexOf(":");
  const hostname = value.slice(0, separator);
  const port = Number(value.slice(separator + 1));
  if ((hostname !== "127.0.0.1" && hostname !== "localhost") || !Number.isInteger(port)) {
    throw new Error("HUMANBOSS_LISTEN must use a loopback hostname and integer port");
  }
  if (port < 1 || port > 65_535) {
    throw new Error("HUMANBOSS_LISTEN port must be between 1 and 65535");
  }
  return { hostname, port };
}

function parseAllowedOrigins(value: string | undefined): string[] {
  if (value === undefined) {
    return [...DEFAULT_ALLOWED_ORIGINS];
  }
  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)
    .map(validateBrowserOrigin);
  return [...new Set(origins)];
}

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

function requireProtocol(value: string, allowed: string[], name: string): string {
  const url = new URL(value);
  if (!allowed.includes(url.protocol)) {
    const protocols = allowed.map((protocol) => `${protocol}//`).join(" or ");
    throw new Error(`${name} must use ${protocols}`);
  }
  return value;
}

function validateBrowserOrigin(origin: string): string {
  if (origin === "null") {
    return origin;
  }
  const url = new URL(origin);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.origin !== origin) {
    throw new Error("HUMANBOSS_ALLOWED_ORIGINS must contain HTTP origins or null");
  }
  return origin;
}
