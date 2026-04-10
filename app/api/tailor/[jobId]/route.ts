import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { getUserAISettings, getUserApiKey } from "@/app/api/settings/route";
import Groq from "groq-sdk";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// POST /api/tailor/[jobId] - Generate tailored resume for a scraped job
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await params;
  const pool = getPool();

  // Get job details
  const { rows: jobRows } = await pool.query(
    `SELECT sj.*, u.cv_content 
     FROM scraped_jobs sj
     LEFT JOIN applications u ON u.user_id = sj.user_id
     WHERE sj.id = $1 AND sj.user_id = $2`,
    [jobId, session.user.id]
  );

  if (jobRows.length === 0) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const job = jobRows[0];

  // If no CV content, can't tailor
  if (!job.cv_content) {
    return NextResponse.json({ error: "No CV content available" }, { status: 400 });
  }

  // Get user's AI settings
  const userSettings = await getUserAISettings(session.user.id);

  try {
    let tailoredResume: string;
    let coverLetter: string;

    const systemPrompt = `You are an expert resume writer. Create a tailored resume and cover letter for this specific job.
Rules:
- Mirror keywords from the job description for ATS optimization
- Highlight only relevant experience
- Keep all information truthful
- Format resume as clean markdown with: Summary, Experience, Skills, Education
- Write a compelling cover letter (3-4 paragraphs) explaining why the candidate is a great fit`;

    const userPrompt = `JOB TITLE: ${job.title}
COMPANY: ${job.company}
JOB DESCRIPTION: ${job.description || "Not provided"}

CANDIDATE CV:
${job.cv_content}`;

    switch (userSettings.provider) {
      case "openai": {
        const openai = new OpenAI({
          apiKey: userSettings.apiKey || process.env.OPENAI_API_KEY || "",
        });
        const completion = await openai.chat.completions.create({
          model: userSettings.model || "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_tokens: 4096,
          temperature: 0.4,
        });
        const content = completion.choices[0].message.content || "";
        tailoredResume = content;
        coverLetter = "";
        break;
      }

      case "anthropic": {
        const anthropic = new Anthropic({
          apiKey: userSettings.apiKey || process.env.ANTHROPIC_API_KEY || "",
        });
        const message = await anthropic.messages.create({
          model: userSettings.model || "claude-3-5-sonnet-20241022",
          max_tokens: 4096,
          temperature: 0.4,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        });
        const content = message.content[0].type === "text" ? message.content[0].text : "";
        tailoredResume = content;
        coverLetter = "";
        break;
      }

      default: // groq
        const groq = new Groq({
          apiKey: userSettings.apiKey || process.env.GROQ_API_KEY || "",
        });
        const completion = await groq.chat.completions.create({
          model: userSettings.model || "llama-3.3-70b-versatile",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_tokens: 4096,
          temperature: 0.4,
        });
        const content = completion.choices[0].message.content || "";
        tailoredResume = content;
        coverLetter = "";
        break;
    }

    // Save tailored content
    await pool.query(
      `UPDATE scraped_jobs 
       SET tailored_resume = $1, cover_letter = $2, status = 'tailored', updated_at = now()
       WHERE id = $3`,
      [tailoredResume, coverLetter, jobId]
    );

    // Create notification
    await pool.query(
      `INSERT INTO notifications (user_id, message, link)
       VALUES ($1, $2, $3)`,
      [
        session.user.id,
        `Tailored resume ready for ${job.title} at ${job.company}`,
        `/applications`,
      ]
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Tailoring error:", error);
    return NextResponse.json(
      { error: "Failed to tailor resume" },
      { status: 500 }
    );
  }
}
