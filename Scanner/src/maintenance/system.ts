import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

export interface CommandResult {
  status: number | null;
  output: string;
}

export type Command = (program: string, args: string[]) => CommandResult;

const localEnv: NodeJS.ProcessEnv = {
  ...process.env,
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  GIT_NO_LAZY_FETCH: "1",
};
for (const key of Object.keys(localEnv)) {
  if (
    key.startsWith("GIT_") &&
    ![
      "GIT_OPTIONAL_LOCKS",
      "GIT_TERMINAL_PROMPT",
      "GIT_NO_LAZY_FETCH",
    ].includes(key)
  ) {
    delete localEnv[key];
  }
}
delete localEnv.DOCKER_HOST;
delete localEnv.DOCKER_CONTEXT;

export const command: Command = (program, args) => runCommand(program, args);

export function lockedInventoryCommand(fd: number): Command {
  return (program, args) => runCommand(program, args, fd);
}

function runCommand(
  program: string,
  args: string[],
  lock?: number,
): CommandResult {
  const result = spawnSync(program, args, {
    // An in-flight command retains the lock if its scanner is killed.
    ...(lock === undefined ? {} : { stdio: ["ignore", "pipe", "pipe", lock] }),
    encoding: "utf8",
    env: localEnv,
    maxBuffer: 16 * 1024 * 1024,
    timeout: 10_000,
  });
  return {
    status: result.error ? null : result.status,
    output: result.stdout ?? "",
  };
}

export function beneath(path: string, root: string): boolean {
  const part = relative(root, path);
  return part === "" || (part !== ".." && !part.startsWith(`..${sep}`));
}

// The planner clock ticks in milliseconds. Round activity up so an idle
// threshold is never crossed a fraction of a millisecond early.
export function modifiedAt(info: { mtimeNs: bigint }): number {
  return Number((info.mtimeNs + 999_999n) / 1_000_000n);
}

export function canonicalDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory() && realpathSync(path) === path;
  } catch {
    return false;
  }
}

export function activePaths(run: Command): Set<string> | null {
  const result = run("lsof", ["-n", "-P", "-F", "n"]);
  if (result.status !== 0) return null;
  const paths = result.output
    .split("\n")
    .filter((line) => line.startsWith("n/"))
    .map((line) => line.slice(1));
  return paths.length ? new Set(paths) : null;
}

export function allocatedBytes(path: string, run: Command): number | null {
  const result = run("du", ["-skx", path]);
  const value = Number(result.output.match(/^(\d+)\s/)?.[1]);
  return result.status === 0 && Number.isSafeInteger(value * 1024)
    ? value * 1024
    : null;
}

export function generatedContentsHold(path: string): string | null {
  const pending = [path];
  const linked = new Set<bigint>();
  const deadline = Date.now() + 10_000;
  try {
    const device = lstatSync(dirname(path)).dev;
    for (let directory = pending.pop(); directory; directory = pending.pop()) {
      if (Date.now() > deadline)
        return "Generated directory inspection timed out";
      const info = lstatSync(directory);
      if (!info.isDirectory() || info.dev !== device) {
        return "Generated directory contains a mount point or changed during inspection";
      }
      for (const item of readdirSync(directory, { withFileTypes: true })) {
        if (item.name.toLowerCase() === ".git") {
          return "Generated directory contains a nested Git checkout";
        }
        const child = join(directory, item.name);
        if (item.isDirectory()) {
          pending.push(child);
        } else {
          if (!item.isFile() && !item.isSymbolicLink())
            return "Generated directory contains special files";
          const info = lstatSync(child, { bigint: true });
          if (info.nlink > 1n) {
            if (linked.has(info.ino))
              return "Multiple links to one file inside generated output";
            linked.add(info.ino);
          }
        }
      }
    }
    return null;
  } catch {
    return "Generated directory contents unavailable";
  }
}
