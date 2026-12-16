// Unit tests for the pure ATS engine (lib/ats.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import {
  hasTerm,
  extractKeywords,
  scoreResume,
  splitSupported,
  achievableScore,
  findUnsupportedClaims,
  findUnsupportedNumbers,
  requirementsExcerpt,
} from '../lib/ats.ts'
import { findDroppedNumbers, restoreKeywordCase, findUnsupportedNumbers as unsupportedNumbers } from '../lib/ats.ts'
import { restoreFigureSpelling, findMovedClaims } from '../lib/ats.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => readFileSync(path.join(here, 'fixtures', 'ats', name), 'utf8')

const jobBackend = fixture('job-backend.txt')
const jobFrontend = fixture('job-frontend.txt')
const resumeBackend = fixture('resume-backend.md')
const resumeMarketing = fixture('resume-marketing.md')
const resumeFrontend = fixture('resume-frontend.md')
const tailoredFabricated = fixture('tailored-frontend-fabricated.md')
const tailoredClean = fixture('tailored-frontend-clean.md')
const tailoredVague = fixture('tailored-backend-vague.md')

test('hasTerm respects token boundaries', () => {
  assert.equal(hasTerm('Senior JavaScript developer', 'java'), false)
  assert.equal(hasTerm('Java and Spring Boot', 'java'), true)
  assert.equal(hasTerm('We are going to Google', 'go'), false)
  assert.equal(hasTerm('Services written in Go and Python', 'go'), true)
  assert.equal(hasTerm('Built with golang', 'go'), true)
  assert.equal(hasTerm('C++ and C# services', 'c'), false)
  assert.equal(hasTerm('Embedded C and C++ firmware', 'c'), true)
  assert.equal(hasTerm('Our R&D team', 'r'), false)
  assert.equal(hasTerm('Statistics in R and Python', 'r'), true)
  assert.equal(hasTerm('Plan C-suite offsites', 'c'), false)
})

test('hasTerm handles punctuation in tech names', () => {
  assert.equal(hasTerm('Expert in C++17 templates', 'c++'), false) // glued digits are a different token
  assert.equal(hasTerm('Expert in C++, Rust', 'c++'), true)
  assert.equal(hasTerm('Backend in C# on .NET 8', 'c#'), true)
  assert.equal(hasTerm('Backend in C# on .NET 8', '.net'), true)
  assert.equal(hasTerm('Node.js services', 'node.js'), true)
  assert.equal(hasTerm('Built CI/CD pipelines', 'ci/cd'), true)
  assert.equal(hasTerm('Built CI / CD pipelines', 'ci/cd'), true)
})

test('hasTerm is alias aware and case-insensitive', () => {
  assert.equal(hasTerm('Tuned Postgres indexes', 'postgresql'), true)
  assert.equal(hasTerm('Tuned PostgreSQL indexes', 'postgres'), true)
  assert.equal(hasTerm('nodejs and k8s', 'node.js'), true)
  assert.equal(hasTerm('nodejs and k8s', 'kubernetes'), true)
  assert.equal(hasTerm('Amazon Web Services certified', 'aws'), true)
  assert.equal(hasTerm('REACTJS apps', 'react'), true)
  assert.equal(hasTerm('Google Cloud and ML models', 'gcp'), true)
  assert.equal(hasTerm('Google Cloud and ML models', 'machine learning'), true)
  assert.equal(hasTerm('Continuous integration with Jenkins', 'ci/cd'), true)
  assert.equal(hasTerm('csharp and dotnet', 'c#'), true)
  assert.equal(hasTerm('csharp and dotnet', '.net'), true)
  assert.equal(hasTerm('Next.js and Vue.js', 'nextjs'), true)
  assert.equal(hasTerm('Next.js and Vue.js', 'vue'), true)
  // Short aliases still obey boundaries: "js" is not the end of "node.js",
  // "ts" is not inside "tests", "ml" is not inside "html".
  assert.equal(hasTerm('Node.js only', 'javascript'), false)
  assert.equal(hasTerm('Wrote tests', 'typescript'), false)
  assert.equal(hasTerm('Semantic HTML', 'machine learning'), false)
})

test('hasTerm tolerates simple plurals', () => {
  assert.equal(hasTerm('Designed public APIs', 'api'), true)
  assert.equal(hasTerm('Designed a public API', 'apis'), true)
  assert.equal(hasTerm('Owned data pipelines', 'data pipeline'), true)
  assert.equal(hasTerm('Kubernetes nodes', 'node.js'), false)
})

test('empty or garbage input never throws', () => {
  assert.deepEqual(extractKeywords(''), [])
  assert.deepEqual(extractKeywords('%%%%\n\n\t<<>>'), [])
  assert.equal(hasTerm('', 'java'), false)
  assert.equal(hasTerm('java', ''), false)
  const s = scoreResume('', '')
  assert.equal(typeof s.score, 'number')
  assert.ok(s.score >= 0 && s.score <= 100)
  assert.equal(requirementsExcerpt('', 100), '')
  assert.deepEqual(findUnsupportedClaims('', '', ''), [])
  assert.equal(achievableScore('', ''), 30) // no keywords; full section + format points
  assert.deepEqual(findUnsupportedNumbers('', ''), [])
  // Non-string input from a bad row must not throw either.
  assert.doesNotThrow(() => scoreResume(null as unknown as string, undefined as unknown as string))
})

test('extractKeywords finds weighted skills, deterministic and capped', () => {
  const kws = extractKeywords(jobBackend)
  const terms = kws.map((k) => k.term)
  for (const t of ['typescript', 'node.js', 'postgresql', 'aws', 'docker', 'kubernetes', 'ci/cd', 'graphql', 'redis']) {
    assert.ok(terms.includes(t), `expected ${t} in ${terms.join(', ')}`)
  }
  // Non-skills are filtered out.
  for (const noise of ['team', 'experience', 'we', 'equal opportunity', 'northwind labs', 'remote', 'health']) {
    assert.ok(!terms.includes(noise), `did not expect ${noise}`)
  }
  // Requirement-line terms outrank nice-to-haves.
  const weight = (t: string) => kws.find((k) => k.term === t)?.weight ?? 0
  assert.ok(weight('kubernetes') > weight('terraform'))
  // Sorted by weight desc, then term asc, and stable across calls.
  for (let i = 1; i < kws.length; i++) {
    const a = kws[i - 1]
    const b = kws[i]
    assert.ok(a.weight > b.weight || (a.weight === b.weight && a.term < b.term))
  }
  assert.deepEqual(extractKeywords(jobBackend), kws)
  // Canonical lower-case terms.
  assert.ok(kws.every((k) => k.term === k.term.toLowerCase()))
  // Cap holds on a very long post.
  const long = Array.from({ length: 80 }, (_, i) => `- Experience with Toolname${String.fromCharCode(65 + (i % 26))}${i} and Python`).join('\n')
  assert.ok(extractKeywords(long).length <= 40)
})

test('extractKeywords picks capitalised tools from requirement lines', () => {
  const kws = extractKeywords('Requirements:\n- Experience with Snowflake and Fivetran\n- Comfortable with Looker')
  const terms = kws.map((k) => k.term)
  assert.ok(terms.includes('snowflake'))
  assert.ok(terms.includes('fivetran'))
  assert.ok(terms.includes('looker'))
})

test('scoreResume: strong fit clearly beats weak fit on the same job', () => {
  const strong = scoreResume(resumeBackend, jobBackend)
  const weak = scoreResume(resumeMarketing, jobBackend)
  assert.ok(strong.score >= 85, `strong ${strong.score}`)
  assert.ok(weak.score <= 40, `weak ${weak.score}`)
  assert.ok(strong.score - weak.score >= 40)
  for (const t of ['typescript', 'postgresql', 'kubernetes', 'aws']) assert.ok(strong.matched.includes(t), t)
  assert.ok(strong.missing.includes('terraform'))
  assert.ok(weak.missing.includes('typescript'))
  assert.ok(weak.matched.length < strong.matched.length)
  // matched + missing is the job's keyword list.
  assert.equal(strong.matched.length + strong.missing.length, extractKeywords(jobBackend).length)
  // Notes explain lost points in plain words.
  assert.ok(weak.notes.some((n) => /Keyword coverage/.test(n) && /typescript/.test(n)))
})

test('scoreResume: sections and format count, with heading synonyms', () => {
  const s = scoreResume(resumeMarketing, jobBackend) // Profile / Work Experience / Skills / Education
  assert.ok(!s.notes.some((n) => /section heading/.test(n)), s.notes.join(' | '))
  const bare = scoreResume('Just a paragraph with TypeScript and Node.js and AWS.', jobBackend)
  assert.ok(bare.notes.some((n) => /No summary section/.test(n)))
  assert.ok(bare.notes.some((n) => /email/.test(n)))
  assert.ok(bare.notes.some((n) => /bullet/.test(n)))
  const withTable = scoreResume(resumeBackend + '\n| Skill | Years |\n|---|---|\n| AWS | 5 |\n', jobBackend)
  assert.ok(withTable.notes.some((n) => /Tables or images/.test(n)))
  assert.ok(withTable.score < scoreResume(resumeBackend, jobBackend).score)
})

test('splitSupported uses the alias-aware matcher', () => {
  const r = splitSupported(['postgresql', 'kubernetes', 'terraform', 'javascript'], 'Postgres, k8s, Node.js')
  assert.deepEqual(r.supported, ['postgresql', 'kubernetes'])
  assert.deepEqual(r.unsupported, ['terraform', 'javascript'])
})

test('achievableScore: weak fit would be skipped before any AI call', () => {
  const weak = achievableScore(resumeMarketing, jobBackend)
  const strong = achievableScore(resumeBackend, jobBackend)
  assert.ok(weak < 80, `weak achievable ${weak}`)
  assert.ok(strong >= 80, `strong achievable ${strong}`)
  // Achievable is never below the base score.
  assert.ok(achievableScore(resumeFrontend, jobFrontend) >= scoreResume(resumeFrontend, jobFrontend).score)
})

test('achievableScore gives full section points even to a sectionless base resume', () => {
  // Same facts as the strong backend resume, but plain text with no headings.
  const sectionless = resumeBackend
    .split('\n')
    .filter((l) => !/^#{1,6}\s/.test(l))
    .join('\n')
  assert.ok(scoreResume(sectionless, jobBackend).notes.some((n) => /No summary section/.test(n)))
  assert.equal(achievableScore(sectionless, jobBackend), achievableScore(resumeBackend, jobBackend))
  assert.ok(achievableScore(sectionless, jobBackend) >= 80)
  assert.ok(achievableScore(sectionless, jobBackend) > scoreResume(sectionless, jobBackend).score)
})

test('extractKeywords: capitalised tool at a bullet start is a keyword, ordinary words are not', () => {
  const terms = extractKeywords('Requirements:\n- Pulumi for infrastructure\n- Build APIs with care\n- Strong communication\n- Supabase or PlanetScale').map((k) => k.term)
  assert.ok(terms.includes('pulumi'), terms.join(', '))
  assert.ok(terms.includes('supabase'), terms.join(', '))
  assert.ok(terms.includes('planetscale'), terms.join(', '))
  for (const w of ['build', 'strong', 'communication']) assert.ok(!terms.includes(w), w)
  // Role words are noise.
  const roles = extractKeywords('Requirements:\n- Report to the Engineering Director and Product Manager\n- Work with the Lead Architect and Data Analyst').map((k) => k.term)
  for (const w of ['director', 'manager', 'architect', 'analyst', 'lead', 'engineering director', 'product manager']) {
    assert.ok(!roles.includes(w), `${w} in ${roles.join(', ')}`)
  }
})

test('findUnsupportedClaims catches a fabricated skill', () => {
  const claims = findUnsupportedClaims(tailoredFabricated, resumeFrontend, jobFrontend)
  assert.deepEqual([...claims].sort(), ['kubernetes', 'terraform'])
  assert.deepEqual(findUnsupportedClaims(tailoredClean, resumeFrontend, jobFrontend), [])
  // An alias of a supported skill is not a fabrication.
  assert.deepEqual(findUnsupportedClaims('Tuned PostgreSQL', 'Tuned Postgres', 'Requirements:\n- PostgreSQL'), [])
})

test('findUnsupportedClaims catches a dictionary skill the job post never mentions', () => {
  assert.ok(!hasTerm(jobFrontend, 'kafka'))
  const invented = tailoredClean.replace('- Other: GraphQL', '- Other: Kafka, Salesforce, GraphQL')
  const claims = findUnsupportedClaims(invented, resumeFrontend, jobFrontend)
  assert.deepEqual(claims, ['kafka', 'salesforce'])
  // Union with job keywords, de-duplicated, job keywords first.
  const both = findUnsupportedClaims(tailoredFabricated + '\nAlso Kafka and k8s.', resumeFrontend, jobFrontend)
  assert.deepEqual(both, ['kubernetes', 'terraform', 'kafka'])
  // Same capitalisation safeguards: English words are not skills.
  assert.deepEqual(findUnsupportedClaims('# A\n- Go-to-market plans; we fix rust on spring bikes and excel at it', '# A', ''), [])
  assert.deepEqual(findUnsupportedClaims('# A\n- Services in Go', '# A', ''), ['go'])
  // Alias of a supported skill is fine even outside the job post.
  assert.deepEqual(findUnsupportedClaims('Ran k8s clusters', 'Ran Kubernetes clusters', ''), [])
})

test('catch-all: tools outside the dictionary and the job post are caught', () => {
  const job = 'Requirements:\n- React\n- TypeScript'
  const base = '# A\n## Skills\n- React, TypeScript'
  const tools = ['Pulumi', 'Supabase', 'Prisma', 'Remix', 'Vitest', 'Storybook', 'Deno', 'Bun', 'Zod', 'Drizzle', 'Turborepo', 'Vercel', 'PlanetScale']
  for (const tool of tools) {
    assert.deepEqual(findUnsupportedClaims(`# A\n## Skills\n- React, TypeScript, ${tool}`, base, job), [tool.toLowerCase()], tool)
  }
  // Anywhere: bullet start, mid-sentence, after a colon, in the cover note.
  assert.deepEqual(findUnsupportedClaims('# A\n- Pulumi for infrastructure', '# A', ''), ['pulumi'])
  assert.deepEqual(findUnsupportedClaims('# A\n- Shipped the site on Vercel', '# A\n- Shipped the site', ''), ['vercel'])
  assert.deepEqual(findUnsupportedClaims('# A\n- Tools: tRPC and Bun', '# A', ''), ['trpc', 'bun'])
  // Supported when the base has it (case-insensitive) and ordinary resume
  // words, the name, contact line, months, degrees, title and company pass.
  assert.deepEqual(findUnsupportedClaims('# A\n- Pulumi stacks', '# A\n- pulumi', ''), [])
  const tailored = [
    '# Sam Okafor',
    'sam@example.com | +1 555 014 4410 | Portland, OR | github.com/samokafor',
    '## Summary',
    'Designed and Delivered features. Led releases in March 2021.',
    '## Education',
    '### B.S. Information Science, Oregon State University',
    '---COVER NOTE---',
    'Thanks! I would love to join Lumen Health as a Frontend Engineer.',
  ].join('\n')
  const baseResume = '# Sam Okafor\nsam.okafor@example.com | +1 555 014 4410 | Portland, OR\nDesigned features, led releases (2021).\nB.S. Information Science, Oregon State University'
  assert.deepEqual(findUnsupportedClaims(tailored, baseResume, '', { jobTitle: 'Frontend Engineer', company: 'Lumen Health' }), [])
  // Without options, the job post's first two lines (title, company) are used.
  assert.deepEqual(findUnsupportedClaims(tailored, baseResume, 'Frontend Engineer\nLumen Health, Seattle\nRequirements:\n- React'), [])
  // E-mail, URL and phone are stripped (a changed e-mail is not a skill), but a
  // tool hidden on the contact line is still caught.
  assert.deepEqual(findUnsupportedClaims('# Sam Okafor\nsam@other.dev | Portland, OR | Pulumi', baseResume, ''), ['pulumi'])
  // The real clean draft has zero findings.
  assert.deepEqual(findUnsupportedClaims(tailoredClean, resumeFrontend, jobFrontend, { jobTitle: 'Frontend Engineer, Growth', company: 'Lumen Health' }), [])
})

test('findUnsupportedNumbers catches numbers written as words and multipliers', () => {
  assert.deepEqual(findUnsupportedNumbers('Grew revenue fifteen percent', 'Grew revenue'), ['number fifteen percent'])
  assert.deepEqual(findUnsupportedNumbers('Grew revenue five per cent', 'Grew revenue'), ['number five per cent'])
  assert.deepEqual(findUnsupportedNumbers('Managed twenty million in spend', 'Managed spend'), ['number twenty million'])
  assert.deepEqual(findUnsupportedNumbers('Hired a dozen engineers', 'Hired engineers'), ['number a dozen'])
  assert.deepEqual(findUnsupportedNumbers('Doubled signups and tripled revenue', 'Grew signups'), ['number doubled', 'number tripled'])
  assert.deepEqual(findUnsupportedNumbers('Made builds 3x faster', 'Made builds faster'), ['number 3x'])
  assert.deepEqual(findUnsupportedNumbers('Made builds 10x faster', 'Made builds faster'), ['number 10x'])
  assert.deepEqual(findUnsupportedNumbers('Halved costs', 'Cut costs'), ['number halved'])
  assert.deepEqual(findUnsupportedNumbers('Cut costs 5 percent', 'Cut costs'), ['number 5%'])
  // Supported in either form.
  assert.deepEqual(findUnsupportedNumbers('Grew revenue fifteen percent', 'Grew revenue 15%'), [])
  assert.deepEqual(findUnsupportedNumbers('Grew revenue 15%', 'Grew revenue by fifteen percent'), [])
  assert.deepEqual(findUnsupportedNumbers('Managed twenty million in spend', 'Managed $20M in spend'), [])
  assert.deepEqual(findUnsupportedNumbers('Managed 20 million in spend', 'Managed twenty million in spend'), [])
  assert.deepEqual(findUnsupportedNumbers('Hired 12 engineers', 'Hired a dozen engineers'), [])
  assert.deepEqual(findUnsupportedNumbers('Doubled signups', 'Grew signups 2x'), [])
  assert.deepEqual(findUnsupportedNumbers('Made builds 2x faster', 'Doubled build speed'), [])
  // A lone small number word is ignored, like a single digit...
  assert.deepEqual(findUnsupportedNumbers('Shipped three releases and one migration', 'Shipped releases'), [])
  // ...unless it gives the size of what the candidate led or managed.
  assert.deepEqual(findUnsupportedNumbers('Led three teams and one migration', 'Led teams'), ['number led three'])
})

test('findUnsupportedNumbers catches invented metrics and dates', () => {
  assert.deepEqual(findUnsupportedNumbers('Raised bookings 35%', 'Raised bookings a lot'), ['number 35%'])
  assert.deepEqual(findUnsupportedNumbers('Led the team since 2019', 'Led the team since 2020'), ['number 2019'])
  assert.deepEqual(findUnsupportedNumbers('Cut costs 5%', 'Cut costs'), ['number 5%'])
  // Numbers in the base pass, with or without thousands separators.
  assert.deepEqual(findUnsupportedNumbers('Served 1,200 clinics and 45000 users', 'Served 1200 clinics and 45,000 users'), [])
  assert.deepEqual(findUnsupportedNumbers('Grew 35% in 2021', 'grew 35 percent (2021)'), [])
  // Single digits without % are ignored.
  assert.deepEqual(findUnsupportedNumbers('Managed 3 teams', 'Managed three teams'), [])
  // De-duplicated, order of appearance.
  assert.deepEqual(findUnsupportedNumbers('99% then 2015 then 99%', ''), ['number 99%', 'number 2015'])
  assert.deepEqual(findUnsupportedNumbers('', ''), [])
  // The real fixtures: clean and fabricated drafts invent no numbers.
  assert.deepEqual(findUnsupportedNumbers(tailoredClean, resumeFrontend), [])
  assert.deepEqual(findUnsupportedNumbers(tailoredFabricated, resumeFrontend), [])
})

test('requirementsExcerpt keeps requirement lines and respects maxChars', () => {
  const ex = requirementsExcerpt(jobBackend, 2500)
  assert.ok(ex.length <= 2500)
  assert.ok(ex.includes('Strong PostgreSQL experience'))
  assert.ok(ex.includes('Design and build REST APIs'))
  assert.ok(!ex.includes('401k'), 'benefits are not requirements')
  assert.ok(!ex.includes('Equal Opportunity'))
  assert.ok(!ex.includes('payment reconciliation software for mid-size'), 'about-us is not a requirement')

  const small = requirementsExcerpt(jobBackend, 200)
  assert.ok(small.length <= 200)
  // Cut at a line boundary: every line of the excerpt is a whole job line.
  const jobLines = new Set(jobBackend.split('\n').map((l) => l.trim()))
  for (const line of small.split('\n')) assert.ok(jobLines.has(line), `partial line: ${line}`)

  // Numbered and "•" bullets from HTML-to-text conversion.
  const fe = requirementsExcerpt(jobFrontend, 2500)
  assert.ok(fe.includes('Build product features in React'))
  assert.ok(fe.includes('3+ years building web apps'))
  assert.ok(!fe.includes('Competitive salary'))

  // No structure: falls back to the head of the text, still capped.
  const plain = 'We need a data analyst who knows SQL.\nYou will build dashboards in Tableau.\nThis is a long line. '.repeat(20)
  const head = requirementsExcerpt(plain, 120)
  assert.ok(head.length <= 120 && head.length > 0)
  assert.ok(head.startsWith('We need a data analyst'))
})

test('findUnsupportedNumbers: vague counts need the same word, or a matching figure, in the base resume', () => {
  assert.deepEqual(unsupportedNumbers('Migrated dozens of services to EKS', resumeBackend), ['number dozens'])
  assert.deepEqual(unsupportedNumbers('Ran hundreds of services', resumeBackend), ['number hundreds'])
  // "3 million card transactions" backs "millions".
  assert.deepEqual(unsupportedNumbers('Matched millions of card transactions', resumeBackend), [])
  assert.deepEqual(unsupportedNumbers('Served thousands of merchants', '- Served 4K merchants'), [])
  assert.deepEqual(unsupportedNumbers('Served thousands of merchants', '- Served many merchants'), ['number thousands'])
  assert.deepEqual(unsupportedNumbers(tailoredVague, resumeBackend), ['number dozens'])
})

test('findDroppedNumbers: figures of the base bullets that the tailored resume left out', () => {
  assert.deepEqual(findDroppedNumbers(tailoredVague, resumeBackend), [
    '3 million', '4', '900', '120', '12', '35%', 'halving', '22%', '40%', '85%',
  ])
  assert.deepEqual(findDroppedNumbers(resumeBackend, resumeBackend), [])
  // The same value written another way counts as kept.
  assert.deepEqual(
    findDroppedNumbers('Cut load by 35 percent for 3M users and doubled throughput', '- Cut load by 35% for 3 million users, 2x throughput'),
    [],
  )
  // Headings and the contact line are left to the structure check.
  assert.deepEqual(findDroppedNumbers('# Name', '# Name\n\nname@example.com | +1 555 010 2233\n\n### Engineer, Acme (2019 - 2021)'), [])
  // "p95", "EC2" and "S3" are names, not figures.
  assert.deepEqual(findDroppedNumbers('Tuned latency', '- Tuned p95 latency on EC2 and S3'), [])
})

test('restoreKeywordCase: keywords get the base resume\'s capitals back', () => {
  const terms = ['typescript', 'node.js', 'rest api', 'github actions', 'ci/cd', 'postgresql', 'aws', 'eks', 'observability', 'agile']
  const text = 'Built **typescript** and node.js services, rest api design, github actions ci/cd, postgresql on aws eks, strong observability, agile teams'
  assert.equal(
    restoreKeywordCase(text, resumeBackend, terms),
    'Built **TypeScript** and Node.js services, REST API design, GitHub Actions CI/CD, PostgreSQL on AWS EKS, strong observability, Agile teams',
  )
  // A capital that only starts a line, bullet or label proves nothing.
  assert.equal(restoreKeywordCase('ran data pipelines', '- Data: Postgres', ['data']), 'ran data pipelines')
  // Words the AI already wrote with capitals are left alone.
  assert.equal(restoreKeywordCase('Typescript', resumeBackend, ['typescript']), 'Typescript')
  // Case-sensitive names are never touched.
  assert.equal(restoreKeywordCase('go to production', '- Wrote services in Go', ['go']), 'go to production')
  // A term on its own gives the spelling shown to the AI.
  assert.equal(restoreKeywordCase('github actions', resumeBackend, ['github actions']), 'GitHub Actions')
})

// ---------------------------------------------------------------------------
// Truthfulness gaps: small numbers, degrees, titles, certifications, answers
// ---------------------------------------------------------------------------

const acmeOpts = { jobTitle: 'Software Engineer', company: 'Acme' }
const vagueResume = tailoredVague.split('---COVER NOTE---')[0]

test('findUnsupportedNumbers: small numbers that size experience or scope need the base resume', () => {
  const base = '# A\n## Summary\nEngineer with 5 years of experience and 4+ years in Python.\n- Mentored three junior engineers\n- Led a team of 4'
  assert.deepEqual(findUnsupportedNumbers('Engineer with 8 years of experience', base), ['number 8 years'])
  assert.deepEqual(findUnsupportedNumbers('5+ years building APIs', '- 4 years building APIs'), ['number 5+ years'])
  assert.deepEqual(findUnsupportedNumbers('Led a team of 6', base), ['number team of 6'])
  assert.deepEqual(findUnsupportedNumbers('Managed 6 engineers', base), ['number 6 engineers'])
  assert.deepEqual(findUnsupportedNumbers('Had six direct reports', base), ['number six direct reports'])
  assert.deepEqual(findUnsupportedNumbers('Managed 7 and led eight', base), ['number managed 7', 'number led eight'])
  assert.deepEqual(findUnsupportedNumbers('Eight years of experience', base), ['number eight years'])
  assert.deepEqual(findUnsupportedNumbers('10 yrs in fintech', base), ['number 10 yrs'])
  // Years need the same number of years in the base, not just the number.
  assert.deepEqual(findUnsupportedNumbers('4 years of Go', '- Led a team of 4'), ['number 4 years'])
  // Supported in digits or words; other uses of small numbers stay ignored.
  assert.deepEqual(findUnsupportedNumbers('Engineer with five years of experience', base), [])
  assert.deepEqual(findUnsupportedNumbers('4 years in Python', base), [])
  assert.deepEqual(findUnsupportedNumbers('Mentored 3 junior engineers and led a team of four', base), [])
  assert.deepEqual(findUnsupportedNumbers('Led one of the largest migrations across 3 apps', base), [])
  assert.deepEqual(findUnsupportedNumbers('Managed twenty million in spend', 'Managed $20M in spend'), [])
  // No new findings on the real drafts and resumes.
  assert.deepEqual(findUnsupportedNumbers(tailoredClean, resumeFrontend), [])
  assert.deepEqual(findUnsupportedNumbers(tailoredVague, resumeBackend), ['number dozens'])
  for (const r of [resumeBackend, resumeFrontend, resumeMarketing]) assert.deepEqual(findUnsupportedNumbers(r, r), [])
})

test('findUnsupportedClaims: degrees the base resume does not hold', () => {
  const base = '# A\nBoston, MA\n## Education\n### B.S. Computer Science, State University (2018)'
  assert.deepEqual(findUnsupportedClaims('I hold an MBA and an M.S. in data science.', base, ''), ['degree MBA', 'degree M.S.'])
  assert.deepEqual(findUnsupportedClaims('I earned a PhD and a JD.', base, ''), ['degree PhD', 'degree JD'])
  assert.deepEqual(findUnsupportedClaims("I also have a master's degree and an associate's.", base, ''), ["degree master's", "degree associate's"])
  assert.deepEqual(findUnsupportedClaims('Master of Science, State University', base, ''), ['degree Master of Science'])
  // A state abbreviation in the base does not back an "MA" degree.
  assert.deepEqual(findUnsupportedClaims('I hold an MA.', base, ''), ['degree MA'])
  // The same degree written another way, or just its level, is supported.
  assert.deepEqual(findUnsupportedClaims('I hold a BS in Computer Science.', base, ''), [])
  assert.deepEqual(findUnsupportedClaims("I have a bachelor's degree in computer science.", base, ''), [])
  assert.deepEqual(findUnsupportedClaims('Bachelor of Science, Computer Science', base, ''), [])
  assert.deepEqual(findUnsupportedClaims('M.Sc. and B.S.N. holder', '# A\n- MS, Bachelor of Science in Nursing', ''), [])
  // Not degrees: milliseconds, "Ms.", MS Office, a state after a city, Scrum Master.
  const other = '# A\nBoston, MA\n- Cut p95 from 900 ms to 120 ms\n- Reported to Ms. Lee using MS Excel'
  assert.deepEqual(findUnsupportedClaims('Cut p95 from 900 ms to 120 ms in Boston, MA. Reported to Ms. Lee using MS Excel.', other, ''), [])
  // No new findings on the real drafts.
  assert.deepEqual(findUnsupportedClaims(tailoredClean, resumeFrontend, jobFrontend, { jobTitle: 'Frontend Engineer, Growth', company: 'Lumen Health' }), [])
  assert.deepEqual(findUnsupportedClaims(tailoredVague, resumeBackend, jobBackend, acmeOpts), [])
})

test('findUnsupportedClaims: seniority titles the base resume never uses', () => {
  const opts = { jobTitle: 'Senior Frontend Engineer', company: 'Lumen Health' }
  const claims = (text: string, o: object = opts) => findUnsupportedClaims(text, resumeFrontend, jobFrontend, o)
  assert.deepEqual(claims('## Summary\nSenior Frontend Engineer with 4 years of React.'), ['title Senior'])
  assert.deepEqual(claims('Senior frontend engineer with 4 years of React.', { jobTitle: 'Frontend Engineer, Growth', company: 'Lumen Health' }), ['title Senior'])
  assert.deepEqual(claims('I was the Lead Engineer on the booking flow.'), ['title Lead'])
  assert.deepEqual(claims('I was the tech lead for the booking flow.'), ['title Lead'])
  assert.deepEqual(claims('I am a Staff Engineer.'), ['title Staff'])
  assert.deepEqual(claims('Promoted to Principal Engineer.'), ['title Principal'])
  assert.deepEqual(claims('As Engineering Manager I ran the growth team.'), ['title Manager'])
  assert.deepEqual(claims('I served as Head of Frontend.'), ['title Head of'])
  assert.deepEqual(claims('I was Director of Engineering.'), ['title Director'])
  assert.deepEqual(claims('I was Vice President of Product.'), ['title VP'])
  assert.deepEqual(claims('I was Chief of Staff.'), ['title Chief'])
  // Quoting the target job's title is fine; so are other people's titles and the verb "lead".
  assert.deepEqual(claims('I am applying for the Senior Frontend Engineer role at Lumen Health.'), [])
  assert.deepEqual(
    claims('Dear Hiring Manager, I reported to the Engineering Manager, worked with senior engineers, presented to senior leadership and lead weekly demos.'),
    [],
  )
  // A base that uses the word supports it.
  assert.deepEqual(findUnsupportedClaims('Senior Software Engineer leading payments', resumeBackend, ''), [])
})

test('findUnsupportedClaims: certifications and licences need the base resume', () => {
  assert.deepEqual(findUnsupportedClaims('I am certified.', resumeBackend, ''), ['certified'])
  assert.deepEqual(findUnsupportedClaims('I am certified in Kubernetes.', resumeBackend, ''), ['certification kubernetes'])
  assert.deepEqual(findUnsupportedClaims('I am AWS certified.', resumeBackend, ''), ['certification aws'])
  assert.deepEqual(findUnsupportedClaims('I hold a certification in Python.', resumeBackend, ''), ['certification python'])
  assert.deepEqual(findUnsupportedClaims('I am licensed in Texas.', resumeBackend, ''), ['licensed'])
  assert.deepEqual(findUnsupportedClaims('I am a certified scrum master.', resumeBackend, ''), ['scrum', 'certification Scrum Master', 'certified'])
  // Known acronyms are caught even when the job title would hide them from the name check.
  assert.deepEqual(findUnsupportedClaims('I hold the PMP and ACLS.', resumeBackend, '', { jobTitle: 'Project Manager (PMP, ACLS)', company: 'X' }), [
    'certification PMP',
    'certification ACLS',
  ])
  // Supported by a base line that names the same thing next to a certification word.
  const base = '# A\n## Certifications\n- AWS Certified Solutions Architect - Associate\n- PMP (2021)\n- ACLS, BLS\n## Experience\n- Rotated TLS certificates'
  assert.deepEqual(findUnsupportedClaims('I am AWS certified and hold the PMP.', base, ''), [])
  assert.deepEqual(findUnsupportedClaims('Certified in ACLS and BLS.', base, ''), [])
  assert.deepEqual(findUnsupportedClaims('AWS Certified Solutions Architect', base, ''), [])
  assert.deepEqual(findUnsupportedClaims('Rotated TLS certificates every quarter.', base, ''), [])
  // But not a different one (here also an unsupported skill, reported once).
  assert.deepEqual(findUnsupportedClaims('I am certified in Kubernetes.', base, ''), ['kubernetes'])
  assert.deepEqual(findUnsupportedClaims('I am certified in Kafka.', base + '\n- Kafka consumers', ''), ['certification kafka'])
})

test('findUnsupportedClaims: a "why this company" answer may name the company\'s field, not claim it', () => {
  const job = 'Senior Backend Engineer\nGlobex Health\nGlobex Health builds healthcare software for clinics.\nRequirements:\n- Node.js and PostgreSQL\n- Experience with Epic integrations'
  const opts = { jobTitle: 'Senior Backend Engineer', company: 'Globex Health', question: 'Why do you want to work at Globex Health?' }
  const answer = 'Healthcare is a field I care about, and Globex Health builds software that helps clinics every day.'
  // Without the question (or for another question) "healthcare" is a claim, as before.
  assert.deepEqual(findUnsupportedClaims(answer, resumeBackend, job, { jobTitle: opts.jobTitle, company: opts.company }), ['healthcare'])
  assert.deepEqual(findUnsupportedClaims(answer, resumeBackend, job, { ...opts, question: 'Tell us about a project you are proud of' }), ['healthcare'])
  for (const q of [opts.question, 'Why do you want to work here?', 'Why Globex Health?', 'What interests you about this role?', 'Why are you interested in this position? *']) {
    assert.deepEqual(findUnsupportedClaims(answer, resumeBackend, job, { ...opts, question: q }), [], q)
  }
  // Claims about the candidate are still checked in such answers.
  assert.deepEqual(findUnsupportedClaims('I want to join Globex Health because I have built Epic integrations for clinics.', resumeBackend, job, opts), ['epic'])
  assert.deepEqual(
    findUnsupportedClaims('I want to join Globex Health because my background is in Healthcare, and I hold an MBA.', resumeBackend, job, opts),
    ['healthcare', 'degree MBA'],
  )
  assert.deepEqual(findUnsupportedClaims('Healthcare matters to me; I am a certified Lead Engineer.', resumeFrontend, job, opts), ['title Lead', 'certified'])
  assert.deepEqual(findUnsupportedClaims('Healthcare matters to me, and the Senior Backend Engineer role fits.', resumeFrontend, job, opts), [])
})

test('restoreFigureSpelling: figures go back to the base resume\'s spelling', () => {
  assert.equal(restoreFigureSpelling('Designed APIs used by four internal teams', resumeBackend), 'Designed APIs used by 4 internal teams')
  assert.equal(restoreFigureSpelling('Moved twelve services to Kubernetes', resumeBackend), 'Moved 12 services to Kubernetes')
  assert.equal(restoreFigureSpelling('reducing database load by 35 %', resumeBackend), 'reducing database load by 35%')
  assert.equal(restoreFigureSpelling('reducing database load by 35 percent', resumeBackend), 'reducing database load by 35%')
  assert.equal(restoreFigureSpelling('reducing load by thirty-five percent', resumeBackend), 'reducing load by 35%')
  // Number words the base spells too, other uses of a number, and phrases that are not figures stay.
  assert.equal(restoreFigureSpelling('Mentored three junior engineers', resumeBackend), 'Mentored three junior engineers')
  assert.equal(restoreFigureSpelling('Owned four services', resumeBackend), 'Owned four services')
  assert.equal(restoreFigureSpelling('One of the first hires, in a team of one', '- Built 1 service\n- 1 of 3 founders'), 'One of the first hires, in a team of one')
  assert.equal(restoreFigureSpelling('grew 35 percent', 'grew 35 percent and 35%'), 'grew 35 percent')
  for (const [draft, base] of [[resumeBackend, resumeBackend], [resumeMarketing, resumeMarketing], [tailoredClean, resumeFrontend], [tailoredVague, resumeBackend]]) {
    assert.equal(restoreFigureSpelling(draft, base), draft)
  }
})

test('findMovedClaims: a skill moved under a different role is caught', () => {
  const moved = resumeBackend.replace(
    '- Wrote unit tests with Jest and raised coverage from 40% to 85%',
    '- Wrote unit tests with Jest and raised coverage from 40% to 85%\n- Built Helm charts for the order services',
  )
  assert.deepEqual(findMovedClaims(moved, resumeBackend), ['moved "helm" to "Software Engineer, Cartwheel Commerce (2018 - 2021)"'])
  const base = '# A\n## Experience\n### Analyst, Acme (2019 - 2021)\n- Built Epic reports\n### Analyst, Beta (2021 - 2023)\n- Built dashboards in Tableau\n## Skills\n- SQL, Kafka'
  const epic = base.replace('- Built dashboards in Tableau', '- Built dashboards in Tableau\n- Built Epic reports for clinics')
  assert.deepEqual(findMovedClaims(epic, base), ['moved "epic" to "Analyst, Beta (2021 - 2023)"'])
  // A term the base has only in the skills list, or under the same role, is not moved.
  assert.deepEqual(findMovedClaims(base.replace('in Tableau', 'in Tableau fed by Kafka'), base), [])
  assert.deepEqual(findMovedClaims(base.replace('- Built Epic reports\n', '- Built Epic reports with SQL\n'), base), [])
  // The real drafts and resumes: nothing moved.
  assert.deepEqual(findMovedClaims(resumeBackend, resumeBackend), [])
  assert.deepEqual(findMovedClaims(resumeMarketing, resumeMarketing), [])
  assert.deepEqual(findMovedClaims(tailoredClean, resumeFrontend), [])
  assert.deepEqual(findMovedClaims(tailoredFabricated, resumeFrontend), [])
  assert.deepEqual(findMovedClaims(tailoredVague, resumeBackend), [])
  assert.deepEqual(findMovedClaims(vagueResume, resumeBackend), [])
})
