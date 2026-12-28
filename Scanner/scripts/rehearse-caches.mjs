import { execFileSync, spawn } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

function testApp() {
  const file = process.argv[2];
  if (
    process.argv.length !== 3 ||
    !isAbsolute(file) ||
    !lstatSync(file).isFile()
  )
    return;
  const executable = realpathSync(file);
  if (!executable.endsWith(".app/Contents/MacOS/StorageBar")) return;
  const info = join(dirname(dirname(executable)), "Info.plist");
  const bundle = execFileSync(
    "/usr/bin/plutil",
    ["-extract", "CFBundleIdentifier", "raw", info],
    { encoding: "utf8" },
  ).trim();
  if (
    /^me\.neonwatty\.storagebar\.(?:fixture|test|rehearsal)[a-z0-9.-]*$/i.test(
      bundle,
    )
  )
    return executable;
}

function launch(executable) {
  const worker = fileURLToPath(
    new URL("../test/rehearsal-scanner.mjs", import.meta.url),
  );
  const stdio = ["pipe", "pipe", "inherit"];
  const app = spawn(executable, ["--cache-projects"], { stdio });
  const scanner = spawn(process.execPath, [worker], { stdio, env: {} });
  process.stderr.write(`App PID: ${app.pid}\n`);
  app.stdout.pipe(scanner.stdin);
  scanner.stdout.pipe(app.stdin);
  const stop = () => {
    process.exitCode = 1;
    if (app.exitCode === null) app.kill();
    if (scanner.exitCode === null) scanner.kill();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  for (const child of [app, scanner]) {
    child.once("error", stop);
    child.stdin.on("error", stop);
    child.once("exit", (code) => {
      if (code !== 0) process.exitCode = 1;
    });
  }
  // The worker removes its private project on EOF, including when the app
  // terminates before finishing a batch. A crashed worker must close the app.
  app.once("exit", () => scanner.stdin.end());
  scanner.once("exit", () => {
    if (app.exitCode === null && !app.signalCode) stop();
  });
}

try {
  const executable = testApp();
  if (!executable) throw new Error();
  launch(executable);
} catch {
  process.stderr.write(
    "Provide an absolute path to an isolated StorageBar test app executable.\n",
  );
  process.exitCode = 1;
}
