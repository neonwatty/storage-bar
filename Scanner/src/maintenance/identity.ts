import { createHash } from "node:crypto";
import { lstatSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { canonicalDir, modifiedAt } from "./system.js";

export function identity(path: string) {
  if (!canonicalDir(path)) throw new Error("Noncanonical path");
  const stat = lstatSync(path, { bigint: true });
  return [stat.dev, stat.ino, stat.birthtimeNs].join(":");
}

// Record metadata only. Never follow links or cross filesystems.
export function inspectFiles(
  root: string,
  checkout = true,
  fingerprintRoot = root,
  movingPointer?: string,
) {
  const hash = createHash("sha256");
  const device = lstatSync(root, { bigint: true }).dev;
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
      const st = lstatSync(path, { bigint: true });
      if (st.dev !== device) throw new Error("Worktree contains a mount");
      latest = Math.max(latest, modifiedAt(st));
      // Git rewrites only its reciprocal path pointer when moving a checkout.
      // Its timestamp still counts as activity and callers verify its contents.
      if (path === movingPointer) continue;
      hash.update(
        JSON.stringify([
          join(fingerprintRoot, relative(root, path)),
          String(st.dev),
          String(st.ino),
          String(st.size),
          String(st.mtimeNs),
          String(st.ctimeNs),
        ]),
      );
      if (st.isDirectory()) pending.push(path);
    }
  }
  return { latest, fingerprint: hash.digest("hex") };
}
