// ATS engine: pure keyword extraction, matching and scoring. No AI, no imports,
// so Node can load it directly in tests (node --experimental-strip-types).
//
// One shared matcher (hasTerm) is used everywhere so "matched", "supported"
// and "unsupported claim" can never disagree.

export interface Keyword {
  term: string; // lower-cased canonical form
  weight: number;
}

export interface AtsScore {
  score: number;
  matched: string[];
  missing: string[];
  notes: string[];
}

export const KEYWORD_CAP = 40;

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

// Canonical term -> other spellings that mean the same thing.
const ALIASES: Record<string, string[]> = {
  javascript: ["js"],
  typescript: ["ts"],
  "node.js": ["nodejs", "node"],
  react: ["react.js", "reactjs"],
  postgresql: ["postgres"],
  kubernetes: ["k8s"],
  aws: ["amazon web services"],
  gcp: ["google cloud", "google cloud platform"],
  "machine learning": ["ml"],
  "ci/cd": ["continuous integration", "ci cd"],
  go: ["golang"],
  "c#": ["csharp"],
  ".net": ["dotnet"],
  "next.js": ["nextjs"],
  vue: ["vue.js", "vuejs"],
  azure: ["microsoft azure"],
  "power bi": ["powerbi"],
  "scikit-learn": ["sklearn"],
  "a/b testing": ["ab testing", "split testing"],
  llm: ["large language model", "large language models"],
  nlp: ["natural language processing"],
  tdd: ["test driven development"],
  "rest api": ["restful", "restful api", "rest apis"],
  seo: ["search engine optimization"],
  crm: ["customer relationship management"],
};

// Built-in list of common tech and business terms (canonical forms).
const KNOWN_TERMS: string[] = [
  // languages
  "javascript", "typescript", "python", "java", "go", "rust", "c++", "c#", "c",
  "r", "ruby", "php", "swift", "kotlin", "scala", "sql", "nosql", "bash",
  "html", "css", "sass", "graphql",
  // frameworks and runtimes
  "react", "react native", "next.js", "vue", "angular", "svelte", "node.js",
  "express", "django", "flask", "fastapi", "spring", "spring boot", "rails",
  ".net", "redux", "tailwind", "webpack", "vite", "rest api", "microservices",
  "grpc",
  // testing
  "jest", "cypress", "playwright", "selenium", "unit testing", "tdd",
  // cloud and infrastructure
  "aws", "gcp", "azure", "docker", "kubernetes", "terraform", "ansible",
  "serverless", "lambda", "cloudformation", "helm", "linux", "nginx",
  // data
  "postgresql", "mysql", "mongodb", "redis", "elasticsearch", "kafka",
  "rabbitmq", "spark", "hadoop", "airflow", "dbt", "snowflake", "bigquery",
  "redshift", "etl", "data pipeline", "data modeling", "data analysis",
  "pandas", "numpy", "tableau", "power bi", "looker", "excel",
  // ml
  "machine learning", "deep learning", "nlp", "pytorch", "tensorflow",
  "scikit-learn", "llm", "computer vision",
  // tooling and practice
  "git", "github", "gitlab", "github actions", "jenkins", "ci/cd", "jira",
  "distributed systems", "system design", "observability", "prometheus",
  "grafana", "datadog", "oauth", "accessibility", "figma", "code review",
  "mentoring",
  // methods
  "agile", "scrum", "kanban",
  // business
  "stakeholder management", "budgeting", "forecasting", "salesforce",
  "hubspot", "seo", "sem", "google analytics", "google ads", "content marketing",
  "social media", "email marketing", "account management", "project management",
  "product management", "customer success", "crm", "b2b", "saas",
  "negotiation", "lead generation", "financial modeling", "a/b testing",
  "copywriting",
];

// English words that are also tech names: only match them capitalised.
const CASE_SENSITIVE = new Set([
  "go", "rust", "swift", "spring", "express", "excel", "spark", "c", "r",
  "lambda", "helm", "rails",
]);

// Single-word known names never get plural/singular variants ("nodes" is not
// node.js, "kubernetes" is not a plural).
const KNOWN_SINGLE = new Set<string>();

// alias (any spelling) -> canonical
const CANONICAL = new Map<string, string>();

for (const term of KNOWN_TERMS) {
  CANONICAL.set(term, term);
  if (!term.includes(" ")) KNOWN_SINGLE.add(term);
}
for (const canon of Object.keys(ALIASES)) {
  CANONICAL.set(canon, canon);
  if (!canon.includes(" ")) KNOWN_SINGLE.add(canon);
  for (const alias of ALIASES[canon]) {
    CANONICAL.set(alias, canon);
    if (!alias.includes(" ")) KNOWN_SINGLE.add(alias);
  }
}

const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have he her his how i if in " +
    "into is it its may me more most my no not of on or other our out over own she should so some such than " +
    "that the their them then there these they this those through to too under up us very was we were what " +
    "when where which while who whom why will with would you your yours also any all each both few just only " +
    "same about above after again against before below between during further here once off per via etc " +
    "able across along among around upon whether within without yet"
  ).split(" "),
);

// Generic job-post words that are never skills on their own.
const NOISE = new Set(
  (
    "team teams teammate teammates experience experienced year years work works working role roles company " +
    "companies ability abilities strong excellent good great plus including include includes job jobs " +
    "position positions candidate candidates opportunity opportunities environment skills skill knowledge " +
    "understanding level levels new using use used based well high highly best help join looking ideal must " +
    "nice preferred required require requires requirement requirements responsibilities responsibility " +
    "qualifications qualification benefits benefit salary pay apply applicants applicant employer equal " +
    "employment status race gender religion color colour national origin disability veteran protected " +
    "sexual orientation identity age remote hybrid onsite office full time part day days week weeks month " +
    "months annual january february march april may june july august september october november december " +
    "monday tuesday wednesday thursday friday saturday sunday location locations city usa united states " +
    "york san francisco london india bangalore bengaluru hyderabad europe canada america california texas " +
    "seattle austin boston chicago berlin toronto insurance health dental vision pto 401k equity bonus " +
    "senior junior lead staff principal mid entry engineer engineers developer developers manager managers " +
    "people person professional professionals customers customer clients client product products business " +
    "services service solutions solution software systems system tools tool platform platforms projects " +
    "project degree bachelor bachelors master masters phd field related relevant equivalent minimum " +
    "communication written verbal detail oriented self starter fast paced passion passionate world class " +
    "mission culture values diverse diversity inclusion inclusive opportunity eeo affirmative action " +
    "accommodation accommodations range compensation hiring hire hired interview process today us " +
    "build building built design designing develop developing own owning drive driving ensure deliver " +
    "delivering support supporting maintain maintaining collaborate collaborating closely across key core " +
    "make making take taking get getting need needs needed want like day-to-day fun first second rest"
  ).split(" "),
);

// ---------------------------------------------------------------------------
// The one shared matcher
// ---------------------------------------------------------------------------

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
}

function wordPattern(word: string): string {
  // Spaces and hyphens are interchangeable; "/" may have spaces around it.
  return word
    .split(/[\s-]+/)
    .map((part) => part.split("/").map(escapeRegex).join("\\s*\\/\\s*"))
    .join("[\\s\\-]+");
}

function singular(word: string): string {
  if (word.length < 4) return word;
  if (/(ss|us|sis|xis|ics|ous)$/.test(word)) return word;
  if (word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function spellingPattern(spelling: string): string {
  const lower = spelling.toLowerCase();
  if (CASE_SENSITIVE.has(lower)) {
    // Capitalised or all caps only, e.g. "Go"/"GO", "R", "C".
    const cap = lower.charAt(0).toUpperCase() + lower.slice(1);
    const upper = lower.toUpperCase();
    return cap === upper ? escapeRegex(cap) : `(?:${escapeRegex(cap)}|${escapeRegex(upper)})`;
  }
  if (KNOWN_SINGLE.has(lower) || !/[a-z]$/.test(lower)) return wordPattern(lower);
  // Generic or multi-word term: tolerate a simple plural/singular difference
  // on the last word ("api"/"apis", "pipeline"/"pipelines", "strategy"/"strategies").
  const words = lower.split(" ");
  const last = singular(words[words.length - 1]);
  const head = words.slice(0, -1);
  const lastPattern = last.endsWith("y")
    ? `${escapeRegex(last.slice(0, -1))}(?:y|ies)`
    : `${escapeRegex(last)}(?:e?s)?`;
  return head.length ? `${wordPattern(head.join(" "))}[\\s\\-]+${lastPattern}` : lastPattern;
}

// Case-insensitive spellings and case-sensitive ones ("Go", "R") need separate
// regexes; a term's matcher holds both.
interface TermMatcher {
  insensitive: RegExp | null;
  sensitive: RegExp | null;
}

function buildMatcher(term: string): TermMatcher {
  const key = term.toLowerCase().trim();
  const cached = PATTERN_CACHE.get(key);
  if (cached) return cached;
  const canon = CANONICAL.get(key) ?? key;
  const spellings = [canon].concat(ALIASES[canon] ?? []);
  if (spellings.indexOf(key) === -1) spellings.push(key);

  const parts: string[] = [];
  const sensitive: string[] = [];
  for (const s of spellings) {
    const p = spellingPattern(s);
    if (CASE_SENSITIVE.has(s)) sensitive.push(p);
    else parts.push(p);
  }
  // Token boundary: not glued to a letter/digit/dot before, nor to a
  // letter/digit/+/# after ("java" never matches "javascript", "c" never "c++",
  // "js" never the end of "node.js"). No lookbehind (es2017 target), so the
  // left boundary is consumed instead. Single letters ("C", "R") also refuse
  // "R&D", "C-suite" and "C's"; the same strict boundary applies to every
  // case-sensitive English-word name ("Go-to-market" is not Go).
  const singleLetter = spellings.some((s) => s.length === 1);
  const strictBefore = "(?:^|[^A-Za-z0-9.&'\\-])";
  const strictAfter = "(?![A-Za-z0-9+#&]|'[A-Za-z]|-[A-Za-z])";
  const before = singleLetter ? strictBefore : "(?:^|[^A-Za-z0-9.])";
  const after = singleLetter ? strictAfter : "(?![A-Za-z0-9+#])";
  const m: TermMatcher = {
    insensitive: parts.length ? new RegExp(`${before}(?:${parts.join("|")})${after}`, "gi") : null,
    sensitive: sensitive.length ? new RegExp(`${strictBefore}(?:${sensitive.join("|")})${strictAfter}`, "g") : null,
  };
  PATTERN_CACHE.set(key, m);
  return m;
}

const PATTERN_CACHE: Map<string, TermMatcher> = new Map();

function countMatches(re: RegExp | null, text: string, stopAtFirst: boolean): number {
  if (!re) return 0;
  re.lastIndex = 0;
  let n = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    n++;
    if (stopAtFirst) break;
    if (m[0].length === 0) re.lastIndex++;
  }
  re.lastIndex = 0;
  return n;
}

/** True when `text` mentions `term` (or an alias of it) on token boundaries. */
export function hasTerm(text: string, term: string): boolean {
  const t = asText(text);
  const k = asText(term).trim();
  if (!t || !k) return false;
  const m = buildMatcher(k);
  return countMatches(m.insensitive, t, true) > 0 || countMatches(m.sensitive, t, true) > 0;
}

function countTerm(text: string, term: string): number {
  if (!text || !term) return 0;
  const m = buildMatcher(term);
  return countMatches(m.insensitive, text, false) + countMatches(m.sensitive, text, false);
}

function asText(x: unknown): string {
  return typeof x === "string" ? x : x == null ? "" : String(x);
}

// ---------------------------------------------------------------------------
// Job text structure
// ---------------------------------------------------------------------------

const BULLET_RE = /^\s*(?:[-*•·▪◦‣–]|\d{1,2}[.)])\s+/;

const REQ_HEADING_RE =
  /\b(requirements?|qualifications?|what you('|’)?ll need|what you('|’)?ll bring|what you bring|what we('|’)?re looking for|who you are|about you|must[- ]haves?|nice[- ]to[- ]haves?|preferred|bonus points|responsibilit(y|ies)|what you('|’)?ll do|what you will do|the role|your role|in this role|skills|you have|you will|key duties|duties)\b/i;

const OTHER_HEADING_RE =
  /\b(benefits|perks|about us|about the company|who we are|our company|compensation|salary|pay range|what we offer|equal (employment )?opportunit\w*|eeo|how to apply|our values|our mission)\b/i;

type HeadingKind = "req" | "other" | "none";

function stripMd(line: string): string {
  return line
    .replace(/^\s*#{1,6}\s*/, "")
    .replace(/^\s*\*\*(.*)\*\*\s*:?\s*$/, "$1")
    .trim();
}

function headingKind(line: string): HeadingKind | null {
  const trimmed = line.trim();
  if (!trimmed || BULLET_RE.test(trimmed)) return null;
  const isMd = /^#{1,6}\s/.test(trimmed) || /^\*\*[^*]+\*\*:?$/.test(trimmed);
  const text = stripMd(trimmed);
  if (!text) return null;
  const shortish = text.length <= 80;
  const colon = shortish && /:$/.test(text);
  const looksLike =
    isMd ||
    colon ||
    (text.length <= 60 && !/[.!?,;]$/.test(text) && (REQ_HEADING_RE.test(text) || OTHER_HEADING_RE.test(text)) && text.split(/\s+/).length <= 7);
  if (!looksLike) return null;
  if (OTHER_HEADING_RE.test(text) && !/\b(you|requirements?|qualifications?|responsibilit)/i.test(text)) return "other";
  if (REQ_HEADING_RE.test(text)) return "req";
  return "none";
}

interface JobLines {
  lines: string[];
  reqIdx: number[]; // indexes of requirement/responsibility lines (no headings)
  excerptIdx: number[]; // requirement lines plus their headings
  structured: boolean;
}

function analyseJob(jobText: string): JobLines {
  const lines = asText(jobText).replace(/\r\n?/g, "\n").split("\n");
  const reqIdx: number[] = [];
  const excerptIdx: number[] = [];
  let kind: HeadingKind = "none";
  let sawReqHeading = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const h = headingKind(line);
    if (h) {
      kind = h;
      if (h === "req") {
        sawReqHeading = true;
        excerptIdx.push(i);
      }
      continue;
    }
    const bullet = BULLET_RE.test(line);
    if (kind === "req" || (kind === "none" && bullet)) {
      reqIdx.push(i);
      excerptIdx.push(i);
    }
  }
  return { lines, reqIdx, excerptIdx, structured: sawReqHeading || reqIdx.length > 0 };
}

function cutAtLine(lines: string[], maxChars: number): string {
  let out = "";
  for (const line of lines) {
    const next = out ? out + "\n" + line : line;
    if (next.length > maxChars) {
      if (!out) {
        // A single line longer than the cap: cut at a word boundary.
        const slice = line.slice(0, maxChars);
        const sp = slice.lastIndexOf(" ");
        return (sp > maxChars * 0.5 ? slice.slice(0, sp) : slice).trimEnd();
      }
      break;
    }
    out = next;
  }
  return out;
}

/** Only the requirement and responsibility lines, never longer than maxChars. */
export function requirementsExcerpt(jobText: string, maxChars: number): string {
  const max = Math.max(0, Math.floor(Number(maxChars) || 0));
  if (max === 0) return "";
  const job = analyseJob(jobText);
  const picked = job.excerptIdx.length
    ? job.excerptIdx.map((i) => job.lines[i].trim())
    : job.lines.map((l) => l.trim()).filter(Boolean);
  // Drop a trailing heading that would be left with no lines under it.
  return cutAtLine(picked, max);
}

// ---------------------------------------------------------------------------
// Keyword extraction
// ---------------------------------------------------------------------------

function isNoiseWord(w: string): boolean {
  return STOPWORDS.has(w) || NOISE.has(w) || /^\d/.test(w) || w.length < 2;
}

function normaliseCandidate(phrase: string): string {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  words[words.length - 1] = singular(words[words.length - 1]);
  return words.join(" ");
}

function capitalisedCandidates(line: string): string[] {
  const body = line.replace(BULLET_RE, "").replace(/\*\*/g, "");
  const raw = body.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let run: string[] = [];
  let sentenceStart = true;
  const flush = () => {
    // trim noise from both ends of a run
    while (run.length && isNoiseWord(run[0].toLowerCase())) run.shift();
    while (run.length && isNoiseWord(run[run.length - 1].toLowerCase())) run.pop();
    if (run.length >= 1 && run.length <= 3) out.push(run.join(" "));
    run = [];
  };
  for (const token of raw) {
    const word = token
      .replace(/^[("'“‘\[]+/, "")
      .replace(/['’]s$/, "")
      .replace(/[)"'”’\],;:!?.]+$/, "")
      .replace(/['’]s$/, "");
    const endsSentence = /[.!?:;]["')\]]*$/.test(token) && !/\.[a-z]/i.test(token.slice(0, -1).slice(-3));
    const breaksRun = /[,;:()]$|[.!?]$/.test(token) || /^\(/.test(token);
    const acronym = /^[A-Z][A-Z0-9+#]{1,5}$/.test(word);
    const capital = /^[A-Z][a-z0-9+#.\-]*[a-z0-9+#]$/.test(word) || acronym;
    // Known vocabulary is counted separately; it also splits a run.
    const known = CANONICAL.has(word.toLowerCase());
    if (/^[(\[]/.test(token) || known) flush();
    if (capital && !known && (!sentenceStart || acronym)) {
      run.push(word);
    } else {
      flush();
    }
    if (breaksRun) flush();
    sentenceStart = endsSentence;
  }
  flush();
  return out;
}

function lineChunks(line: string): string[][] {
  return line
    .replace(BULLET_RE, "")
    .toLowerCase()
    .split(/[,;:!?()|"“”]|\.(?:\s|$)|\s[-–—]\s/)
    .map((chunk) => chunk.match(/[a-z][a-z0-9+#]*(?:[.\-][a-z0-9+#]+)*/g) ?? []);
}

function extractAll(jobText: string): Keyword[] {
  const text = asText(jobText);
  if (!text.trim()) return [];
  const job = analyseJob(text);
  const reqText = job.reqIdx.map((i) => job.lines[i]).join("\n");
  const reqLines = job.structured ? job.reqIdx.map((i) => job.lines[i]) : job.lines;
  const weights = new Map<string, number>();

  // 1) Built-in vocabulary (alias aware).
  for (const term of Object.keys(ALIASES).concat(KNOWN_TERMS)) {
    if (weights.has(term)) continue;
    const count = countTerm(text, term);
    if (!count) continue;
    const inReq = job.structured ? countTerm(reqText, term) > 0 : true;
    weights.set(term, Math.min(count, 4) + (inReq ? 2 : 0));
  }

  // 2) Capitalised terms in requirement lines (tools the list does not know).
  const discovered = new Map<string, { count: number; inReq: boolean }>();
  const bump = (term: string, inReq: boolean) => {
    if (!term || weights.has(term) || CANONICAL.has(term)) return;
    const cur = discovered.get(term) ?? { count: 0, inReq: false };
    cur.count++;
    cur.inReq = cur.inReq || inReq;
    discovered.set(term, cur);
  };
  for (const line of reqLines) {
    for (const cand of capitalisedCandidates(line)) {
      const norm = normaliseCandidate(cand);
      if (norm.split(" ").every((w) => isNoiseWord(w))) continue;
      bump(norm, true);
    }
  }

  // 3) Two-word phrases that repeat.
  const reqSet = new Set(job.structured ? job.reqIdx : job.lines.map((_, i) => i));
  const pairs = new Map<string, { count: number; inReq: boolean }>();
  job.lines.forEach((line, i) => {
    for (const words of lineChunks(line)) {
      for (let j = 0; j + 1 < words.length; j++) {
        const a = words[j];
        const b = words[j + 1];
        if (isNoiseWord(a) || isNoiseWord(b) || a.length < 3 || b.length < 3) continue;
        if (KNOWN_SINGLE.has(a) || KNOWN_SINGLE.has(b)) continue;
        const pair = normaliseCandidate(`${a} ${b}`);
        if (CANONICAL.has(pair) || CANONICAL.has(`${a} ${b}`)) continue;
        const cur = pairs.get(pair) ?? { count: 0, inReq: false };
        cur.count++;
        cur.inReq = cur.inReq || reqSet.has(i);
        pairs.set(pair, cur);
      }
    }
  });
  pairs.forEach((v, pair) => {
    if (v.count >= 2 && v.inReq && !weights.has(pair)) {
      const cur = discovered.get(pair) ?? { count: 0, inReq: false };
      discovered.set(pair, { count: Math.max(cur.count, v.count), inReq: true });
    }
  });

  discovered.forEach((v, term) => {
    const w = Math.min(v.count, 3) + (v.inReq ? 1 : 0);
    if (w >= 2) weights.set(term, w);
  });

  const list: Keyword[] = [];
  weights.forEach((weight, term) => list.push({ term, weight }));
  list.sort((a, b) => b.weight - a.weight || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0));
  return list;
}

/** Weighted skills and phrases from a job post, capped at KEYWORD_CAP. */
export function extractKeywords(jobText: string): Keyword[] {
  return extractAll(jobText).slice(0, KEYWORD_CAP);
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

const SECTION_RES: Array<{ name: string; re: RegExp }> = [
  { name: "summary", re: /\b(summary|profile|objective|about( me)?|overview)\b/i },
  { name: "experience", re: /\b(experience|employment|work history|career history)\b/i },
  { name: "skills", re: /\b(skills|competenc\w*|technologies|tech stack|toolkit|expertise)\b/i },
  { name: "education", re: /\b(education|academic\w*|degrees?)\b/i },
];

function resumeHeadings(resumeMd: string): string[] {
  const out: string[] = [];
  for (const raw of resumeMd.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#{1,6}\s/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line)) {
      out.push(stripMd(line).replace(/:$/, ""));
      continue;
    }
    // Plain-text resumes: a short line that is all caps or ends with ":".
    if (line.length <= 40 && !BULLET_RE.test(line) && (/^[A-Z][A-Z &/]+:?$/.test(line) || /^[A-Za-z][A-Za-z &/]+:$/.test(line))) {
      out.push(line.replace(/:$/, ""));
    }
  }
  return out;
}

function sectionPoints(resumeMd: string, notes: string[]): number {
  const headings = resumeHeadings(resumeMd);
  let found = 0;
  for (const s of SECTION_RES) {
    if (headings.some((h) => s.re.test(h))) found++;
    else notes.push(`No ${s.name} section heading found (-3.75 points).`);
  }
  return (found / SECTION_RES.length) * 15;
}

function formatPoints(resumeMd: string, notes: string[]): number {
  let pts = 0;
  const words = (resumeMd.match(/\S+/g) ?? []).length;
  if (words >= 250 && words <= 1100) pts += 5;
  else if (words >= 150 && words <= 1500) {
    pts += 2.5;
    notes.push(`Length is ${words} words; 250 to 1,100 reads best (-2.5 points).`);
  } else {
    notes.push(`Length is ${words} words; 250 to 1,100 reads best (-5 points).`);
  }
  const lines = resumeMd.split("\n");
  const bullets = lines.filter((l) => BULLET_RE.test(l)).length;
  if (bullets >= 3) pts += 3;
  else notes.push("Use bullet points for achievements (-3 points).");
  if (/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/.test(resumeMd)) pts += 3;
  else notes.push("No contact line with an email address (-3 points).");
  const hasTable = lines.some((l) => /^\s*\|.*\|\s*$/.test(l)) || /\|\s*:?-{3,}/.test(resumeMd);
  const hasImage = /!\[[^\]]*\]\(|<img\b/i.test(resumeMd);
  if (!hasTable && !hasImage) pts += 2;
  else notes.push("Tables or images confuse ATS parsers (-2 points).");
  if (!lines.some((l) => l.length > 400)) pts += 2;
  else notes.push("Some lines are very long; split them into bullets (-2 points).");
  return pts;
}

function keywordPoints(keywords: Keyword[], covered: (term: string) => boolean, notes: string[]) {
  const total = keywords.reduce((s, k) => s + k.weight, 0);
  const matched: string[] = [];
  const missing: string[] = [];
  let got = 0;
  for (const k of keywords) {
    if (covered(k.term)) {
      matched.push(k.term);
      got += k.weight;
    } else missing.push(k.term);
  }
  const coverage = total > 0 ? got / total : 0;
  const pts = coverage * 70;
  if (total === 0) notes.push("No skills or keywords could be found in the job post (-70 points).");
  else if (missing.length) {
    const lost = Math.round((70 - pts) * 10) / 10;
    const shown = missing.slice(0, 10).join(", ");
    notes.push(
      `Keyword coverage ${Math.round(coverage * 100)}% (-${lost} points). Missing: ${shown}${missing.length > 10 ? ", ..." : ""}.`,
    );
  }
  return { pts, matched, missing };
}

function clampScore(x: number): number {
  return Math.max(0, Math.min(100, Math.round(x)));
}

/** 0-100: 70% keyword coverage, 15% sections, 15% length and format. */
export function scoreResume(resumeMd: string, jobText: string): AtsScore {
  const resume = asText(resumeMd);
  const notes: string[] = [];
  const kw = keywordPoints(extractKeywords(jobText), (t) => hasTerm(resume, t), notes);
  const sec = sectionPoints(resume, notes);
  const fmt = formatPoints(resume, notes);
  return { score: clampScore(kw.pts + sec + fmt), matched: kw.matched, missing: kw.missing, notes };
}

/** A missing keyword is supported only if the base resume mentions it (alias aware). */
export function splitSupported(missing: string[], baseResume: string): { supported: string[]; unsupported: string[] } {
  const base = asText(baseResume);
  const supported: string[] = [];
  const unsupported: string[] = [];
  for (const term of Array.isArray(missing) ? missing : []) {
    if (hasTerm(base, term)) supported.push(term);
    else unsupported.push(term);
  }
  return { supported, unsupported };
}

/**
 * Best score a truthful tailored resume could reach: every supported keyword
 * included, sections the base resume really has, and full format points (the
 * tailored draft is written in the clean format). Used to skip hopeless jobs
 * before any AI call.
 */
export function achievableScore(baseResume: string, jobText: string): number {
  const base = asText(baseResume);
  const notes: string[] = [];
  const kw = keywordPoints(extractKeywords(jobText), (t) => hasTerm(base, t), notes);
  const sec = sectionPoints(base, notes);
  return clampScore(kw.pts + sec + 15);
}

// Every canonical term of the built-in dictionary, in a stable order.
const DICTIONARY_TERMS: string[] = (() => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of KNOWN_TERMS.concat(Object.keys(ALIASES))) {
    const canon = CANONICAL.get(t) ?? t;
    if (!seen.has(canon)) {
      seen.add(canon);
      out.push(canon);
    }
  }
  return out;
})();

/**
 * Skills in the tailored resume that the base resume does not support: job
 * keywords first (weight order), then any built-in dictionary skill, whether
 * or not the job post mentions it. De-duplicated, stable order.
 */
export function findUnsupportedClaims(tailoredMd: string, baseResume: string, jobText: string): string[] {
  const tailored = asText(tailoredMd);
  const base = asText(baseResume);
  if (!tailored.trim()) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  // Uncapped job list: a fabricated skill must be caught even if it ranked low.
  const candidates = extractAll(jobText)
    .map((k) => k.term)
    .concat(DICTIONARY_TERMS);
  for (const term of candidates) {
    const key = CANONICAL.get(term) ?? term;
    if (seen.has(key)) continue;
    seen.add(key);
    if (hasTerm(tailored, term) && !hasTerm(base, term)) out.push(term);
  }
  return out;
}

function digitRuns(text: string): Array<{ digits: string; percent: boolean }> {
  const out: Array<{ digits: string; percent: boolean }> = [];
  // A run with thousands separators ("1,200") counts as one run ("1200").
  const re = /\d{1,3}(?:,\d{3})+(?!\d)|\d+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({ digits: m[0].replace(/,/g, ""), percent: text.charAt(m.index + m[0].length) === "%" });
  }
  return out;
}

/**
 * Numbers in the tailored text that the base resume does not contain. Checks
 * every digit run of two or more digits, and any digit run followed by "%".
 * Returns labels such as "number 35%" or "number 2019", de-duplicated, in
 * order of appearance.
 */
export function findUnsupportedNumbers(tailoredMd: string, baseResume: string): string[] {
  const baseDigits = new Set(digitRuns(asText(baseResume)).map((r) => r.digits));
  const out: string[] = [];
  for (const r of digitRuns(asText(tailoredMd))) {
    if (r.digits.length < 2 && !r.percent) continue;
    if (baseDigits.has(r.digits)) continue;
    const label = `number ${r.digits}${r.percent ? "%" : ""}`;
    if (out.indexOf(label) === -1) out.push(label);
  }
  return out;
}
