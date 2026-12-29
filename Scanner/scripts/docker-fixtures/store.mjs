import { strict as assert } from "node:assert";
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";
import { acquireInventoryLock } from "../../dist/maintenance/scan-lock.js";
import { hash } from "./host.mjs";

function privateFile(path, flags) {
  const fd = openSync(
    path,
    flags | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    0o600,
  );
  const info = fstatSync(fd);
  if (
    !info.isFile() ||
    info.uid !== process.getuid() ||
    info.nlink !== 1 ||
    info.mode & 0o077
  ) {
    closeSync(fd);
    throw new Error("Expected a private file with one link");
  }
  return fd;
}

export function readPrivate(path) {
  const fd = privateFile(path, constants.O_RDONLY);
  try {
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

function directory(path) {
  const info = lstatSync(path);
  assert(
    info.isDirectory() &&
      info.uid === process.getuid() &&
      !(info.mode & 0o077) &&
      realpathSync(path) === path,
    "Expected an absolute physical private directory",
  );
}

function readJournal(fd) {
  const lines = readFileSync(fd, "utf8").split("\n");
  assert.equal(lines.pop(), "", "Incomplete journal write");
  let previous = "";
  const records = [];
  for (const line of lines) {
    const { record, checksum } = JSON.parse(line);
    assert.equal(
      hash(previous + JSON.stringify(record)),
      checksum,
      "Damaged journal",
    );
    previous = checksum;
    records.push(record);
  }
  return {
    state: records.at(-1),
    records,
    save(record) {
      const checksum = hash(previous + JSON.stringify(record));
      writeFileSync(fd, JSON.stringify({ record, checksum }) + "\n");
      fsyncSync(fd);
      previous = checksum;
    },
  };
}

export function withJournal(dir, fresh, body) {
  directory(dir);
  directory(dirname(dir));
  const prior = process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY;
  process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY = dirname(dir);
  const handles = [];
  try {
    const lock = acquireInventoryLock(() => {
      throw new Error("Another fixture run is active");
    });
    handles.push(lock);
    const file = privateFile(join(dir, "expected.json"), constants.O_RDONLY);
    handles.push(file);
    const expected = JSON.parse(readFileSync(file, "utf8"));
    assert.deepEqual(
      Object.keys(expected).sort(),
      ["cliHash", "configHash", "engineId", "hostname"],
      "Unexpected pin fields",
    );
    const fd = privateFile(
      join(dir, "manifest.jsonl"),
      constants.O_RDWR |
        constants.O_APPEND |
        (fresh ? constants.O_CREAT | constants.O_EXCL : 0),
    );
    handles.push(fd);
    const journal = readJournal(fd);
    if (!fresh)
      assert(
        journal.state && journal.state.dir === dir,
        "Missing or foreign manifest",
      );
    if (fresh) {
      const folder = openSync(dir, constants.O_RDONLY);
      handles.push(folder);
      fsyncSync(folder);
    }
    return body(journal, expected, lock);
  } finally {
    for (const handle of handles) closeSync(handle);
    if (prior === undefined) delete process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY;
    else process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY = prior;
  }
}
