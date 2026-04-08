import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import Anthropic from "@anthropic-ai/sdk";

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

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "ANTHROPIC_API_KEY not configured" }),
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

  const client = new Anthropic({ apiKey });

  const stream = client.messages.stream({
    model: "claude-opus-4-5-20250514",
    max_tokens: 8192,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  const encoder = new TextEncoder();

  const readableStream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            controller.enqueue(encoder.encode(event.delta.text));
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
