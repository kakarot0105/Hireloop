import { NextRequest, NextResponse } from "next/server";
import FirecrawlApp from "@mendable/firecrawl-js";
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

function parseJobsFromMarkdown(markdown: string, defaultLocation: string): ScrapedJob[] {
  if (!markdown || typeof markdown !== 'string') return [];
  
  const lines = markdown.split("\n");
  const jobs: ScrapedJob[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    
    if (line.includes('linkedin.com/jobs/view') && line.includes("[")) {
      try {
        const titleMatch = line.match(/\[([^\]]+)\]/);
        const urlMatch = line.match(/\((https?:\/\/[^)]+linkedin\.com\/jobs\/view\/[^)]+)\)/);
        
        if (titleMatch && titleMatch[1] && urlMatch && urlMatch[1]) {
          const company = lines[i + 1] ? lines[i + 1].replace(/^[-*#>\s]+/, "").trim() : "";
          const loc = lines[i + 2] ? lines[i + 2].replace(/^[-*#>\s]+/, "").trim() : defaultLocation;
          const desc = lines[i + 3] ? lines[i + 3].replace(/^[-*#>\s]+/, "").trim() : "";
          
          // Validate URL
          let url = urlMatch[1];
          if (!url.startsWith('http')) {
            url = 'https://' + url;
          }
          
          jobs.push({
            title: titleMatch[1].substring(0, 200),
            company: company.substring(0, 100),
            location: loc.substring(0, 100),
            salary: "",
            url: url.substring(0, 500),
            description: desc.substring(0, 500),
            job_type: "",
          });
        }
      } catch (e) {
        console.error("Error parsing job line:", e);
        continue;
      }
    }
  }
  return jobs;
}

function parseIndeedJobsFromMarkdown(markdown: string, defaultLocation: string): ScrapedJob[] {
  if (!markdown || typeof markdown !== 'string') return [];
  
  const lines = markdown.split("\n");
  const jobs: ScrapedJob[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    
    if (line.includes('indeed.com') && line.includes("[")) {
      try {
        const titleMatch = line.match(/\[([^\]]+)\]/);
        const urlMatch = line.match(/\((https?:\/\/[^)]+indeed\.com[^)]+)\)/);
        
        if (titleMatch && titleMatch[1] && urlMatch && urlMatch[1]) {
          const company = lines[i + 1] ? lines[i + 1].replace(/^[-*#>\s]+/, "").trim() : "";
          const loc = lines[i + 2] ? lines[i + 2].replace(/^[-*#>\s]+/, "").trim() : defaultLocation;
          const salary = lines[i + 3] ? lines[i + 3].replace(/^[-*#>\s]+/, "").trim() : "";
          
          // Validate URL
          let url = urlMatch[1];
          if (!url.startsWith('http')) {
            url = 'https://' + url;
          }
          
          jobs.push({
            title: titleMatch[1].substring(0, 200),
            company: company.substring(0, 100),
            location: loc.substring(0, 100),
            salary: (salary.includes("$") || salary.toLowerCase().includes("hour")) ? salary.substring(0, 50) : "",
            url: url.substring(0, 500),
            description: "",
            job_type: "",
          });
        }
      } catch (e) {
        console.error("Error parsing indeed job line:", e);
        continue;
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
  } catch (e: any) {
    console.error("LinkedIn scrape failed:", e?.message || e);
  }

  // Scrape Indeed
  try {
    const indeedUrl = `https://www.indeed.com/jobs?q=${encodeURIComponent(role)}&l=${encodeURIComponent(location)}`;
    const result = await firecrawl.scrape(indeedUrl, { formats: ["markdown"] });
    const md = result.markdown || "";
    const parsed = parseIndeedJobsFromMarkdown(md, location);
    allJobs.push(...parsed);
  } catch (e: any) {
    console.error("Indeed scrape failed:", e?.message || e);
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
  const actorId = "curious_coder~linkedin-jobs-scraper";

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
          title: String(item.title).substring(0, 200),
          company: String(item.companyName || "").substring(0, 100),
          location: String(item.location || location).substring(0, 100),
          salary: String(item.salary || "").substring(0, 50),
          url: String(item.url).substring(0, 500),
          description: String(item.descriptionText || "").substring(0, 500),
          job_type: String(item.jobType || "").substring(0, 50),
        });
      }
    }
  } catch (e: any) {
    console.error("Apify scrape failed — actor:", actorId, "| status:", (e as any)?.statusCode, "| message:", e?.message, "| details:", JSON.stringify((e as any)?.data ?? e));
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
    const userFirecrawlKey = await getUserApiKey(session.user.id, "firecrawl");
    const userApifyKey = await getUserApiKey(session.user.id, "apify");
    const serverFirecrawlKey = process.env.FIRECRAWL_API_KEY;
    const serverApifyKey = process.env.APIFY_API_KEY;

    // Check usage for free tier
    const usage = await getUserUsage(session.user.id);
    const hasUserProvidedKey = !!(userFirecrawlKey || userApifyKey);
    const hasFreeRemaining = hasFreeSearchesRemaining(usage);
    const remainingFree = getRemainingFreeSearches(usage);

    // If no user key and free tier exhausted, require API key
    if (!hasUserProvidedKey && !hasFreeRemaining) {
      return NextResponse.json(
        { 
          error: "Free searches exhausted", 
          message: "You've used all 5 free searches. Please add your own Firecrawl or Apify API key in Settings to continue.",
          freeSearchesUsed: usage.search_count,
          freeSearchesTotal: 5,
          requiresApiKey: true
        },
        { status: 403 }
      );
    }

    // Determine which scraper to use
    let allJobs: ScrapedJob[] = [];
    let usedUserKey = false;
    let usedScraper = "";

    // Try user-provided Apify first
    if (userApifyKey && (scraper === "auto" || scraper === "apify")) {
      allJobs = await scrapeWithApify(userApifyKey, role, loc);
      usedUserKey = true;
      usedScraper = "apify";
    }

    // Try user-provided Firecrawl
    if (allJobs.length === 0 && userFirecrawlKey && (scraper === "auto" || scraper === "firecrawl")) {
      allJobs = await scrapeWithFirecrawl(userFirecrawlKey, role, loc);
      usedUserKey = true;
      usedScraper = "firecrawl";
    }

    // Fall back to server keys (for free tier)
    if (allJobs.length === 0 && hasFreeRemaining) {
      if (serverApifyKey && (scraper === "auto" || scraper === "apify")) {
        allJobs = await scrapeWithApify(serverApifyKey, role, loc);
        usedScraper = "apify";
      }
      
      if (allJobs.length === 0 && serverFirecrawlKey && (scraper === "auto" || scraper === "firecrawl")) {
        allJobs = await scrapeWithFirecrawl(serverFirecrawlKey, role, loc);
        usedScraper = "firecrawl";
      }
    }

    // If still no jobs and using free tier
    if (allJobs.length === 0 && !hasUserProvidedKey && hasFreeRemaining) {
      return NextResponse.json(
        { 
          error: "No jobs found", 
          message: "Could not scrape jobs. This might be due to rate limiting or access restrictions. Try adding your own API key for better results.",
          remainingFreeSearches: remainingFree
        },
        { status: 404 }
      );
    }

    // If no jobs found with user key
    if (allJobs.length === 0) {
      return NextResponse.json(
        { 
          error: "No jobs found", 
          message: "Could not find any jobs matching your search. Try different keywords or location."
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
