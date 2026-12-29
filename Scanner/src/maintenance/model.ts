export const dayMs = 86_400_000;
export const imageReviewDays = 30;
export const automatedFloor = 7;

export function generatedMinimum(days: number, automated: boolean): number {
  return Math.max(days, automated ? automatedFloor : 14);
}

export interface Entry {
  approval?: {
    root: string;
    head: string;
    rootId: string;
    targetId: string;
    fingerprint: string;
    outputFingerprint: string;
  };
  worktreeIdentity?: {
    head: string;
    branch: string;
    registrationId: string;
    rootId: string;
    projectId: string;
    fingerprint: string;
  };
  activityKind?: "automated" | "human-or-unattributed";
  resource: "generated-output" | "worktree" | "container" | "image";
  target: string;
  project?: string;
  decision: "candidate" | "hold";
  action: "remove" | "stop" | "review";
  reasons: string[];
  finishedAt?: string;
  lastActivityAt: string | null;
  estimatedBytes: number | null;
}

export interface Inventory {
  entries: Entry[];
  issues: string[];
}

export function decision(reasons: string[]): Entry["decision"] {
  return reasons.length ? "hold" : "candidate";
}

export function atLeastDaysOld(
  time: number | null,
  days: number,
  now: number,
): boolean {
  return time !== null && now - time >= days * dayMs;
}

export function diskLevel(
  freeBytes: number,
  warnGB: number,
  criticalGB: number,
): "normal" | "warning" | "critical" {
  if (freeBytes < criticalGB * 1e9) return "critical";
  if (freeBytes < warnGB * 1e9) return "warning";
  return "normal";
}

export function iso(time: number | null): string | null {
  return time === null ? null : new Date(time).toISOString();
}
