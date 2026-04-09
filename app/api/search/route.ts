import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import FirecrawlApp from "@mendable/firecrawl-js";

interface JobResult {
  title: string;
  company: string;
  location: string;
  url: string;
  snippet: string;
}

function parseJobsFromMarkdown(markdown: string, baseQuery: string): JobResult[] {
  const jobs: JobResult[] = [];
  const lines = markdown.split("\n");

  // LinkedIn job listings typically appear as markdown links with job title
  // Pattern: [Job Title at Company](url) or similar
  const linkPattern = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
  let match;

  while ((match = linkPattern.exec(markdown)) !== null) {
    const text = match[1];
    const url = match[2];

    // Filter for actual job listing URLs
    if (!url.includes("/jobs/view/") && !url.includes("/jobs/collections/")) continue;

    // Try to extract company from surrounding context
    const urlIndex = markdown.indexOf(match[0]);
    const surrounding = markdown.slice(Math.max(0, urlIndex - 200), urlIndex + 200);
    const companyMatch = surrounding.match(/at\s+([A-Z][^·\n|]+?)(?:\s*·|\s*\||\s*\n)/);

    jobs.push({
      title: text.replace(/\s+at\s+.+$/, "").trim(),
      company: companyMatch?.[1]?.trim() || "Unknown",
      location: "",
      url,
      snippet: surrounding.replace(/\[.*?\]\(.*?\)/g, "").trim().slice(0, 120),
    });

    if (jobs.length >= 20) break;
  }

  // Fallback: look for structured list items
  if (jobs.length === 0) {
    for (const line of lines) {
      const itemMatch = line.match(/^[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
      if (itemMatch) {
        jobs.push({
          title: itemMatch[1],
          company: "",
          location: "",
          url: itemMatch[2],
          snippet: line.replace(/\[.*?\]\(.*?\)/g, "").trim().slice(0, 120),
        });
        if (jobs.length >= 20) break;
      }
    }
  }

  // Last fallback: return a placeholder so the UI has something to show
  if (jobs.length === 0) {
    jobs.push({
      title: `${baseQuery} — see LinkedIn`,
      company: "LinkedIn",
      location: "",
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(baseQuery)}`,
      snippet: "Click to view search results on LinkedIn",
    });
  }

  return jobs;
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const { title, location } = await request.json();

  if (!title) {
    return new Response(JSON.stringify({ error: "Job title is required" }), {
      status: 400,
    });
  }

  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  if (!firecrawlKey) {
    return new Response(
      JSON.stringify({ error: "FIRECRAWL_API_KEY not configured" }),
      { status: 500 }
    );
  }

  const searchUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(title)}${location ? `&location=${encodeURIComponent(location)}` : ""}`;

  try {
    const fc = new FirecrawlApp({ apiKey: firecrawlKey });
    const scraped = await fc.scrape(searchUrl, { formats: ["markdown"] });

    if (!scraped.markdown) {
      return new Response(
        JSON.stringify({ jobs: [], fallbackUrl: searchUrl }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    const jobs = parseJobsFromMarkdown(scraped.markdown, title);
    return new Response(JSON.stringify({ jobs, fallbackUrl: searchUrl }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Search failed";
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
}
