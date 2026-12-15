import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getUserAISettings } from "@/lib/user-settings";
import { getUserUsage, incrementCVCount, hasFreeCVRemaining, getRemainingFreeCV } from "@/lib/usage";
import Groq from "groq-sdk";
import { groqRequest } from "@/lib/groq-model";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobDescription, cvContent } = await req.json();

  if (!jobDescription?.trim() || !cvContent?.trim()) {
    return NextResponse.json(
      { error: "Job description and CV content are required" },
      { status: 400 }
    );
  }

  // Get user's AI settings
  const userSettings = await getUserAISettings(session.user.id);
  
  // Check usage for free tier
  const usage = await getUserUsage(session.user.id);
  const hasUserProvidedKey = !!userSettings.apiKey;
  const hasFreeRemaining = hasFreeCVRemaining(usage);
  const remainingFree = getRemainingFreeCV(usage);

  // If no user key and free tier exhausted, require API key
  if (!hasUserProvidedKey && !hasFreeRemaining) {
    return NextResponse.json(
      { 
        error: "Free CV generations exhausted", 
        message: "You've used all 5 free CV generations. Please add your own API key in Settings to continue.",
        freeCVUsed: usage.cv_generate_count,
        freeCVTotal: 5,
        requiresApiKey: true
      },
      { status: 403 }
    );
  }
  
  // Use user's API key or fall back to server default
  const useUserKey = hasUserProvidedKey;

  try {
    let result: string;

    switch (userSettings.provider) {
      case "openai": {
        const openai = new OpenAI({
          apiKey: userSettings.apiKey || process.env.OPENAI_API_KEY || "",
        });
        const completion = await openai.chat.completions.create({
          model: userSettings.model || "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content: `You are an expert resume writer. Rewrite the candidate's resume tailored for this specific job.
- Mirror keywords from the job description for ATS optimization
- Strengthen bullet points with quantified achievements where possible
- Keep all information truthful
- Format as clean markdown with sections: Summary, Experience, Skills, Education`,
            },
            {
              role: "user",
              content: `JOB DESCRIPTION:\n${jobDescription}\n\nORIGINAL RESUME:\n${cvContent}`,
            },
          ],
          max_tokens: 4096,
          temperature: 0.4,
        });
        result = completion.choices[0].message.content || "";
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
          system: `You are an expert resume writer. Rewrite the candidate's resume tailored for this specific job.
- Mirror keywords from the job description for ATS optimization
- Strengthen bullet points with quantified achievements where possible
- Keep all information truthful
- Format as clean markdown with sections: Summary, Experience, Skills, Education`,
          messages: [
            {
              role: "user",
              content: `JOB DESCRIPTION:\n${jobDescription}\n\nORIGINAL RESUME:\n${cvContent}`,
            },
          ],
        });
        result = message.content[0].type === "text" ? message.content[0].text : "";
        break;
      }

      case "kimi": {
        const kimi = new OpenAI({
          apiKey: userSettings.apiKey || process.env.KIMI_API_KEY || "",
          baseURL: "https://api.moonshot.cn/v1",
        });
        const completion = await kimi.chat.completions.create({
          model: userSettings.model || "moonshot-v1-8k",
          messages: [
            {
              role: "system",
              content: `You are an expert resume writer. Rewrite the candidate's resume tailored for this specific job.
- Mirror keywords from the job description for ATS optimization
- Strengthen bullet points with quantified achievements where possible
- Keep all information truthful
- Format as clean markdown with sections: Summary, Experience, Skills, Education`,
            },
            {
              role: "user",
              content: `JOB DESCRIPTION:\n${jobDescription}\n\nORIGINAL RESUME:\n${cvContent}`,
            },
          ],
          max_tokens: 4096,
          temperature: 0.4,
        });
        result = completion.choices[0].message.content || "";
        break;
      }

      default: // groq
        const groq = new Groq({
          apiKey: userSettings.apiKey || process.env.GROQ_API_KEY || "",
        });
        const completion = await groq.chat.completions.create({
          ...groqRequest(userSettings.model, 4096),
          messages: [
            {
              role: "system",
              content: `You are an expert resume writer. Rewrite the candidate's resume tailored for this specific job.
- Mirror keywords from the job description for ATS optimization
- Strengthen bullet points with quantified achievements where possible
- Keep all information truthful
- Format as clean markdown with sections: Summary, Experience, Skills, Education`,
            },
            {
              role: "user",
              content: `JOB DESCRIPTION:\n${jobDescription}\n\nORIGINAL RESUME:\n${cvContent}`,
            },
          ],
          temperature: 0.4,
        });
        result = completion.choices[0].message.content || "";
        break;
    }

    // Increment usage count if using free tier
    if (!hasUserProvidedKey) {
      await incrementCVCount(session.user.id);
    }

    return NextResponse.json({ 
      cv: result, 
      usedUserKey: useUserKey,
      remainingFreeCV: hasUserProvidedKey ? null : Math.max(0, remainingFree - 1),
      freeTier: !hasUserProvidedKey
    });
  } catch (error) {
    console.error("CV Generation error:", error);
    return NextResponse.json(
      { 
        error: "Failed to generate CV", 
        details: error instanceof Error ? error.message : "Unknown error",
        usedUserKey: useUserKey 
      },
      { status: 500 }
    );
  }
}
