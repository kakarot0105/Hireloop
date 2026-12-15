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
    "make making take taking get getting need needs needed want like day-to-day fun first second rest " +
    "director directors analyst analysts coordinator coordinators architect architects head heads"
  ).split(" "),
);

// Ordinary English that starts resume bullets and job-post lines (verbs,
// adjectives, section and role words). A capitalised word at a sentence start
// is a skill candidate only if it is not one of these. Stored as base forms;
// isCommonWord also tries simple inflections ("Designed" -> "design").
const COMMON_WORDS = new Set(
  (
    // verbs
    "achieve add administer advise align analyze analyse architect assess assist automate balance boost build " +
    "built calculate champion clean coach collaborate communicate complete conduct configure consolidate " +
    "contribute convert coordinate create cut debug decrease define deliver deploy design detect develop " +
    "diagnose direct document draft drive drove edit eliminate enable engineer enhance establish evaluate " +
    "execute expand facilitate fix forecast foster generate grow grew grown guide handle help identify " +
    "implement improve increase influence initiate innovate install integrate introduce investigate launch " +
    "lead led leverage maintain manage map mentor merge migrate model modernize modernise monitor motivate " +
    "move negotiate operate optimize optimise orchestrate organize organise own oversee partner pilot plan " +
    "prepare present prioritize prioritise produce program promote propose prototype provide publish raise " +
    "ran run rebuild recruit redesign reduce refactor release remove replace report research resolve " +
    "restructure review revamp rewrite rewrote roll save scale schedule secure select ship simplify solve " +
    "spearhead standardize standardise start streamline strengthen structure supervise support test track " +
    "train transform translate troubleshoot turn tune unify update upgrade use validate write wrote work " +
    "set made make kept keep took take gave give saw see spoke speak taught teach brought bring sold sell " +
    "talk write join care love enjoy thrive bring apply learn learned learnt know knew understand consume " +
    "wire tidy cover partner own shape win won hold held serve served owned " +
    // adjectives, adverbs and openers
    "solid strong proven deep hands prior familiarity familiar proficiency proficient comfortable bonus " +
    "competitive fully excellent extensive demonstrated working great track record exposure ability " +
    "background passion interest production startup accessible responsive scalable reliable robust " +
    "efficient fast large small internal external weekly monthly daily quarterly yearly real open public " +
    "private global local international currently previously also additionally responsible hello dear " +
    "thanks thank sincerely regards best yes no ideally preferably bachelor bachelors master masters " +
    "excited eager happy glad proud close every each many most several various multiple numerous " +
    "one two three four five six seven eight nine ten first second third over under more less " +
    "sure okay ok here below following certainly " +
    // section, label and role words
    "summary profile objective overview about experience employment history education skills skill " +
    "technical core key languages language frameworks framework libraries library tools tooling cloud " +
    "devops backend frontend front back end full stack data database databases practices methods " +
    "methodologies other platforms infrastructure testing certifications certificates certification " +
    "awards projects project publications interests volunteer volunteering references contact present " +
    "current now today intern internship freelance contract consultant founder cofounder director " +
    "manager analyst coordinator architect lead head specialist associate assistant officer executive " +
    "president vice chief owner member team engineer developer designer scientist researcher " +
    "administrator programmer tester student graduate fellow trainee apprentice principal staff senior " +
    "junior mid entry level highlights achievements selected relevant additional personal professional " +
    "career employer role position job company clients client customers customer users user"
  ).split(" "),
);

const MONTHS = new Set(
  "jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december".split(
    " ",
  ),
);

const DEGREES = new Set(
  "bs ba ms ma mba phd bsc msc beng meng btech mtech bba bcom mcom mca bca bsn msn bfa mfa mph msw md jd dphil pharmd dnp edd bachelor bachelors master masters doctorate diploma associate associates degree honours honors cum laude magna summa gpa".split(
    " ",
  ),
);

function stems(word: string): string[] {
  const w = word.toLowerCase();
  const out = [w];
  if (w.endsWith("ing") && w.length > 5) out.push(w.slice(0, -3), w.slice(0, -3) + "e");
  if (w.endsWith("ied") && w.length > 4) out.push(w.slice(0, -3) + "y");
  if (w.endsWith("ed") && w.length > 4) out.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith("es") && w.length > 4) out.push(w.slice(0, -2));
  if (w.endsWith("s") && w.length > 3) out.push(w.slice(0, -1));
  if (w.endsWith("ly") && w.length > 4) out.push(w.slice(0, -2));
  return out;
}

function isCommonWord(word: string): boolean {
  const w = word.toLowerCase();
  if (w.length < 2 || STOPWORDS.has(w) || NOISE.has(w) || MONTHS.has(w)) return true;
  return stems(w).some((s) => COMMON_WORDS.has(s) || STOPWORDS.has(s) || NOISE.has(s));
}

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
    const capital = /^[A-Z][A-Za-z0-9+#.\-]*[A-Za-z0-9+#]$/.test(word) || acronym || /^[a-z]+[A-Z][A-Za-z0-9]*$/.test(word);
    // Known vocabulary is counted separately; it also splits a run.
    const known = CANONICAL.has(word.toLowerCase());
    if (/^[(\[]/.test(token) || known) flush();
    // At a sentence or bullet start a capitalised word counts only when it is
    // not ordinary English ("- Pulumi for infrastructure", not "- Build APIs").
    if (capital && !known && (!sentenceStart || acronym || !isCommonWord(word))) {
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
 * included, plus full section and format points, because the tailored draft is
 * always written with the four sections in the clean format. Used to skip
 * hopeless jobs before any AI call.
 */
export function achievableScore(baseResume: string, jobText: string): number {
  const base = asText(baseResume);
  const notes: string[] = [];
  const kw = keywordPoints(extractKeywords(jobText), (t) => hasTerm(base, t), notes);
  return clampScore(kw.pts + 15 + 15);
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

export interface ClaimOptions {
  /** Words of the job title and company are never treated as claimed skills. */
  jobTitle?: string;
  company?: string;
  /**
   * The form question a short answer replies to. Answers to "why this
   * company / role" questions may name terms from the job post, title or
   * company, as long as they do not claim them for the candidate.
   */
  question?: string;
}

const EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
const URL_RE = /\b(?:https?:\/\/)?(?:www\.)?(?:[A-Za-z0-9\-]+\.)+(?:com|org|io|dev|me|co|ai|app|in|uk|us|xyz|tech|site|page)(?![A-Za-z0-9])(?:\/[^\s)]*)?/gi;
const PHONE_RE = /\+?\d[\d\s().\-]{7,}\d/;

function supportedByBase(base: string, word: string): boolean {
  const lower = word.toLowerCase();
  if (hasTerm(base, lower)) return true;
  // Case-sensitive dictionary names ("Go", "Rust") must appear capitalised in
  // the base; everything else may differ in inflection ("Designed"/"design").
  if (CASE_SENSITIVE.has(lower)) return false;
  return stems(lower).some((s) => s.length >= 3 && hasTerm(base, s));
}

/**
 * Catch-all for names outside the dictionary and the job post: every token in
 * the tailored text that looks like a proper noun or technical name and is not
 * in the base resume. Strict on purpose: a false positive costs one rewrite.
 */
/**
 * The part of a tailored text that makes claims: drops the cover-note
 * separator and strips e-mail addresses, URLs and phone numbers. The name and
 * the rest of the contact line stay; they are in the base resume.
 */
function claimText(tailored: string): string {
  const out: string[] = [];
  for (const raw of tailored.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*-{2,}\s*[A-Za-z ]+\s*-{2,}\s*$/.test(raw)) continue; // ---COVER NOTE---
    // Contact details are stripped rather than whole lines skipped, so a claim
    // cannot hide on a line that also holds an e-mail address.
    EMAIL_RE.lastIndex = 0;
    URL_RE.lastIndex = 0;
    out.push(raw.replace(EMAIL_RE, " ").replace(URL_RE, " ").replace(PHONE_RE, " "));
  }
  EMAIL_RE.lastIndex = 0;
  URL_RE.lastIndex = 0;
  return out.join("\n");
}

function unsupportedNames(tailored: string, base: string, exclude: Set<string>): string[] {
  const out: string[] = [];
  const lines = claimText(tailored).split("\n");
  for (const raw of lines) {
    const line = raw
      .replace(/^\s*#{1,6}\s*/, "")
      .replace(BULLET_RE, "")
      .replace(/\*\*|__|`/g, "");
    const tokenRe = /[A-Za-z][A-Za-z0-9]*(?:[.+#'’\-][A-Za-z0-9]+)*[+#]*/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(line)) !== null) {
      let word = m[0].replace(/['’]s$/, "");
      // Keep a leading dot for names like ".NET".
      if (m.index > 0 && line.charAt(m.index - 1) === "." && (m.index === 1 || /\s/.test(line.charAt(m.index - 2)))) {
        word = "." + word;
      }
      // Position does not matter: a capitalised word at a sentence or bullet
      // start is checked too unless it is ordinary English (strict by design).
      const lower = word.toLowerCase();
      const plainCap = /^[A-Z][a-z]+$/.test(word);
      const techLike =
        /[A-Z]/.test(word.slice(1)) || // PascalCase, camelCase, ALLCAPS
        /^[a-z]+[A-Z]/.test(word) || // jQuery, iOS
        /[A-Za-z]\d|\d[A-Za-z]/.test(word) || // S3, EC2, Web3
        /[A-Za-z]\.[A-Za-z]/.test(word) || // Next.js, Vue.js
        /^\.[A-Za-z]/.test(word) || // .NET
        /[+#]$/.test(word); // C++, F#
      if (!plainCap && !techLike) continue;
      if (word.length < 2) continue;
      const bare = lower.replace(/\./g, "");
      if (DEGREES.has(bare) || MONTHS.has(bare)) continue;
      if (exclude.has(lower) || exclude.has(bare)) continue;
      if (plainCap && isCommonWord(word)) continue;
      if (!plainCap && !/[a-z]/.test(word) && (STOPWORDS.has(lower) || NOISE.has(lower))) continue; // "US", "OR" as words
      if (supportedByBase(base, word)) continue;
      const term = CANONICAL.get(lower) ?? lower;
      if (out.indexOf(term) === -1) out.push(term);
    }
  }
  return out;
}

function exclusionWords(opts: ClaimOptions | undefined, jobText: string): Set<string> {
  const words = new Set<string>();
  const sources = [opts && opts.jobTitle, opts && opts.company];
  if (!opts || (!asText(opts.jobTitle).trim() && !asText(opts.company).trim())) {
    // No title or company given (e.g. short form answers): job posts open with
    // the title and the company line, so use the first two non-empty lines.
    sources.push(...asText(jobText).split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 2));
  }
  for (const s of sources) {
    for (const w of asText(s).toLowerCase().match(/[a-z0-9][a-z0-9.+#'’\-]*/g) ?? []) {
      words.add(w.replace(/['’]s$/, "").replace(/\.$/, ""));
    }
  }
  return words;
}

/**
 * Skills and names in the tailored text that the base resume does not support:
 * job keywords first (weight order), then any built-in dictionary skill, then
 * any other proper noun or technical name (catch-all). De-duplicated, stable
 * order. `opts` names the job title and company so their words are not flagged.
 */
export function findUnsupportedClaims(
  tailoredMd: string,
  baseResume: string,
  jobText: string,
  opts?: ClaimOptions,
): string[] {
  const tailored = claimText(asText(tailoredMd));
  const base = asText(baseResume);
  const job = asText(jobText);
  if (!tailored.trim()) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  // An answer to "why this company" may name what the company and role are
  // about ("healthcare"), but not claim it for the candidate.
  const jobContext = opts && isMotivationQuestion(opts.question) ? [job, asText(opts.jobTitle), asText(opts.company)].join("\n") : "";
  const allowed = (term: string) => jobContext !== "" && hasTerm(jobContext, term) && !claimedByCandidate(tailored, term);
  // Uncapped job list: a fabricated skill must be caught even if it ranked low.
  const candidates = extractAll(job)
    .map((k) => k.term)
    .concat(DICTIONARY_TERMS);
  for (const term of candidates) {
    const key = CANONICAL.get(term) ?? term;
    if (seen.has(key)) continue;
    seen.add(key);
    if (hasTerm(tailored, term) && !hasTerm(base, term) && !allowed(term)) out.push(term);
  }
  for (const name of unsupportedNames(tailored, base, exclusionWords(opts, job))) {
    if (seen.has(name)) continue;
    seen.add(name);
    if (!allowed(name)) out.push(name);
  }
  // Degrees, seniority and certifications are never relaxed. A name the
  // checks above already report ("pmp") is not reported twice.
  const keys = new Set(out.map(claimKey));
  const extra = unsupportedDegrees(tailored, base).concat(
    unsupportedTitles(tailored, base, quotedTitles(opts, job)),
    unsupportedCertifications(tailored, base),
  );
  for (const label of extra) {
    const key = claimKey(label);
    if (keys.has(key)) continue;
    keys.add(key);
    out.push(label);
  }
  return out;
}

function claimKey(label: string): string {
  return label
    .replace(/^(?:degree|title|certification)\s+/, "")
    .toLowerCase()
    .replace(/\./g, "")
    .trim();
}

// ---------------------------------------------------------------------------
// Degrees
// ---------------------------------------------------------------------------

// Abbreviations are matched case-sensitively, so "900 ms" and "Ms." are not
// degrees. Each part may be followed by a dot ("M.S.", "Ph.D.").
const DEGREE_ABBRS: Array<{ parts: string[]; id: string }> = [
  { parts: ["B", "S", "N"], id: "bsn" }, { parts: ["M", "S", "N"], id: "msn" },
  { parts: ["M", "B", "A"], id: "mba" }, { parts: ["B", "B", "A"], id: "bba" },
  { parts: ["M", "C", "A"], id: "mca" }, { parts: ["B", "C", "A"], id: "bca" },
  { parts: ["M", "F", "A"], id: "mfa" }, { parts: ["B", "F", "A"], id: "bfa" },
  { parts: ["M", "P", "H"], id: "mph" }, { parts: ["M", "S", "W"], id: "msw" },
  { parts: ["Ph", "D"], id: "phd" }, { parts: ["P", "H", "D"], id: "phd" }, { parts: ["D", "Phil"], id: "phd" },
  { parts: ["Pharm", "D"], id: "pharmd" }, { parts: ["D", "N", "P"], id: "dnp" }, { parts: ["Ed", "D"], id: "edd" },
  { parts: ["B", "Sc"], id: "bs" }, { parts: ["M", "Sc"], id: "ms" },
  { parts: ["B", "Eng"], id: "beng" }, { parts: ["M", "Eng"], id: "meng" },
  { parts: ["B", "Tech"], id: "btech" }, { parts: ["M", "Tech"], id: "mtech" },
  { parts: ["B", "Com"], id: "bcom" }, { parts: ["M", "Com"], id: "mcom" },
  { parts: ["B", "S"], id: "bs" }, { parts: ["B", "A"], id: "ba" },
  { parts: ["M", "S"], id: "ms" }, { parts: ["M", "A"], id: "ma" },
  { parts: ["M", "D"], id: "md" }, { parts: ["J", "D"], id: "jd" },
];
const DEGREE_ABBR_ID = new Map<string, string>(DEGREE_ABBRS.map((d) => [d.parts.join("").toLowerCase(), d.id]));
const DEGREE_ABBR_RE = new RegExp(
  `(^|[^A-Za-z0-9.])(${DEGREE_ABBRS.map((d) => d.parts.map((p) => `${p}\\.?`).join("")).join("|")})(?![A-Za-z0-9&]|\\.[A-Za-z0-9]|-[A-Za-z])`,
  "g",
);

// Written-out degrees, most specific first; a match hides its text from the
// later, vaguer forms ("Bachelor of Science" is not also a bare "Bachelor").
const OF = "(?:['’]s|s)?\\s+of\\s+";
const DEGREE_LONG: Array<{ re: RegExp; id: string }> = [
  { re: new RegExp(`\\bbachelor${OF}science\\s+in\\s+nursing\\b`, "gi"), id: "bsn" },
  { re: new RegExp(`\\bmaster${OF}science\\s+in\\s+nursing\\b`, "gi"), id: "msn" },
  { re: new RegExp(`\\bmaster${OF}business\\s+administration\\b`, "gi"), id: "mba" },
  { re: new RegExp(`\\bbachelor${OF}business\\s+administration\\b`, "gi"), id: "bba" },
  { re: new RegExp(`\\bbachelor${OF}fine\\s+arts\\b`, "gi"), id: "bfa" },
  { re: new RegExp(`\\bmaster${OF}fine\\s+arts\\b`, "gi"), id: "mfa" },
  { re: new RegExp(`\\bbachelor${OF}computer\\s+applications\\b`, "gi"), id: "bca" },
  { re: new RegExp(`\\bmaster${OF}computer\\s+applications\\b`, "gi"), id: "mca" },
  { re: new RegExp(`\\bmaster${OF}public\\s+health\\b`, "gi"), id: "mph" },
  { re: new RegExp(`\\bmaster${OF}social\\s+work\\b`, "gi"), id: "msw" },
  { re: new RegExp(`\\bbachelor${OF}sciences?\\b`, "gi"), id: "bs" },
  { re: new RegExp(`\\bbachelor${OF}arts\\b`, "gi"), id: "ba" },
  { re: new RegExp(`\\bbachelor${OF}engineering\\b`, "gi"), id: "beng" },
  { re: new RegExp(`\\bbachelor${OF}technology\\b`, "gi"), id: "btech" },
  { re: new RegExp(`\\bbachelor${OF}commerce\\b`, "gi"), id: "bcom" },
  { re: new RegExp(`\\bmaster${OF}sciences?\\b`, "gi"), id: "ms" },
  { re: new RegExp(`\\bmaster${OF}arts\\b`, "gi"), id: "ma" },
  { re: new RegExp(`\\bmaster${OF}engineering\\b`, "gi"), id: "meng" },
  { re: new RegExp(`\\bmaster${OF}technology\\b`, "gi"), id: "mtech" },
  { re: /\bdoctor\s+of\s+philosophy\b/gi, id: "phd" },
  { re: /\bdoctor\s+of\s+medicine\b/gi, id: "md" },
  { re: /\bdoctor\s+of\s+pharmacy\b/gi, id: "pharmd" },
  { re: /\bdoctor\s+of\s+nursing\s+practice\b/gi, id: "dnp" },
  { re: /\bdoctor\s+of\s+education\b/gi, id: "edd" },
  { re: /\bjuris\s+doctor(?:ate)?\b/gi, id: "jd" },
  { re: /\bbachelor(?:['’]s|s)?\b/gi, id: "bachelor" },
  { re: /\bmaster['’]s\b|\bmasters?\s+(?:degree|program|programme|in|of)\b/gi, id: "master" },
  { re: /\bassociate['’]s\b|\bassociates?\s+degree\b|\bassociate\s+of\s+(?:arts|science|applied)\b/gi, id: "associate" },
  { re: /\bdoctorate\b|\bdoctoral\s+degree\b/gi, id: "doctorate" },
];

const DEGREE_LEVEL: Record<string, string> = {
  bs: "bachelor", ba: "bachelor", bsn: "bachelor", bba: "bachelor", beng: "bachelor", btech: "bachelor",
  bcom: "bachelor", bca: "bachelor", bfa: "bachelor",
  ms: "master", ma: "master", msn: "master", mba: "master", meng: "master", mtech: "master", mcom: "master",
  mca: "master", mfa: "master", mph: "master", msw: "master",
  phd: "doctorate", md: "doctorate", jd: "doctorate", pharmd: "doctorate", dnp: "doctorate", edd: "doctorate",
};
// A nursing degree also counts as the plain science degree.
const DEGREE_IMPLIES: Record<string, string[]> = { bsn: ["bs"], msn: ["ms"] };

const MS_PRODUCT_RE = /^[\s-]+(?:Office|Excel|Word|Teams|SQL|Azure|Project|Access|PowerPoint|Outlook|Dynamics|Visio|Windows|365|Paint|DOS)\b/;

function degreeHits(text: string): Array<{ id: string; label: string }> {
  const hits: Array<{ id: string; label: string }> = [];
  // "Scrum Master" is a certification, not a master's degree.
  let t = text.replace(/\bscrum\s+masters?\b/gi, (s) => " ".repeat(s.length));
  for (const form of DEGREE_LONG) {
    t = t.replace(form.re, (s) => {
      hits.push({ id: form.id, label: s.replace(/\s+/g, " ").trim() });
      return " ".repeat(s.length);
    });
    form.re.lastIndex = 0;
  }
  DEGREE_ABBR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DEGREE_ABBR_RE.exec(t)) !== null) {
    const raw = m[2];
    const start = m.index + m[1].length;
    const after = t.slice(start + raw.length);
    const bare = raw.replace(/\.$/, ""); // "MA." at a sentence end
    if (bare === "MS" && MS_PRODUCT_RE.test(after)) continue; // MS Office
    if (bare === "JD" && /^\s+Edwards\b/.test(after)) continue;
    // "Boston, MA", "Baltimore, MD": a state after a place name, not a degree
    // after another degree ("BS, MS").
    if (/^M[ADS]$/.test(bare)) {
      const prev = t.slice(0, start).match(/([A-Za-z.]+),\s*$/);
      if (prev && !DEGREE_ABBR_ID.has(prev[1].replace(/\./g, "").toLowerCase())) continue;
    }
    const id = DEGREE_ABBR_ID.get(raw.replace(/\./g, "").toLowerCase());
    // "an MBA." ends a sentence; "M.S." keeps its dots.
    if (id) hits.push({ id, label: /^[^.]+\.$/.test(raw) ? raw.slice(0, -1) : raw });
  }
  DEGREE_ABBR_RE.lastIndex = 0;
  return hits;
}

/**
 * Degrees in the text that the base resume does not hold. Abbreviations and
 * written-out names are compared without case or dots ("M.S." = "MS" =
 * "Master of Science"); a bare level ("a bachelor's degree") is backed by any
 * degree of that level. Labels: "degree MBA", "degree Master's".
 */
function unsupportedDegrees(text: string, base: string): string[] {
  const held = new Set<string>();
  for (const h of degreeHits(base)) {
    held.add(h.id);
    if (DEGREE_LEVEL[h.id]) held.add(DEGREE_LEVEL[h.id]);
    for (const x of DEGREE_IMPLIES[h.id] ?? []) held.add(x);
  }
  const out: string[] = [];
  for (const h of degreeHits(text)) {
    if (held.has(h.id)) continue;
    const label = `degree ${h.label}`;
    if (out.indexOf(label) === -1) out.push(label);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Seniority titles
// ---------------------------------------------------------------------------

const ROLE_NOUN_SRC =
  "engineer|developer|designer|architect|analyst|scientist|manager|consultant|programmer|administrator|specialist|" +
  "accountant|associate|nurse|technician|researcher|recruiter|writer|editor|strategist|attorney|counsel|auditor|" +
  "officer|executive|director|investigator|coordinator|producer|marketer|technologist|sde|swe";
// Up to three words between the seniority word and the role noun ("Senior
// Full Stack Software Engineer"), never crossing a small joining word.
const TITLE_GAP = "(?:\\s+(?!(?:and|or|of|the|to|in|for|with|at|on|a|an|by|from|as|who|that|is|was)\\b)[A-Za-z][A-Za-z.+#\\/-]*){0,3}?";
const SENIOR_BEFORE = (word: string, nouns: string) => new RegExp(`\\b${word}${TITLE_GAP}\\s+(?:${nouns})(?![A-Za-z])`, "gi");
const LEAD_QUALIFIERS =
  "tech|team|technical|engineering|project|program|qa|test|design|product|frontend|front-end|backend|back-end|data|ux|ui|" +
  "squad|chapter|platform|devops|mobile|ios|android|web|security|infrastructure|clinical|shift|charge|research|content|growth";
const MANAGER_QUALIFIERS =
  "senior|general|assistant|associate|deputy|engineering|product|project|program|programme|account|accounts|marketing|sales|" +
  "operations|office|delivery|release|development|data|it|technical|technology|store|brand|content|community|success|" +
  "support|services|service|quality|qa|finance|financial|hr|people|nursing|clinical|practice|case|branch|regional|district|" +
  "portfolio|campaign|growth|partnerships?|team|software|platform|infrastructure|security|risk|compliance|research|design|" +
  "ux|media|digital|property|facilities|warehouse|logistics|inventory|procurement|purchasing|events?|restaurant|shift|" +
  "floor|retail|category|channel|territory|customer|client|relationship|vendor|contract|business|commercial|creative|" +
  "editorial|communications";

// A seniority word is flagged only when used in a job title and the base
// resume never uses the word itself.
const TITLE_RULES: Array<{ label: string; find: RegExp[]; base: RegExp[] }> = [
  { label: "Senior", find: [SENIOR_BEFORE("(?:senior|sr\\.?)", ROLE_NOUN_SRC)], base: [/\b(?:senior|sr)\b/i] },
  { label: "Principal", find: [SENIOR_BEFORE("principal", ROLE_NOUN_SRC)], base: [/\bprincipal\b/i] },
  {
    label: "Staff",
    find: [SENIOR_BEFORE("staff", "engineer|developer|scientist|architect|designer|analyst|sde|swe")],
    base: [/\bstaff\b/i],
  },
  {
    label: "Lead",
    find: [SENIOR_BEFORE("lead", ROLE_NOUN_SRC), new RegExp(`\\b(?:${LEAD_QUALIFIERS})\\s+lead(?![A-Za-z])`, "gi")],
    base: [/\blead\b/i],
  },
  { label: "Head of", find: [/\bhead\s+of(?![A-Za-z])/gi], base: [/\bhead\s+of\b/i] },
  { label: "Director", find: [/\bdirector(?![A-Za-z])/gi], base: [/\bdirector\b/i] },
  { label: "VP", find: [/\b[SEA]?VP(?![A-Za-z])/g, /\bvice[\s-]+president(?![A-Za-z])/gi], base: [/\b[SEA]?VP\b/, /\bvice[\s-]+president\b/i] },
  { label: "Chief", find: [/\bchief(?![A-Za-z])(?!\s+(?:complaints?|among)\b)/gi], base: [/\bchief\b/i] },
  {
    label: "Manager",
    find: [
      new RegExp(`\\b(?:${MANAGER_QUALIFIERS})\\s+manager(?![A-Za-z])`, "gi"),
      /\bmanager\s+of(?![A-Za-z])/gi,
      /(?:\bas|\bam|\bwas|\bbecame|\bbeen|['’]m)\s+(?:a\s+|an\s+|the\s+)?manager(?![A-Za-z])/gi,
    ],
    base: [/\bmanager\b/i],
  },
];

/** True when the title at `start` names someone else: "reported to the Director", "my manager". */
function refersToOthers(text: string, start: number): boolean {
  let before = text.slice(Math.max(0, start - 80), start);
  const cut = Math.max(
    before.lastIndexOf("\n"), before.lastIndexOf(". "), before.lastIndexOf("!"), before.lastIndexOf("?"),
    before.lastIndexOf(";"), before.lastIndexOf(":"), before.lastIndexOf(","),
  );
  if (cut !== -1) before = before.slice(cut + 1);
  const words = before.toLowerCase().match(/[a-z'’]+/g) ?? [];
  for (let i = words.length - 1, n = 0; i >= 0 && n < 3; i--, n++) {
    const w = words[i];
    if (/^(?:my|our|your|their|his|her|its|hiring)$/.test(w)) return true;
    if (w === "the" || w === "a" || w === "an") {
      const prev = words[i - 1] ?? "";
      if (/^(?:as|was|am|is|be|been|became|become|being|named|were|i['’]m)$/.test(prev)) return false;
      if (/^(?:to|with|alongside|for|under|by|from|and|of|than|among|between|like)$/.test(prev)) return true;
      return w === "the";
    }
  }
  return false;
}

/**
 * The job title and company, plus the title's main part ("Senior Engineer" of
 * "Senior Engineer, Growth"), when they hold a seniority word. A title without
 * one is never blanked, so "Senior" added before it is still seen.
 */
function quotedTitles(opts: ClaimOptions | undefined, jobText: string): string[] {
  const given = [asText(opts && opts.jobTitle).trim(), asText(opts && opts.company).trim()];
  const titles = given[0] || given[1] ? given : jobText.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 2);
  const out: string[] = [];
  for (const t of titles) {
    if (!t) continue;
    out.push(t);
    const main = t.split(/\s*(?:,|\(|\s[-–—|\/·]\s)\s*/)[0].trim();
    if (main && main !== t) out.push(main);
  }
  return out
    .filter((t) => /\b(?:senior|sr|lead|principal|staff|head|director|vp|svp|evp|avp|vice|chief|manager)\b/i.test(t))
    .sort((a, b) => b.length - a.length);
}

/**
 * Blank out the target job's title where the text quotes it ("applying for
 * the Senior Backend Engineer role"), but not where the candidate takes it
 * as their own ("I am a Senior Backend Engineer", or a line that opens with it).
 */
function stripQuotedTitles(text: string, titles: string[]): string {
  let out = text;
  for (const t of titles) {
    const words = t.split(/\s+/).filter(Boolean).map(escapeRegex);
    if (!words.length) continue;
    const re = new RegExp(`(^|[^A-Za-z0-9])(${words.join("[\\s\\-]+")})(?![A-Za-z0-9])`, "gi");
    out = out.replace(re, (all: string, pre: string, title: string, offset: number, str: string) => {
      const start = offset + pre.length;
      const lineStart = str.lastIndexOf("\n", start - 1) + 1;
      const prefix = str.slice(lineStart, start).replace(/^\s*(?:[-*•]\s*)?(?:#+\s*)?(?:\*\*)?/, "");
      const ownTitle =
        !prefix.trim() ||
        /\b(?:i\s+am|i['’]m|i\s+was|i['’]ve\s+been|i\s+have\s+been|worked\s+as|working\s+as|experience\s+as|career\s+as|years\s+as|served\s+as)\s+(?:a\s+|an\s+|the\s+)?$/i.test(prefix);
      return ownTitle ? all : pre + " ".repeat(title.length);
    });
  }
  return out;
}

/** Seniority words used in a title that the base resume never uses. Labels: "title Senior". */
function unsupportedTitles(text: string, base: string, titles: string[]): string[] {
  const t = stripQuotedTitles(text, titles);
  const out: string[] = [];
  for (const rule of TITLE_RULES) {
    if (rule.base.some((re) => re.test(base))) continue;
    let found = false;
    for (const re of rule.find) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while (!found && (m = re.exec(t)) !== null) found = !refersToOthers(t, m.index);
      re.lastIndex = 0;
      if (found) break;
    }
    if (found) out.push(`title ${rule.label}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Certifications and licences
// ---------------------------------------------------------------------------

const CERT_ACRONYMS =
  "PMP|CAPM|CPA|CFA|ACLS|PALS|BLS|NRP|TNCC|CCRN|CCNA|CCNP|CCIE|CISSP|CISM|CISA|CEH|OSCP|CKAD|CKA|CSM|PSM|ITIL|PRINCE2|RHCE|RHCSA|MCSE|CompTIA";
const CERT_ACRONYM_RE = new RegExp(`(^|[^A-Za-z0-9])(${CERT_ACRONYMS})(?![A-Za-z0-9])`, "g");
const CERT_WORD_RE = /\b(?:certified|certifications?|certificate(?=\s+(?:in|of)\b)|licensed)\b/gi;
const NAME_TOKEN_RE = /[A-Za-z][A-Za-z0-9]*(?:[.+#'’\-\/][A-Za-z0-9]+)*[+#]*/g;

/** A token that names a skill, tool or body: a dictionary term, a technical name or a proper noun. */
function isNameToken(word: string): boolean {
  const lower = word.toLowerCase();
  if (STOPWORDS.has(lower)) return false;
  if (CANONICAL.has(lower)) return true;
  const techLike = /[A-Z]/.test(word.slice(1)) || /[A-Za-z]\d|\d[A-Za-z]/.test(word) || /[A-Za-z]\.[A-Za-z]/.test(word) || /[+#]$/.test(word);
  if (techLike) return !(!/[a-z]/.test(word) && NOISE.has(lower));
  return /^[A-Z][a-z]+$/.test(word) && !isCommonWord(word);
}

/** Names right around a "certified"/"certification" word: "AWS Certified", "certified in Kubernetes". */
function certObjects(line: string, start: number, end: number): string[] {
  const tokens: Array<{ word: string; at: number; end: number }> = [];
  NAME_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NAME_TOKEN_RE.exec(line)) !== null) tokens.push({ word: m[0], at: m.index, end: m.index + m[0].length });
  NAME_TOKEN_RE.lastIndex = 0;
  const gapOk = (a: number, b: number) => !/[,.;:!?()|\n]/.test(line.slice(a, b));
  const out: string[] = [];
  const take = (word: string, next: string | undefined) => {
    if (/^scrum$/i.test(word) && next && /^masters?$/i.test(next)) return; // the Scrum Master rule covers it
    if (isNameToken(word)) out.push(word);
  };
  // Before: up to two tokens ("AWS Certified", "my PMP certification").
  let edge = start;
  const before = tokens.filter((t) => t.end <= start).reverse().slice(0, 2);
  for (const t of before) {
    if (!gapOk(t.end, edge) || STOPWORDS.has(t.word.toLowerCase())) break;
    take(t.word, undefined);
    edge = t.at;
  }
  // After: skip "in/on/as/a/the", then up to three tokens.
  edge = end;
  const after = tokens.filter((t) => t.at >= end);
  let taken = 0;
  for (let i = 0; i < after.length && taken < 3; i++) {
    const t = after[i];
    if (!gapOk(edge, t.at)) break;
    edge = t.end;
    const lower = t.word.toLowerCase();
    if (taken === 0 && /^(?:in|on|as|for|a|an|the|by)$/.test(lower)) continue;
    if (STOPWORDS.has(lower)) break;
    take(t.word, after[i + 1] && after[i + 1].word);
    taken++;
  }
  return out;
}

/**
 * Certification and licence claims the base resume does not support: known
 * acronyms (PMP, CPA, ACLS, CCNA, CISSP, CSM...), "Scrum Master", and
 * "certified" / "certification" / "licensed". A certification naming
 * something ("AWS Certified", "certified in Kubernetes") needs a base line
 * that names it next to a certification word. Labels: "certification PMP",
 * "certification aws", "certified", "licensed".
 */
function unsupportedCertifications(text: string, base: string): string[] {
  const out: string[] = [];
  const push = (label: string) => {
    if (out.indexOf(label) === -1) out.push(label);
  };
  const acronymTest = new RegExp(`(?:^|[^A-Za-z0-9])(?:${CERT_ACRONYMS})(?![A-Za-z0-9])`);
  const certLines = base.split("\n").filter((l) => /certif/i.test(l) || acronymTest.test(l));
  const baseHasLicence = /\blicen[sc]/i.test(base);
  const baseHas = (word: string) => new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegex(word)}(?![A-Za-z0-9])`, "i").test(base);

  CERT_ACRONYM_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CERT_ACRONYM_RE.exec(text)) !== null) {
    const acr = m[2];
    const spelled = acr === "CSM" ? /certified\s+scrum\s+master/i : acr === "PSM" ? /professional\s+scrum\s+master/i : null;
    if (!baseHas(acr) && !(spelled && spelled.test(base))) push(`certification ${acr}`);
  }
  CERT_ACRONYM_RE.lastIndex = 0;

  const scrum = /\bscrum\s+master\b/gi;
  while ((m = scrum.exec(text)) !== null) {
    if (refersToOthers(text, m.index)) continue;
    if (!/scrum\s+master|\bCSM\b|\bPSM\b/i.test(base)) push("certification Scrum Master");
    break;
  }

  for (const line of text.split("\n")) {
    CERT_WORD_RE.lastIndex = 0;
    while ((m = CERT_WORD_RE.exec(line)) !== null) {
      const word = m[0].toLowerCase();
      if (word === "licensed") {
        if (!baseHasLicence) push("licensed");
        continue;
      }
      const names = certObjects(line, m.index, m.index + m[0].length);
      if (!names.length) {
        if (!certLines.length) push(word === "certified" ? "certified" : "certification");
        continue;
      }
      for (const name of names) {
        if (certLines.some((l) => supportedByBase(l, name))) continue;
        const lower = name.toLowerCase();
        push(`certification ${new RegExp(`^(?:${CERT_ACRONYMS})$`).test(name) ? name : CANONICAL.get(lower) ?? lower}`);
      }
    }
    CERT_WORD_RE.lastIndex = 0;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Answers to "why this company" questions
// ---------------------------------------------------------------------------

const MOTIVATION_RES: RegExp[] = [
  /\bwhy\b[^?.!]*\b(?:want|wish|like|interested|excited|drawn|join|joining|apply|applying|choose|chose|pursue|pursuing)\b/i,
  /\bwhy\s+(?:this|our|the)\s+(?:company|role|position|team|job|opportunity)\b/i,
  /\bwhy\s+(?:us|here)\b/i,
  /^\s*[Ww]hy\s+[A-Z][\w&.'’-]*(?:\s+[A-Z][\w&.'’-]*){0,3}\s*\??\s*\*?\s*$/,
  /\bwhat\s+(?:interests|excites|attracts|draws|motivates|inspires|appeals\s+to)\s+you\b/i,
  /\bwhat\s+(?:do\s+you\s+)?(?:like|love|admire)\s+about\s+(?:us|our|this|the)\b/i,
  /\b(?:interest|interested|excited|excites)\s+(?:you\s+)?(?:in|about)\s+(?:working\s+(?:at|for|with)\s+|joining\s+)?(?:this|the|our|us)\b/i,
];

function isMotivationQuestion(question: string | undefined): boolean {
  const q = asText(question);
  return q.trim() !== "" && MOTIVATION_RES.some((re) => re.test(q));
}

// A clause in which the candidate claims something for themselves.
const SELF_CLAIM_RES: RegExp[] = [
  /\bmy\s+(?:\w+\s+)?(?:experience|background|skills?|expertise|work|career|knowledge|training|degree|certifications?|years|projects?|role|job)\b/i,
  /\bI(?:['’]ve|\s+have|\s+had)\s+(?:\w+\s+){0,3}(?:experience|expertise|background|skills?|knowledge)\b/i,
  /\bI(?:['’]ve|\s+have|\s+had)\s+(?:\w+\s+)?(?:used|built|developed|deployed|managed|led|worked|implemented|designed|administered|maintained|shipped|configured|run|owned|operated|created|written|delivered|supported|migrated|automated|launched|gained|spent|been|earned|completed|held|trained|taught|mentored)\b/i,
  /\bI\s+(?:\w+\s+)?(?:use|used|built|build|develop|developed|deploy|deployed|manage|managed|led|lead|work|worked|implement|implemented|design|designed|administer|administered|maintain|maintained|ship|shipped|configure|configured|run|ran|own|owned|operate|operated|create|created|write|wrote|deliver|delivered|supported|migrate|migrated|automate|automated|launched|bring|specialize|specialise|hold|held|earned|completed|trained|taught|mentored)\b/i,
  /\bI(?:['’]m|\s+am|\s+was)\s+(?:\w+\s+)?(?:a|an|certified|experienced|skilled|proficient|fluent|familiar|expert|trained|licensed|versed)\b/i,
  /\b(?:experience|expertise|background|proficiency|skills?|knowledge|fluency)\s+(?:with|in|on|using|across)\b/i,
  /\byears?\s+(?:of|in|with|building|working|using|running|leading)\b/i,
];

/** True when a clause that mentions `term` also claims something for the candidate. */
function claimedByCandidate(text: string, term: string): boolean {
  const clauses = text.split(/[.!?;:\n]+|,\s+(?=(?:and|but|while|so|because|which|where|as)\b)|\s+(?:and|but|because|while|whereas)\s+(?=(?:I|my|I['’]m|I['’]ve)\b)/);
  return clauses.some((c) => hasTerm(c, term) && SELF_CLAIM_RES.some((re) => re.test(c)));
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

const SMALL_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9 };
const MULTIPLIER_WORDS: Record<string, string> = {
  doubled: "2x", doubling: "2x", tripled: "3x", tripling: "3x", quadrupled: "4x", quadrupling: "4x",
  halved: "0.5x", halving: "0.5x",
};

interface Figure {
  values: string[]; // digit forms this figure may appear as in the base resume
  label: string;
  significant: boolean; // two+ digits, a percentage, or a scale word
  at?: number; // start of the phrase in the text
}

/** Number phrases written in words: "fifteen percent", "twenty million", "a dozen". */
function wordFigures(text: string): Figure[] {
  const out: Figure[] = [];
  const tokens: Array<{ w: string; raw: string; at: number }> = [];
  const re = /[A-Za-z]+|%/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) tokens.push({ w: m[0].toLowerCase(), raw: m[0], at: m.index });
  const isNumWord = (w: string) =>
    w in SMALL_NUMBERS || w in TENS || w === "hundred" || w in SCALES || w === "dozen";
  let i = 0;
  while (i < tokens.length) {
    // "a dozen", "a hundred", "a million"
    const startsWithA =
      tokens[i].w === "a" && i + 1 < tokens.length && (tokens[i + 1].w === "dozen" || tokens[i + 1].w === "hundred" || tokens[i + 1].w in SCALES);
    // "20 million" is a digit run; the digit check covers it.
    const afterDigits = /\d\s*$/.test(text.slice(Math.max(0, tokens[i].at - 3), tokens[i].at));
    if ((!isNumWord(tokens[i].w) && !startsWithA) || afterDigits) {
      i++;
      continue;
    }
    const start = i;
    if (startsWithA) i++;
    let total = 0;
    let current = 0;
    let scaled = false;
    let maxScale = 1;
    while (i < tokens.length) {
      const w = tokens[i].w;
      if (w in SMALL_NUMBERS) current += SMALL_NUMBERS[w];
      else if (w in TENS) current += TENS[w];
      else if (w === "hundred") {
        current = (current || 1) * 100;
        scaled = true;
      } else if (w === "dozen") {
        current = (current || 1) * 12;
        scaled = true;
      } else if (w in SCALES) {
        total += (current || 1) * SCALES[w];
        current = 0;
        scaled = true;
        maxScale = Math.max(maxScale, SCALES[w]);
      } else if (w === "and" && i + 1 < tokens.length && isNumWord(tokens[i + 1].w) && i > start) {
        // "one hundred and twenty"
      } else break;
      i++;
    }
    const value = total + current;
    let percent = false;
    if (i < tokens.length && (tokens[i].w === "percent" || tokens[i].w === "%")) {
      percent = true;
      i++;
    } else if (i + 1 < tokens.length && tokens[i].w === "per" && tokens[i + 1].w === "cent") {
      percent = true;
      i += 2;
    }
    const phrase = tokens
      .slice(start, i)
      .map((t) => t.raw)
      .join(" ")
      .toLowerCase();
    const values = [String(value)];
    // "twenty million" may be written "20 million" or "$20M" in the base.
    for (const s of [1e3, 1e6, 1e9]) {
      if (s <= maxScale && value % s === 0) values.push(String(value / s));
    }
    out.push({ values, label: `number ${phrase}`, significant: percent || scaled || value >= 10, at: tokens[start].at });
  }
  return out;
}

function multiplierFigures(text: string): Figure[] {
  const out: Figure[] = [];
  const wordRe = /\b(doubled|doubling|tripled|tripling|quadrupled|quadrupling|halved|halving)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = wordRe.exec(text)) !== null) {
    const x = MULTIPLIER_WORDS[m[1].toLowerCase()];
    out.push({ values: [x], label: `number ${m[1].toLowerCase()}`, significant: true });
  }
  const digitRe = /(^|[^A-Za-z0-9.])(\d+(?:\.\d+)?)\s?[x×](?![A-Za-z0-9])/g;
  while ((m = digitRe.exec(text)) !== null) {
    out.push({ values: [`${m[2]}x`], label: `number ${m[2]}x`, significant: true });
  }
  return out;
}

function digitRuns(text: string): Array<{ digits: string; percent: boolean; multiplier: boolean; at: number }> {
  const out: Array<{ digits: string; percent: boolean; multiplier: boolean; at: number }> = [];
  // A run with thousands separators ("1,200") counts as one run ("1200").
  const re = /\d{1,3}(?:,\d{3})+(?!\d)|\d+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 10);
    out.push({
      at: m.index,
      digits: m[0].replace(/,/g, ""),
      percent: /^\s?(%|percent\b|per cent\b)/i.test(rest),
      multiplier: /^\s?[x×](?![A-Za-z0-9])/.test(rest),
    });
  }
  return out;
}

// Number words up to 99, longest alternatives first so "sixteen" is not read
// as "six".
const NUM_WORD_SRC =
  "(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\\s-](?:one|two|three|four|five|six|seven|eight|nine)(?![A-Za-z]))?|" +
  "thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|eleven|twelve|zero|one|two|three|four|five|six|seven|eight|nine|ten)";
const NUM_SRC = `(?:\\d{1,3}(?:,\\d{3})+(?!\\d)|\\d+(?:\\.\\d+)?|${NUM_WORD_SRC})`;

/** "8" -> "8", "1,200" -> "1200", "eight" -> "8", "twenty-five" -> "25". */
function numberValue(raw: string): string {
  const s = raw.toLowerCase().replace(/,/g, "").trim();
  if (/^\d/.test(s)) return String(Number(s));
  let v = 0;
  for (const w of s.split(/[\s-]+/)) v += SMALL_NUMBERS[w] ?? TENS[w] ?? 0;
  return String(v);
}

// A percentage or an amount ("twenty million") is not a head count.
const NUM_NOT_PERCENT = "(?!\\s*(?:%|percent\\b|per\\s+cent\\b|hundred\\b|thousand\\b|million\\b|billion\\b|dozen\\b))";

// Numbers that quantify experience or scope. Single digits and number words
// count here, unlike elsewhere. Group 1 is the consumed left boundary, then an
// optional lead-in (group 2), then the number.
const SCOPE_PATTERNS: Array<{ re: RegExp; years: boolean; lead: boolean }> = [
  // "8 years", "5+ years", "eight yrs", "10-year"
  {
    re: new RegExp(`(^|[^A-Za-z0-9.,])()(${NUM_SRC})(\\s*\\+)?(?:\\s+|-)(?:years?|yrs?)(?![A-Za-z])`, "gi"),
    years: true,
    lead: false,
  },
  // "team of 6", "teams of about twelve"
  {
    re: new RegExp(
      `(^|[^A-Za-z])(teams?\\s+of\\s+(?:about\\s+|around\\s+|over\\s+|nearly\\s+|roughly\\s+|approximately\\s+|up\\s+to\\s+|more\\s+than\\s+)?)(${NUM_SRC})(\\s*\\+)?(?![A-Za-z0-9])${NUM_NOT_PERCENT}`,
      "gi",
    ),
    years: false,
    lead: true,
  },
  // "6 engineers", "five direct reports", "3 junior engineers"
  {
    re: new RegExp(
      `(^|[^A-Za-z0-9.,])()(${NUM_SRC})(\\s*\\+)?${NUM_NOT_PERCENT}(?:\\s+(?!(?:and|or|of|the|to|in|for|with|from|on|at|by|a|an|per|than|as|into)\\b)[A-Za-z][A-Za-z-]*){0,2}?\\s+` +
        "(?:engineers|developers|people|reports|employees|staff|members|designers|analysts|interns|contractors|nurses|hires|scientists|consultants|specialists|managers|reps|representatives|agents)(?![A-Za-z])",
      "gi",
    ),
    years: false,
    lead: false,
  },
  // "managed 6", "led eight", "mentored 3"
  {
    re: new RegExp(
      `(^|[^A-Za-z])((?:managed|manage|manages|managing|led|lead|leads|leading|supervised|supervise|supervises|supervising|oversaw|oversee|oversees|overseeing|mentored|mentor|mentors|mentoring|coached|coaching|hired|hiring)\\s+(?:over\\s+|about\\s+|around\\s+|nearly\\s+|up\\s+to\\s+|more\\s+than\\s+)?)(${NUM_SRC})(\\s*\\+)?(?![A-Za-z0-9])${NUM_NOT_PERCENT}(?!\\s+of\\b)`,
      "gi",
    ),
    years: false,
    lead: true,
  },
];

interface ScopeHit {
  label: string;
  value: string;
  years: boolean;
  start: number; // of the number
  end: number;
}

function scopeNumbers(text: string): ScopeHit[] {
  const hits: ScopeHit[] = [];
  for (const p of SCOPE_PATTERNS) {
    p.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = p.re.exec(text)) !== null) {
      const start = m.index + m[1].length + m[2].length;
      const end = start + m[3].length;
      if (hits.some((h) => start < h.end && end > h.start)) continue; // "team of 5 engineers"
      hits.push({
        label: m[0].slice(m[1].length).replace(/\s+/g, " ").trim().toLowerCase(),
        value: numberValue(m[3]),
        years: p.years,
        start,
        end,
      });
    }
    p.re.lastIndex = 0;
  }
  return hits.sort((a, b) => a.start - b.start);
}

/**
 * Numbers in the tailored text that the base resume does not contain:
 * - numbers of any size, digits or words, that quantify experience or scope:
 *   "8 years", "5+ years", "eight yrs", "team of 6", "6 engineers", "five
 *   direct reports", "managed 6", "led eight". Years of experience need the
 *   same number of years in the base; the others need the number anywhere in
 *   the base, as digits or a word;
 * - every digit run of two or more digits, and any digit run followed by "%";
 * - numbers in words ("fifteen percent", "twenty million", "a dozen"); a lone
 *   small number word ("three teams") is ignored like a single digit;
 * - multipliers ("doubled", "tripled", "halved", "3x"), which need the same
 *   multiplier in the base.
 * Thousands separators are ignored. Returns labels such as "number 8 years",
 * "number team of 6", "number 35%", "number 2019", "number fifteen percent" or
 * "number doubled", de-duplicated, in order of appearance within each kind.
 */
export function findUnsupportedNumbers(tailoredMd: string, baseResume: string): string[] {
  const base = asText(baseResume);
  const tailored = asText(tailoredMd);
  const baseValues = new Set<string>();
  for (const r of digitRuns(base)) if (!r.multiplier) baseValues.add(r.digits);
  for (const f of wordFigures(base)) for (const v of f.values) baseValues.add(v);
  const baseMultipliers = new Set<string>();
  for (const f of multiplierFigures(base)) for (const v of f.values) baseMultipliers.add(v);
  const baseYears = new Set<string>();
  for (const h of scopeNumbers(base)) if (h.years) baseYears.add(h.value);

  const out: string[] = [];
  const push = (label: string) => {
    if (out.indexOf(label) === -1) out.push(label);
  };
  const scope = scopeNumbers(tailored);
  for (const h of scope) {
    if (h.years ? baseYears.has(h.value) : baseValues.has(h.value)) continue;
    push(`number ${h.label}`);
  }
  // A number inside an experience or scope phrase was judged above.
  const inScope = (at: number | undefined) => at !== undefined && scope.some((h) => at >= h.start && at < h.end);
  for (const r of digitRuns(tailored)) {
    if (r.multiplier) continue; // handled as a multiplier below
    if (inScope(r.at)) continue;
    if (r.digits.length < 2 && !r.percent) continue;
    if (baseValues.has(r.digits)) continue;
    push(`number ${r.digits}${r.percent ? "%" : ""}`);
  }
  for (const f of wordFigures(tailored)) {
    if (!f.significant || inScope(f.at)) continue;
    if (f.values.some((v) => baseValues.has(v))) continue;
    push(f.label);
  }
  for (const f of multiplierFigures(tailored)) {
    if (f.values.some((v) => baseMultipliers.has(v))) continue;
    push(f.label);
  }
  const vagueRe = /\b(dozens|hundreds|thousands|millions|billions)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = vagueRe.exec(tailored)) !== null) {
    const word = m[1].toLowerCase();
    const v = VAGUE_QUANTITIES[word];
    if (new RegExp(`\\b${v.stem}s?\\b`, "i").test(base) || (v.suffix !== null && v.suffix.test(base))) continue;
    push(`number ${word}`);
  }
  return out;
}

// Plural quantity words read as a count ("dozens of services" for 12). Each is
// supported only when the base resume uses the same word ("3 million" backs
// "millions") or a figure with the matching suffix ("3M" backs "millions").
const VAGUE_QUANTITIES: Record<string, { stem: string; suffix: RegExp | null }> = {
  dozens: { stem: "dozen", suffix: null },
  hundreds: { stem: "hundred", suffix: null },
  thousands: { stem: "thousand", suffix: /\d\s?[kK](?![A-Za-z0-9])/ },
  millions: { stem: "million", suffix: /\d\s?(?:M|MM|mm)(?![A-Za-z0-9])/ },
  billions: { stem: "billion", suffix: /\d\s?[bB](?![A-Za-z0-9])/ },
};

// A figure written in digits, with an optional percent, scale or multiplier
// suffix: "35%", "3 million", "$1.5M", "1,200", "3x". The left boundary is
// consumed (no lookbehind on the es2017 target), so "p95", "EC2" and "S3" are
// not figures.
const FIGURE_RE =
  /(^|[^A-Za-z0-9.,])(\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:\.\d+)?)(\s?%|\s?(?:percent|per cent)\b|\s?(?:thousand|million|billion)\b|[kKmMbB](?![A-Za-z0-9])|\s?[x×](?![A-Za-z0-9]))?/gi;

function figureKey(num: string, suffix: string): string {
  const n = Number(num.replace(/,/g, ""));
  const s = suffix.trim().toLowerCase();
  if (s === "x" || s === "×") return `${n}x`;
  const scale = s === "k" || s === "thousand" ? 1e3 : s === "m" || s === "million" ? 1e6 : s === "b" || s === "billion" ? 1e9 : 1;
  return String(Math.round(n * scale * 1000) / 1000);
}

function figureKeys(text: string): Set<string> {
  const keys = new Set<string>();
  FIGURE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = FIGURE_RE.exec(text)) !== null) keys.add(figureKey(m[2], m[3] ?? ""));
  FIGURE_RE.lastIndex = 0;
  for (const f of wordFigures(text)) for (const v of f.values) keys.add(v);
  for (const f of multiplierFigures(text)) for (const v of f.values) keys.add(v);
  return keys;
}

/**
 * Figures in the base resume's bullets and paragraphs that the tailored resume
 * no longer contains: "3 million", "900", "35%", "halving". A figure counts as
 * kept when the same value appears anywhere in the tailored text, however it is
 * written ("35 percent", "3M"). Headings and the contact line are skipped; the
 * structure check keeps those. Small numbers in words ("three engineers") are
 * not counted. Returns figure labels as written in the base, de-duplicated.
 */
export function findDroppedNumbers(tailoredMd: string, baseResume: string): string[] {
  const kept = figureKeys(asText(tailoredMd));
  const out: string[] = [];
  const push = (label: string) => {
    if (out.indexOf(label) === -1) out.push(label);
  };
  for (const line of asText(baseResume).replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    if (line.search(EMAIL_RE) !== -1 || PHONE_RE.test(line)) continue;
    FIGURE_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = FIGURE_RE.exec(line)) !== null) {
      if (!kept.has(figureKey(m[2], m[3] ?? ""))) push(`${m[2]}${m[3] ?? ""}`.trim());
    }
    FIGURE_RE.lastIndex = 0;
    for (const f of wordFigures(line)) {
      if (f.significant && !f.values.some((v) => kept.has(v))) push(f.label.replace(/^number /, ""));
    }
    for (const f of multiplierFigures(line)) {
      if (!f.values.some((v) => kept.has(v))) push(f.label.replace(/^number /, ""));
    }
  }
  return out;
}

/** True for a word at the start of a line, bullet or sentence, where a capital proves nothing. */
function atSentenceStart(text: string, pos: number): boolean {
  const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
  const prefix = text.slice(lineStart, pos);
  return /^\s*(?:[-*•]\s*)?(?:#+\s*)?(?:\*\*)?$/.test(prefix) || /[.!?:]\s+(?:\*\*)?$/.test(prefix);
}

const TOKEN_RE = /[A-Za-z0-9.+#]+/g;

/**
 * Give job keywords in `text` the capitals the base resume uses, so a draft
 * that writes "typescript", "github actions" or "ci/cd" gets "TypeScript",
 * "GitHub Actions" and "CI/CD" back. Only all-lowercase words inside a match
 * of one of `terms` change. A word is recapitalised only when the base writes
 * it with capitals somewhere other than the start of a line or sentence, and
 * never writes it in lowercase. Case-sensitive names ("Go") are left alone.
 */
export function restoreKeywordCase(text: string, baseResume: string, terms: string[]): string {
  let out = asText(text);
  const base = asText(baseResume);
  for (const raw of Array.isArray(terms) ? terms : []) {
    const term = asText(raw).trim();
    if (!term) continue;
    const re = buildMatcher(term).insensitive;
    if (!re) continue;
    const casing = new Map<string, string>();
    const lowercase = new Set<string>();
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(base)) !== null) {
      TOKEN_RE.lastIndex = 0;
      let w: RegExpExecArray | null;
      while ((w = TOKEN_RE.exec(m[0])) !== null) {
        const word = w[0].replace(/\.+$/, "");
        const lower = word.toLowerCase();
        if (!word) continue;
        if (word === lower) {
          lowercase.add(lower);
          continue;
        }
        const titleOnly = word.charAt(0) + lower.slice(1) === word;
        if (titleOnly && atSentenceStart(base, m.index + w.index)) continue;
        if (!casing.has(lower)) casing.set(lower, word);
        // "APIs" also gives "API".
        if (/[A-Za-z]s$/.test(word) && word.length > 2 && !casing.has(lower.slice(0, -1))) {
          casing.set(lower.slice(0, -1), word.slice(0, -1));
        }
      }
      if (m[0].length === 0) re.lastIndex++;
    }
    re.lastIndex = 0;
    for (const lower of lowercase) casing.delete(lower);
    if (!casing.size) continue;
    out = out.replace(re, (match) =>
      match.replace(TOKEN_RE, (w) => {
        const core = w.replace(/\.+$/, "");
        if (core !== core.toLowerCase()) return w;
        const c = casing.get(core);
        return c ? c + w.slice(core.length) : w;
      }),
    );
    re.lastIndex = 0;
  }
  return out;
}

/**
 * Put figures back in the base resume's spelling, for drafts that write "four"
 * for "4", "twelve" for "12" or "35 %" for "35%". A number word becomes digits
 * only when the base writes that number in digits before the same word
 * ("twelve services" -> "12 services" when the base says "12 services"), so
 * "one of the" and "a team of one" stay as they are. "35 %" and "35 percent"
 * become "35%" when the base writes "35%".
 */
export function restoreFigureSpelling(text: string, baseResume: string): string {
  const base = asText(baseResume);
  let out = asText(text);
  if (!out || !base) return out;

  // Base digits (0-99) -> the next two words after them.
  const follow = new Map<string, Set<string>>();
  const baseNumRe = /(^|[^A-Za-z0-9.,$£€\-])(\d{1,2})(?![\d%]|[.,]\d|[A-Za-z])((?:\s+[A-Za-z][A-Za-z'’\-]*){1,2})/g;
  let m: RegExpExecArray | null;
  while ((m = baseNumRe.exec(base)) !== null) {
    const key = String(Number(m[2]));
    const set = follow.get(key) ?? new Set<string>();
    for (const w of m[3].trim().toLowerCase().split(/\s+/)) set.add(singular(w));
    follow.set(key, set);
  }
  const basePercent = new Set<string>();
  const basePercentSpelled = new Set<string>();
  const pctRe = /(^|[^A-Za-z0-9.,])(\d+(?:\.\d+)?)(\s*%|\s*(?:percent|per\s+cent)\b)/gi;
  while ((m = pctRe.exec(base)) !== null) (m[3] === "%" ? basePercent : basePercentSpelled).add(m[2]);

  const wordRe = new RegExp(`(^|[^A-Za-z0-9\\-])(${NUM_WORD_SRC})(?![A-Za-z\\-])(\\s+)([A-Za-z][A-Za-z'’\\-]*)`, "gi");
  out = out.replace(wordRe, (all: string, pre: string, word: string, space: string, next: string) => {
    const lower = next.toLowerCase();
    // Percentages are handled below.
    if (STOPWORDS.has(lower) || lower === "percent") return all;
    const value = numberValue(word);
    const set = follow.get(value);
    return set && set.has(singular(lower)) ? `${pre}${value}${space}${next}` : all;
  });
  const wordPctRe = new RegExp(`(^|[^A-Za-z0-9\\-])(${NUM_WORD_SRC})(?:\\s*%|\\s+percent\\b|\\s+per\\s+cent\\b)`, "gi");
  out = out.replace(wordPctRe, (all: string, pre: string, word: string) => {
    const value = numberValue(word);
    return basePercent.has(value) && !basePercentSpelled.has(value) ? `${pre}${value}%` : all;
  });
  out = out.replace(pctRe, (all: string, pre: string, num: string, suffix: string) =>
    suffix !== "%" && basePercent.has(num) && !basePercentSpelled.has(num) ? `${pre}${num}%` : all,
  );
  return out;
}

// ---------------------------------------------------------------------------
// Facts moved between roles
// ---------------------------------------------------------------------------

interface RoleSection {
  heading: string;
  key: string;
  body: string;
}

/** The ### sections (roles, degrees) of a markdown resume with their lines. */
function roleSections(md: string): RoleSection[] {
  const out: RoleSection[] = [];
  let cur: { heading: string; key: string; lines: string[] } | null = null;
  const flush = () => {
    if (cur) out.push({ heading: cur.heading, key: cur.key, body: cur.lines.join("\n") });
    cur = null;
  };
  for (const line of md.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*-{2,}\s*[A-Za-z ]+\s*-{2,}\s*$/.test(line)) {
      flush(); // ---COVER NOTE---: the rest is not a resume section
      continue;
    }
    const h = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (h && h[1].length <= 3) {
      flush();
      if (h[1].length === 3) {
        const heading = h[2].replace(/\*\*|__|[*_`]/g, "").trim();
        const key = heading.replace(/[‐‑‒–—―]/g, "-").replace(/\s+/g, " ").toLowerCase();
        cur = { heading, key, lines: [] };
      }
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  flush();
  return out;
}

/** Dictionary skills and names (tools, products, proper nouns) a section mentions. */
function sectionTerms(body: string): string[] {
  const out = DICTIONARY_TERMS.filter((t) => hasTerm(body, t));
  for (const raw of body.split("\n")) {
    const line = raw.replace(BULLET_RE, "").replace(/\*\*|__|`/g, "");
    NAME_TOKEN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = NAME_TOKEN_RE.exec(line)) !== null) {
      const word = m[0].replace(/['’]s$/, "");
      const lower = word.toLowerCase();
      if (word.length < 2 || MONTHS.has(lower) || DEGREES.has(lower.replace(/\./g, ""))) continue;
      if (!isNameToken(word)) continue;
      const term = CANONICAL.get(lower) ?? lower;
      if (out.indexOf(term) === -1) out.push(term);
    }
    NAME_TOKEN_RE.lastIndex = 0;
  }
  return out;
}

/**
 * Skills and names that the tailored resume puts under a role (### section)
 * when the base resume states them only under a different role: "Epic" is in
 * job A's bullets, the draft adds an Epic bullet to job B. Sections are paired
 * by their heading lines; terms the base has only in the summary or skills are
 * left alone. Labels: `moved "epic" to "Software Engineer, Acme (2018 - 2021)"`.
 */
export function findMovedClaims(tailoredMd: string, baseResume: string): string[] {
  const baseSections = roleSections(asText(baseResume));
  if (baseSections.length < 2) return [];
  const out: string[] = [];
  for (const sec of roleSections(asText(tailoredMd))) {
    const own = baseSections.filter((b) => b.key === sec.key);
    if (!own.length) continue; // a changed heading is the structure check's job
    const ownBody = own.map((b) => `${b.heading}\n${b.body}`).join("\n");
    const others = baseSections.filter((b) => b.key !== sec.key);
    for (const term of sectionTerms(sec.body)) {
      if (supportedByBase(ownBody, term)) continue;
      if (!others.some((b) => supportedByBase(b.body, term))) continue;
      const label = `moved "${term}" to "${sec.heading}"`;
      if (out.indexOf(label) === -1) out.push(label);
    }
  }
  return out;
}
