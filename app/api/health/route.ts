import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getCareerOpsPath, resolvePlaywrightEntry } from "@/lib/career-ops";
import { getPool } from "@/lib/db";
import { buildHealthReport } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const careerOpsPath = getCareerOpsPath();
  const templatePath = path.join(careerOpsPath, "templates", "cv-template.html");
  const generateScript = path.join(careerOpsPath, "generate-pdf.mjs");
  const playwright = resolvePlaywrightEntry(careerOpsPath);

  const { status, body } = await buildHealthReport({
    getDb: getPool,
    careerOps: {
      exists: fs.existsSync(careerOpsPath),
      template: fs.existsSync(templatePath),
      generatePdf: fs.existsSync(generateScript),
      playwright: Boolean(playwright),
    },
  });

  // Liveness + DB readiness: career-ops / playwright readiness is informational.
  return NextResponse.json(body, { status });
}
