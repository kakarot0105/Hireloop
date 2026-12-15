// Resume tailoring with an ATS and truthfulness gate. The AI chat function and
// the ATS functions are injected, so this file has no runtime imports and Node
// can load it directly in tests.
//
// Ground rules: each AI step runs once and its result is stored on the row (via
// onProgress); a stored draft is re-scored for free instead of calling AI again;
// a job keyword may be added only if the base resume supports it.

export type TailorTask = "tailor" | "rewrite";

export interface ChatRequest {
  task: TailorTask;
  system: string;
  user: string;
  maxTokens: number;
}

export interface ChatResult {
  text: string;
  tokens: number;
}

export interface TailorProgress {
  resume_md: string;
  cover_note: string;
  ats_score: number;
  tries: number;
  tokens_used: number;
}

export interface TailorDeps {
  /** May throw (e.g. a quota error); the error propagates unchanged. */
  chat: (req: ChatRequest) => Promise<ChatResult>;
  ats: Pick<
    typeof import("./ats"),
    | "extractKeywords"
    | "scoreResume"
    | "splitSupported"
    | "findUnsupportedClaims"
    | "findUnsupportedNumbers"
    | "findDroppedNumbers"
    | "restoreKeywordCase"
    | "restoreFigureSpelling"
    | "findMovedClaims"
    | "requirementsExcerpt"
  >;
  /** Called after every AI call so the caller can save the row. */
  onProgress?: (p: TailorProgress) => Promise<void>;
}

export interface TailorRow {
  resume_md: string | null;
  cover_note: string | null;
  ats_score: number | null;
  tries: number;
  tokens_used: number;
}

export interface TailorInput {
  baseResume: string;
  jobText: string;
  jobTitle: string;
  company: string;
  minAts: number;
  row: TailorRow;
}

export interface TailorResult {
  status: "tailored" | "skipped";
  reason: string | null;
  resume_md: string | null;
  cover_note: string | null;
  ats_score: number | null;
  tries: number;
  tokens_used: number;
  aiCalls: number;
  unsupported: string[];
  /** Structure problems of the last draft (changed headings, template text, third-person cover note, facts moved between roles). */
  structure: string[];
}

export const MAX_REWRITES = 2;
export const COVER_NOTE_MARKER = "---COVER NOTE---";
export const RESUME_CAP = 6000;
export const REQUIREMENTS_CAP = 2500;
export const COVER_NOTE_WORDS = 90;
const MAX_TOKENS = 1800;
const MIN_RESUME_CHARS = 100;

// Section labels in the user message; tests rely on BASE RESUME being last in
// the tailor prompt.
export const LABEL_REQUIREMENTS = "JOB REQUIREMENTS:";
export const LABEL_SUPPORTED = "SUPPORTED KEYWORDS:";
export const LABEL_BASE = "BASE RESUME:";
export const LABEL_DRAFT = "CURRENT DRAFT:";

const FORMAT_RULES = [
  "Write the resume in markdown, because the PDF renderer understands nothing else. Allowed: one level-1 heading (#) for the name, level-2 headings (##) for sections, level-3 headings (###) for roles and degrees, \"- \" bullets and plain paragraphs.",
  "Do not bold, italicise or otherwise mark individual words or keywords.",
  "Spell every skill, tool and product name exactly as the base resume spells it, including its capital letters.",
  "No tables, images, links in markdown syntax, code blocks or HTML.",
  "Copy every heading line of the base resume exactly as written: the name line, every section heading, and every role, employer, date and degree line. Keep the contact line exactly as written. Do not add, merge, rename or drop headings.",
  "Only reword and reorder the bullets and the summary paragraph.",
  "Never write placeholder or template text such as bracketed fill-ins.",
  `Output the resume markdown, then a line containing exactly ${COVER_NOTE_MARKER}, then a cover note of at most ${COVER_NOTE_WORDS} words.`,
  "Write the cover note in the first person, as the candidate (\"I built...\", \"I would like...\"). Never refer to the candidate by name or as he, she or they.",
  "Output nothing else.",
].join("\n");

const TRUTH_RULES = [
  "Truthfulness rules, which override everything else:",
  "- Reword and reorder the candidate's real experience only.",
  "- Never add an employer, job title, date, degree, certification, number or skill that is not in the base resume.",
  "- Do not add any number, percentage, date or metric that is not in the base resume.",
  "- Keep every number, percentage and metric of the base resume, written exactly as there. Never round a figure or replace it with a vaguer word such as \"dozens\", \"millions\", \"significantly\" or \"dramatically\".",
  "- A job keyword may be added only if it is in the supported keywords list; never add any other job keyword or skill.",
].join("\n");

function asText(x: unknown): string {
  return typeof x === "string" ? x : x == null ? "" : String(x);
}

/** Cut text to at most maxChars, at a line boundary when possible. */
function capAtLine(text: string, maxChars: number): string {
  const t = asText(text).trim();
  if (t.length <= maxChars) return t;
  const slice = t.slice(0, maxChars);
  const nl = slice.lastIndexOf("\n");
  return (nl > maxChars * 0.5 ? slice.slice(0, nl) : slice).trimEnd();
}

function capWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return text.trim();
  return words.slice(0, maxWords).join(" ").replace(/[,;:]$/, "") + "...";
}

/**
 * Split a model reply into resume markdown and cover note. Tolerates code
 * fences, a missing marker (cover note becomes empty) and chatter before the
 * first "# " heading.
 */
export function splitTailorOutput(text: string): { resumeMd: string; coverNote: string } {
  const lines = asText(text)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => !/^\s*```[\w-]*\s*$/.test(l));
  const markerAt = lines.findIndex((l) => /^\s*-{2,}\s*cover\s+note\s*-{2,}\s*$/i.test(l));
  const resumeLines = markerAt === -1 ? lines : lines.slice(0, markerAt);
  const coverLines = markerAt === -1 ? [] : lines.slice(markerAt + 1);
  const firstHeading = resumeLines.findIndex((l) => /^#\s+\S/.test(l));
  const resumeMd = (firstHeading > 0 ? resumeLines.slice(firstHeading) : resumeLines).join("\n").trim();
  const coverNote = coverLines.join("\n").trim();
  return { resumeMd, coverNote };
}

export interface TailorPromptArgs {
  baseResume: string;
  requirements: string;
  supported: string[];
  jobTitle: string;
  company: string;
}

export function buildTailorPrompt(args: TailorPromptArgs): { system: string; user: string } {
  const system = [
    "You tailor a candidate's resume to one job so it passes applicant tracking systems.",
    TRUTH_RULES,
    FORMAT_RULES,
  ].join("\n\n");
  const user = [
    `JOB: ${asText(args.jobTitle).trim() || "Untitled role"} at ${asText(args.company).trim() || "the company"}`,
    `${LABEL_REQUIREMENTS}\n${capAtLine(args.requirements, REQUIREMENTS_CAP)}`,
    `${LABEL_SUPPORTED} ${args.supported.length ? args.supported.join(", ") : "(none)"}`,
    `${LABEL_BASE}\n${capAtLine(args.baseResume, RESUME_CAP)}`,
  ].join("\n\n");
  return { system, user };
}

export interface RewritePromptArgs {
  baseResume: string;
  draftResume: string;
  draftCoverNote: string;
  add: string[];
  remove: string[];
  /** Structure problems from findStructureProblems / findThirdPersonCoverNote. */
  structure?: string[];
  /** Base resume lines whose figures the draft dropped; they go back in. */
  keep?: string[];
  score: number;
  minAts: number;
  jobTitle: string;
  company: string;
}

export function buildRewritePrompt(args: RewritePromptArgs): { system: string; user: string } {
  const system = [
    "You fix a tailored resume draft. Make only the changes listed, keep everything else.",
    TRUTH_RULES,
    FORMAT_RULES,
  ].join("\n\n");
  const fixes: string[] = [];
  if (args.remove.length) {
    fixes.push(
      `REMOVE these claims everywhere (resume and cover note); the base resume does not support them: ${args.remove.join(", ")}`,
    );
  }
  const structure = args.structure ?? [];
  const restore = structure
    .map((p) => p.match(/^(missing heading|missing section|name changed:|contact line changed:) "(.*)"$/))
    .filter((m): m is RegExpMatchArray => m !== null);
  if (restore.length) {
    const lines = restore.map((m) => {
      const prefix = m[1] === "missing heading" ? "### " : m[1] === "missing section" ? "## " : m[1] === "name changed:" ? "# " : "";
      return `${prefix}${m[2]}`;
    });
    fixes.push(`RESTORE these lines from the base resume, word for word, in their original place:\n${lines.join("\n")}`);
  }
  const placeholders = structure.filter((p) => /^(placeholder text|repeated heading)/.test(p));
  if (placeholders.length) {
    fixes.push(`REPLACE template text with the real lines from the base resume: ${placeholders.join("; ")}`);
  }
  const moved = structure
    .map((p) => p.match(/^moved "(.*)" to "(.*)"$/))
    .filter((m): m is RegExpMatchArray => m !== null);
  if (moved.length) {
    fixes.push(
      `MOVE BACK these facts: the base resume states each one under a different role, so remove it from the role named here:\n${moved.map((m) => `- ${m[1]} (under "${m[2]}")`).join("\n")}`,
    );
  }
  if (structure.some((p) => p.startsWith("cover note is in the third person"))) {
    fixes.push(`REWRITE the cover note in the first person ("I"), at most ${COVER_NOTE_WORDS} words, without the candidate's name.`);
  }
  if (args.keep && args.keep.length) {
    fixes.push(
      `KEEP every figure of the base resume, written exactly as there. Put the numbers of these base resume lines back in their bullets:\n${args.keep.map((l) => `- ${l}`).join("\n")}`,
    );
  }
  if (args.add.length) {
    fixes.push(`ADD these keywords where the base resume's real experience supports them: ${args.add.join(", ")}`);
  }
  if (args.score < args.minAts) {
    fixes.push(`The ATS score is ${args.score}; it must reach ${args.minAts}.`);
  }
  const draft = `${capAtLine(args.draftResume, RESUME_CAP)}\n${COVER_NOTE_MARKER}\n${asText(args.draftCoverNote).trim()}`;
  const user = [
    `JOB: ${asText(args.jobTitle).trim() || "Untitled role"} at ${asText(args.company).trim() || "the company"}`,
    fixes.join("\n") || "Tidy the draft without adding anything.",
    `${LABEL_BASE}\n${capAtLine(args.baseResume, RESUME_CAP)}`,
    `${LABEL_DRAFT}\n${draft}`,
  ].join("\n\n");
  return { system, user };
}

/**
 * Remove bold inside a line ("built in **typescript**"), which AI drafts add
 * to keywords. A line that is bold as a whole stays, and so does any bold text
 * the base resume itself bolds.
 */
export function stripInlineEmphasis(md: string, baseResume: string): string {
  const boldRe = /\*\*([^*\n]+)\*\*/g;
  const baseBold = new Set<string>();
  const base = asText(baseResume);
  let m: RegExpExecArray | null;
  while ((m = boldRe.exec(base)) !== null) baseBold.add(m[1].trim().toLowerCase());
  boldRe.lastIndex = 0;
  return asText(md)
    .split("\n")
    .map((line) =>
      /^\s*(?:[-*]\s+)?\*\*[^*\n]+\*\*\s*$/.test(line)
        ? line
        : line.replace(boldRe, (all, inner: string) => (baseBold.has(inner.trim().toLowerCase()) ? all : inner)),
    )
    .join("\n");
}

/** Base resume lines (without bullet marks) that hold any of the dropped figures. */
function linesWithFigures(base: string, figures: string[]): string[] {
  const out: string[] = [];
  for (const line of base.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const hit = figures.some((f) => {
      const escaped = f.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
      return new RegExp(`(^|[^0-9A-Za-z.,])${escaped}(?![0-9])`, "i").test(line);
    });
    if (hit) out.push(line.replace(/^\s*[-*•]\s+/, "").trim());
  }
  return out;
}

// ---------------------------------------------------------------------------
// Structure gate: the draft may only reword bullets and the summary.
// ---------------------------------------------------------------------------

/** Compare form of a line: no heading marks, bullets or emphasis, one space, same dashes, any case. */
function normLine(line: string): string {
  return asText(line)
    .replace(/^\s*#{1,6}\s*/, "")
    .replace(/^\s*[-*•]\s+/, "")
    .replace(/\*\*|__|[*_`]/g, "")
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function headingLines(md: string, level: number): string[] {
  const re = new RegExp(`^\\s*#{${level}}\\s+(\\S.*)$`);
  const out: string[] = [];
  for (const line of asText(md).replace(/\r\n?/g, "\n").split("\n")) {
    const m = line.match(re);
    if (m) out.push(m[1].trim());
  }
  return out;
}

const CONTACT_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}|\+?\d[\d\s().\-]{7,}\d/;

function contactLine(md: string): string | null {
  for (const line of asText(md).replace(/\r\n?/g, "\n").split("\n").slice(0, 12)) {
    if (/^\s*#/.test(line) || !line.trim()) continue;
    if (CONTACT_RE.test(line)) return line.trim();
  }
  return null;
}

const PLACEHOLDER_RES: Array<{ re: RegExp; label: string }> = [
  { re: /role or sub-?heading/i, label: "Role or sub-heading" },
  { re: /^\s*#{1,6}\s*(section|name|role|heading|sub-?heading|title)\s*$/im, label: "template heading" },
  { re: /lorem ipsum/i, label: "Lorem ipsum" },
  { re: /\bTBD\b|\bTBC\b/, label: "TBD" },
  { re: /(^|[^A-Za-z])X{2,}(?![A-Za-z])/, label: "XX" },
  { re: /\[[^\]\n]{1,60}\](?!\()/, label: "[bracket placeholder]" },
  { re: /<[^>\n]{1,60}>/, label: "<angle-bracket placeholder>" },
];

/**
 * Structure problems in a tailored resume compared with the base resume:
 * missing role/degree headings (### lines), missing sections (## lines), a
 * changed name or contact line, placeholder text, and repeated headings.
 * Bullets and the summary may be reworded freely. Returns plain labels such as
 * `missing heading "Senior Software Engineer, Ledgerly (2021 - present)"`.
 */
export function findStructureProblems(tailoredMd: string, baseResume: string): string[] {
  const tailored = asText(tailoredMd);
  const base = asText(baseResume);
  const out: string[] = [];
  const push = (p: string) => {
    if (out.indexOf(p) === -1) out.push(p);
  };
  const tailoredLines = new Set(tailored.split("\n").map(normLine).filter(Boolean));

  const baseName = headingLines(base, 1)[0];
  if (baseName && normLine(headingLines(tailored, 1)[0] ?? "") !== normLine(baseName)) {
    push(`name changed: "${baseName}"`);
  }
  const contact = contactLine(base);
  if (contact && !tailoredLines.has(normLine(contact))) push(`contact line changed: "${contact}"`);

  for (const section of headingLines(base, 2)) {
    if (!headingLines(tailored, 2).some((h) => normLine(h) === normLine(section))) push(`missing section "${section}"`);
  }

  const baseRoles = headingLines(base, 3);
  const count = (list: string[], h: string) => list.filter((x) => normLine(x) === normLine(h)).length;
  for (const role of baseRoles) {
    if (!tailoredLines.has(normLine(role))) push(`missing heading "${role}"`);
  }
  const tailoredRoles = headingLines(tailored, 3);
  for (const role of tailoredRoles) {
    if (count(tailoredRoles, role) > Math.max(1, count(baseRoles, role))) push(`repeated heading "${role}"`);
  }

  for (const p of PLACEHOLDER_RES) {
    const m = tailored.match(p.re);
    // Text the base resume itself contains is not a placeholder.
    if (m && !p.re.test(base)) push(`placeholder text "${m[0].trim()}"`);
  }
  return out;
}

/**
 * A cover note that talks about the candidate in the third person ("Priya
 * Raman is...", "Her experience..."). Kept narrow: "they" is not checked, so a
 * note about the company ("they have a great team") is never flagged.
 */
export function findThirdPersonCoverNote(coverNote: string, baseResume: string): string[] {
  const note = asText(coverNote);
  if (!note.trim()) return [];
  const name = (headingLines(asText(baseResume), 1)[0] ?? "").replace(/[*_`]/g, "").trim();
  const parts = name.split(/\s+/).filter((w) => /^[A-Za-z][A-Za-z'’\-]+$/.test(w) && w.length >= 2);
  const verbs = "is|was|has|had|brings|will|would|can|could|offers|led|built|worked|enjoys|loves|wants|believes|thrives";
  const out: string[] = [];
  // Name parts hold only letters, apostrophes and hyphens, so they are safe in a pattern.
  const names = parts.length > 1 ? [parts.join("\\s+")].concat(parts) : parts;
  for (const n of names) {
    const re = new RegExp(`\\b${n}(?:['’]s\\b|\\s+(?:${verbs})\\b)`, "i");
    const m = note.match(re);
    if (m) {
      out.push(`cover note is in the third person ("${m[0]}")`);
      return out;
    }
  }
  const pronoun = note.match(
    new RegExp(`\\b(?:she|he)\\s+(?:${verbs})\\b|\\b(?:her|his)\\s+(?:experience|background|skills|work|career|resume|expertise|passion|ability|time)\\b`, "i"),
  );
  if (pronoun) out.push(`cover note is in the third person ("${pronoun[0]}")`);
  return out;
}

interface Draft {
  resumeMd: string;
  coverNote: string;
}

interface Evaluation {
  score: number;
  unsupported: string[];
  structure: string[];
  addable: string[];
  /** Figures of the base resume the draft left out. */
  dropped: string[];
  /** Truthful, structurally intact and above the minimum score. */
  acceptable: boolean;
  /** Acceptable and keeps every figure. */
  passes: boolean;
}

interface Candidate {
  draft: Draft;
  ev: Evaluation;
}

/** The acceptable draft that drops the fewest figures; a later one wins a tie. */
function better(best: Candidate | null, draft: Draft | null, ev: Evaluation | null): Candidate | null {
  if (!draft || !ev || !ev.acceptable) return best;
  if (best && best.ev.dropped.length < ev.dropped.length) return best;
  return { draft, ev };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * Tailor the base resume to one job. Resumes from the stored row: a stored
 * draft is re-scored without any AI call, and only steps that have not run yet
 * are called.
 */
export async function tailorForJob(deps: TailorDeps, input: TailorInput): Promise<TailorResult> {
  const { ats } = deps;
  const baseResume = asText(input.baseResume);
  const jobText = asText(input.jobText);
  const minAts = Number(input.minAts) || 0;
  const maxTries = 1 + MAX_REWRITES;

  let tries = Math.max(0, Number(input.row.tries) || 0);
  let tokens = Math.max(0, Number(input.row.tokens_used) || 0);
  let aiCalls = 0;

  const jobTerms = ats.extractKeywords(jobText).map((k) => k.term);
  const supported = ats.splitSupported(jobTerms, baseResume).supported;
  const supportedSet = new Set(supported);
  // Keywords are lower-cased internally; the AI sees them spelled as in the base resume.
  const spelled = (terms: string[]) => terms.map((t) => ats.restoreKeywordCase(t, baseResume, [t]));
  const tidy = (text: string) =>
    ats.restoreFigureSpelling(ats.restoreKeywordCase(stripInlineEmphasis(text, baseResume), baseResume, supported), baseResume);
  // Figures past the prompt's resume cap were never shown to the AI.
  const shownBase = capAtLine(baseResume, RESUME_CAP);

  const evaluate = (d: Draft): Evaluation => {
    const s = ats.scoreResume(d.resumeMd, jobText);
    const text = `${d.resumeMd}\n${d.coverNote}`;
    const unsupported = ats
      .findUnsupportedClaims(text, baseResume, jobText, { jobTitle: input.jobTitle, company: input.company })
      .concat(ats.findUnsupportedNumbers(text, baseResume));
    const structure = findStructureProblems(text, baseResume)
      .concat(findThirdPersonCoverNote(d.coverNote, baseResume))
      .concat(ats.findMovedClaims(d.resumeMd, baseResume));
    const addable = s.missing.filter((t) => supportedSet.has(t));
    const dropped = ats.findDroppedNumbers(d.resumeMd, shownBase);
    const acceptable = s.score >= minAts && unsupported.length === 0 && structure.length === 0;
    return { score: s.score, unsupported, structure, addable, dropped, acceptable, passes: acceptable && dropped.length === 0 };
  };

  const storedResume = asText(input.row.resume_md).trim();
  let draft: Draft | null = storedResume ? { resumeMd: storedResume, coverNote: asText(input.row.cover_note) } : null;
  let ev: Evaluation | null = draft ? evaluate(draft) : null;
  let best: Candidate | null = better(null, draft, ev);

  const done = (status: "tailored" | "skipped", reason: string | null): TailorResult => ({
    status,
    reason,
    resume_md: status === "tailored" && draft ? draft.resumeMd : null,
    cover_note: status === "tailored" && draft ? draft.coverNote : null,
    ats_score: ev ? ev.score : null,
    tries,
    tokens_used: tokens,
    aiCalls,
    unsupported: ev ? ev.unsupported : [],
    structure: ev ? ev.structure : [],
  });

  while (!(ev && ev.passes) && tries < maxTries) {
    const prompt =
      draft && ev
        ? buildRewritePrompt({
            baseResume,
            draftResume: draft.resumeMd,
            draftCoverNote: draft.coverNote,
            add: spelled(ev.addable),
            remove: ev.unsupported,
            structure: ev.structure,
            keep: linesWithFigures(shownBase, ev.dropped),
            score: ev.score,
            minAts,
            jobTitle: input.jobTitle,
            company: input.company,
          })
        : buildTailorPrompt({
            baseResume,
            requirements: ats.requirementsExcerpt(jobText, REQUIREMENTS_CAP),
            supported: spelled(supported),
            jobTitle: input.jobTitle,
            company: input.company,
          });
    const task: TailorTask = draft ? "rewrite" : "tailor";

    // Errors propagate unchanged; everything produced so far was already
    // reported through onProgress.
    const reply = await deps.chat({ task, system: prompt.system, user: prompt.user, maxTokens: MAX_TOKENS });
    tries++;
    aiCalls++;
    tokens += Math.max(0, Number(reply && reply.tokens) || 0);

    const parsed = splitTailorOutput(reply ? reply.text : "");
    if (parsed.resumeMd.length >= MIN_RESUME_CHARS) {
      // An empty or unusable reply uses a try but keeps the previous draft.
      draft = { resumeMd: tidy(parsed.resumeMd), coverNote: capWords(tidy(parsed.coverNote), COVER_NOTE_WORDS) };
      ev = evaluate(draft);
      best = better(best, draft, ev);
    }

    if (deps.onProgress) {
      await deps.onProgress({
        resume_md: draft ? draft.resumeMd : "",
        cover_note: draft ? draft.coverNote : "",
        ats_score: ev ? ev.score : 0,
        tries,
        tokens_used: tokens,
      });
    }
  }

  if (ev && ev.passes) return done("tailored", null);
  // Out of tries: a truthful draft that lost some figures still beats skipping the job.
  if (best) {
    draft = best.draft;
    ev = best.ev;
    return done("tailored", null);
  }

  if (!draft || !ev) {
    return done("skipped", `The AI did not return a usable resume after ${tries} ${tries === 1 ? "try" : "tries"}`);
  }
  const rewrites = Math.max(0, tries - 1);
  const reasons: string[] = [];
  const badSkills = ev.unsupported.filter((u) => !u.startsWith("number "));
  const badNumbers = ev.unsupported.filter((u) => u.startsWith("number ")).map((u) => u.slice(7));
  if (badSkills.length) reasons.push(`Could not remove unsupported skills: ${badSkills.join(", ")}`);
  if (badNumbers.length) reasons.push(`Could not remove numbers not in your resume: ${badNumbers.join(", ")}`);
  const brokenStructure = ev.structure.filter((p) => !p.startsWith("cover note") && !p.startsWith("moved "));
  if (brokenStructure.length) {
    const shown = brokenStructure.slice(0, 3).join("; ");
    reasons.push(`The AI changed your resume's headings or left template text: ${shown}${brokenStructure.length > 3 ? "; ..." : ""}`);
  }
  const movedFacts = ev.structure.filter((p) => p.startsWith("moved ")).map((p) => p.replace(/^moved "(.*)" to "(.*)"$/, '$1 under "$2"'));
  if (movedFacts.length) reasons.push(`The AI moved facts to a different job: ${movedFacts.join("; ")}`);
  if (ev.structure.some((p) => p.startsWith("cover note"))) reasons.push("The cover note was not written in the first person");
  if (ev.score < minAts) {
    reasons.push(`ATS score ${ev.score} is below your minimum of ${minAts} after ${plural(rewrites, "rewrite")}`);
  }
  return done("skipped", reasons.join("; "));
}
