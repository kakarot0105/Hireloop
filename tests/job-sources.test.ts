// Job sources: feed parsers against recorded samples and goldens, HTML to
// text, token validation, match score cases, and the fetcher with a fake
// fetch. No test touches the network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import {
  ATS_LIST,
  boardApiUrl,
  clearBoardCache,
  fetchBoard,
  fetchBoards,
  htmlToText,
  isValidToken,
  matchScore,
  parseAshby,
  parseFeed,
  parseGreenhouse,
  parseLever,
} from '../lib/job-sources.ts'
import type { Ats, Board, MatchPrefs } from '../lib/job-sources.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const feeds = path.join(here, 'fixtures', 'feeds')
const readJson = (name: string): unknown => JSON.parse(readFileSync(path.join(feeds, name), 'utf8'))

// The boards the fixtures were recorded from. Changing these changes the goldens.
const FIXTURE_BOARDS: Record<Ats, Board> = {
  greenhouse: { ats: 'greenhouse', token: 'discord' },
  lever: { ats: 'lever', token: 'binance', company: 'Binance' },
  ashby: { ats: 'ashby', token: 'ramp', company: 'Ramp' },
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

for (const ats of ATS_LIST) {
  test(`${ats}: parser output matches the golden file`, () => {
    const jobs = parseFeed(ats, readJson(`${ats}.json`), FIXTURE_BOARDS[ats])
    assert.deepEqual(jobs, readJson(`${ats}.expected.json`))
    assert.ok(jobs.length >= 3)
    for (const j of jobs) {
      assert.equal(j.ats, ats)
      assert.ok(j.title && j.externalId && j.company)
      assert.match(j.url, /^https:\/\//)
      assert.match(j.applyUrl, /^https:\/\//)
      assert.ok(j.postedAt === null || !Number.isNaN(Date.parse(j.postedAt)))
      assert.ok(j.description.length > 200 && j.description.length <= 20000)
      assert.doesNotMatch(j.description, /<\/?[a-z][^>]*>/i, 'description still has HTML tags')
      assert.doesNotMatch(j.description, /&(lt|gt|amp|quot|nbsp|#39);/, 'description still has entities')
    }
  })
}

test('greenhouse: company comes from company_name, applyUrl falls back to url', () => {
  const jobs = parseGreenhouse(readJson('greenhouse.json'), { ats: 'greenhouse', token: 'discord', company: 'Ignored' })
  assert.equal(jobs[0].company, 'Discord')
  assert.equal(jobs[0].applyUrl, jobs[0].url)
})

test('lever: remote workplaceType is shown in the location, lists are in the description', () => {
  const jobs = parseLever(readJson('lever.json'), FIXTURE_BOARDS.lever)
  const remote = jobs.find((j) => j.title === 'Web/App Test Engineer')
  assert.ok(remote)
  assert.equal(remote.location, 'Hong Kong (Remote)')
  assert.match(remote.description, /\nKey Responsibilities\n- Design and maintain/)
})

test('company falls back to board.company, then a tidy token', () => {
  const feed = [{ id: 'x', text: 'Engineer', hostedUrl: 'https://jobs.lever.co/acme-corp/x', categories: { location: 'Paris' } }]
  assert.equal(parseLever(feed, { ats: 'lever', token: 'acme-corp', company: 'ACME' })[0].company, 'ACME')
  assert.equal(parseLever(feed, { ats: 'lever', token: 'acme-corp' })[0].company, 'Acme Corp')
})

test('ashby: unlisted postings are skipped; workplaceType decides remote', () => {
  const base = { jobUrl: 'https://jobs.ashbyhq.com/a/1', descriptionPlain: 'Hello' }
  const jobs = parseAshby(
    {
      jobs: [
        { ...base, id: '1', title: 'Hidden', isListed: false },
        { ...base, id: '2', title: 'Hybrid one', location: 'NYC', isRemote: true, workplaceType: 'Hybrid' },
        { ...base, id: '3', title: 'Remote one', location: 'NYC', isRemote: false, workplaceType: 'Remote' },
        { ...base, id: '4', title: 'Old shape', location: 'NYC', isRemote: true },
        { ...base, id: '5', title: 'Nowhere', location: '', isRemote: true },
      ],
    },
    { ats: 'ashby', token: 'a' },
  )
  assert.deepEqual(
    jobs.map((j) => [j.title, j.location, j.applyUrl]),
    [
      ['Hybrid one', 'NYC', 'https://jobs.ashbyhq.com/a/1'],
      ['Remote one', 'NYC (Remote)', 'https://jobs.ashbyhq.com/a/1'],
      ['Old shape', 'NYC (Remote)', 'https://jobs.ashbyhq.com/a/1'],
      ['Nowhere', 'Remote', 'https://jobs.ashbyhq.com/a/1'],
    ],
  )
})

test('malformed input returns [] and never throws', () => {
  const board: Board = { ats: 'greenhouse', token: 'x' }
  const bad: unknown[] = [null, undefined, 42, 'jobs', [], {}, { jobs: 'nope' }, { jobs: null }, [null, 1, 'a']]
  for (const ats of ATS_LIST) {
    for (const input of bad) {
      assert.deepEqual(parseFeed(ats, input, board), [], `${ats} ${JSON.stringify(input)}`)
    }
  }
  assert.deepEqual(parseFeed('workday' as Ats, { jobs: [] }, board), [])
})

test('items without a title or an http(s) URL are skipped; bad dates become null', () => {
  const board: Board = { ats: 'greenhouse', token: 'x' }
  const jobs = parseGreenhouse(
    {
      jobs: [
        { id: 1, title: '', absolute_url: 'https://x.test/1' },
        { id: 2, title: 'No url' },
        { id: 3, title: 'Script url', absolute_url: 'javascript:alert(1)' },
        { id: 4, title: 'Ftp url', absolute_url: 'ftp://x.test/4' },
        { id: 5, title: '  Good   one ', absolute_url: 'https://x.test/5', updated_at: 'not a date', location: 'oops' },
        { id: 6, title: { nested: true }, absolute_url: 'https://x.test/6' },
      ],
    },
    board,
  )
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].title, 'Good one')
  assert.equal(jobs[0].externalId, '5')
  assert.equal(jobs[0].postedAt, null)
  assert.equal(jobs[0].location, '')
  assert.equal(jobs[0].company, 'X')
})

test('lever createdAt (epoch ms) becomes ISO; a bad applyUrl falls back to url', () => {
  const jobs = parseLever(
    [{ id: 'a', text: 'Role', hostedUrl: 'https://jobs.lever.co/x/a', applyUrl: 'javascript:x', createdAt: 0 }],
    { ats: 'lever', token: 'x' },
  )
  assert.equal(jobs[0].postedAt, '1970-01-01T00:00:00.000Z')
  assert.equal(jobs[0].applyUrl, 'https://jobs.lever.co/x/a')
})

test('description is capped at 20,000 characters', () => {
  const long = '<p>' + 'word '.repeat(10000) + '</p>'
  const jobs = parseGreenhouse({ jobs: [{ id: 1, title: 'T', absolute_url: 'https://x.test/1', content: long }] }, { ats: 'greenhouse', token: 'x' })
  assert.equal(jobs[0].description.length <= 20000, true)
  assert.ok(jobs[0].description.length > 19990)
})

// ---------------------------------------------------------------------------
// htmlToText
// ---------------------------------------------------------------------------

test('htmlToText decodes entity-escaped HTML (Greenhouse) before stripping tags', () => {
  const escaped = '&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;One&lt;/li&gt;&lt;li&gt;Two &amp;lt;3&lt;/li&gt;&lt;/ul&gt;&lt;p&gt;&amp;nbsp;&lt;/p&gt;&lt;p&gt;Bye&lt;/p&gt;'
  assert.equal(htmlToText(escaped), 'Hello & welcome\n\n- One\n- Two <3\n\nBye')
})

test('htmlToText keeps list items as "- " lines and headings/paragraphs as breaks', () => {
  const html = '<h2>About</h2><p>We build\n   things.<br>Line two</p>\n<ul>\n  <li><p>First</p></li>\n  <li>Second</li>\n</ul><div>After</div>'
  assert.equal(htmlToText(html), 'About\n\nWe build things.\nLine two\n\n- First\n- Second\n\nAfter')
})

test('htmlToText decodes numeric and named entities once, leaves unknown ones', () => {
  assert.equal(htmlToText('<p>It&#39;s &#x2014; &rsquo;ok&rsquo; &amp;lt; &bogus; 5 &lt; 6</p>'), "It's — ’ok’ &lt; &bogus; 5 < 6")
})

test('htmlToText drops script and style blocks and collapses blank runs', () => {
  assert.equal(htmlToText('<style>p{color:red}</style><p>A</p><p></p><p></p><script>x()</script><p>B</p>'), 'A\n\nB')
  assert.equal(htmlToText(''), '')
})

// ---------------------------------------------------------------------------
// Tokens and URLs
// ---------------------------------------------------------------------------

test('isValidToken accepts slugs and rejects anything that could change the URL', () => {
  for (const ok of ['discord', 'acme-corp', 'Acme_2', 'a', 'x'.repeat(64)]) assert.equal(isValidToken(ok), true, ok)
  for (const bad of ['../x', 'a/b', 'a?b', 'a#b', 'a b', 'a%2Fb', 'a.b', '..', '-a', '', 'x'.repeat(65), 'evil.com@x']) {
    assert.equal(isValidToken(bad), false, bad)
  }
  assert.equal(isValidToken(undefined as unknown as string), false)
})

test('boardApiUrl builds the three feed URLs and throws on a bad token', () => {
  assert.equal(boardApiUrl({ ats: 'greenhouse', token: 'discord' }), 'https://boards-api.greenhouse.io/v1/boards/discord/jobs?content=true')
  assert.equal(boardApiUrl({ ats: 'lever', token: 'binance' }), 'https://api.lever.co/v0/postings/binance?mode=json')
  assert.equal(boardApiUrl({ ats: 'ashby', token: 'ramp' }), 'https://api.ashbyhq.com/posting-api/job-board/ramp')
  assert.throws(() => boardApiUrl({ ats: 'lever', token: '../x' }), /Invalid board token/)
  assert.throws(() => boardApiUrl({ ats: 'nope' as Ats, token: 'x' }), /Unknown ATS/)
})

// ---------------------------------------------------------------------------
// matchScore
// ---------------------------------------------------------------------------

interface MatchCase {
  name: string
  job: { title: string; location: string }
  prefs: MatchPrefs
  expected: number
}

test('matchScore matches every case in match-cases.json exactly', () => {
  const cases = readJson('match-cases.json') as MatchCase[]
  assert.ok(cases.length >= 10)
  for (const c of cases) {
    assert.equal(matchScore(c.job, c.prefs), c.expected, c.name)
  }
})

test('matchScore: thresholds against the default min_match of 60', () => {
  const prefs: MatchPrefs = { targetRole: 'Data Engineer', locations: ['San Francisco'], remoteOk: false, excludeSeniority: ['senior', 'staff', 'lead'] }
  assert.ok(matchScore({ title: 'Data Engineer', location: 'San Francisco Bay Area' }, prefs) >= 60)
  assert.ok(matchScore({ title: 'Data Engineer', location: 'Australia' }, prefs) < 60)
  assert.ok(matchScore({ title: 'Staff Data Engineer', location: 'San Francisco Bay Area' }, prefs) < 60)
  assert.ok(matchScore({ title: 'Team Lead, Data Engineering', location: 'San Francisco Bay Area' }, prefs) < 60)
})

test('matchScore: an excluded word in the target role itself does not exclude it', () => {
  const prefs: MatchPrefs = { targetRole: 'Marketing Manager', locations: ['New York'], remoteOk: false, excludeSeniority: ['Manager', 'Senior'] }
  assert.ok(matchScore({ title: 'Marketing Manager', location: 'New York, NY' }, prefs) >= 60)
  assert.ok(matchScore({ title: 'Senior Marketing Manager', location: 'New York, NY' }, prefs) < 60)
})

test('matchScore is an integer from 0 to 100 and tolerates odd prefs', () => {
  const odd = { targetRole: undefined, locations: null, remoteOk: false, excludeSeniority: undefined } as unknown as MatchPrefs
  const s = matchScore({ title: 'Anything', location: 'Anywhere' }, odd)
  assert.equal(Number.isInteger(s), true)
  assert.ok(s >= 0 && s <= 100)
})

// ---------------------------------------------------------------------------
// fetchBoard / fetchBoards (fake fetch only)
// ---------------------------------------------------------------------------

function fakeFetch(routes: Record<string, { status: number; body: unknown }>) {
  const calls: string[] = []
  const impl = (async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    const r = routes[url]
    if (!r) return new Response('not found', { status: 404 })
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { impl, calls }
}

const GH_URL = 'https://boards-api.greenhouse.io/v1/boards/discord/jobs?content=true'
const LV_URL = 'https://api.lever.co/v0/postings/binance?mode=json'

test('fetchBoard builds the URL, parses, and caches for 30 minutes', async () => {
  clearBoardCache()
  const { impl, calls } = fakeFetch({ [GH_URL]: { status: 200, body: readJson('greenhouse.json') } })
  let clock = 1_000_000
  const opts = { fetchImpl: impl, now: () => clock }

  const first = await fetchBoard(FIXTURE_BOARDS.greenhouse, opts)
  assert.deepEqual(calls, [GH_URL])
  assert.deepEqual(first, readJson('greenhouse.expected.json'))

  clock += 29 * 60 * 1000
  const second = await fetchBoard(FIXTURE_BOARDS.greenhouse, opts)
  assert.equal(calls.length, 1, 'second call within 30 minutes must not fetch')
  assert.deepEqual(second, first)

  clock += 2 * 60 * 1000 // 31 minutes after the first fetch
  await fetchBoard(FIXTURE_BOARDS.greenhouse, opts)
  assert.equal(calls.length, 2, 'after 31 minutes it fetches again')
})

test('fetchBoard throws on an HTTP error and does not cache it', async () => {
  clearBoardCache()
  const { impl, calls } = fakeFetch({ [LV_URL]: { status: 503, body: { error: 'down' } } })
  await assert.rejects(fetchBoard(FIXTURE_BOARDS.lever, { fetchImpl: impl }), /lever board "binance" returned HTTP 503/)
  await assert.rejects(fetchBoard(FIXTURE_BOARDS.lever, { fetchImpl: impl }), /HTTP 503/)
  assert.equal(calls.length, 2)
})

test('fetchBoard rejects an invalid token without fetching', async () => {
  clearBoardCache()
  const { impl, calls } = fakeFetch({})
  await assert.rejects(fetchBoard({ ats: 'greenhouse', token: 'a/b' }, { fetchImpl: impl }), /Invalid board token/)
  assert.equal(calls.length, 0)
})

test('fetchBoards reports a failed board in errors and still returns the others', async () => {
  clearBoardCache()
  const { impl } = fakeFetch({
    [GH_URL]: { status: 200, body: readJson('greenhouse.json') },
    [LV_URL]: { status: 200, body: readJson('lever.json') },
  })
  const missing: Board = { ats: 'ashby', token: 'gone' }
  const result = await fetchBoards([FIXTURE_BOARDS.greenhouse, missing, FIXTURE_BOARDS.lever], { fetchImpl: impl })
  const gh = readJson('greenhouse.expected.json') as unknown[]
  const lv = readJson('lever.expected.json') as unknown[]
  assert.equal(result.jobs.length, gh.length + lv.length)
  assert.equal(result.errors.length, 1)
  assert.deepEqual(result.errors[0].board, missing)
  assert.match(result.errors[0].error, /HTTP 404/)
})
