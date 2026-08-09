export interface ResponseArtifact {
  path: string;
  content: string;
}

const ARTIFACT_BLOCK = /<humanboss-artifact\s+path="([^"]+)">([\s\S]*?)<\/humanboss-artifact>/g;

export function extractResponseArtifacts(response: string): ResponseArtifact[] {
  return Array.from(response.matchAll(ARTIFACT_BLOCK), (match) => ({
    path: match[1] ?? "",
    content: match[2] ?? "",
  }));
}
