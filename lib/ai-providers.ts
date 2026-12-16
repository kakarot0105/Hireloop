// Free AI providers Autopilot can route to. Data only, no imports, so plain
// Node and the browser can both load it.
//
// Every base URL, model id and limit below was taken from the provider's docs
// (or a live check) on the date in `verified`. Free tiers change often: base
// URLs and model ids can be overridden per provider with AI_BASEURL_<ID>,
// AI_MODEL_STRONG_<ID> and AI_MODEL_FAST_<ID> (see lib/ai-router.ts).
//
// appsPerDay: one application is budgeted at 2 requests and 7,000 tokens, so
//   appsPerDay = floor(min(dailyRequests / 2, dailyTokens / 7000))
// using only the limits that are published (0 means not published and is left
// out of the min). Where neither limit is a daily number, the figure is a
// conservative estimate explained in `note`.
//
// Kilo is not a built-in provider: the brief assumed a keyless Kilo endpoint,
// but on 2026-12-14 the Kilo gateway (https://ai-gateway.kilo.ai/api/v1) needs
// an account key and publishes no free tier. Users with a Kilo key can enter it
// in the custom slot.

export type Tier = 'strong' | 'fast'

export interface ProviderInfo {
  id: string
  name: string
  /** OpenAI-style, ends before /chat/completions, no trailing slash. May contain {accountId} (Cloudflare). */
  baseUrl: string
  models: { strong: string | null; fast: string | null }
  /** Tiers this provider can serve. */
  tier: Tier[]
  signupUrl: string
  /** Three short steps to get a key. */
  steps: [string, string, string]
  /** 0 = not published / not a daily limit. */
  dailyRequests: number
  /** 0 = not published. */
  dailyTokens: number
  /** Honest estimate, see the formula above. */
  appsPerDay: number
  keyless: boolean
  /** True when the free tier may train on prompts or the policy is unknown. */
  trainsOnPrompts: boolean
  /** True = only used after the user ticks an explicit opt-in (Gemini). */
  optIn: boolean
  keyFormat: 'bearer' | 'accountId:token' | 'custom'
  /** Merged into the request body only while the default model id is in use. */
  extraBody?: Record<string, string | number | boolean>
  /** One or two honest sentences shown to the user. */
  note: string
  /** What was checked and when. */
  verified: string
}

/** Owner value for the shared starter pool in ai_usage_daily. */
export const SHARED_OWNER = '__shared__'

export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: { strong: 'openai/gpt-oss-120b', fast: 'openai/gpt-oss-20b' },
    tier: ['strong', 'fast'],
    signupUrl: 'https://console.groq.com/keys',
    steps: [
      'Sign in at console.groq.com (no card needed).',
      'Open API Keys and click Create API Key.',
      'Copy the key (starts with gsk_) and paste it here.',
    ],
    dailyRequests: 1000,
    dailyTokens: 200000,
    // min(1000 / 2, 200000 / 7000) = min(500, 28.6) -> 28
    appsPerDay: 28,
    keyless: false,
    trainsOnPrompts: false,
    optIn: false,
    keyFormat: 'bearer',
    // gpt-oss models reason before answering; keep that short to save tokens.
    extraBody: { reasoning_effort: 'low' },
    note:
      'Free tier: 1,000 requests and 200,000 tokens a day, 8,000 tokens and 30 requests a minute. Groq says it does not train on customer data.',
    verified:
      'docs 2026-12-14: limits and model ids from the Groq rate-limit and models pages; llama-3.3-70b-versatile and llama-3.1-8b-instant left the free tier on 2026-08-16.',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    models: { strong: 'meta/llama-3.3-70b-instruct', fast: 'meta/llama-3.1-8b-instruct' },
    tier: ['strong', 'fast'],
    signupUrl: 'https://build.nvidia.com',
    steps: [
      'Sign in at build.nvidia.com (no card needed).',
      'Open any model page and click Get API Key.',
      'Copy the key (starts with nvapi-) and paste it here.',
    ],
    dailyRequests: 0,
    dailyTokens: 0,
    // Not a daily allowance: a one-time credit pool, so no daily figure.
    appsPerDay: 0,
    keyless: false,
    trainsOnPrompts: true,
    optIn: false,
    keyFormat: 'bearer',
    note:
      'Not a daily allowance: you get a one-time pool of trial credits (about 1,000 at sign-up, more on request) that runs out. Training policy for the free trial is unclear.',
    verified:
      'docs 2026-12-14: base URL and model ids from build.nvidia.com; about 40 requests a minute is forum-reported, not official.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (free models)',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: { strong: 'nvidia/nemotron-3-ultra-550b-a55b:free', fast: 'liquid/lfm-3-1.7b:free' },
    tier: ['strong', 'fast'],
    signupUrl: 'https://openrouter.ai/keys',
    steps: [
      'Sign in at openrouter.ai (no card needed).',
      'Open Keys and click Create Key.',
      'Copy the key (starts with sk-or-) and paste it here.',
    ],
    dailyRequests: 50,
    dailyTokens: 0,
    // 50 / 2 -> 25
    appsPerDay: 25,
    keyless: false,
    trainsOnPrompts: true,
    optIn: false,
    keyFormat: 'bearer',
    note:
      '50 free requests a day across all free models (1,000 once the account has bought $10 of credits), 20 a minute; failed requests count too. OpenRouter does not train, but the upstream free providers may.',
    verified:
      'docs 2026-12-14: free model list changes often; alternative strong model google/gemma-4-31b-it:free. 429 = rate limit, 402 = out of credits.',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    models: { strong: 'gemini-4-hydrogen', fast: 'gemini-3.8-flash' },
    tier: ['strong', 'fast'],
    signupUrl: 'https://aistudio.google.com/apikey',
    steps: [
      'Sign in at aistudio.google.com with a Google account (no card needed).',
      'Open Get API key and click Create API key.',
      'Tick the opt-in box below first, then copy the key and paste it here.',
    ],
    // Estimate: free-tier limits for these models are not published.
    dailyRequests: 250,
    dailyTokens: 0,
    // 250 / 2 = 125, capped at 50 because the 250 is an estimate.
    appsPerDay: 50,
    keyless: false,
    trainsOnPrompts: true,
    optIn: true,
    keyFormat: 'bearer',
    note:
      'Google uses free-tier prompts to improve its products, so your resume text may be seen by Google; only used if you opt in. Daily limits for these models are not published; 250 requests a day is an estimate.',
    verified:
      'docs 2026-12-14: model ids from the Gemini docs pages (medium confidence); the last published free figure (250 a day, 10 a minute) was for an older Flash model. Quota error is 429 RESOURCE_EXHAUSTED.',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1',
    models: { strong: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', fast: '@cf/meta/llama-3.1-8b-instruct' },
    tier: ['strong', 'fast'],
    signupUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    steps: [
      'Sign in at dash.cloudflare.com (no card needed) and copy your Account ID from the dashboard.',
      'Under My Profile, API Tokens, create a token from the Workers AI template.',
      'Paste it here as accountId:token (account id, a colon, then the token).',
    ],
    dailyRequests: 0,
    dailyTokens: 0,
    // Conservative estimate from the 10,000 neurons a day; not a request count.
    appsPerDay: 12,
    keyless: false,
    trainsOnPrompts: true,
    optIn: false,
    keyFormat: 'accountId:token',
    note:
      'The free plan gives 10,000 "neurons" a day (resets 00:00 UTC), which is compute, not requests or tokens; about 12 applications a day is a rough estimate. Training policy is unclear.',
    verified:
      'docs 2026-12-14: free-plan eligibility of the 70B fp8-fast model not confirmed. 429 code 3036 = daily allowance used, 3040 = temporary capacity, 403 code 5035 = model needs the paid plan.',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    models: { strong: 'gpt-oss-120b', fast: 'qwen-3.8-27b' },
    tier: ['strong', 'fast'],
    signupUrl: 'https://cloud.cerebras.ai',
    steps: [
      'Sign in at cloud.cerebras.ai.',
      'Open API Keys and generate a new API key.',
      'Copy the key and paste it here.',
    ],
    dailyRequests: 0,
    dailyTokens: 1000000,
    // 1,000,000 / 7,000 = 142.8 -> 142
    appsPerDay: 142,
    keyless: false,
    trainsOnPrompts: false,
    optIn: false,
    keyFormat: 'bearer',
    note:
      'Free trial tier: up to 1,000,000 tokens a day (5 requests a minute on the large model); may require adding a payment method for trial credits. Cerebras privacy policy says inference inputs and outputs are not retained.',
    verified:
      'docs 2026-12-14: base URL (api.cerebras.ai/v1), Shared Inference models (gpt-oss-120b, qwen-3.8-27b), 1M TPD / 5 RPM Free Trial limits, and non-retention privacy policy from cerebras.ai.',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    models: { strong: 'mistral-large-latest', fast: 'mistral-small-latest' },
    tier: ['strong', 'fast'],
    signupUrl: 'https://console.mistral.ai/api-keys',
    steps: [
      'Sign in at console.mistral.ai and select your plan under Billing.',
      'Open API Keys and click New key.',
      'Copy the key and paste it here.',
    ],
    dailyRequests: 0,
    dailyTokens: 0,
    appsPerDay: 0,
    keyless: false,
    trainsOnPrompts: true,
    optIn: false,
    keyFormat: 'bearer',
    note:
      'Free/Experiment tier limits are not published (typically ~1 request a second; newer accounts in Free mode may need billing/plan setup for API calls). Mistral may train on free-tier prompts unless opted out in account settings.',
    verified:
      'docs 2026-12-14: base URL (api.mistral.ai/v1), -latest model aliases, and free-tier training policy from docs.mistral.ai and legal.mistral.ai; daily limits unpublished and current Free mode accounts may return 402 without plan setup.',
  },
  {
    id: 'llm7',
    name: 'LLM7 (keyless)',
    baseUrl: 'https://api.llm7.io/v1',
    models: { strong: 'default', fast: 'fast' },
    tier: ['strong', 'fast'],
    signupUrl: '',
    steps: [
      'Nothing to do: LLM7 works without a key.',
      'It is used in the shared pool before you add your own keys.',
      'Add one of the other keys to lift the daily shared limit.',
    ],
    dailyRequests: 0,
    dailyTokens: 0,
    // Limits unpublished, and only used in the shared starter pool.
    appsPerDay: 0,
    keyless: true,
    trainsOnPrompts: true,
    optIn: false,
    keyFormat: 'bearer',
    note:
      'A keyless service used only for the shared starter pool. Its limits and data policy are not published, so treat it as one that may keep prompts.',
    verified:
      'live 2026-12-14: one keyless request worked; limits unpublished (historically about 30 requests a minute without a key).',
  },
  {
    id: 'custom',
    name: 'Custom (OpenAI-compatible)',
    baseUrl: '',
    models: { strong: null, fast: null },
    tier: ['strong', 'fast'],
    signupUrl: '',
    steps: [
      'Get a key from any OpenAI-compatible service (for example a Kilo gateway key).',
      'Enter its base URL (https, ending before /chat/completions) and a model id.',
      'Paste the key here; it is tested before it is saved.',
    ],
    dailyRequests: 0,
    dailyTokens: 0,
    appsPerDay: 0,
    keyless: false,
    trainsOnPrompts: true,
    optIn: false,
    keyFormat: 'custom',
    note:
      'Your own endpoint and model, used for every task. Limits and data policy depend on the service you choose.',
    verified: 'n/a: user supplied',
  },
]
