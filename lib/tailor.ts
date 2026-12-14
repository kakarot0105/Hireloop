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
  "Write the resume in markdown using only these elements, because the PDF renderer understands nothing else:",
  '"# Name" once at the top, "## Section" headings, "### Role or sub-heading", "- " bullets, plain paragraphs, and whole-line **bold**.',
  "No tables, images, links in markdown syntax, code blocks or HTML.",
  "Use the sections Summary, Experience, Skills and Education (Education only if the base resume has it), and keep the contact line with the email.",
  `Output the resume markdown, then a line containing exactly ${COVER_NOTE_MARKER}, then a cover note of at most ${COVER_NOTE_WORDS} words. Output nothing else.`,
].join("\n");

const TRUTH_RULES = [
  "Truthfulness rules, which override everything else:",
  "- Reword and reorder the candidate's real experience only.",
  "- Never add an employer, job title, date, degree, certification, number or skill that is not in the base resume.",
  "- Do not add any number, percentage, date or metric that is not in the base resume.",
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

interface Draft {
  resumeMd: string;
  coverNote: string;
}

interface Evaluation {
  score: number;
  unsupported: string[];
  addable: string[];
  passes: boolean;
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

  const evaluate = (d: Draft): Evaluation => {
    const s = ats.scoreResume(d.resumeMd, jobText);
    const text = `${d.resumeMd}\n${d.coverNote}`;
    const unsupported = ats
      .findUnsupportedClaims(text, baseResume, jobText, { jobTitle: input.jobTitle, company: input.company })
      .concat(ats.findUnsupportedNumbers(text, baseResume));
    const addable = s.missing.filter((t) => supportedSet.has(t));
    return { score: s.score, unsupported, addable, passes: s.score >= minAts && unsupported.length === 0 };
  };

  const storedResume = asText(input.row.resume_md).trim();
  let draft: Draft | null = storedResume ? { resumeMd: storedResume, coverNote: asText(input.row.cover_note) } : null;
  let ev: Evaluation | null = draft ? evaluate(draft) : null;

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
  });

  while (!(ev && ev.passes) && tries < maxTries) {
    const prompt =
      draft && ev
        ? buildRewritePrompt({
            baseResume,
            draftResume: draft.resumeMd,
            draftCoverNote: draft.coverNote,
            add: ev.addable,
            remove: ev.unsupported,
            score: ev.score,
            minAts,
            jobTitle: input.jobTitle,
            company: input.company,
          })
        : buildTailorPrompt({
            baseResume,
            requirements: ats.requirementsExcerpt(jobText, REQUIREMENTS_CAP),
            supported,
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
      draft = { resumeMd: parsed.resumeMd, coverNote: capWords(parsed.coverNote, COVER_NOTE_WORDS) };
      ev = evaluate(draft);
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

  if (!draft || !ev) {
    return done("skipped", `The AI did not return a usable resume after ${tries} ${tries === 1 ? "try" : "tries"}`);
  }
  const rewrites = Math.max(0, tries - 1);
  const reasons: string[] = [];
  const badSkills = ev.unsupported.filter((u) => !u.startsWith("number "));
  const badNumbers = ev.unsupported.filter((u) => u.startsWith("number ")).map((u) => u.slice(7));
  if (badSkills.length) reasons.push(`Could not remove unsupported skills: ${badSkills.join(", ")}`);
  if (badNumbers.length) reasons.push(`Could not remove numbers not in your resume: ${badNumbers.join(", ")}`);
  if (ev.score < minAts) {
    reasons.push(`ATS score ${ev.score} is below your minimum of ${minAts} after ${plural(rewrites, "rewrite")}`);
  }
  return done("skipped", reasons.join("; "));
}
