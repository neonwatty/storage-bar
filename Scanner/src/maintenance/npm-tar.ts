import { gunzipSync } from "node:zlib";

// Accept only plain regular-file records from npm pack. No extraction,
// subprocess, filesystem path resolution, or fallback to a permissive reader.
function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Unsupported npm package archive");
}

function zero(bytes: Buffer) {
  return bytes.every((byte) => byte === 0);
}

function octal(bytes: Buffer) {
  const field = bytes.toString("latin1");
  valid(/^[0-7]+ \0$/.test(field));
  return Number.parseInt(field, 8);
}

function fileHeader(block: Buffer) {
  valid(block.length === 512 && block[156] === 48);
  valid(block.toString("latin1", 257, 265) === "ustar\x0000");
  // No link target, path prefix, extension, or alternate numeric encoding.
  valid(zero(block.subarray(157, 257)) && zero(block.subarray(345)));
  valid(octal(block.subarray(100, 108)) === 0o644);
  const size = octal(block.subarray(124, 136));
  const sum = block.reduce(
    (total, byte, i) => total + (i >= 148 && i < 156 ? 32 : byte),
    0,
  );
  valid(octal(block.subarray(148, 156)) === sum);
  const end = block.indexOf(0);
  valid(end > 0 && end < 100 && zero(block.subarray(end, 100)));
  const path = block.toString("latin1", 0, end);
  valid(path.startsWith("package/"));
  const name = path.slice("package/".length);
  for (const part of name.split("/")) {
    valid(/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(part));
    valid(!["node_modules", "binding.gyp"].includes(part.toLowerCase()));
  }
  return { name, size };
}

// Cap expanded input and record count. Only literal, unique names under
// package/ can enter the comparison, never symlinks, hardlinks or PAX records.
export function npmArchive(bytes: Buffer) {
  const tar = gunzipSync(bytes, { maxOutputLength: 16 * 1024 * 1024 });
  const files = new Map<string, Buffer>();
  const names = new Set<string>();
  let offset = 0;
  while (offset < tar.length - 1024) {
    const { name, size } = fileHeader(tar.subarray(offset, offset + 512));
    valid(files.size < 4096 && !names.has(name.toLowerCase()));
    names.add(name.toLowerCase());
    offset += 512;
    const end = offset + size;
    const padded = offset + Math.ceil(size / 512) * 512;
    valid(padded <= tar.length - 1024 && zero(tar.subarray(end, padded)));
    files.set(name, tar.subarray(offset, end));
    offset = padded;
  }
  valid(offset === tar.length - 1024 && zero(tar.subarray(offset)));
  valid(files.has("package.json"));
  return files;
}
