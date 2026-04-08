import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import Anthropic from "@anthropic-ai/sdk";
import * as fs from "fs";
import * as path from "path";

function loadModeFile(filename: string): string {
  try {
    const filePath = path.join(process.cwd(), "..", "modes", filename);
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return "";
  }
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const { jobDescription, userProfile } = await request.json();

  if (!jobDescription) {
    return new Response(
      JSON.stringify({ error: "Job description is required" }),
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

  const sharedPrompt = loadModeFile("_shared.md");
  const ofertaPrompt = loadModeFile("oferta.md");
  const systemPrompt = `${sharedPrompt}\n\n---\n\n${ofertaPrompt}`.trim();

  let userMessage = `Evalua esta oferta:\n\n${jobDescription}`;
  if (userProfile) {
    userMessage += `\n\n---\n\nPerfil del candidato:\n${userProfile}`;
  }

  const client = new Anthropic({ apiKey });

  const stream = client.messages.stream({
    model: "claude-opus-4-5-20250514",
    max_tokens: 8192,
    system: systemPrompt || undefined,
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
