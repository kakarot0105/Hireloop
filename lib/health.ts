// Pure health-check helpers (no `@/` or Next imports so `node --test` can load directly).

export interface HealthQueryable {
  query: (sql: string) => Promise<unknown>;
}

export interface CareerOpsStatus {
  exists: boolean;
  template: boolean;
  generatePdf: boolean;
  playwright: boolean;
}

export interface HealthReport {
  ok: boolean;
  timestamp: string;
  databaseConfigured: boolean;
  databaseReachable: boolean;
  authConfigured: boolean;
  groqConfigured: boolean;
  careerOps: CareerOpsStatus;
  careerOpsReady: boolean;
  pdfReady: boolean;
}

export const DEFAULT_DB_HEALTH_TIMEOUT_MS = 2500;

/**
 * Verifies database connectivity and read access to the Better Auth "user" table
 * within a short timeout. Never throws or surfaces error details.
 */
export async function checkDatabaseReachable(
  db: HealthQueryable | null | undefined,
  timeoutMs = DEFAULT_DB_HEALTH_TIMEOUT_MS
): Promise<boolean> {
  if (!db) return false;

  const effectiveTimeout =
    typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : DEFAULT_DB_HEALTH_TIMEOUT_MS;

  let timer: ReturnType<typeof setTimeout> | undefined;

  const checkPromise = (async () => {
    await db.query("SELECT 1");
    await db.query('SELECT 1 FROM "user" LIMIT 1');
    return true;
  })();

  // Prevent unhandled rejection if the timeout wins the race and a query rejects later.
  checkPromise.catch(() => {});

  const timeoutPromise = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), effectiveTimeout);
    if (typeof timer === "object" && timer !== null && "unref" in timer) {
      timer.unref();
    }
  });

  try {
    return await Promise.race([checkPromise.catch(() => false), timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface BuildHealthOptions {
  env?: Record<string, string | undefined>;
  db?: HealthQueryable | null;
  getDb?: () => HealthQueryable | null | undefined;
  timeoutMs?: number;
  careerOps: CareerOpsStatus;
  now?: () => Date;
}

export async function buildHealthReport(
  options: BuildHealthOptions
): Promise<{ status: number; body: HealthReport }> {
  const env = options.env ?? process.env;
  const databaseConfigured = Boolean(env.DATABASE_URL);

  let databaseReachable = false;
  if (databaseConfigured) {
    try {
      const db = options.db !== undefined ? options.db : options.getDb?.();
      databaseReachable = await checkDatabaseReachable(db, options.timeoutMs);
    } catch {
      databaseReachable = false;
    }
  }

  const careerOps = options.careerOps;
  const body: HealthReport = {
    ok: databaseReachable,
    timestamp: (options.now ? options.now() : new Date()).toISOString(),
    databaseConfigured,
    databaseReachable,
    authConfigured: Boolean(
      env.BETTER_AUTH_SECRET && env.BETTER_AUTH_SECRET.length >= 32
    ),
    groqConfigured: Boolean(env.GROQ_API_KEY),
    careerOps,
    careerOpsReady:
      careerOps.exists && careerOps.template && careerOps.generatePdf,
    pdfReady: careerOps.playwright,
  };

  return {
    status: databaseReachable ? 200 : 503,
    body,
  };
}
