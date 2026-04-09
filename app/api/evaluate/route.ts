import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import Groq from "groq-sdk";
import FirecrawlApp from "@mendable/firecrawl-js";

const SYSTEM_PROMPT = `You are a career advisor. Analyze this job description against the candidate's resume and provide:
1. Overall fit score: A (excellent), B (good), C (average), D (below average), F (poor fit)
2. Top 3 pros (why this is a good fit)
3. Top 3 cons (gaps or concerns)
4. Salary estimate if not mentioned
5. One-line recommendation

Return as JSON: { "score": "A", "summary": "...", "pros": [...], "cons": [...], "salary": "...", "recommendation": "..." }`;

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const { jobUrl, jobDescription, userProfile } = await request.json();

  if (!jobUrl && !jobDescription) {
    return new Response(
      JSON.stringify({ error: "Either jobUrl or jobDescription is required" }),
      { status: 400 }
    );
  }

  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    return new Response(
      JSON.stringify({ error: "GROQ_API_KEY not configured" }),
      { status: 500 }
    );
  }

  let jdText = jobDescription || "";

  // Scrape URL with Firecrawl if provided
  if (jobUrl) {
    const firecrawlKey = process.env.FIRECRAWL_API_KEY;
    if (firecrawlKey) {
      try {
        const fc = new FirecrawlApp({ apiKey: firecrawlKey });
        const scraped = await fc.scrape(jobUrl, { formats: ["markdown"] });
        if (scraped.markdown) {
          jdText = scraped.markdown;
        }
      } catch {
        // Fall through to use jobUrl as text if scraping fails
        jdText = jdText || jobUrl;
      }
    } else {
      jdText = jdText || jobUrl;
    }
  }

  let userMessage = `Job Description:\n\n${jdText}`;
  if (userProfile) {
    userMessage += `\n\n---\n\nCandidate Resume:\n${userProfile}`;
  }

  const client = new Groq({ apiKey: groqKey });

  const stream = await client.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    max_tokens: 2048,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userMessage },
    ],
    stream: true,
  });

  const encoder = new TextEncoder();

  const readableStream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of stream) {
          const content = chunk.choices[0]?.delta?.content || "";
          if (content) {
            controller.enqueue(encoder.encode(content));
          }
        }
        controller.close();
      } catch (err) {
        const message = err instanceof Error ? err.message : "Stream error";
        controller.enqueue(encoder.encode(`\n\n[Error: ${message}]`));
        controller.close();
      }
    },
  });

  return new Response(readableStream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Transfer-Encoding": "chunked",
    },
  });
}
