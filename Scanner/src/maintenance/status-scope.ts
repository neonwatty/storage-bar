type Target = { target: string; resource?: unknown };

function pathKey(row: Target) {
  // Include the separator so /topic-other never sorts inside /topic/.
  return row.target.normalize() + "/";
}

export function checkBatch(rows: Target[]) {
  const paths = rows.map(pathKey).sort();
  for (let i = 1; i < paths.length; i++) {
    if (paths[i]!.startsWith(paths[i - 1]!))
      throw new Error("Invalid status snapshot");
  }
  return paths;
}

// The sorted Ready paths are disjoint. Only the two neighbors of a path
// can be its enclosing checkout or the start of a covered subtree.
function checkConflicts(ready: string[], other: Target[], bothWays: boolean) {
  let i = 0;
  for (const path of other.map(pathKey).sort()) {
    while (i < ready.length && ready[i]! < path) i++;
    if (i > 0 && path.startsWith(ready[i - 1]!))
      throw new Error("Invalid status snapshot");
    if (ready[i] === path || (bothWays && ready[i]?.startsWith(path)))
      throw new Error("Invalid status snapshot");
  }
}

export function checkStatusScope(
  ready: Target[],
  held: Target[],
  receipts: { results: (Target & { status: string })[] }[],
) {
  const paths = checkBatch(ready);
  const unverified: Target[] = [];
  for (const { results } of receipts) {
    // Two different batches may legitimately reference the same subtree.
    if (results.length > 1 && results.some((row) => row.resource === "image"))
      throw new Error("Invalid status snapshot");
    checkBatch(results);
    for (const result of results) {
      if (result.status === "unverified") unverified.push(result);
    }
  }
  checkConflicts(paths, unverified, true);
  // A held checkout can still have an independently eligible cache.
  checkConflicts(paths, held, false);
}
