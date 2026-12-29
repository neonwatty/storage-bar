// JSON.parse silently overwrites duplicate keys. Compare the number of
// key tokens in the input with the surviving properties before trusting it.
export function parseJSON(source: string): unknown {
  let count = 0;
  const value: unknown = JSON.parse(source, function (key, item: unknown) {
    if (key && !Array.isArray(this)) count++;
    return item;
  });
  for (const [token] of source.matchAll(/"(?:[^"\\]|\\.)*"\s*:?/g)) {
    if (token.endsWith(":")) count--;
  }
  if (count !== 0) throw new Error("Duplicate fields in status");
  return value;
}
