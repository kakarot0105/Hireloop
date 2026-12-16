import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { getUserAISettings } from "@/lib/user-settings";
import {
  FREE_LIMITS,
  getUserUsage,
  incrementTailorCount,
} from "@/lib/usage";
import Groq from "groq-sdk";
import { groqRequest } from "@/lib/groq-model";
import { UUID_RE } from "@/lib/api-input";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

async function executeTailoring(jobId: string, userId: string) {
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

  // Freemium check: free tailored resumes via Groq, then require own key
  if (!hasUserProvidedKey) {
    const usage = await getUserUsage(userId);
    const currentCount = usage.tailor_count || 0;
    if (currentCount >= FREE_LIMITS.tailors) {
      return {
        error: "Free tailored resumes exhausted",
        message: `You've used all ${FREE_LIMITS.tailors} free tailored resumes. Please add your own API key in Settings to continue.`,
        requiresApiKey: true,
        status: 403
      };
    }
  }

  const resolvedApiKey =
    userSettings.apiKey ||
    (userSettings.provider === "openai"
      ? process.env.OPENAI_API_KEY
      : userSettings.provider === "anthropic"
        ? process.env.ANTHROPIC_API_KEY
        : process.env.GROQ_API_KEY) ||
    "";

  if (!resolvedApiKey) {
    return {
      error: "AI API key not configured",
      message:
        "Add your AI API key in Settings (or set GROQ_API_KEY on the server) to generate tailored resumes.",
      requiresApiKey: true,
      status: 400,
    };
  }

  try {
    let tailoredResume: string;
    let coverLetter: string;

    const systemPrompt = `You are a senior technical recruiter and professional resume writer with 15 years of experience helping candidates land jobs at top companies.

Your task: rewrite the candidate's resume to be perfectly tailored for the specific job below.

RULES:
1. Use the EXACT keywords, tools, and phrases from the job description — ATS systems scan for these literally
2. Reorder and rewrite bullet points to lead with the most relevant experience for THIS role
3. Quantify achievements wherever possible (%, $, time saved, team size, scale)
4. Keep the Professional Summary laser-focused on why this person is ideal for THIS specific role and company
5. Only include skills listed in the job description or directly relevant to it
6. Never invent experience — only reframe and emphasize what's in the original resume
7. If the job description is sparse, infer requirements from the job title and company type

OUTPUT FORMAT — use this exact structure:
# [Candidate Full Name]
[email] | [phone] | [location] | [linkedin/github if present]

## Professional Summary
2-3 sentences. Mention the exact job title, company name, and 2-3 specific skills from the job description.

## Experience
### [Job Title] | [Company] | [Dates]
- Strong action verb + specific achievement + quantified result
- (3-5 bullets per role, most relevant to the target job listed first)

## Skills
Group by category matching the JD (e.g. Languages, Frameworks, Cloud, Tools)

## Education
[Degree] | [School] | [Year]

---COVER LETTER---

Write a 3-paragraph cover letter:
- Para 1: Hook — specific reason you want THIS role at THIS company (reference something real about the company/role)
- Para 2: Your strongest 2-3 relevant achievements with numbers
- Para 3: Call to action

Sign off as the candidate by name.`;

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
          apiKey: resolvedApiKey,
        });
        const completion = await openai.chat.completions.create({
          model: userSettings.model || "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_tokens: 8192,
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
          apiKey: resolvedApiKey,
        });
        const message = await anthropic.messages.create({
          model: userSettings.model || "claude-3-5-sonnet-20241022",
          max_tokens: 8192,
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
          apiKey: resolvedApiKey,
        });
        const completion = await groq.chat.completions.create({
          ...groqRequest(userSettings.model, 8192),
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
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
    const msg = String(error?.message || error || "");
    const authFailed =
      /api key|unauthorized|invalid.*key|401|403|authentication/i.test(msg);
    if (authFailed) {
      return {
        error: "AI provider rejected the API key",
        message:
          "Your AI API key looks invalid or expired. Update it in Settings and try again.",
        requiresApiKey: true,
        details: msg.slice(0, 200),
        status: 401,
      };
    }
    return {
      error: "Failed to tailor resume",
      message: msg.slice(0, 300) || "Unexpected tailoring error",
      status: 500,
    };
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
  if (!UUID_RE.test(jobId)) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  const result = await executeTailoring(jobId, session.user.id);
  
  if (result.error) {
    return NextResponse.json(result, { status: result.status });
  }

  return NextResponse.json({ success: true });
}
