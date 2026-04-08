import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import Groq from "groq-sdk";

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const { jobDescription, cvContent } = await request.json();

  if (!jobDescription || !cvContent) {
    return new Response(
      JSON.stringify({
        error: "Both job description and CV content are required",
      }),
      { status: 400 }
    );
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "GROQ_API_KEY not configured" }),
      { status: 500 }
    );
  }

  const systemPrompt = `You are an expert ATS-optimized CV writer. Given a job description and a candidate's current CV, generate a tailored version of the CV that:

1. Mirrors the job description's keywords and terminology
2. Reorders and emphasizes relevant experience
3. Quantifies achievements where possible
4. Keeps the content truthful — only rephrase, never fabricate
5. Uses a clean, professional format in markdown
6. Includes a tailored professional summary at the top

Output ONLY the tailored CV in markdown format, ready to use.`;

  const userMessage = `## Job Description\n\n${jobDescription}\n\n---\n\n## Current CV\n\n${cvContent}`;

  const client = new Groq({ apiKey });

  const stream = await client.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    max_tokens: 4096,
    messages: [
      { role: "system", content: systemPrompt },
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
