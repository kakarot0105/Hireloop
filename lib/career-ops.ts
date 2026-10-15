import fs from "fs";
import path from "path";

/**
 * Resolve the career-ops project directory.
 * Preference order:
 * 1. CAREER_OPS_PATH env
 * 2. In-repo ./career-ops (vendored with Hireloop)
 * 3. Sibling ../../career-ops (legacy external checkout)
 */
export function getCareerOpsPath(): string {
  if (process.env.CAREER_OPS_PATH) {
    return path.resolve(process.env.CAREER_OPS_PATH);
  }

  const inRepo = path.join(process.cwd(), "career-ops");
  if (fs.existsSync(inRepo)) {
    return inRepo;
  }

  return path.join(process.cwd(), "..", "..", "career-ops");
}

export function ensureCareerOpsLayout(careerOpsPath: string): void {
  for (const dir of ["templates", "output", "reports", "data"]) {
    fs.mkdirSync(path.join(careerOpsPath, dir), { recursive: true });
  }

  const pipelinePath = path.join(careerOpsPath, "data", "pipeline.md");
  if (!fs.existsSync(pipelinePath)) {
    fs.writeFileSync(
      pipelinePath,
      `# Career-ops Pipeline\n\n## Pending\n\n## Done\n`,
      "utf-8"
    );
  }
}

export function resolvePlaywrightEntry(careerOpsPath: string): string | null {
  const candidates = [
    path.join(careerOpsPath, "node_modules", ".bin", "playwright"),
    path.join(process.cwd(), "node_modules", ".bin", "playwright"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}
