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

  const fake = fakeChat([`${resumeBackend}\n${COVER_NOTE_MARKER}\nThanks for reading.`])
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
  assert.match(supportedLine, /typescript/)
  assert.doesNotMatch(supportedLine, /terraform/)

  // The system prompt states the truthfulness rule.
  const p = buildTailorPrompt({ baseResume: 'x', requirements: 'y', supported: [], jobTitle: 'T', company: 'C' })
  assert.match(p.system, /Never add an employer, job title, date, degree, certification, number or skill/)
  assert.match(p.system, new RegExp(COVER_NOTE_MARKER))
  assert.match(p.system, /Do not add any number, percentage, date or metric that is not in the base resume/)
})
