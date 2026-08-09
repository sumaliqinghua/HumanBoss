import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { LocalGitGateway } from "./git-gateway.js";

const execFileAsync = promisify(execFile);
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

describe("LocalGitGateway", () => {
  it("reads repository state and verifies ancestry without a shell command", async () => {
    const repository = await createRepository();
    const git = new LocalGitGateway();
    const first = await git.getHead(repository);
    await writeFile(join(repository, "app.txt"), "two\n", "utf8");
    await execFileAsync("git", ["add", "app.txt"], { cwd: repository });
    await execFileAsync("git", ["commit", "-m", "second"], { cwd: repository });
    const second = await git.getHead(repository);

    await expect(git.getBranch(repository)).resolves.toBe("main");
    await expect(git.isAncestor(repository, first, second)).resolves.toBe(true);
    await expect(git.isAncestor(repository, second, first)).resolves.toBe(false);
    await writeFile(join(repository, "app.txt"), "dirty\n", "utf8");
    await expect(git.getStatusPorcelain(repository)).resolves.toContain("app.txt");
    await expect(git.getDiffSummary(repository)).resolves.toContain("app.txt");
  });
});

async function createRepository(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "humanboss-git-"));
  temporaryDirectories.push(directory);
  await execFileAsync("git", ["init", "-b", "main"], { cwd: directory });
  await execFileAsync("git", ["config", "user.email", "humanboss@example.test"], {
    cwd: directory,
  });
  await execFileAsync("git", ["config", "user.name", "HumanBoss Test"], { cwd: directory });
  await writeFile(join(directory, "app.txt"), "one\n", "utf8");
  await execFileAsync("git", ["add", "app.txt"], { cwd: directory });
  await execFileAsync("git", ["commit", "-m", "first"], { cwd: directory });
  return directory;
}
