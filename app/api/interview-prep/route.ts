import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getPool } from "@/lib/db";
import { getUserAISettings } from "@/lib/user-settings";
import {
  FREE_LIMITS,
  getUserUsage,
  hasFreeInterviewPrepRemaining,
  incrementInterviewPrepCount,
} from "@/lib/usage";
import Groq from "groq-sdk";
import { groqRequest } from "@/lib/groq-model";
import { UUID_RE, readJsonObject } from "@/lib/api-input";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// POST /api/interview-prep - Generate interview prep questions
export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonObject(req);
  const jobId = typeof body?.jobId === "string" ? body.jobId : "";

  if (!jobId) {
    return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  }
  if (!UUID_RE.test(jobId)) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const pool = getPool();

  // Get job + user resume
  const { rows } = await pool.query(
    `SELECT sj.*, p.resume_text, p.skills, p.experience_level
     FROM scraped_jobs sj
     LEFT JOIN profiles p ON p.user_id = sj.user_id
     WHERE sj.id = $1 AND sj.user_id = $2`,
    [jobId, session.user.id]
  );

  if (rows.length === 0) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const job = rows[0];

  // Freemium check
  const userSettings = await getUserAISettings(session.user.id);
  const hasUserKey = !!userSettings.apiKey;

  if (!hasUserKey) {
    const usage = await getUserUsage(session.user.id);
    if (!hasFreeInterviewPrepRemaining(usage)) {
      return NextResponse.json(
        {
          error: "Free interview prep exhausted",
          message: `You've used all ${FREE_LIMITS.interview_prep} free interview preps. Add your own API key in Settings to continue.`,
          requiresApiKey: true,
        },
        { status: 403 }
      );
    }
  }

  const systemPrompt = `You are an expert career coach and interview preparer. Generate interview preparation materials for a candidate.

Return a valid JSON object with this exact structure:
{
  "role_questions": ["5 role-specific technical/skill questions"],
  "behavioral_questions": ["3 behavioral STAR-method questions"],
  "company_questions": ["2 questions about the company/culture"],
  "suggested_answers": ["Brief suggested talking points for each role question, using candidate's resume"],
  "tips": ["3-5 quick tips for this specific interview"]
}

IMPORTANT: Return ONLY the JSON object, no markdown, no code blocks, no explanations.`;

  const userPrompt = `JOB TITLE: ${job.title}
COMPANY: ${job.company}
LOCATION: ${job.location || "Not specified"}
JOB DESCRIPTION: ${job.description || "Not provided"}

CANDIDATE EXPERIENCE LEVEL: ${job.experience_level || "entry-level"}
CANDIDATE SKILLS: ${job.skills || "Not specified"}
CANDIDATE RESUME:
${job.resume_text || "Not provided"}`;

  try {
    let content = "";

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
          max_tokens: 3000,
          temperature: 0.5,
        });
        content = completion.choices[0].message.content || "";
        break;
      }
      case "anthropic": {
        const anthropic = new Anthropic({
          apiKey: userSettings.apiKey || process.env.ANTHROPIC_API_KEY || "",
        });
        const message = await anthropic.messages.create({
          model: userSettings.model || "claude-3-5-sonnet-20241022",
          max_tokens: 3000,
          temperature: 0.5,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        });
        content =
          message.content[0].type === "text" ? message.content[0].text : "";
        break;
      }
      default: {
        const groq = new Groq({
          apiKey: userSettings.apiKey || process.env.GROQ_API_KEY || "",
        });
        const completion = await groq.chat.completions.create({
          ...groqRequest(userSettings.model, 3000),
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.5,
        });
        content = completion.choices[0].message.content || "";
        break;
      }
    }

    // Parse the JSON response
    let prep;
    try {
      // Strip markdown code blocks if present
      const cleaned = content
        .replace(/```json\n?/g, "")
        .replace(/```\n?/g, "")
        .trim();
      prep = JSON.parse(cleaned);
    } catch {
      prep = {
        role_questions: ["Could not parse AI response. Please try again."],
        behavioral_questions: [],
        company_questions: [],
        suggested_answers: [],
        tips: [],
        raw: content,
      };
    }

    // Increment usage if free tier
    if (!hasUserKey) {
      await incrementInterviewPrepCount(session.user.id);
    }

    return NextResponse.json({ prep, job_title: job.title, company: job.company });
  } catch (error) {
    console.error("Interview prep error:", error);
    return NextResponse.json(
      { error: "Failed to generate interview prep" },
      { status: 500 }
    );
  }
}
