import { NextRequest, NextResponse } from "next/server";
import FirecrawlApp from "@mendable/firecrawl-js";
import { ApifyClient } from "apify-client";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { getUserApiKey } from "@/app/api/settings/route";

interface ScrapedJob {
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  description: string;
  job_type: string;
}

function parseJobsFromMarkdown(markdown: string, defaultLocation: string): ScrapedJob[] {
  const lines = markdown.split("\n");
  const jobs: ScrapedJob[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes("linkedin.com/jobs/view/") && line.includes("[")) {
      const titleMatch = line.match(/\[([^\]]+)\]/);
      const urlMatch = line.match(/\(([^)]+linkedin\.com\/jobs\/view\/[^)]+)\)/);
      if (titleMatch && urlMatch) {
        const company = lines[i + 1]?.replace(/^[-*#>\s]+/, "").trim() || "";
        const loc = lines[i + 2]?.replace(/^[-*#>\s]+/, "").trim() || defaultLocation;
        const desc = lines[i + 3]?.replace(/^[-*#>\s]+/, "").trim() || "";
        jobs.push({
          title: titleMatch[1],
          company,
          location: loc,
          salary: "",
          url: urlMatch[1],
          description: desc,
          job_type: "",
        });
      }
    }
  }
  return jobs;
}

function parseIndeedJobsFromMarkdown(markdown: string, defaultLocation: string): ScrapedJob[] {
  const lines = markdown.split("\n");
  const jobs: ScrapedJob[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes("indeed.com") && line.includes("[")) {
      const titleMatch = line.match(/\[([^\]]+)\]/);
      const urlMatch = line.match(/\((https?:\/\/[^)]+indeed\.com[^)]+)\)/);
      if (titleMatch && urlMatch) {
        const company = lines[i + 1]?.replace(/^[-*#>\s]+/, "").trim() || "";
        const loc = lines[i + 2]?.replace(/^[-*#>\s]+/, "").trim() || defaultLocation;
        const salary = lines[i + 3]?.replace(/^[-*#>\s]+/, "").trim() || "";
        jobs.push({
          title: titleMatch[1],
          company,
          location: loc,
          salary: salary.includes("$") || salary.toLowerCase().includes("hour") ? salary : "",
          url: urlMatch[1],
          description: "",
          job_type: "",
        });
      }
    }
  }
  return jobs;
}

// Scrape using Firecrawl
async function scrapeWithFirecrawl(
  apiKey: string,
  role: string,
  location: string
): Promise<ScrapedJob[]> {
  const firecrawl = new FirecrawlApp({ apiKey });
  const allJobs: ScrapedJob[] = [];

  // Scrape LinkedIn
  try {
    const linkedinUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(role)}&location=${encodeURIComponent(location)}`;
    const result = await firecrawl.scrape(linkedinUrl, { formats: ["markdown"] });
    const md = result.markdown || "";
    const parsed = parseJobsFromMarkdown(md, location);
    allJobs.push(...parsed);
  } catch (e) {
    console.error("LinkedIn scrape failed:", e);
  }

  // Scrape Indeed
  try {
    const indeedUrl = `https://www.indeed.com/jobs?q=${encodeURIComponent(role)}&l=${encodeURIComponent(location)}`;
    const result = await firecrawl.scrape(indeedUrl, { formats: ["markdown"] });
    const md = result.markdown || "";
    const parsed = parseIndeedJobsFromMarkdown(md, location);
    allJobs.push(...parsed);
  } catch (e) {
    console.error("Indeed scrape failed:", e);
  }

  return allJobs;
}

// Scrape using Apify (LinkedIn Jobs Scraper)
async function scrapeWithApify(
  apiKey: string,
  role: string,
  location: string
): Promise<ScrapedJob[]> {
  const client = new ApifyClient({ token: apiKey });
  const allJobs: ScrapedJob[] = [];

  // LinkedIn Jobs Scraper actor
  const actorId = "hudolkGwRSdEYjE5b";
  
  try {
    const run = await client.actor(actorId).call({
      position: role,
      location: location || "United States",
      maxItems: 25,
      parseCompanyDetails: false,
    });

    const { items } = await client.dataset(run.defaultDatasetId).listItems();

    for (const item of items) {
      if (item.title && item.url) {
        allJobs.push({
          title: item.title as string,
          company: (item.companyName as string) || "",
          location: (item.location as string) || location,
          salary: (item.salary as string) || "",
          url: item.url as string,
          description: (item.descriptionText as string) || "",
          job_type: (item.jobType as string) || "",
        });
      }
    }
  } catch (e) {
    console.error("Apify scrape failed:", e);
  }

  return allJobs;
}

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { role, salaryMin, jobType, location, scraper = "firecrawl" } = await req.json();
  if (!role?.trim()) {
    return NextResponse.json({ error: "Role is required" }, { status: 400 });
  }

  const loc = location?.trim() || "";
  let allJobs: ScrapedJob[] = [];
  let usedUserKey = false;

  // Try Apify first if selected or if user has Apify key
  if (scraper === "apify") {
    const userApifyKey = await getUserApiKey(session.user.id, "apify");
    const apifyApiKey = userApifyKey || process.env.APIFY_API_KEY;

    if (!apifyApiKey) {
      return NextResponse.json(
        { error: "Apify API key not configured. Please add your API key in Settings or use Firecrawl." },
        { status: 400 }
      );
    }

    allJobs = await scrapeWithApify(apifyApiKey, role, loc);
    usedUserKey = !!userApifyKey;
  }

  // Fall back to Firecrawl if Apify not selected or failed
  if (allJobs.length === 0 && scraper !== "apify") {
    const userFirecrawlKey = await getUserApiKey(session.user.id, "firecrawl");
    const firecrawlApiKey = userFirecrawlKey || process.env.FIRECRAWL_API_KEY;

    if (!firecrawlApiKey) {
      return NextResponse.json(
        { error: "Firecrawl API key not configured. Please add your API key in Settings or use Apify." },
        { status: 400 }
      );
    }

    allJobs = await scrapeWithFirecrawl(firecrawlApiKey, role, loc);
    usedUserKey = !!userFirecrawlKey;
  }

  // Deduplicate by URL
  const seen = new Set<string>();
  const uniqueJobs = allJobs.filter((j) => {
    if (seen.has(j.url)) return false;
    seen.add(j.url);
    return true;
  });

  const jobs = uniqueJobs.slice(0, 25);

  // Save to DB and trigger tailoring
  const pool = getPool();
  const savedIds: string[] = [];

  for (const job of jobs) {
    try {
      const { rows } = await pool.query(
        `INSERT INTO scraped_jobs (user_id, title, company, location, salary, job_type, url, description)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [
          session.user.id,
          job.title,
          job.company,
          job.location,
          job.salary,
          jobType !== "any" ? jobType : job.job_type,
          job.url,
          job.description,
        ]
      );
      if (rows[0]?.id) savedIds.push(rows[0].id);
    } catch (e) {
      console.error("Failed to save job:", e);
    }
  }

  // Trigger tailoring non-blocking
  const baseUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
  for (const jobId of savedIds) {
    fetch(`${baseUrl}/api/tailor/${jobId}`, { method: "POST" }).catch(() => {});
  }

  return NextResponse.json({ jobs, usedUserKey, scraper: scraper === "apify" ? "apify" : "firecrawl" });
}
