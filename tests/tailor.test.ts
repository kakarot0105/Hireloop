// Tailor flow tests with a fake chat function. No real AI calls.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import * as ats from '../lib/ats.ts'
import {
  tailorForJob,
  splitTailorOutput,
  buildTailorPrompt,
  buildRewritePrompt,
  findStructureProblems,
  findThirdPersonCoverNote,
  stripInlineEmphasis,
  MAX_REWRITES,
  COVER_NOTE_MARKER,
  RESUME_CAP,
  REQUIREMENTS_CAP,
  LABEL_REQUIREMENTS,
  LABEL_SUPPORTED,
  LABEL_BASE,
} from '../lib/tailor.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => readFileSync(path.join(here, 'fixtures', 'ats', name), 'utf8')

const jobFrontend = fixture('job-frontend.txt')
const resumeFrontend = fixture('resume-frontend.md')
const fabricated = fixture('tailored-frontend-fabricated.md')
const clean = fixture('tailored-frontend-clean.md')
const jobBackend = fixture('job-backend.txt')
const resumeBackend = fixture('resume-backend.md')
// A real Groq draft: lowercase bold keywords, figures dropped, "12 services" turned into "dozens".
const vagueDraft = fixture('tailored-backend-vague.md')

const emptyRow = () => ({ resume_md: null, cover_note: null, ats_score: null, tries: 0, tokens_used: 0 })

// A fake chat that replays scripted replies and records every request.
function fakeChat(replies: Array<string | Error>) {
  const calls: Array<{ task: string; system: string; user: string; maxTokens: number }> = []
  const chat = async (req: { task: string; system: string; user: string; maxTokens: number }) => {
    calls.push(req)
    const next = replies[calls.length - 1]
    if (next === undefined) throw new Error(`unexpected AI call #${calls.length}`)
    if (next instanceof Error) throw next
    return { text: next, tokens: 1000 }
  }
  return { chat, calls }
}

function deps(chat: ReturnType<typeof fakeChat>['chat']) {
  const progress: Array<{ resume_md: string; cover_note: string; ats_score: number; tries: number; tokens_used: number }> = []
  return {
    progress,
    deps: { chat, ats, onProgress: async (p: (typeof progress)[number]) => void progress.push(p) },
  }
}

const input = (row = emptyRow(), minAts = 80) => ({
  baseResume: resumeFrontend,
  jobText: jobFrontend,
  jobTitle: 'Frontend Engineer, Growth',
  company: 'Lumen Health',
  minAts,
  row,
})

test('splitTailorOutput tolerates fences, chatter and a missing marker', () => {
  const a = splitTailorOutput(fabricated)
  assert.ok(a.resumeMd.startsWith('# Sam Okafor'))
  assert.ok(!a.resumeMd.includes('```'))
  assert.ok(!a.resumeMd.includes('Sure!'))
  assert.ok(a.coverNote.startsWith('I build accessible'))
  assert.ok(!a.coverNote.includes('```'))

  const b = splitTailorOutput('# Name\n\n## Summary\nText')
  assert.equal(b.coverNote, '')
  assert.equal(b.resumeMd, '# Name\n\n## Summary\nText')

  const c = splitTailorOutput(`# Name\nBody\n${COVER_NOTE_MARKER}\nHello there`)
  assert.equal(c.resumeMd, '# Name\nBody')
  assert.equal(c.coverNote, 'Hello there')

  assert.deepEqual(splitTailorOutput(''), { resumeMd: '', coverNote: '' })
})

test('happy path: one tailor call, stored fields filled', async () => {
  const fake = fakeChat([clean])
  const { deps: d, progress } = deps(fake.chat)
  const r = await tailorForJob(d, input())
  assert.equal(r.status, 'tailored')
  assert.equal(r.reason, null)
  assert.equal(r.aiCalls, 1)
  assert.equal(r.tries, 1)
  assert.equal(r.tokens_used, 1000)
  assert.ok(r.resume_md?.startsWith('# Sam Okafor'))
  assert.ok(r.cover_note && r.cover_note.length > 0)
  assert.ok((r.ats_score ?? 0) >= 80)
  assert.deepEqual(r.unsupported, [])
  assert.equal(fake.calls[0].task, 'tailor')
  assert.ok(fake.calls[0].maxTokens <= 2000)
  assert.equal(progress.length, 1)
  assert.equal(progress[0].tries, 1)
})

test('fabricated skill on the first call, then a clean rewrite', async () => {
  const fake = fakeChat([fabricated, clean])
  const { deps: d, progress } = deps(fake.chat)
  const r = await tailorForJob(d, input())
  assert.equal(r.status, 'tailored')
  assert.equal(r.aiCalls, 2)
  assert.equal(r.tries, 2)
  assert.deepEqual(r.unsupported, [])
  assert.deepEqual(ats.findUnsupportedClaims(r.resume_md ?? '', resumeFrontend, jobFrontend), [])
  assert.deepEqual(fake.calls.map((c) => c.task), ['tailor', 'rewrite'])
  // The rewrite says exactly what to remove.
  assert.match(fake.calls[1].user, /REMOVE[^\n]*kubernetes/i)
  assert.match(fake.calls[1].user, /REMOVE[^\n]*terraform/i)
  assert.equal(progress.length, 2)
  assert.ok(progress[0].resume_md.includes('Terraform'))
})

test('invented metric on the first call, then removed: tailored in 2 calls', async () => {
  const inventedMetric = clean.replace('raising completed bookings 18%', 'raising completed bookings 42% in 2019')
  assert.notEqual(inventedMetric, clean)
  const fake = fakeChat([inventedMetric, clean])
  const { deps: d, progress } = deps(fake.chat)
  const r = await tailorForJob(d, input())
  assert.equal(r.status, 'tailored')
  assert.equal(fake.calls.length, 2)
  assert.deepEqual(r.unsupported, [])
  assert.match(fake.calls[1].user, /REMOVE[^\n]*number 42%/)
  assert.match(fake.calls[1].user, /REMOVE[^\n]*number 2019/)
  assert.ok(progress[0].resume_md.includes('42%'))
})

test('a tool outside the dictionary and the job post is caught, then removed', async () => {
  const inventedTool = clean.replace('- Other: GraphQL', '- Other: Pulumi, Storybook, GraphQL').replace('in a green CI/CD pipeline', 'in a green CI/CD pipeline on Vercel')
  const fake = fakeChat([inventedTool, clean])
  const { deps: d } = deps(fake.chat)
  const r = await tailorForJob(d, input())
  assert.equal(r.status, 'tailored')
  assert.equal(fake.calls.length, 2)
  for (const t of ['pulumi', 'storybook', 'vercel']) assert.match(fake.calls[1].user, new RegExp(`REMOVE[^\\n]*${t}`))
})

test('numbers in words and multipliers are treated as unsupported claims', async () => {
  const inventedWords = clean.replace('raising completed bookings 18%', 'doubling completed bookings and cutting drop-off fifteen percent')
  const fake = fakeChat([inventedWords, clean])
  const r = await tailorForJob(deps(fake.chat).deps, input())
  assert.equal(r.status, 'tailored')
  assert.match(fake.calls[1].user, /REMOVE[^\n]*number fifteen percent/)
  assert.match(fake.calls[1].user, /REMOVE[^\n]*number doubling/)
})

test('the clean draft still passes in one call with and without a stored row', async () => {
  const fake = fakeChat([clean])
  const r = await tailorForJob(deps(fake.chat).deps, input())
  assert.equal(r.status, 'tailored')
  assert.deepEqual(r.unsupported, [])
  const again = fakeChat([])
  const r2 = await tailorForJob(deps(again.chat).deps, input({ resume_md: r.resume_md, cover_note: r.cover_note, ats_score: r.ats_score, tries: r.tries, tokens_used: r.tokens_used }))
  assert.equal(r2.status, 'tailored')
  assert.equal(again.calls.length, 0)
})

test('a skill outside the job post is rejected too', async () => {
  const inventedSkill = clean.replace('- Other: GraphQL', '- Other: Kafka, GraphQL')
  const fake = fakeChat([inventedSkill, inventedSkill, inventedSkill])
  const r = await tailorForJob(deps(fake.chat).deps, input())
  assert.equal(r.status, 'skipped')
  assert.equal(fake.calls.length, 3)
  assert.equal(r.reason, 'Could not remove unsupported skills: kafka')
})

test('never-fixed invented number gives a plain reason', async () => {
  const inventedMetric = clean.replace('raising completed bookings 18%', 'raising completed bookings 42%')
  const fake = fakeChat([inventedMetric, inventedMetric, inventedMetric])
  const r = await tailorForJob(deps(fake.chat).deps, input())
  assert.equal(r.status, 'skipped')
  assert.equal(r.reason, 'Could not remove numbers not in your resume: 42%')
  assert.equal(r.resume_md, null)
})

test('never-fixed fabrication ends skipped after exactly 3 calls', async () => {
  const fake = fakeChat([fabricated, fabricated, fabricated])
  const { deps: d, progress } = deps(fake.chat)
  const r = await tailorForJob(d, input())
  assert.equal(fake.calls.length, 1 + MAX_REWRITES)
  assert.equal(r.status, 'skipped')
  assert.equal(r.resume_md, null)
  assert.equal(r.cover_note, null)
  assert.equal(r.tries, 3)
  assert.equal(r.tokens_used, 3000)
  assert.match(r.reason ?? '', /Could not remove unsupported skills: .*kubernetes/)
  assert.match(r.reason ?? '', /terraform/)
  assert.deepEqual([...r.unsupported].sort(), ['kubernetes', 'terraform'])
  assert.equal(progress.length, 3)
})

test('score below the bar after the rewrites gives a plain reason', async () => {
  const fake = fakeChat([clean, clean, clean])
  const { deps: d } = deps(fake.chat)
  const r = await tailorForJob(d, input(emptyRow(), 99))
  assert.equal(r.status, 'skipped')
  assert.equal(fake.calls.length, 3)
  assert.match(r.reason ?? '', /^ATS score \d+ is below your minimum of 99 after 2 rewrites$/)
  assert.equal(r.resume_md, null)
})

test('a second run of the same job with the stored row makes zero AI calls', async () => {
  const first = fakeChat([fabricated, clean])
  const { deps: d1 } = deps(first.chat)
  const r1 = await tailorForJob(d1, input())
  assert.equal(r1.status, 'tailored')

  const second = fakeChat([]) // any call throws
  const { deps: d2, progress } = deps(second.chat)
  const row = { resume_md: r1.resume_md, cover_note: r1.cover_note, ats_score: r1.ats_score, tries: r1.tries, tokens_used: r1.tokens_used }
  const r2 = await tailorForJob(d2, input(row))
  assert.equal(second.calls.length, 0)
  assert.equal(r2.aiCalls, 0)
  assert.equal(r2.status, 'tailored')
  assert.equal(r2.resume_md, r1.resume_md)
  assert.equal(r2.tries, r1.tries)
  assert.equal(r2.tokens_used, r1.tokens_used)
  assert.equal(progress.length, 0)

  // A row that was skipped with its tries used up also makes no calls.
  const third = fakeChat([])
  const r3 = await tailorForJob(deps(third.chat).deps, input({ ...emptyRow(), tries: 3, tokens_used: 3000 }))
  assert.equal(third.calls.length, 0)
  assert.equal(r3.status, 'skipped')
})

test('resume from a failing stored draft makes a rewrite call, not a new tailor call', async () => {
  const draft = splitTailorOutput(fabricated)
  const row = { resume_md: draft.resumeMd, cover_note: draft.coverNote, ats_score: 90, tries: 1, tokens_used: 1000 }
  const fake = fakeChat([clean])
  const { deps: d } = deps(fake.chat)
  const r = await tailorForJob(d, input(row))
  assert.deepEqual(fake.calls.map((c) => c.task), ['rewrite'])
  assert.equal(r.status, 'tailored')
  assert.equal(r.tries, 2)
  assert.equal(r.aiCalls, 1)
  assert.equal(r.tokens_used, 2000)
})

test('an empty model reply uses a try and does not crash', async () => {
  const fake = fakeChat(['', '```\n```', clean])
  const { deps: d, progress } = deps(fake.chat)
  const r = await tailorForJob(d, input())
  assert.equal(r.status, 'tailored')
  assert.equal(r.tries, 3)
  // With no draft yet, the next call is a fresh tailor call.
  assert.deepEqual(fake.calls.map((c) => c.task), ['tailor', 'tailor', 'tailor'])
  assert.equal(progress[0].resume_md, '')

  const allEmpty = fakeChat(['', '', ''])
  const r2 = await tailorForJob(deps(allEmpty.chat).deps, input())
  assert.equal(r2.status, 'skipped')
  assert.equal(allEmpty.calls.length, 3)
  assert.match(r2.reason ?? '', /did not return a usable resume after 3 tries/)
})

test('a chat error propagates unchanged after earlier drafts were reported', async () => {
  class QuotaExhaustedError extends Error {}
  const quota = new QuotaExhaustedError('quota')
  const fake = fakeChat([fabricated, quota])
  const { deps: d, progress } = deps(fake.chat)
  await assert.rejects(tailorForJob(d, input()), (err) => err === quota)
  assert.equal(progress.length, 1)
  assert.ok(progress[0].resume_md.startsWith('# Sam Okafor'))
  assert.equal(progress[0].tries, 1)
  assert.equal(progress[0].tokens_used, 1000)
})

test('prompt caps: resume part <= 6,000 chars, requirements <= 2,500', async () => {
  assert.equal(RESUME_CAP, 6000)
  assert.equal(REQUIREMENTS_CAP, 2500)
  const hugeResume = resumeBackend + '\n' + Array.from({ length: 400 }, (_, i) => `- Shipped improvement number ${i} on TypeScript services`).join('\n')
  const hugeJob = jobBackend + '\nRequirements\n' + Array.from({ length: 300 }, (_, i) => `- Requirement ${i}: TypeScript and Node.js`).join('\n')
  assert.ok(hugeResume.length > 6000 && hugeJob.length > 2500)

  // The reply leaves out the 400 extra bullets, so their figures count as
  // dropped and the draft is rewritten; only the first prompt matters here.
  const reply = `${resumeBackend}\n${COVER_NOTE_MARKER}\nThanks for reading.`
  const fake = fakeChat([reply, reply, reply])
  const { deps: d } = deps(fake.chat)
  await tailorForJob(d, { baseResume: hugeResume, jobText: hugeJob, jobTitle: 'Backend', company: 'X', minAts: 0, row: emptyRow() })
  const user = fake.calls[0].user
  const resumePart = user.slice(user.indexOf(LABEL_BASE) + LABEL_BASE.length + 1)
  const reqPart = user.slice(user.indexOf(LABEL_REQUIREMENTS) + LABEL_REQUIREMENTS.length + 1, user.indexOf(LABEL_SUPPORTED))
  assert.ok(resumePart.length <= 6000, `resume part ${resumePart.length}`)
  assert.ok(resumePart.length > 5000)
  assert.ok(reqPart.trim().length <= 2500, `requirements part ${reqPart.length}`)
  // Supported keywords only: terraform is in the job but not the resume.
  const supportedLine = user.split('\n').find((l) => l.startsWith(LABEL_SUPPORTED)) ?? ''
  // Spelled as the base resume spells them, not lower-cased.
  assert.match(supportedLine, /TypeScript/)
  assert.match(supportedLine, /Node\.js/)
  assert.doesNotMatch(supportedLine, /typescript/)
  assert.doesNotMatch(supportedLine, /terraform/i)

  // The system prompt states the truthfulness rule.
  const p = buildTailorPrompt({ baseResume: 'x', requirements: 'y', supported: [], jobTitle: 'T', company: 'C' })
  assert.match(p.system, /Never add an employer, job title, date, degree, certification, number or skill/)
  assert.match(p.system, new RegExp(COVER_NOTE_MARKER))
  assert.match(p.system, /Do not add any number, percentage, date or metric that is not in the base resume/)
  assert.match(p.system, /Keep every number, percentage and metric of the base resume/)
  assert.match(p.system, /Do not bold, italicise or otherwise mark individual words/)
  assert.doesNotMatch(p.system, /whole-line \*\*bold\*\*/)
})

// ---------------------------------------------------------------------------
// Structure gate: headings, name, contact line, placeholders, cover note voice
// ---------------------------------------------------------------------------

const placeholderDraft = fixture('tailored-backend-placeholder.md')
const backendNote = 'I build payment services in TypeScript and Node.js, and I would like to bring that to your reconciliation team.'
const backendClean = `${resumeBackend.trim()}\n${COVER_NOTE_MARKER}\n${backendNote}`
const backendInput = (row = emptyRow(), minAts = 80) => ({
  baseResume: resumeBackend,
  jobText: jobBackend,
  jobTitle: 'Senior Backend Engineer',
  company: 'Northwind Labs',
  minAts,
  row,
})

test('findStructureProblems: the clean drafts have none', () => {
  assert.deepEqual(findStructureProblems(splitTailorOutput(clean).resumeMd, resumeFrontend), [])
  assert.deepEqual(findStructureProblems(splitTailorOutput(fabricated).resumeMd, resumeFrontend), [])
  assert.deepEqual(findStructureProblems(resumeBackend, resumeBackend), [])
  // Reworded and reordered bullets are fine; emphasis, spacing and dash style are ignored.
  const reworded = resumeBackend
    .replace('- Mentored three junior engineers and ran weekly code review sessions', '- Ran weekly code review sessions and mentored three junior engineers')
    .replace('### Senior Software Engineer, Ledgerly (2021 - present)', '### **Senior Software Engineer,  Ledgerly (2021 – present)**')
  assert.deepEqual(findStructureProblems(reworded, resumeBackend), [])
})

test('findStructureProblems: placeholders, missing headings, name and contact changes', () => {
  const draft = splitTailorOutput(placeholderDraft).resumeMd
  const problems = findStructureProblems(draft, resumeBackend)
  assert.ok(problems.includes('missing heading "Senior Software Engineer, Ledgerly (2021 - present)"'), problems.join(' | '))
  assert.ok(problems.includes('missing heading "Software Engineer, Cartwheel Commerce (2018 - 2021)"'))
  assert.ok(problems.includes('missing heading "B.S. Computer Science, University of Texas at Austin (2018)"'))
  assert.ok(problems.some((p) => /^placeholder text "Role or sub-heading"/i.test(p)))
  assert.ok(problems.includes('repeated heading "Role or sub-heading"'))

  const noEducation = resumeBackend.replace(/## Education[\s\S]*$/, '')
  assert.ok(findStructureProblems(noEducation, resumeBackend).includes('missing section "Education"'))
  assert.ok(findStructureProblems(resumeBackend.replace('# Priya Raman', '# Priya R.'), resumeBackend).includes('name changed: "Priya Raman"'))
  assert.ok(findStructureProblems(resumeBackend.replace('Austin, TX', 'Remote'), resumeBackend).some((p) => p.startsWith('contact line changed')))
  for (const text of ['[Company]', '[Your Name]', '<Company Name>', 'Lorem ipsum dolor', 'Started in TBD', 'Grew revenue XX%']) {
    const withPlaceholder = resumeBackend.replace('- Wrote unit tests with Jest', `- ${text} wrote unit tests with Jest`)
    assert.ok(findStructureProblems(withPlaceholder, resumeBackend).some((p) => p.startsWith('placeholder text')), text)
  }
  assert.ok(findStructureProblems('# Priya Raman\n## Section\n- x', '# Priya Raman').some((p) => p.startsWith('placeholder text')))
  // A base resume with no ### lines: only the section and placeholder parts apply.
  const flat = '# Al Ng\nal@example.com\n## Experience\n- Built things at Acme from 2019 to 2021\n## Skills\n- SQL'
  assert.deepEqual(findStructureProblems(flat.replace('Built things', 'Shipped things'), flat), [])
  assert.ok(findStructureProblems(flat.replace('## Skills', '## Tools'), flat).includes('missing section "Skills"'))
})

test('findThirdPersonCoverNote flags the candidate in the third person only', () => {
  assert.equal(findThirdPersonCoverNote('Priya Raman is a backend engineer. Her work is strong.', resumeBackend).length, 1)
  assert.equal(findThirdPersonCoverNote("Priya's experience fits.", resumeBackend).length, 1)
  assert.equal(findThirdPersonCoverNote('She has built payment services for years.', resumeBackend).length, 1)
  assert.equal(findThirdPersonCoverNote('I built payment services. Her experience matters? No: my experience.', resumeBackend).length, 1)
  // First person, the company as "they", and a sign-off with the name are fine.
  assert.deepEqual(findThirdPersonCoverNote(backendNote, resumeBackend), [])
  assert.deepEqual(findThirdPersonCoverNote('I admire Northwind Labs; they have a great team and they are growing fast.', resumeBackend), [])
  assert.deepEqual(findThirdPersonCoverNote('I would love to talk.\n\nPriya Raman', resumeBackend), [])
  assert.deepEqual(findThirdPersonCoverNote('', resumeBackend), [])
})

test('the tailor prompt has no copyable placeholder wording and asks for first person', () => {
  const p = buildTailorPrompt({ baseResume: resumeBackend, requirements: 'y', supported: [], jobTitle: 'T', company: 'C' })
  assert.doesNotMatch(p.system, /Role or sub-heading/i)
  assert.doesNotMatch(p.system, /"#+ (Name|Section)"/)
  assert.match(p.system, /Copy every heading line of the base resume exactly as written/)
  assert.match(p.system, /contact line exactly as written/)
  assert.match(p.system, /first person/)
})

test('placeholder headings are rejected and end skipped after the tries', async () => {
  const fake = fakeChat([placeholderDraft, placeholderDraft, placeholderDraft])
  const { deps: d, progress } = deps(fake.chat)
  const r = await tailorForJob(d, backendInput())
  assert.equal(fake.calls.length, 1 + MAX_REWRITES)
  assert.equal(r.status, 'skipped')
  assert.equal(r.resume_md, null)
  assert.equal(r.cover_note, null)
  assert.match(r.reason ?? '', /changed your resume's headings or left template text/)
  assert.match(r.reason ?? '', /cover note was not written in the first person/)
  assert.ok(r.structure.length > 0)
  // The rewrite lists the exact heading lines to restore and the cover note fix.
  assert.match(fake.calls[1].user, /RESTORE[^]*### Senior Software Engineer, Ledgerly \(2021 - present\)/)
  assert.match(fake.calls[1].user, /### B\.S\. Computer Science, University of Texas at Austin \(2018\)/)
  assert.match(fake.calls[1].user, /REWRITE the cover note in the first person/)
  assert.equal(progress.length, 3)
})

test('a draft missing one role heading gets a rewrite that restores it', async () => {
  const missing = backendClean.replace('### Software Engineer, Cartwheel Commerce (2018 - 2021)\n', '')
  assert.notEqual(missing, backendClean)
  const fake = fakeChat([missing, backendClean])
  const { deps: d } = deps(fake.chat)
  const r = await tailorForJob(d, backendInput())
  assert.equal(r.status, 'tailored')
  assert.equal(fake.calls.length, 2)
  assert.deepEqual(fake.calls.map((c) => c.task), ['tailor', 'rewrite'])
  assert.match(fake.calls[1].user, /RESTORE[^\n]*\n### Software Engineer, Cartwheel Commerce \(2018 - 2021\)/)
  assert.ok(r.resume_md?.includes('### Software Engineer, Cartwheel Commerce (2018 - 2021)'))
  assert.deepEqual(r.structure, [])
})

test('a third-person cover note is rewritten in the first person', async () => {
  const thirdPerson = `${resumeBackend.trim()}\n${COVER_NOTE_MARKER}\nPriya Raman is a backend engineer who builds payment services. She has the TypeScript and Node.js depth this role needs.`
  const fake = fakeChat([thirdPerson, backendClean])
  const r = await tailorForJob(deps(fake.chat).deps, backendInput())
  assert.equal(r.status, 'tailored')
  assert.equal(fake.calls.length, 2)
  assert.match(fake.calls[1].user, /REWRITE the cover note in the first person/)
  assert.equal(r.cover_note, backendNote)
})

test('buildRewritePrompt restores headings verbatim', () => {
  const p = buildRewritePrompt({
    baseResume: resumeBackend,
    draftResume: 'x',
    draftCoverNote: '',
    add: [],
    remove: [],
    structure: ['missing heading "Software Engineer, Cartwheel Commerce (2018 - 2021)"', 'missing section "Education"'],
    score: 90,
    minAts: 80,
    jobTitle: 'T',
    company: 'C',
  })
  assert.match(p.user, /word for word/)
  assert.match(p.user, /### Software Engineer, Cartwheel Commerce \(2018 - 2021\)/)
  assert.match(p.user, /## Education/)
})

const acmeInput = (row = emptyRow(), minAts = 0) => ({
  baseResume: resumeBackend,
  jobText: jobBackend,
  jobTitle: 'Software Engineer',
  company: 'Acme',
  minAts,
  row,
})

test('stripInlineEmphasis: keyword bold goes, whole-line bold and the base resume\'s own bold stay', () => {
  const base = '# Name\n\n**Open to relocation**\n\n- Led the **Atlas** migration'
  const md = '**Open to relocation**\n- Built **typescript** services for the **Atlas** migration\n- **Whole bullet bold**'
  assert.equal(
    stripInlineEmphasis(md, base),
    '**Open to relocation**\n- Built typescript services for the **Atlas** migration\n- **Whole bullet bold**',
  )
})

test('tailorForJob: keyword bold is removed and capitals restored before the draft is checked and saved', async () => {
  const shouty = resumeBackend.replace(
    'in TypeScript and Node.js. I design REST APIs',
    'in **typescript** and **node.js**. I design **rest apis**',
  )
  assert.notEqual(shouty, resumeBackend)
  const fake = fakeChat([`${shouty}\n${COVER_NOTE_MARKER}\nI build **typescript** services and would like to do that at Acme.`])
  const { deps: d, progress } = deps(fake.chat)
  const res = await tailorForJob(d, acmeInput())
  assert.equal(res.status, 'tailored')
  assert.equal(res.tries, 1)
  assert.match(res.resume_md ?? '', /in TypeScript and Node\.js\. I design REST APIs/)
  assert.doesNotMatch(res.resume_md ?? '', /\*\*/)
  assert.equal(res.cover_note, 'I build TypeScript services and would like to do that at Acme.')
  assert.doesNotMatch(progress[0].resume_md, /\*\*typescript/)
})

test('tailorForJob: a draft that drops figures or says "dozens" is rewritten with the base lines to restore', async () => {
  const faithful = `${resumeBackend}\n${COVER_NOTE_MARKER}\nI build payment services in TypeScript and would like to do that at Acme.`
  const fake = fakeChat([vagueDraft, faithful])
  const { deps: d } = deps(fake.chat)
  const res = await tailorForJob(d, acmeInput())
  assert.equal(res.status, 'tailored')
  assert.equal(res.tries, 2)
  assert.equal(fake.calls[1].task, 'rewrite')
  const user = fake.calls[1].user
  assert.match(user, /KEEP every figure of the base resume/)
  const after = user.slice(user.indexOf('KEEP every figure')).split('\n').slice(1)
  const keep = after.slice(0, after.findIndex((l) => !l.startsWith('- '))).join('\n')
  assert.match(keep, /^- Built the reconciliation service in TypeScript on Node\.js that matches 3 million card transactions a day$/m)
  assert.match(keep, /^- Added Redis caching for merchant lookups, reducing database load by 35%$/m)
  assert.match(keep, /^- Introduced Datadog dashboards and alerts, halving pages per week$/m)
  // Bullets whose figures were kept, or that have none, are not listed.
  assert.doesNotMatch(keep, /CI\/CD with GitHub Actions/)
  assert.doesNotMatch(keep, /Kafka consumer/)
  assert.match(user, /REMOVE these claims[^\n]*number dozens/)
  assert.match(res.resume_md ?? '', /reducing database load by 35%/)
})

test('tailorForJob: a truthful draft that keeps dropping figures is still used after the last try', async () => {
  const lossy = vagueDraft.replace('dozens of services', 'services')
  assert.notEqual(lossy, vagueDraft)
  const fake = fakeChat([lossy, lossy, lossy])
  const { deps: d } = deps(fake.chat)
  const res = await tailorForJob(d, acmeInput())
  assert.equal(res.status, 'tailored')
  assert.equal(res.reason, null)
  assert.equal(res.tries, 1 + MAX_REWRITES)
  assert.match(res.resume_md ?? '', /Migrated services from EC2 to EKS/)
  assert.match(res.resume_md ?? '', /in TypeScript and Node\.js/)
})

test('tailorForJob: an earlier truthful draft is kept when a rewrite makes things worse', async () => {
  const lossy = vagueDraft.replace('dozens of services', 'services')
  const invented = vagueDraft.replace('dozens of services', '60 services')
  const fake = fakeChat([lossy, invented, invented])
  const { deps: d } = deps(fake.chat)
  const res = await tailorForJob(d, acmeInput())
  assert.equal(res.status, 'tailored')
  assert.match(res.resume_md ?? '', /Migrated services from EC2 to EKS/)
  assert.doesNotMatch(res.resume_md ?? '', /60 services/)
})

test('tailorForJob: invented years, degree, seniority and certification are removed in a rewrite', async () => {
  const inflated = clean
    .replace('Frontend engineer with 4 years', 'Senior frontend engineer with 8 years')
    .replace('I would like to help your growth team', 'As a certified accessibility specialist with an MBA, I would like to help your growth team')
  assert.notEqual(inflated, clean)
  const fake = fakeChat([inflated, clean])
  const r = await tailorForJob(deps(fake.chat).deps, input())
  assert.equal(r.status, 'tailored')
  assert.equal(fake.calls.length, 2)
  for (const label of ['number 8 years', 'title Senior', 'degree MBA', 'certification accessibility']) {
    assert.match(fake.calls[1].user, new RegExp(`REMOVE[^\\n]*${label}`), label)
  }
})

test('tailorForJob: figures written as words or "35 %" are put back as the base writes them', async () => {
  const reworded = resumeBackend
    .replace('Moved 12 services', 'Moved twelve services')
    .replace('used by 4 internal teams', 'used by four internal teams')
    .replace('database load by 35%', 'database load by 35 %')
  assert.notEqual(reworded, resumeBackend)
  const fake = fakeChat([`${reworded}\n${COVER_NOTE_MARKER}\n${backendNote}`])
  const r = await tailorForJob(deps(fake.chat).deps, backendInput())
  assert.equal(r.status, 'tailored')
  assert.equal(r.tries, 1)
  assert.equal(r.resume_md, resumeBackend.trim())
})

test('tailorForJob: a skill moved to another job is sent back in a rewrite', async () => {
  const movedDraft = backendClean.replace(
    '- Wrote unit tests with Jest and raised coverage from 40% to 85%',
    '- Wrote unit tests with Jest and raised coverage from 40% to 85%\n- Built Helm charts for the order services',
  )
  assert.notEqual(movedDraft, backendClean)
  const fake = fakeChat([movedDraft, backendClean])
  const r = await tailorForJob(deps(fake.chat).deps, backendInput())
  assert.equal(r.status, 'tailored')
  assert.equal(fake.calls.length, 2)
  assert.match(fake.calls[1].user, /MOVE BACK[^]*- helm \(under "Software Engineer, Cartwheel Commerce \(2018 - 2021\)"\)/)

  const stuck = fakeChat([movedDraft, movedDraft, movedDraft])
  const r2 = await tailorForJob(deps(stuck.chat).deps, backendInput())
  assert.equal(r2.status, 'skipped')
  assert.equal(r2.reason, 'The AI moved facts to a different job: helm under "Software Engineer, Cartwheel Commerce (2018 - 2021)"')
})
