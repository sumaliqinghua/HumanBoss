import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";

const DEFAULT_ALLOWED_ORIGINS = ["paseo://app", "null"];

const EnvironmentSchema = z.object({
  HUMANBOSS_PASEO_URL: z.string().trim().min(1),
  PASEO_HOME: z.string().trim().min(1).optional(),
  HUMANBOSS_LISTEN: z.string().trim().min(1).optional(),
  HUMANBOSS_ALLOWED_ORIGINS: z.string().optional(),
});

export interface HumanBossConfig {
  listen: { hostname: "127.0.0.1" | "localhost"; port: number };
  allowedOrigins: string[];
  paseo: { url: string };
  statePath: string;
  artifactsRoot: string;
}

export function loadHumanBossConfig(environment: NodeJS.ProcessEnv): HumanBossConfig {
  const parsed = EnvironmentSchema.parse(environment);
  const listen = parseListenAddress(parsed.HUMANBOSS_LISTEN ?? "127.0.0.1:6771");
  const paseoHome = resolve(parsed.PASEO_HOME ?? join(homedir(), ".paseo"));
  const paseoUrl = normalizePaseoWebSocketUrl(parsed.HUMANBOSS_PASEO_URL);

  return {
    listen,
    allowedOrigins: parseAllowedOrigins(parsed.HUMANBOSS_ALLOWED_ORIGINS),
    paseo: { url: paseoUrl },
    statePath: join(paseoHome, "humanboss", "state.v2.json"),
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
  if (port < 1 || port > 65_535)
    throw new Error("HUMANBOSS_LISTEN port must be between 1 and 65535");
  return { hostname, port };
}

function parseAllowedOrigins(value: string | undefined): string[] {
  if (value === undefined) return [...DEFAULT_ALLOWED_ORIGINS];
  return [
    ...new Set(
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
        .map(validateBrowserOrigin),
    ),
  ];
}

function requireProtocol(value: string, allowed: string[], name: string): string {
  const url = new URL(value);
  if (!allowed.includes(url.protocol))
    throw new Error(`${name} must use ${allowed.map((protocol) => `${protocol}//`).join(" or ")}`);
  return value;
}

function normalizePaseoWebSocketUrl(value: string): string {
  const validated = requireProtocol(value, ["ws:", "wss:"], "HUMANBOSS_PASEO_URL");
  const url = new URL(validated);
  if (url.pathname === "/") url.pathname = "/ws";
  return url.toString();
}

function validateBrowserOrigin(origin: string): string {
  if (origin === "null" || origin === "paseo://app") return origin;
  const url = new URL(origin);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.origin !== origin) {
    throw new Error("HUMANBOSS_ALLOWED_ORIGINS must contain HTTP origins, paseo://app, or null");
  }
  return origin;
}
