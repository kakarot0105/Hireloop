import { NextRequest, NextResponse } from "next/server";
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

// Country → region/state/city aliases for location matching
const COUNTRY_ALIASES: Record<string, string[]> = {
  "united states": ["usa", "us", "u.s.", "united states of america", "alabama","alaska","arizona","arkansas","california","colorado","connecticut","delaware","florida","georgia","hawaii","idaho","illinois","indiana","iowa","kansas","kentucky","louisiana","maine","maryland","massachusetts","michigan","minnesota","mississippi","missouri","montana","nebraska","nevada","new hampshire","new jersey","new mexico","new york","north carolina","north dakota","ohio","oklahoma","oregon","pennsylvania","rhode island","south carolina","south dakota","tennessee","texas","utah","vermont","virginia","washington","west virginia","wisconsin","wyoming","al","ak","az","ar","ca","co","ct","de","fl","ga","hi","id","il","in","ia","ks","ky","la","me","md","ma","mi","mn","ms","mo","mt","ne","nv","nh","nj","nm","ny","nc","nd","oh","ok","or","pa","ri","sc","sd","tn","tx","ut","vt","va","wa","wv","wi","wy"],
  "united kingdom": ["uk","u.k.","great britain","england","scotland","wales","northern ireland","london","manchester","birmingham","leeds","glasgow","liverpool","edinburgh"],
  "canada": ["ca","ontario","quebec","british columbia","alberta","manitoba","saskatchewan","nova scotia","toronto","vancouver","montreal","calgary","ottawa"],
  "germany": ["de","deutschland","berlin","munich","hamburg","frankfurt","cologne","stuttgart","düsseldorf"],
  "australia": ["au","new south wales","victoria","queensland","western australia","south australia","sydney","melbourne","brisbane","perth","adelaide"],
  "india": ["in","maharashtra","karnataka","delhi","tamil nadu","telangana","mumbai","bangalore","bengaluru","hyderabad","chennai","pune","new delhi"],
  "france": ["fr","paris","lyon","marseille","toulouse","bordeaux","île-de-france"],
  "netherlands": ["nl","amsterdam","rotterdam","the hague","utrecht"],
  "singapore": ["sg"],
  "japan": ["jp","tokyo","osaka","kyoto"],
  "brazil": ["br","são paulo","rio de janeiro","brasília"],
  "ireland": ["ie","dublin","cork","galway"],
  "sweden": ["se","stockholm","gothenburg","malmö"],
  "switzerland": ["ch","zurich","geneva","basel","bern"],
  "uae": ["united arab emirates","dubai","abu dhabi","sharjah"],
  "spain": ["es","madrid","barcelona","seville","valencia"],
  "italy": ["it","rome","milan","naples","turin"],
  "poland": ["pl","warsaw","krakow","wroclaw","gdansk"],
};

// Score a job's relevance to the search role (higher = better match)
function scoreJob(job: ScrapedJob, role: string): number {
  const roleLower = role.toLowerCase();
  const keywords = roleLower.split(/\s+/).filter(w => w.length > 2);
  const title = job.title.toLowerCase();
  const fullText = `${job.title} ${job.description}`.toLowerCase();

  // Exact phrase match in title — best possible
  if (title.includes(roleLower)) return 100;

  // All keywords in title
  if (keywords.every(kw => title.includes(kw))) return 80;

  // Most keywords in title (>= 60%)
  const titleMatches = keywords.filter(kw => title.includes(kw)).length;
  if (keywords.length > 0 && titleMatches / keywords.length >= 0.6) return 60 + (titleMatches / keywords.length) * 20;

  // All keywords in full text + at least one in title
  if (keywords.every(kw => fullText.includes(kw)) && keywords.some(kw => title.includes(kw))) return 40;

  // All keywords in full text
  if (keywords.every(kw => fullText.includes(kw))) return 20;

  return 0;
}

// Check if a job is relevant to the search query (score > 0)
function isRelevantJob(job: ScrapedJob, role: string): boolean {
  return scoreJob(job, role) > 0;
}

// Check if a job matches the requested location
function matchesLocation(job: ScrapedJob, location: string): boolean {
  if (!location || location.toLowerCase().includes("remote") || location.toLowerCase().includes("any")) return true;
  const jobLoc = job.location.toLowerCase();
  const requestedLoc = location.toLowerCase();

  // Always include fully remote jobs
  if (jobLoc.includes("remote") || jobLoc.includes("anywhere") || jobLoc.includes("worldwide")) return true;

  // Direct match
  if (jobLoc.includes(requestedLoc) || requestedLoc.includes(jobLoc)) return true;

  // Country alias match — e.g. "United States" matches "New York, NY"
  const aliases = COUNTRY_ALIASES[requestedLoc] || [];
  if (aliases.some(alias => jobLoc.includes(alias))) return true;

  // Reverse: check if job location matches any alias of the requested country
  for (const [country, countryAliases] of Object.entries(COUNTRY_ALIASES)) {
    if (requestedLoc.includes(country) || country.includes(requestedLoc)) {
      if (countryAliases.some(alias => jobLoc.includes(alias))) return true;
    }
  }

  return false;
}

// ─── Apify: exact port of JobBot's run_apify_actor ───────────────────────────
// JobBot source: app/jobs.py run_apify_actor()
// Uses run-sync-get-dataset-items to avoid the async polling problem that
// caused JobBot to disable Apify ("timeout issues").
async function runApifyActor(actorId: string, inputPayload: object, apiKey: string): Promise<any[]> {
  try {
    // run-sync-get-dataset-items: runs actor and returns items in one call
    const url = `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${apiKey}&timeout=60&memory=128&format=json&clean=1`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(inputPayload),
      signal: AbortSignal.timeout(70000),
    });
    if (!res.ok) {
      console.error(`Apify actor ${actorId} HTTP ${res.status}:`, await res.text().catch(() => ""));
      return [];
    }
    return await res.json();
  } catch (e: any) {
    console.error(`Apify actor ${actorId} failed:`, e?.message);
    return [];
  }
}

// ─── LinkedIn Jobs Search Scraper ────────────────────────────────────────────
// Actor: curious_coder/linkedin-jobs-search-scraper
// Input: {queries: ["role location"], maxPages: 1}
// Response fields: title/jobTitle, companyName/company, location, salary, employmentType, url/jobUrl, description, postedAt
async function scrapeApifyLinkedIn(role: string, location: string, apiKey: string): Promise<ScrapedJob[]> {
  const items = await runApifyActor(
    "curious_coder~linkedin-jobs-search-scraper",
    {
      queries: [`${role} ${location || "United States"}`],
      maxPages: 1,
    },
    apiKey
  );

  const jobs: ScrapedJob[] = [];
  for (const item of items) {
    const title = String(item.title || item.jobTitle || "").trim();
    const url = String(item.url || item.jobUrl || "").trim();
    if (!title || !url) continue;
    jobs.push({
      title: title.substring(0, 200),
      company: String(item.companyName || item.company || "").substring(0, 100),
      location: String(item.location || location || "Remote").substring(0, 100),
      salary: String(item.salary || "").substring(0, 50),
      url: url.substring(0, 500),
      description: String(item.description || "").substring(0, 500),
      job_type: String(item.employmentType || "").substring(0, 50),
    });
  }
  console.log(`Apify LinkedIn: found ${jobs.length} jobs`);
  return jobs;
}


// ─── Search Main Route Handler ───────────────────────────────────────────────────
// Actor: radeance/glassdoor-jobs-scraper
// Input: {query: "role", location: "location", maxItems: 50}
// Response fields: jobTitle/title, companyName/company, location, salary, jobType, jobUrl/url, jobDescription, postedAt
async function scrapeApifyGlassdoor(role: string, location: string, apiKey: string): Promise<ScrapedJob[]> {
  const items = await runApifyActor(
    "radeance~glassdoor-jobs-scraper",
    {
      query: role,
      location: location || "United States",
      maxItems: 50,
    },
    apiKey
  );

  const jobs: ScrapedJob[] = [];
  for (const item of items) {
    const title = String(item.jobTitle || item.title || "").trim();
    const url = String(item.jobUrl || item.url || "").trim();
    if (!title || !url) continue;
    jobs.push({
      title: title.substring(0, 200),
      company: String(item.companyName || item.company || "").substring(0, 100),
      location: String(item.location || location || "Remote").substring(0, 100),
      salary: String(item.salary || "").substring(0, 50),
      url: url.substring(0, 500),
      description: String(item.jobDescription || "").substring(0, 500),
      job_type: String(item.jobType || "").substring(0, 50),
    });
  }
  console.log(`Apify Glassdoor: found ${jobs.length} jobs`);
  return jobs;
}

// ─── Google Jobs Scraper ──────────────────────────────────────────────────────
// Actor: orgupdate/google-jobs-scraper
// Input: {queries: ["role location"], maxItems: 50}
// Response fields: title/jobTitle, company/companyName, location, salary, employmentType, url, description, postedAt
async function scrapeApifyGoogleJobs(role: string, location: string, apiKey: string): Promise<ScrapedJob[]> {
  const items = await runApifyActor(
    "orgupdate~google-jobs-scraper",
    {
      queries: [`${role} ${location || "United States"}`],
      maxItems: 50,
    },
    apiKey
  );

  const jobs: ScrapedJob[] = [];
  for (const item of items) {
    const title = String(item.title || item.jobTitle || "").trim();
    const url = String(item.url || "").trim();
    if (!title || !url) continue;
    jobs.push({
      title: title.substring(0, 200),
      company: String(item.company || item.companyName || "").substring(0, 100),
      location: String(item.location || location || "Remote").substring(0, 100),
      salary: String(item.salary || "").substring(0, 50),
      url: url.substring(0, 500),
      description: String(item.description || "").substring(0, 500),
      job_type: String(item.employmentType || "").substring(0, 50),
    });
  }
  console.log(`Apify Google Jobs: found ${jobs.length} jobs`);
  return jobs;
}

// Run all three Apify actors concurrently and merge results
async function scrapeWithApify(apiKey: string, role: string, location: string): Promise<ScrapedJob[]> {
  const [linkedin, glassdoor, google] = await Promise.all([
    scrapeApifyLinkedIn(role, location, apiKey),
    scrapeApifyGlassdoor(role, location, apiKey),
    scrapeApifyGoogleJobs(role, location, apiKey),
  ]);
  return [...linkedin, ...glassdoor, ...google];
}

// ─── RemoteOK (free, no key) ──────────────────────────────────────────────────
// Ported from JobBot: app/jobs.py search_remoteok()
async function scrapeRemoteOK(role: string): Promise<ScrapedJob[]> {
  const jobs: ScrapedJob[] = [];
  try {
    const res = await fetch("https://remoteok.com/api", {
      headers: { "User-Agent": "Hireloop/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return jobs;
    const data = await res.json();
    const keywords = role.toLowerCase().split(/\s+/);
    for (const item of data) {
      if (!item || !item.position) continue;
      const title = String(item.position || "");
      const tags = Array.isArray(item.tags) ? item.tags.join(" ") : "";
      if (!keywords.some(kw => title.toLowerCase().includes(kw) || tags.toLowerCase().includes(kw))) continue;
      let salary = "";
      if (item.salary_min && item.salary_max) salary = `$${Number(item.salary_min).toLocaleString()} - $${Number(item.salary_max).toLocaleString()}`;
      else if (item.salary_min) salary = `$${Number(item.salary_min).toLocaleString()}+`;
      jobs.push({
        title: title.substring(0, 200),
        company: String(item.company || "").substring(0, 100),
        location: String(item.location || "Remote").substring(0, 100),
        salary: salary.substring(0, 50),
        url: String(item.url || `https://remoteok.com/remote-jobs/${item.slug || ""}`).substring(0, 500),
        description: String(item.description || "").replace(/<[^>]*>/g, "").substring(0, 500),
        job_type: "Full-time",
      });
    }
    console.log(`RemoteOK: found ${jobs.length} jobs`);
  } catch (e: any) {
    console.error("RemoteOK error:", e?.message);
  }
  return jobs;
}

// ─── JSearch via RapidAPI (free tier: 500 req/month) ──────────────────────────
// Ported from JobBot: app/jobs.py search_jsearch()
// Aggregates: LinkedIn, Indeed, Glassdoor, ZipRecruiter
async function scrapeJSearch(role: string, location: string): Promise<ScrapedJob[]> {
  const rapidApiKey = process.env.RAPIDAPI_KEY || "";
  if (!rapidApiKey) return [];
  const jobs: ScrapedJob[] = [];
  try {
    const query = `${role} ${location || "remote"}`;
    const params = new URLSearchParams({
      query,
      page: "1",
      num_pages: "2",
      date_posted: "week",
    });
    const res = await fetch(`https://jsearch.p.rapidapi.com/search?${params.toString()}`, {
      headers: {
        "X-RapidAPI-Key": rapidApiKey,
        "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return jobs;
    const data = await res.json();
    for (const item of (data.data || [])) {
      let salary = "";
      if (item.job_min_salary && item.job_max_salary)
        salary = `$${Math.round(item.job_min_salary).toLocaleString()} - $${Math.round(item.job_max_salary).toLocaleString()}`;
      else if (item.job_min_salary)
        salary = `$${Math.round(item.job_min_salary).toLocaleString()}+`;
      const loc = [item.job_city, item.job_state].filter(Boolean).join(", ") || "Remote";
      jobs.push({
        title: String(item.job_title || "").substring(0, 200),
        company: String(item.employer_name || "").substring(0, 100),
        location: loc.substring(0, 100),
        salary: salary.substring(0, 50),
        url: String(item.job_apply_link || item.job_google_link || "").substring(0, 500),
        description: String(item.job_description || "").substring(0, 500),
        job_type: String(item.job_employment_type || "FULLTIME")
          .replace("FULLTIME", "Full-time")
          .replace("CONTRACTOR", "Contract")
          .replace("PARTTIME", "Part-time")
          .substring(0, 50),
      });
    }
    console.log(`JSearch (LinkedIn/Indeed/Glassdoor): found ${jobs.length} jobs`);
  } catch (e: any) {
    console.error("JSearch error:", e?.message);
  }
  return jobs;
}

// ─── Arbeitnow (free, no key) ─────────────────────────────────────────────────
// Ported from JobBot: app/jobs.py search_arbeitnow()
async function scrapeArbeitnow(role: string): Promise<ScrapedJob[]> {
  const jobs: ScrapedJob[] = [];
  try {
    const res = await fetch("https://www.arbeitnow.com/api/job-board-api", {
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return jobs;
    const data = await res.json();
    const keywords = role.toLowerCase().split(/\s+/);
    for (const item of (data.data || [])) {
      const title = String(item.title || "");
      const tags = Array.isArray(item.tags) ? item.tags.join(" ") : "";
      if (!keywords.some(kw => title.toLowerCase().includes(kw) || tags.toLowerCase().includes(kw))) continue;
      jobs.push({
        title: title.substring(0, 200),
        company: String(item.company_name || "").substring(0, 100),
        location: String(item.location || "Remote").substring(0, 100),
        salary: "",
        url: String(item.url || "").substring(0, 500),
        description: String(item.description || "").replace(/<[^>]*>/g, "").substring(0, 500),
        job_type: item.remote ? "Remote" : "Full-time",
      });
    }
    console.log(`Arbeitnow: found ${jobs.length} jobs`);
  } catch (e: any) {
    console.error("Arbeitnow error:", e?.message);
  }
  return jobs;
}

// ─── FindWork.dev (free, no key, dev/data jobs) ───────────────────────────────
// Ported from JobBot: app/jobs.py search_findwork()
async function scrapeFindWork(role: string): Promise<ScrapedJob[]> {
  const jobs: ScrapedJob[] = [];
  try {
    const res = await fetch(`https://findwork.dev/api/jobs/?search=${encodeURIComponent(role)}&sort_by=relevance`, {
      headers: { "User-Agent": "Hireloop/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return jobs;
    const data = await res.json();
    for (const item of (data.results || [])) {
      jobs.push({
        title: String(item.role || "").substring(0, 200),
        company: String(item.company_name || "").substring(0, 100),
        location: String(item.location || "Remote").substring(0, 100),
        salary: "",
        url: String(item.url || "").substring(0, 500),
        description: String(item.text || "").replace(/<[^>]*>/g, "").substring(0, 500),
        job_type: String(item.employment_type || "Full-time").substring(0, 50),
      });
    }
    console.log(`FindWork: found ${jobs.length} jobs`);
  } catch (e: any) {
    console.error("FindWork error:", e?.message);
  }
  return jobs;
}

// ─── LinkedIn Public Search (free, no key, scraping) ──────────────────────────
// Ported from JobBot: app/jobs.py search_linkedin_public()
async function scrapeLinkedInPublic(role: string, location: string): Promise<ScrapedJob[]> {
  const jobs: ScrapedJob[] = [];
  try {
    const keyword = encodeURIComponent(role);
    const loc = encodeURIComponent(location || "United States");
    const url = `https://www.linkedin.com/jobs/search?keywords=${keyword}&location=${loc}&f_WT=2&position=1&pageNum=0`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return jobs;
    const html = await res.text();
    // Parse job cards from HTML
    const titlePattern = /<a[^>]*class="[^"]*base-card__full-link[^"]*"[^>]*href="([^"]*)"[^>]*>\s*<span[^>]*>([^<]*)<\/span>/g;
    const companyPattern = /<h4[^>]*class="[^"]*base-search-card__subtitle[^"]*"[^>]*>\s*<a[^>]*>([^<]*)<\/a>/g;
    const locationPattern = /<span[^>]*class="[^"]*job-search-card__location[^"]*"[^>]*>([^<]*)<\/span>/g;

    const titles: [string, string][] = [];
    const companies: string[] = [];
    const locations: string[] = [];
    let m;
    while ((m = titlePattern.exec(html)) !== null) titles.push([m[1], m[2]]);
    while ((m = companyPattern.exec(html)) !== null) companies.push(m[1]);
    while ((m = locationPattern.exec(html)) !== null) locations.push(m[1]);

    for (let i = 0; i < Math.min(titles.length, 15); i++) {
      const [link, title] = titles[i];
      jobs.push({
        title: title.trim().substring(0, 200),
        company: (companies[i] || "").trim().substring(0, 100),
        location: (locations[i] || "Remote").trim().substring(0, 100),
        salary: "",
        url: link.split("?")[0].substring(0, 500),
        description: "",
        job_type: "Full-time",
      });
    }
    console.log(`LinkedIn (public): found ${jobs.length} jobs`);
  } catch (e: any) {
    console.error("LinkedIn public error:", e?.message);
  }
  return jobs;
}

// ─── Indeed RSS Feed (free, no key) ───────────────────────────────────────────
// Ported from JobBot: app/jobs.py search_indeed_rss()
async function scrapeIndeedRSS(role: string, location: string): Promise<ScrapedJob[]> {
  const jobs: ScrapedJob[] = [];
  try {
    const keyword = encodeURIComponent(role);
    const loc = encodeURIComponent(location || "Remote");
    const url = `https://www.indeed.com/rss?q=${keyword}&l=${loc}&sort=date&limit=25`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Hireloop/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return jobs;
    const xml = await res.text();
    // Simple XML parsing for RSS items
    const itemPattern = /<item>([\s\S]*?)<\/item>/g;
    const tagPattern = (tag: string) => new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?(.*?)(?:\\]\\]>)?<\\/${tag}>`, "s");
    let item;
    while ((item = itemPattern.exec(xml)) !== null) {
      const content = item[1];
      const titleMatch = content.match(tagPattern("title"));
      const linkMatch = content.match(tagPattern("link"));
      const descMatch = content.match(tagPattern("description"));
      if (!titleMatch || !linkMatch) continue;
      let title = titleMatch[1].trim();
      let company = "Indeed Job";
      if (title.includes(" - ")) {
        const parts = title.split(" - ");
        company = parts.pop() || company;
        title = parts.join(" - ");
      }
      jobs.push({
        title: title.substring(0, 200),
        company: company.trim().substring(0, 100),
        location: location || "Remote",
        salary: "",
        url: (linkMatch[1] || "").trim().substring(0, 500),
        description: (descMatch?.[1] || "").replace(/<[^>]*>/g, "").substring(0, 500),
        job_type: "Full-time",
      });
    }
    console.log(`Indeed RSS: found ${jobs.length} jobs`);
  } catch (e: any) {
    console.error("Indeed RSS error:", e?.message);
  }
  return jobs;
}

// ─── Remotive fallback (free, no key) ────────────────────────────────────────
// Fields: title, company_name, candidate_required_location, salary, url, job_type, description
async function scrapeWithRemotive(role: string, location: string): Promise<ScrapedJob[]> {
  const allJobs: ScrapedJob[] = [];
  try {
    // Remotive search is strict — "software engineer" returns 0 but "engineer" returns results
    // Try full query first, then individual words, then no filter
    const searchTerms = [role];
    if (role.includes(" ")) {
      searchTerms.push(...role.split(" ").filter(w => w.length > 2));
    }
    searchTerms.push(""); // no filter fallback

    const seenUrls = new Set<string>();

    for (const term of searchTerms) {
      if (allJobs.length >= 20) break; // enough results

      const params = new URLSearchParams({ limit: "50" });
      if (term) params.set("search", term);
      const res = await fetch(`https://remotive.com/api/remote-jobs?${params.toString()}`, {
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const jobs: any[] = data.jobs || [];
      for (const j of jobs) {
        const title = String(j.title || "").trim();
        const url = String(j.url || "").trim();
        if (!title || !url || seenUrls.has(url)) continue;
        // When using no-filter fallback, check relevance
        if (!term && !isRelevantJob({ title, description: String(j.description || ""), company: String(j.company_name || ""), location: "", salary: "", url, job_type: "" }, role)) continue;
        seenUrls.add(url);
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
    }
    console.log(`Remotive: found ${allJobs.length} jobs`);
  } catch (e: any) {
    console.error("Remotive scrape failed:", e?.message);
  }
  return allJobs;
}

// ─── Jobicy fallback (free, no key) ──────────────────────────────────────────
// Fields: jobTitle, companyName, jobGeo, salaryMin, salaryMax, salaryCurrency, url, jobType, jobExcerpt
async function scrapeWithJobicy(role: string, location: string): Promise<ScrapedJob[]> {
  const allJobs: ScrapedJob[] = [];
  try {
    const params = new URLSearchParams({ count: "50" });
    if (role) params.set("tag", role.toLowerCase().replace(/\s+/g, "-"));
    const res = await fetch(`https://jobicy.com/api/v2/remote-jobs?${params.toString()}`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Jobicy HTTP ${res.status}`);
    const data = await res.json();

    // If tag not found, fetch general listings
    let jobs: any[] = data.jobs || [];
    if (!data.success && data.statusCode && data.statusCode >= 400) {
      const res2 = await fetch("https://jobicy.com/api/v2/remote-jobs?count=50", {
        signal: AbortSignal.timeout(20000),
      });
      if (!res2.ok) throw new Error(`Jobicy fallback HTTP ${res2.status}`);
      const data2 = await res2.json();
      jobs = data2.jobs || [];
    }

    for (const j of jobs) {
      const title = String(j.jobTitle || "").trim();
      const url = String(j.url || "").trim();
      if (!title || !url) continue;
      // Filter by relevance - at least one keyword must match
      if (!isRelevantJob({ title, description: String(j.jobExcerpt || ""), company: String(j.companyName || ""), location: "", salary: "", url, job_type: "" }, role)) continue;
      const salaryMin = j.salaryMin ? Number(j.salaryMin) : 0;
      const salaryMax = j.salaryMax ? Number(j.salaryMax) : 0;
      const currency = String(j.salaryCurrency || "USD");
      const salaryStr = salaryMin > 0
        ? `${currency} ${salaryMin.toLocaleString()}${salaryMax > 0 ? ` - ${salaryMax.toLocaleString()}` : "+"}`
        : "";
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
    console.log(`Jobicy: found ${allJobs.length} jobs`);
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

    const userApifyKey = await getUserApiKey(session.user.id, "apify");
    const serverApifyKey = process.env.APIFY_API_KEY;

    const usage = await getUserUsage(session.user.id);
    const hasUserProvidedKey = !!userApifyKey;
    const hasFreeRemaining = hasFreeSearchesRemaining(usage);
    const remainingFree = getRemainingFreeSearches(usage);

    // After free tier: still allow keyless free scrapers; only gate server Apify.
    // Users with their own Apify key keep full access.
    const allowServerApify = hasFreeRemaining || hasUserProvidedKey;

    let allJobs: ScrapedJob[] = [];
    let usedUserKey = false;
    let usedScraper = "";
    let freeTierNote: string | undefined;

    if (!hasUserProvidedKey && !hasFreeRemaining) {
      freeTierNote =
        "Free Apify-backed searches are exhausted. Using free public scrapers. Add your own Apify key in Settings for LinkedIn coverage.";
    }

    // 1. Try user-provided Apify key first
    if (userApifyKey && (scraper === "auto" || scraper === "apify")) {
      console.log("Trying Apify with user key...");
      allJobs = await scrapeWithApify(userApifyKey, role, loc);
      usedUserKey = true;
      if (allJobs.length > 0) usedScraper = "apify";
    }

    // 2. Try server Apify key (free tier only)
    if (
      allJobs.length === 0 &&
      serverApifyKey &&
      allowServerApify &&
      hasFreeRemaining &&
      (scraper === "auto" || scraper === "apify")
    ) {
      console.log("Trying Apify with server key...");
      allJobs = await scrapeWithApify(serverApifyKey, role, loc);
      if (allJobs.length > 0) usedScraper = "apify";
    }

    // 3. Run ALL free scrapers in parallel for maximum results
    if (allJobs.length === 0 && (scraper === "auto" || scraper === "remotive" || scraper === "jobicy")) {
      console.log("Trying all free scrapers in parallel...");
      const results = await Promise.allSettled([
        scrapeRemoteOK(role),
        scrapeJSearch(role, loc),
        scrapeArbeitnow(role),
        scrapeFindWork(role),
        scrapeLinkedInPublic(role, loc),
        scrapeIndeedRSS(role, loc),
        scrapeWithRemotive(role, loc),
        scrapeWithJobicy(role, loc),
      ]);
      const sources: string[] = [];
      for (const result of results) {
        if (result.status === "fulfilled" && result.value.length > 0) {
          allJobs.push(...result.value);
        }
      }
      console.log(`All free scrapers combined: ${allJobs.length} jobs`);
      usedScraper = "multi-source";
    }

    if (allJobs.length === 0) {
      return NextResponse.json(
        {
          error: "No jobs found",
          message: "Could not find any jobs matching your search. Try different keywords or location.",
          remainingFreeSearches: hasUserProvidedKey ? null : remainingFree,
        },
        { status: 404 }
      );
    }

    // Deduplicate by URL
    const seen = new Set<string>();
    const uniqueJobs = allJobs.filter((j) => {
      if (!j.url || seen.has(j.url)) return false;
      seen.add(j.url);
      return true;
    });

    // Final relevance filter — only keep jobs matching search keywords
    let relevantJobs = uniqueJobs.filter(j => isRelevantJob(j, role));
    console.log(`Relevance filter: ${uniqueJobs.length} → ${relevantJobs.length} jobs`);

    // Apply location filter
    if (loc) {
      relevantJobs = relevantJobs.filter(j => matchesLocation(j, loc));
      console.log(`Location filter (${loc}): → ${relevantJobs.length} jobs`);
    }

    // Apply jobType filter
    if (jobType && jobType !== "any") {
      // Map C2C to contract since job boards don't use "C2C" terminology
      const typeAliases: Record<string, string[]> = {
        "c2c": ["contract", "contractor", "freelance", "c2c", "corp"],
        "contract": ["contract", "contractor", "freelance", "c2c", "corp"],
        "full_time": ["full-time", "full time", "permanent", "fulltime"],
        "part_time": ["part-time", "part time", "parttime"],
      };
      const normalizedType = jobType.toLowerCase().replace("_", " ");
      const aliases = typeAliases[jobType.toLowerCase()] || [normalizedType];
      relevantJobs = relevantJobs.filter(j =>
        !j.job_type || j.job_type.trim() === "" || aliases.some(a => j.job_type.toLowerCase().includes(a))
      );
      console.log(`Job type filter (${jobType}): → ${relevantJobs.length} jobs`);
    }

    // Apply salaryMin filter (only when salary info is available)
    if (salaryMin && salaryMin > 0) {
      relevantJobs = relevantJobs.filter(j => {
        if (!j.salary) return true; // keep jobs with no salary info
        const nums = j.salary.replace(/[^0-9]/g, " ").trim().split(/\s+/).map(Number).filter(Boolean);
        if (nums.length === 0) return true;
        return Math.max(...nums) >= salaryMin;
      });
      console.log(`Salary filter (>=${salaryMin}): → ${relevantJobs.length} jobs`);
    }

    // Sort by relevance score descending
    relevantJobs.sort((a, b) => scoreJob(b, role) - scoreJob(a, role));

    const jobs = relevantJobs.slice(0, 50);

    // Save to scraped_jobs table
    const pool = getPool();
    const savedIds: string[] = [];

    for (const job of jobs) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO scraped_jobs (user_id, title, company, location, salary, job_type, url, description)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (user_id, url) DO NOTHING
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

    if (!hasUserProvidedKey) {
      await incrementSearchCount(session.user.id);
    }

    // Tailoring is on-demand only — user triggers it via career-ops panel when ready to apply

    return NextResponse.json({
      jobs,
      usedUserKey,
      scraper: usedScraper || "unknown",
      remainingFreeSearches: hasUserProvidedKey ? null : Math.max(0, remainingFree - 1),
      freeTier: !hasUserProvidedKey,
      ...(freeTierNote ? { notice: freeTierNote } : {}),
    });
  } catch (error: any) {
    console.error("Search API error:", error);
    return NextResponse.json(
      {
        error: "Search failed",
        message: error?.message || "An unexpected error occurred",
        details: process.env.NODE_ENV === "development" ? error?.stack : undefined,
      },
      { status: 500 }
    );
  }
}
