import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { getUserAISettings } from "@/lib/user-settings";
import Groq from "groq-sdk";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

const FREE_TAILOR_LIMIT = 999; // TODO: Change to 5 for production

async function getTailorCount(userId: string): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `INSERT INTO user_usage (user_id, search_count, cv_generate_count, evaluate_count, tailor_count)
     VALUES ($1, 0, 0, 0, 0)
     ON CONFLICT (user_id)
     DO UPDATE SET updated_at = now()
     RETURNING tailor_count`,
    [userId]
  );
  return rows[0]?.tailor_count || 0;
}

async function incrementTailorCount(userId: string): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE user_usage
     SET tailor_count = tailor_count + 1, updated_at = now()
     WHERE user_id = $1
     RETURNING tailor_count`,
    [userId]
  );
  return rows[0]?.tailor_count || 0;
}

// POST /api/tailor/[jobId] - Generate tailored resume for a scraped job
export async function executeTailoring(jobId: string, userId: string) {
  const pool = getPool();

  // Get job details
  const { rows: jobRows } = await pool.query(
    `SELECT sj.*, p.resume_text
     FROM scraped_jobs sj
     LEFT JOIN profiles p ON p.user_id = sj.user_id
     WHERE sj.id = $1 AND sj.user_id = $2`,
    [jobId, userId]
  );

  if (jobRows.length === 0) {
    return { error: "Job not found", status: 404 };
  }

  const job = jobRows[0];

  // If no resume uploaded, can't tailor
  if (!job.resume_text) {
    return { error: "No resume uploaded. Please go to your Profile page and upload your resume first.", status: 400 };
  }

  // Get user's AI settings
  const userSettings = await getUserAISettings(userId);
  const hasUserProvidedKey = !!userSettings.apiKey;

  // Freemium check: 5 free tailored resumes via Groq, then require own key
  if (!hasUserProvidedKey) {
    const currentCount = await getTailorCount(userId);
    if (currentCount >= FREE_TAILOR_LIMIT) {
      return {
        error: "Free tailored resumes exhausted",
        message: `You've used all ${FREE_TAILOR_LIMIT} free tailored resumes. Please add your own API key in Settings to continue.`,
        requiresApiKey: true,
        status: 403
      };
    }
  }

  try {
    let tailoredResume: string;
    let coverLetter: string;

    const systemPrompt = `You are an expert resume writer. Create a tailored resume and cover letter for this specific job.
Rules:
- Mirror keywords from the job description for ATS optimization
- Highlight only relevant experience
- Keep all information truthful
- Format resume as clean markdown with: Summary, Experience, Skills, Education
- Write a compelling cover letter (3-4 paragraphs) explaining why the candidate is a great fit
- If the job description is minimal or missing, INFER typical requirements from the job title, company, and industry. Use your knowledge of what such a role typically requires to create relevant resume tailoring.

IMPORTANT: Output the resume first, then after a line "---COVER LETTER---" output the cover letter.`;

    const jobDesc = job.description && job.description.trim().length > 30
      ? job.description
      : `No detailed description available. Infer requirements based on the job title "${job.title}" at ${job.company || "this company"} in ${job.location || "unknown location"}. Consider typical responsibilities, required skills, and qualifications for this type of role.`;

    const userPrompt = `JOB TITLE: ${job.title}
COMPANY: ${job.company}
LOCATION: ${job.location || "Not specified"}
SALARY: ${job.salary || "Not specified"}
JOB TYPE: ${job.job_type || "Not specified"}
JOB DESCRIPTION: ${jobDesc}

CANDIDATE RESUME:
${job.resume_text}`;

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
        const parts = content.split(/---\s*COVER\s*LETTER\s*---/i);
        tailoredResume = parts[0]?.trim() || content;
        coverLetter = parts[1]?.trim() || "";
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
        const content = (message.content[0] as any).text || "";
        const parts = content.split(/---\s*COVER\s*LETTER\s*---/i);
        tailoredResume = parts[0]?.trim() || content;
        coverLetter = parts[1]?.trim() || "";
        break;
      }

      default: {
        // groq (default, used for free tier too)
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
        const parts = content.split(/---\s*COVER\s*LETTER\s*---/i);
        tailoredResume = parts[0]?.trim() || content;
        coverLetter = parts[1]?.trim() || "";
        break;
      }
    }

    // Save tailored content
    await pool.query(
      `UPDATE scraped_jobs
       SET tailored_resume = $1, cover_letter = $2, updated_at = now()
       WHERE id = $3`,
      [tailoredResume, coverLetter, jobId]
    );

    // Increment usage count if using free tier
    if (!hasUserProvidedKey) {
      await incrementTailorCount(userId);
    }

    // Create notification
    await pool.query(
      `INSERT INTO notifications (user_id, message, link)
       VALUES ($1, $2, $3)`,
      [
        userId,
        `Tailored resume ready for ${job.title} at ${job.company}`,
        `/applications`,
      ]
    );

    return { success: true, status: 200 };
  } catch (error: any) {
    console.error(`Tailoring error for job ${jobId}:`, error);
    return { error: "Failed to tailor resume", status: 500 };
  }
}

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
  const result = await executeTailoring(jobId, session.user.id);
  
  if (result.error) {
    return NextResponse.json(result, { status: result.status });
  }

  return NextResponse.json({ success: true });
}
