// Which Run Hireloop rows really need the user. Pure (no React, no imports), so
// tests/needs-you.test.ts can load it directly.

/** The fields of an activity row (GET /api/autopilot/activity) these checks read. */
export interface AttemptRow {
  status: string;
  dry_run?: boolean | null;
  reason?: string | null;
}

/**
 * The reason the run loop stores on a dry-run attempt. Must stay equal to
 * DRY_RUN_REASON in lib/autopilot.ts (the test checks it).
 */
export const TEST_RUN_REASON = "Dry run: the form was filled but not submitted";

/** A test run: the form was filled in dry-run mode and nothing was submitted. */
export function isTestRun(r: AttemptRow): boolean {
  return r.dry_run === true || r.reason === TEST_RUN_REASON;
}

/**
 * Real work for the user: blocked forms, missing answers, logins, CAPTCHAs and
 * forms that could not be filled. A test run is never one of them, even though
 * the run loop stores it with status needs_user.
 */
export function needsYou(r: AttemptRow): boolean {
  return (r.status === "needs_user" || r.status === "failed") && !isTestRun(r);
}

/** A finished test-run attempt: listed with the applications, not in "Needs you". */
export function isTestRunAttempt(r: AttemptRow): boolean {
  return (r.status === "needs_user" || r.status === "failed") && isTestRun(r);
}

/** The "Needs you" count: rows that need the user, test runs left out. */
export function countNeedsYou(rows: readonly AttemptRow[]): number {
  let n = 0;
  for (const r of rows) if (needsYou(r)) n++;
  return n;
}
