import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export class GitGateway {
  async head(cwd: string, ref = "HEAD"): Promise<string> {
    const { stdout } = await exec("git", ["-C", cwd, "rev-parse", ref]);
    return stdout.trim();
  }

  async branch(cwd: string): Promise<string> {
    const { stdout } = await exec("git", ["-C", cwd, "branch", "--show-current"]);
    return stdout.trim();
  }

  async isAncestor(cwd: string, ancestor: string, descendant: string): Promise<boolean> {
    try {
      await exec("git", ["-C", cwd, "merge-base", "--is-ancestor", ancestor, descendant]);
      return true;
    } catch {
      return false;
    }
  }

  async isClean(cwd: string): Promise<boolean> {
    const { stdout } = await exec("git", ["-C", cwd, "status", "--porcelain"]);
    return stdout.trim().length === 0;
  }
}
