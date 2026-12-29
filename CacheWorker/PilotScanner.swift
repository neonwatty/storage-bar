import Foundation

enum PilotScanner {
    static func start(_ pair: WorkerPair, host: URL) throws -> WorkerProcess {
        guard let permit = pair.permit else {
            return try WorkerProcess(executable: pair.executable, script: pair.script)
        }
        try validate(permit, host: host)
        let args = [
            "--input-type=module", "--eval", bootstrap, pair.script.path, permit.directory.path,
            permit.registration, String(ProcessInfo.processInfo.processIdentifier),
            pair.fixture ? "fixture" : "installed"
        ]
        return try WorkerProcess(
            executable: pair.executable, script: pair.script, arguments: args,
            environment: pair.fixture ? [:] : installedEnvironment()
        ) { message in
            try validate(permit, host: host)
            return try permit.prepare(message)
        }
    }

    private static func validate(_ permit: PilotPermit, host: URL) throws {
        guard let current = try WorkerPair.resolve(host: host).permit,
            current.registration == permit.registration, current.directory == permit.directory
        else { throw WorkerWire.Failure.unavailable }
        try permit.verify()
    }

    private static func installedEnvironment() throws -> [String: String] {
        guard let home = AccountHome.directory else { throw WorkerWire.Failure.unavailable }
        return [
            "HOME": home.path,
            "PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin",
            "TZ": "America/Phoenix",
            "STORAGEBAR_SCAN_REPORT_DIRECTORY": home.appending(
                path: ".local/state/engineering-managers/maintenance/daily", directoryHint: .isDirectory
            ).path
        ]
    }

    // The worker selects the module, mode and account before accepting any
    // frame. A test process sets its synthetic HOME before importing the scanner.
    private static let bootstrap = #"""
        import { createInterface } from 'node:readline';
        import { pathToFileURL } from 'node:url';
        const [, file, directory, registration, owner, mode] = process.argv;
        const module = pathToFileURL(file);
        if (process.ppid !== Number(owner) || process.ppid <= 1) process.exit(1);
        process.on('SIGTERM', () => process.exit(1));
        process.stdout.on('error', () => process.exit(1));
        let guards = [];
        if (mode === 'fixture') {
            const { prepareProjects } = await import(new URL('../../test/pilot-projects.mjs', module));
            guards = await prepareProjects(directory);
        } else if (mode !== 'installed' || !process.env.HOME) {
            process.exit(1);
        }
        const { pilotBridge } = await import(module);
        const dispatch = pilotBridge(directory, registration, Number(owner), ...guards);
        for await (const line of createInterface({ input: process.stdin })) {
            try {
                process.stdout.write(dispatch(line) + '\n');
            } catch {
                process.stdout.write('{"error":true}\n');
                break;
            }
        }
        """#
}
