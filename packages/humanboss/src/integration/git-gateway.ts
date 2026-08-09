import { execFile } from "node:child_process";

export interface GitGateway {
  getHead(repoPath: string, ref?: string): Promise<string>;
  getBranch(repoPath: string): Promise<string>;
  getStatusPorcelain(repoPath: string): Promise<string>;
  getDiffSummary(repoPath: string): Promise<string>;
  isAncestor(repoPath: string, ancestor: string, descendant: string): Promise<boolean>;
}

export class GitCommandError extends Error {
  constructor(
    readonly exitCode: number | string | null,
    readonly stderr: string,
    args: string[],
  ) {
    super(
      `git ${args.join(" ")} failed with exit code ${String(exitCode)}: ${stderr.slice(-4_096)}`,
    );
    this.name = "GitCommandError";
  }
}

export class LocalGitGateway implements GitGateway {
  async getHead(repoPath: string, ref = "HEAD"): Promise<string> {
    return (await runGit(repoPath, ["rev-parse", ref])).stdout.trim();
  }

  async getBranch(repoPath: string): Promise<string> {
    return (await runGit(repoPath, ["branch", "--show-current"])).stdout.trim();
  }

  async getStatusPorcelain(repoPath: string): Promise<string> {
    return (await runGit(repoPath, ["status", "--porcelain"])).stdout;
  }

  async getDiffSummary(repoPath: string): Promise<string> {
    return (await runGit(repoPath, ["diff", "--stat"])).stdout;
  }

  async isAncestor(repoPath: string, ancestor: string, descendant: string): Promise<boolean> {
    try {
      await runGit(repoPath, ["merge-base", "--is-ancestor", ancestor, descendant]);
      return true;
    } catch (error) {
      if (error instanceof GitCommandError && error.exitCode === 1) {
        return false;
      }
      throw error;
    }
  }
}

function runGit(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(new GitCommandError(error.code ?? null, stderr, args));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}
