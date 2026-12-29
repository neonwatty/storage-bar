// Only one selectable target can own a path. A held checkout can have an
// eligible child, but a ready checkout cannot include a held child.
export function checkStatusScope(
  ready: { target: string }[],
  held: { target: string }[],
  receipts: { results: { target: string; status: string }[] }[],
) {
  const selected = new Set(ready.map(({ target }) => target.normalize()));
  const parents = new Set<string>();
  function check(path: string, state: "ready" | "held" | "unverified") {
    const key = path.normalize();
    if (state !== "ready" && selected.has(key))
      throw new Error("Invalid status snapshot");
    if (state === "unverified" && parents.has(key))
      throw new Error("Invalid status snapshot");
    for (
      let end = key.indexOf("/", 1);
      end > 0;
      end = key.indexOf("/", end + 1)
    ) {
      const parent = key.slice(0, end);
      if (selected.has(parent)) throw new Error("Invalid status snapshot");
      if (state === "ready") parents.add(parent);
    }
  }
  if (selected.size !== ready.length)
    throw new Error("Invalid status snapshot");
  for (const { target } of ready) check(target, "ready");
  for (const { results } of receipts) {
    for (const { target, status } of results) {
      if (status === "unverified") check(target, "unverified");
    }
  }
  for (const { target } of held) check(target, "held");
}
