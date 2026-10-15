import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getCareerOpsPath, resolvePlaywrightEntry } from "@/lib/career-ops";

export const dynamic = "force-dynamic";

export async function GET() {
  const careerOpsPath = getCareerOpsPath();
  const templatePath = path.join(careerOpsPath, "templates", "cv-template.html");
  const generateScript = path.join(careerOpsPath, "generate-pdf.mjs");
  const playwright = resolvePlaywrightEntry(careerOpsPath);

  const checks = {
    ok: true,
    timestamp: new Date().toISOString(),
    databaseConfigured: Boolean(process.env.DATABASE_URL),
    authConfigured: Boolean(
      process.env.BETTER_AUTH_SECRET &&
        process.env.BETTER_AUTH_SECRET.length >= 32
    ),
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    careerOps: {
      path: careerOpsPath,
      exists: fs.existsSync(careerOpsPath),
      template: fs.existsSync(templatePath),
      generatePdf: fs.existsSync(generateScript),
      playwright: Boolean(playwright),
    },
  };

  // Liveness: process is up. career-ops / playwright readiness is informational.
  return NextResponse.json({
    ...checks,
    careerOpsReady:
      checks.careerOps.exists &&
      checks.careerOps.template &&
      checks.careerOps.generatePdf,
    pdfReady: Boolean(playwright),
  });
}
