import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getUserUsage } from "@/lib/usage";

// GET /api/usage - Get current user's usage stats
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const usage = await getUserUsage(session.user.id);

  return NextResponse.json({
    usage: {
      searches: { used: usage.search_count || 0, limit: 5 },
      tailored_resumes: { used: usage.tailor_count || 0, limit: 5 },
      evaluations: { used: usage.evaluate_count || 0, limit: 5 },
      cv_generations: { used: usage.cv_generate_count || 0, limit: 5 },
      interview_prep: { used: usage.interview_prep_count || 0, limit: 5 },
    },
  });
}
