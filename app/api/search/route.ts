import { NextRequest, NextResponse } from "next/server";
import { ApifyClient } from "apify-client";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { getUserApiKey } from "@/lib/user-settings";
import { getUserUsage, incrementSearchCount, hasFreeSearchesRemaining, getRemainingFreeSearches } from "@/lib/usage";

interface ScrapedJob {
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  description: string;
  job_type: string;
}

// Scrape using Apify (LinkedIn Jobs Scraper) — curious_coder~linkedin-jobs-scraper
// Requires "urls" array input, not position/location params
async function scrapeWithApify(
  apiKey: string,
  role: string,
  location: string
): Promise<ScrapedJob[]> {
  const client = new ApifyClient({ token: apiKey });
  const allJobs: ScrapedJob[] = [];

  const actorId = "curious_coder~linkedin-jobs-scraper";
  const loc = location || "United States";
  const linkedinUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(role)}&location=${encodeURIComponent(loc)}`;

  try {
    const run = await client.actor(actorId).call({
      urls: [{ url: linkedinUrl }],
      maxJobsPerQuery: 25,
    });

    const { items } = await client.dataset(run.defaultDatasetId).listItems();

    for (const item of items) {
      const title = String(item.title || item.jobTitle || "").trim();
      const url = String(item.url || item.jobUrl || "").trim();
      if (title && url) {
        allJobs.push({
          title: title.substring(0, 200),
          company: String(item.companyName || item.company || "").substring(0, 100),
          location: String(item.location || item.jobLocation || loc).substring(0, 100),
          salary: String(item.salary || "").substring(0, 50),
          url: url.substring(0, 500),
          description: String(item.descriptionText || item.description || "").substring(0, 500),
          job_type: String(item.jobType || "").substring(0, 50),
        });
      }
    }
  } catch (e: any) {
    console.error("Apify scrape failed — actor:", actorId, "| message:", e?.message);
  }

  return allJobs;
}

// Fetch from Remotive public API (no key needed)
// Fields: title, company_name, candidate_required_location, salary, url, job_type, description
async function scrapeWithRemotive(role: string, location: string): Promise<ScrapedJob[]> {
  const allJobs: ScrapedJob[] = [];
  try {
    const params = new URLSearchParams({ limit: "25" });
    if (role) params.set("search", role);
    const res = await fetch(`https://remotive.com/api/remote-jobs?${params.toString()}`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
    const data = await res.json();
    const jobs: any[] = data.jobs || [];
    const roleLower = role.toLowerCase();
    for (const j of jobs) {
      const title = String(j.title || "").trim();
      const url = String(j.url || "").trim();
      if (!title || !url) continue;
      // Client-side filter: if search didn't work, filter by title relevance
      if (role && !title.toLowerCase().includes(roleLower.split(" ")[0])) continue;
      allJobs.push({
        title: title.substring(0, 200),
        company: String(j.company_name || "").substring(0, 100),
        location: String(j.candidate_required_location || "Remote").substring(0, 100),
        salary: String(j.salary || "").substring(0, 50),
        url: url.substring(0, 500),
        description: String(j.description || "").replace(/<[^>]*>/g, "").substring(0, 500),
        job_type: String(j.job_type || "").substring(0, 50),
      });
    }
  } catch (e: any) {
    console.error("Remotive scrape failed:", e?.message);
  }
  return allJobs;
}

// Fetch from Jobicy public API (no key needed)
// Fields: jobTitle, companyName, jobGeo, salaryMin, salaryMax, salaryCurrency, url, jobType, jobExcerpt
async function scrapeWithJobicy(role: string, location: string): Promise<ScrapedJob[]> {
  const allJobs: ScrapedJob[] = [];
  try {
    const params = new URLSearchParams({ count: "25" });
    // Use tag for search (hyphenated)
    if (role) params.set("tag", role.toLowerCase().replace(/\s+/g, "-"));
    const res = await fetch(`https://jobicy.com/api/v2/remote-jobs?${params.toString()}`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Jobicy HTTP ${res.status}`);
    const data = await res.json();
    if (!data.success && data.statusCode && data.statusCode >= 400) {
      // Tag not found — fetch general listings instead
      const res2 = await fetch("https://jobicy.com/api/v2/remote-jobs?count=25", {
        signal: AbortSignal.timeout(20000),
      });
      if (!res2.ok) throw new Error(`Jobicy fallback HTTP ${res2.status}`);
      const data2 = await res2.json();
      const jobs: any[] = data2.jobs || [];
      const roleLower = role.toLowerCase();
      for (const j of jobs) {
        const title = String(j.jobTitle || "").trim();
        const url = String(j.url || "").trim();
        if (!title || !url) continue;
        if (role && !title.toLowerCase().includes(roleLower.split(" ")[0])) continue;
        const salaryMin = j.salaryMin ? Number(j.salaryMin) : 0;
        const salaryMax = j.salaryMax ? Number(j.salaryMax) : 0;
        const currency = String(j.salaryCurrency || "USD");
        const salaryStr = salaryMin > 0 ? `${currency} ${salaryMin.toLocaleString()}${salaryMax > 0 ? ` - ${salaryMax.toLocaleString()}` : "+"}` : "";
        allJobs.push({
          title: title.substring(0, 200),
          company: String(j.companyName || "").substring(0, 100),
          location: String(j.jobGeo || "Remote").substring(0, 100),
          salary: salaryStr.substring(0, 50),
          url: url.substring(0, 500),
          description: String(j.jobExcerpt || "").substring(0, 500),
          job_type: Array.isArray(j.jobType) ? j.jobType[0] || "" : String(j.jobType || "").substring(0, 50),
        });
      }
      return allJobs;
    }
    const jobs: any[] = data.jobs || [];
    for (const j of jobs) {
      const title = String(j.jobTitle || "").trim();
      const url = String(j.url || "").trim();
      if (!title || !url) continue;
      const salaryMin = j.salaryMin ? Number(j.salaryMin) : 0;
      const salaryMax = j.salaryMax ? Number(j.salaryMax) : 0;
      const currency = String(j.salaryCurrency || "USD");
      const salaryStr = salaryMin > 0 ? `${currency} ${salaryMin.toLocaleString()}${salaryMax > 0 ? ` - ${salaryMax.toLocaleString()}` : "+"}` : "";
      allJobs.push({
        title: title.substring(0, 200),
        company: String(j.companyName || "").substring(0, 100),
        location: String(j.jobGeo || "Remote").substring(0, 100),
        salary: salaryStr.substring(0, 50),
        url: url.substring(0, 500),
        description: String(j.jobExcerpt || "").substring(0, 500),
        job_type: Array.isArray(j.jobType) ? j.jobType[0] || "" : String(j.jobType || "").substring(0, 50),
      });
    }
  } catch (e: any) {
    console.error("Jobicy scrape failed:", e?.message);
  }
  return allJobs;
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { role, salaryMin, jobType, location, scraper = "auto" } = body;

    if (!role?.trim()) {
      return NextResponse.json({ error: "Role is required" }, { status: 400 });
    }

    const loc = location?.trim() || "";

    // Check user's API keys
    const userApifyKey = await getUserApiKey(session.user.id, "apify");
    const serverApifyKey = process.env.APIFY_API_KEY;

    // Check usage for free tier
    const usage = await getUserUsage(session.user.id);
    const hasUserProvidedKey = !!userApifyKey;
    const hasFreeRemaining = hasFreeSearchesRemaining(usage);
    const remainingFree = getRemainingFreeSearches(usage);

    // If no user key and free tier exhausted, require API key
    if (!hasUserProvidedKey && !hasFreeRemaining) {
      return NextResponse.json(
        {
          error: "Free searches exhausted",
          message: "You've used all 5 free searches. Please add your own Apify API key in Settings to continue.",
          freeSearchesUsed: usage.search_count,
          freeSearchesTotal: 5,
          requiresApiKey: true
        },
        { status: 403 }
      );
    }

    let allJobs: ScrapedJob[] = [];
    let usedUserKey = false;
    let usedScraper = "";

    // 1. Try user-provided Apify key first
    if (userApifyKey && (scraper === "auto" || scraper === "apify")) {
      allJobs = await scrapeWithApify(userApifyKey, role, loc);
      usedUserKey = true;
      if (allJobs.length > 0) usedScraper = "apify";
    }

    // 2. Try server Apify key (for free tier)
    if (allJobs.length === 0 && serverApifyKey && hasFreeRemaining && (scraper === "auto" || scraper === "apify")) {
      allJobs = await scrapeWithApify(serverApifyKey, role, loc);
      if (allJobs.length > 0) usedScraper = "apify";
    }

    // 3. Fall back to Remotive public API
    if (allJobs.length === 0 && (scraper === "auto" || scraper === "remotive")) {
      allJobs = await scrapeWithRemotive(role, loc);
      if (allJobs.length > 0) usedScraper = "remotive";
    }

    // 4. Fall back to Jobicy public API
    if (allJobs.length === 0 && (scraper === "auto" || scraper === "jobicy")) {
      allJobs = await scrapeWithJobicy(role, loc);
      if (allJobs.length > 0) usedScraper = "jobicy";
    }

    if (allJobs.length === 0) {
      return NextResponse.json(
        {
          error: "No jobs found",
          message: "Could not find any jobs matching your search. Try different keywords or location.",
          remainingFreeSearches: hasUserProvidedKey ? null : remainingFree
        },
        { status: 404 }
      );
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
      } catch (e: any) {
        console.error("Failed to save job:", e?.message || e);
      }
    }

    // Increment usage count if using free tier
    if (!hasUserProvidedKey) {
      await incrementSearchCount(session.user.id);
    }

    // Trigger tailoring non-blocking
    const baseUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
    for (const jobId of savedIds) {
      fetch(`${baseUrl}/api/tailor/${jobId}`, { method: "POST" }).catch(() => {});
    }

    return NextResponse.json({
      jobs,
      usedUserKey,
      scraper: usedScraper || "unknown",
      remainingFreeSearches: hasUserProvidedKey ? null : Math.max(0, remainingFree - 1),
      freeTier: !hasUserProvidedKey
    });

  } catch (error: any) {
    console.error("Search API error:", error);
    return NextResponse.json(
      {
        error: "Search failed",
        message: error?.message || "An unexpected error occurred",
        details: process.env.NODE_ENV === 'development' ? error?.stack : undefined
      },
      { status: 500 }
    );
  }
}
