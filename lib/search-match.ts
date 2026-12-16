// Which scraped jobs match a Search: role relevance and country. Pure, no imports.

export interface MatchableJob {
  title: string
  location: string
  description: string
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** True when `phrase` stands on its own in `text` ("in" is not in "berlin"). */
export function hasPhrase(text: string, phrase: string): boolean {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(phrase)}(?![\\p{L}\\p{N}])`, 'iu').test(text)
}

const SPELLED_OUT: Record<string, string[]> = {
  ai: ['artificial intelligence'],
  ml: ['machine learning'],
  qa: ['quality assurance', 'quality engineer', 'software tester', 'test engineer'],
}

// Short words (AI, QA, Go, C#) must stand alone; longer ones also match inside
// a word, so "engineer" finds "engineering".
function hasKeyword(text: string, keyword: string): boolean {
  if ((SPELLED_OUT[keyword] || []).some((name) => hasPhrase(text, name))) return true
  return keyword.length <= 3 ? hasPhrase(text, keyword) : text.includes(keyword)
}

const FILLER = new Set(['a', 'an', 'and', 'or', 'the', 'of', 'for', 'in', 'at', 'to', 'with'])

export function roleKeywords(role: string): string[] {
  const words = role.toLowerCase().split(/[\s,/|()&-]+/).filter(Boolean)
  const useful = words.filter((w) => !FILLER.has(w))
  return useful.length ? useful : words
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#039': "'", '#x27': "'" }

/** Job sites send "R&amp;D"; show "R&D". */
export function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#0?39|#x27);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all)
}

/** Relevance of a job to the searched role; 0 means it does not match. */
export function scoreJob(job: MatchableJob, role: string): number {
  const keywords = roleKeywords(role)
  if (!keywords.length) return 0
  const title = job.title.toLowerCase()
  const fullText = `${title} ${String(job.description || '').toLowerCase()}`

  if (hasPhrase(title, role.trim().toLowerCase())) return 100
  const inTitle = keywords.filter((k) => hasKeyword(title, k)).length
  if (inTitle === keywords.length) return 80
  const allInText = keywords.every((k) => hasKeyword(fullText, k))
  if (inTitle / keywords.length >= 0.6) return 60 + (inTitle / keywords.length) * 20
  if (allInText) return inTitle > 0 ? 40 : 20
  return 0
}

// Names that mean a country outright.
const COUNTRY_NAMES: Record<string, string[]> = {
  'united states': ['united states', 'usa', 'u.s.', 'u.s.a.'],
  'united kingdom': ['united kingdom', 'uk', 'u.k.', 'great britain', 'england', 'scotland', 'wales', 'northern ireland'],
  canada: ['canada'],
  germany: ['germany', 'deutschland'],
  australia: ['australia'],
  india: ['india'],
  france: ['france'],
  netherlands: ['netherlands', 'nederland', 'holland'],
  singapore: ['singapore'],
  japan: ['japan'],
  brazil: ['brazil', 'brasil'],
  ireland: ['ireland'],
  sweden: ['sweden'],
  switzerland: ['switzerland', 'schweiz'],
  uae: ['uae', 'united arab emirates'],
  spain: ['spain', 'españa'],
  italy: ['italy', 'italia'],
  poland: ['poland', 'polska'],
}

// States, regions and cities, used when no country is named.
const COUNTRY_PLACES: Record<string, string[]> = {
  'united states': ['alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming', 'nyc', 'san francisco', 'bay area', 'los angeles', 'san diego', 'seattle', 'boston', 'chicago', 'austin', 'denver', 'atlanta', 'dallas', 'houston', 'philadelphia', 'miami'],
  'united kingdom': ['london', 'manchester', 'birmingham', 'leeds', 'glasgow', 'liverpool', 'edinburgh', 'bristol', 'cambridge'],
  canada: ['ontario', 'quebec', 'british columbia', 'alberta', 'manitoba', 'saskatchewan', 'nova scotia', 'toronto', 'vancouver', 'montreal', 'calgary', 'ottawa'],
  germany: ['berlin', 'munich', 'münchen', 'hamburg', 'frankfurt', 'cologne', 'köln', 'stuttgart', 'düsseldorf', 'bayern'],
  australia: ['new south wales', 'queensland', 'western australia', 'south australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide'],
  india: ['maharashtra', 'karnataka', 'delhi', 'new delhi', 'tamil nadu', 'telangana', 'mumbai', 'bangalore', 'bengaluru', 'hyderabad', 'chennai', 'pune', 'gurugram', 'gurgaon', 'noida', 'kolkata'],
  france: ['paris', 'lyon', 'marseille', 'toulouse', 'bordeaux', 'île-de-france'],
  netherlands: ['amsterdam', 'rotterdam', 'the hague', 'utrecht', 'eindhoven'],
  japan: ['tokyo', 'osaka', 'kyoto'],
  brazil: ['são paulo', 'rio de janeiro', 'brasília'],
  ireland: ['dublin', 'cork', 'galway'],
  sweden: ['stockholm', 'gothenburg', 'malmö'],
  switzerland: ['zurich', 'zürich', 'geneva', 'basel', 'bern', 'lausanne'],
  uae: ['dubai', 'abu dhabi', 'sharjah'],
  spain: ['madrid', 'barcelona', 'seville', 'valencia'],
  italy: ['rome', 'milan', 'naples', 'turin'],
  poland: ['warsaw', 'krakow', 'kraków', 'wroclaw', 'wrocław', 'gdansk', 'gdańsk'],
}

const EUROPE = ['united kingdom', 'germany', 'france', 'netherlands', 'ireland', 'sweden', 'switzerland', 'spain', 'italy', 'poland']
const REGIONS: Record<string, string[]> = {
  europe: EUROPE,
  eu: EUROPE.filter((c) => c !== 'united kingdom' && c !== 'switzerland'),
  emea: [...EUROPE, 'uae'],
  dach: ['germany', 'switzerland'],
  apac: ['australia', 'india', 'singapore', 'japan'],
  asia: ['india', 'singapore', 'japan'],
  latam: ['brazil'],
  'latin america': ['brazil'],
  'south america': ['brazil'],
  'north america': ['united states', 'canada'],
  americas: ['united states', 'canada', 'brazil'],
}

// Countries we do not offer as a filter, so "Remote - Mexico" is not "Remote".
const OTHER_COUNTRIES = ['mexico', 'argentina', 'colombia', 'chile', 'peru', 'portugal', 'austria', 'belgium', 'denmark', 'norway', 'finland', 'czech republic', 'czechia', 'romania', 'bulgaria', 'hungary', 'greece', 'ukraine', 'serbia', 'croatia', 'lithuania', 'latvia', 'estonia', 'turkey', 'israel', 'egypt', 'south africa', 'nigeria', 'kenya', 'china', 'hong kong', 'taiwan', 'south korea', 'philippines', 'vietnam', 'indonesia', 'malaysia', 'thailand', 'pakistan', 'bangladesh', 'sri lanka', 'new zealand', 'saudi arabia', 'qatar']

const STATE_CODES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC'
// ", TX" or a whole "US"; capitals only, so ordinary words never count.
const STATE_RE = new RegExp(`,\\s*(${STATE_CODES})(?![A-Za-z])`)
const US_RE = /(^|[^A-Za-z])US(?![A-Za-z])/
// These codes are also countries (Canada, Germany, India): the city decides.
const SHARED_CODES = new Set(['CA', 'DE', 'IN'])

const listed = (text: string, table: Record<string, string[]>) =>
  Object.keys(table).filter((k) => table[k].some((name) => hasPhrase(text, name)))

/** Countries a location text points at. 'other' is a country we do not list; empty means unknown. */
export function countriesOf(location: string): string[] {
  const named = listed(location, COUNTRY_NAMES)
  if (US_RE.test(location) && !named.includes('united states')) named.push('united states')
  if (OTHER_COUNTRIES.some((c) => hasPhrase(location, c)) && !hasPhrase(location, 'new mexico')) named.push('other')
  if (named.length) return named

  const state = STATE_RE.exec(location)?.[1]
  if (state && !SHARED_CODES.has(state)) return ['united states']
  const places = listed(location, COUNTRY_PLACES)
  if (places.length) return places
  if (state) return ['united states']

  return Object.keys(REGIONS)
    .filter((r) => hasPhrase(location, r))
    .flatMap((r) => REGIONS[r])
}

/** Does a job's location fit the searched one? Remote jobs fit unless tied to another country. */
export function matchesLocation(job: { location: string }, wanted: string): boolean {
  const want = /^us$/i.test(wanted.trim()) ? 'United States' : wanted.trim()
  if (!want || /^other$/i.test(want) || hasPhrase(want, 'remote') || hasPhrase(want, 'any') || hasPhrase(want, 'anywhere')) return true
  const where = String(job.location || '').trim()
  if (!where || hasPhrase(where, want)) return true

  const jobCountries = countriesOf(where)
  const wantedCountries = countriesOf(want)
  // Only a search for a whole country accepts every place in that country.
  const isCountry = wantedCountries.some((c) => c === want.toLowerCase() || (COUNTRY_NAMES[c] || []).includes(want.toLowerCase()))
  if (isCountry && jobCountries.some((c) => c !== 'other' && wantedCountries.includes(c))) return true

  const open = ['remote', 'anywhere', 'worldwide', 'global'].some((w) => hasPhrase(where, w))
  if (!open) return false
  return !jobCountries.length || !wantedCountries.length || jobCountries.some((c) => c !== 'other' && wantedCountries.includes(c))
}
