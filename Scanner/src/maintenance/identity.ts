import { createHash } from "node:crypto";
import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { canonicalDir } from "./system.js";

export function identity(path: string) {
  if (!canonicalDir(path)) throw new Error("Noncanonical path");
  const stat = lstatSync(path, { bigint: true });
  return [stat.dev, stat.ino, stat.birthtimeNs].join(":");
}

// Record metadata only. Never follow links or cross filesystems.
export function inspectFiles(root: string, checkout = true) {
  const hash = createHash("sha256");
  const device = lstatSync(root).dev;
  const pending = [root];
  const deadline = Date.now() + 30_000;
  let latest = 0;
  for (let dir = pending.pop(); dir; dir = pending.pop()) {
    if (Date.now() > deadline) throw new Error("File inventory timed out");
    if (!canonicalDir(dir))
      throw new Error("Directory changed during inventory");
    for (const name of readdirSync(dir).sort()) {
      if (name.toLowerCase() === ".git") {
        if (
          checkout &&
          dir === root &&
          name === ".git" &&
          lstatSync(join(dir, name)).isFile()
        )
          continue;
        throw new Error("Worktree contains a nested Git checkout");
      }
      const path = join(dir, name);
      const st = lstatSync(path);
      if (st.dev !== device) throw new Error("Worktree contains a mount");
      latest = Math.max(latest, st.mtimeMs);
      hash.update(
        JSON.stringify([path, st.dev, st.ino, st.size, st.mtimeMs, st.ctimeMs]),
      );
      if (st.isDirectory()) pending.push(path);
    }
  }
  return { latest, fingerprint: hash.digest("hex") };
}
