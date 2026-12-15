import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getUserAISettings } from "@/lib/user-settings";
import { getPool } from "@/lib/db";
import {
  FREE_LIMITS,
  getUserUsage,
  incrementEvaluateCount,
  hasFreeEvaluationsRemaining,
  getRemainingFreeEvaluations,
} from "@/lib/usage";
import Groq from "groq-sdk";
import { groqRequest } from "@/lib/groq-model";
import { aiErrorView } from "@/lib/ai-errors";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// Scrape a job URL using Apify's website-content-crawler actor
async function scrapeJobUrl(jobUrl: string, apifyKey: string): Promise<string> {
  try {
    const url = `https://api.apify.com/v2/acts/apify~website-content-crawler/run-sync-get-dataset-items?token=${apifyKey}&timeout=60&memory=256&format=json&clean=1`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startUrls: [{ url: jobUrl }],
        maxCrawlDepth: 0,
        maxCrawlPages: 1,
      }),
      signal: AbortSignal.timeout(70000),
    });
    if (!res.ok) {
      console.error(`Apify website-content-crawler HTTP ${res.status}:`, await res.text().catch(() => ""));
      return "";
    }
    const items: any[] = await res.json();
    const item = items[0];
    return String(item?.markdown || item?.text || item?.content || "");
  } catch (e: any) {
    console.error("Apify scrape error:", e?.message);
    return "";
  }
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { jobUrl, jobDescription, saveApplication } = body;
  let resumeText = body.userProfile || body.userResume || "";

  // If no resume sent, load from profiles
  if (!resumeText) {
    try {
      const pool = getPool();
      const { rows } = await pool.query(
        `SELECT resume_text FROM profiles WHERE user_id = $1`,
        [session.user.id]
      );
      resumeText = rows[0]?.resume_text || "";
    } catch {}
  }


  // Get user's AI settings
  const userSettings = await getUserAISettings(session.user.id);

  // Check usage for free tier
  const usage = await getUserUsage(session.user.id);
  const hasUserProvidedKey = !!userSettings.apiKey;
  const hasFreeRemaining = hasFreeEvaluationsRemaining(usage);
  const remainingFree = getRemainingFreeEvaluations(usage);

  // If no user key and free tier exhausted, require API key
  if (!hasUserProvidedKey && !hasFreeRemaining) {
    return NextResponse.json(
      {
        error: "Free evaluations exhausted",
        message: `You've used all ${FREE_LIMITS.evaluations} free evaluations. Please add your own API key in Settings to continue.`,
        freeEvaluationsUsed: usage.evaluate_count,
        freeEvaluationsTotal: FREE_LIMITS.evaluations,
        requiresApiKey: true,
      },
      { status: 403 }
    );
  }

  let jobText = jobDescription || "";

  // Try to load description from saved scraped_jobs if URL matches
  if (jobUrl && !jobText) {
    try {
      const pool = getPool();
      const { rows } = await pool.query(
        `SELECT description, title, company FROM scraped_jobs WHERE user_id = $1 AND url = $2 LIMIT 1`,
        [session.user.id, jobUrl]
      );
      if (rows[0]) {
        let desc = rows[0].description;
        if (!desc || desc.trim().length < 20) {
           desc = `No detailed description available. Infer requirements based on the job title "${rows[0].title}" at ${rows[0].company || "this company"}. Consider typical responsibilities, required skills, and qualifications for this type of role.`;
        }
        
        jobText = desc;
        // Enrich with title/company context
        if (rows[0].title) {
          jobText = `Job Title: ${rows[0].title}\nCompany: ${rows[0].company || "Unknown"}\n\n${jobText}`;
        }
      }
    } catch (e) {
      console.error("DB lookup for job description failed:", e);
    }
  }

  // Scrape job URL via Apify if still no description
  if (jobUrl && !jobText) {
    const apifyKey = process.env.APIFY_API_KEY;
    if (apifyKey) {
      jobText = await scrapeJobUrl(jobUrl, apifyKey);
    }
  }

  if (!jobText) {
    return NextResponse.json(
      { error: "No job description available. Please paste the job description directly." },
      { status: 400 }
    );
  }

  // Get AI provider settings
  const aiApiKey = userSettings.apiKey || process.env.GROQ_API_KEY;
  if (!aiApiKey) {
    return NextResponse.json(
      { error: "AI API key not configured" },
      { status: 400 }
    );
  }

  try {
    let evaluation: any;

    const systemPrompt = `You are a career advisor. Analyze this job description against the candidate's resume.
Score from A-F based on overall fit, skills match, experience level, and career alignment.
Return ONLY valid JSON with this structure:
{
  "score": "A|B|C|D|F",
  "summary": "one line summary of fit",
  "pros": ["pro1", "pro2", "pro3"],
  "cons": ["con1", "con2"],
  "salary": "estimated range or 'Unknown'",
  "recommendation": "one line action recommendation"
}`;

    const userPrompt = `JOB DESCRIPTION:\n${jobText}\n\nCANDIDATE RESUME:\n${resumeText || "No resume provided"}`;

    switch (userSettings.provider) {
      case "openai": {
        const openai = new OpenAI({ apiKey: aiApiKey });
        const completion = await openai.chat.completions.create({
          model: userSettings.model || "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_tokens: 1024,
          temperature: 0.3,
          response_format: { type: "json_object" },
        });
        const content = completion.choices[0].message.content || "{}";
        evaluation = JSON.parse(content);
        break;
      }

      case "anthropic": {
        const anthropic = new Anthropic({ apiKey: aiApiKey });
        const message = await anthropic.messages.create({
          model: userSettings.model || "claude-3-5-sonnet-20241022",
          max_tokens: 1024,
          temperature: 0.3,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        });
        const content = message.content[0].type === "text" ? message.content[0].text : "{}";
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        evaluation = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
        break;
      }

      default: { // groq
        const groq = new Groq({ apiKey: aiApiKey });
        const completion = await groq.chat.completions.create({
          ...groqRequest(userSettings.model, 1024),
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.3,
        });
        const content = completion.choices[0].message.content || "{}";
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        evaluation = jsonMatch
          ? JSON.parse(jsonMatch[0])
          : {
              score: "C",
              summary: "Unable to evaluate",
              pros: [],
              cons: [],
              salary: "Unknown",
              recommendation: "Review manually",
            };
        break;
      }
    }

    // Ensure evaluation has all required fields
    evaluation = {
      score: evaluation.score || "C",
      summary: evaluation.summary || "Evaluation completed",
      pros: evaluation.pros || [],
      cons: evaluation.cons || [],
      salary: evaluation.salary || "Unknown",
      recommendation: evaluation.recommendation || "Review manually",
    };

    // Save to applications if requested
    if (saveApplication) {
      const pool = getPool();
      await pool.query(
        `INSERT INTO applications
         (user_id, company, role, score, status, job_description, evaluation_report, cv_content)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          session.user.id,
          evaluation.company || null,
          evaluation.role || null,
          evaluation.score,
          "evaluated",
          jobText,
          JSON.stringify(evaluation, null, 2),
          resumeText || null,
        ]
      );
    }

    // Increment usage count if using free tier
    if (!hasUserProvidedKey) {
      await incrementEvaluateCount(session.user.id);
    }

    return NextResponse.json({
      ...evaluation,
      usedUserKey: hasUserProvidedKey,
      remainingFreeEvaluations: hasUserProvidedKey ? null : Math.max(0, remainingFree - 1),
      freeTier: !hasUserProvidedKey,
    });
  } catch (error) {
    console.error("Evaluation error:", error);
    const view = aiErrorView(error, "Failed to evaluate job");
    return NextResponse.json({ error: view.message }, { status: view.status });
  }
}
