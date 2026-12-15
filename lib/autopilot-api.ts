// Shared server helpers for the /api/autopilot/* routes (Phase 5).
import { headers } from 'next/headers'
import { getPool } from '@/lib/db'
import { isDryRunEnv } from '@/lib/autopilot'
import { DEFAULTS, asContractFilter, type ContractFilter } from '@/lib/autopilot-validate'
import type { StoredAnswers } from '@/lib/form-fill'

export type SessionUser = { id: string; name: string; email: string }

let sessionUserOverride: (() => Promise<SessionUser | null> | SessionUser | null) | null = null

/** Tests only: replace sessionUser() for API route tests. Pass null to restore. */
export function setSessionUserForTests(
  fn: (() => Promise<SessionUser | null> | SessionUser | null) | null,
): void {
  sessionUserOverride = fn
}

export async function sessionUser(): Promise<SessionUser | null> {
  if (sessionUserOverride) return await sessionUserOverride()
  const { auth } = await import('@/lib/auth')
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) return null
  return { id: session.user.id, name: session.user.name || '', email: session.user.email || '' }
}

export function serverDryRun(): boolean {
  return isDryRunEnv(process.env)
}

function list(v: unknown): string[] {
  let x = v
  if (typeof x === 'string') {
    try {
      x = JSON.parse(x)
    } catch {
      return []
    }
  }
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []
}

export interface SettingsView {
  enabled: boolean
  consentAt: string | null
  dailyCap: number
  minAts: number
  minMatch: number
  blocklist: string[]
  answers: StoredAnswers
  geminiOptIn: boolean
  remoteOk: boolean
  excludeSeniority: string[]
  onboardedAt: string | null
  skipNoSponsorship: boolean
  contractFilter: ContractFilter
  preferCapExempt: boolean
}

export async function loadSettings(userId: string): Promise<SettingsView> {
  const { rows } = await getPool().query(
    `SELECT enabled, consent_at, daily_cap, min_ats, min_match, blocklist, answers, gemini_opt_in,
            remote_ok, exclude_seniority, onboarded_at,
            skip_no_sponsorship, contract_filter, prefer_cap_exempt
       FROM autopilot_settings WHERE user_id = $1`,
    [userId],
  )
  const r = rows[0]
  let answers: StoredAnswers = {}
  if (r?.answers && typeof r.answers === 'object' && !Array.isArray(r.answers)) answers = r.answers as StoredAnswers
  return {
    enabled: r?.enabled === true && !!r?.consent_at,
    consentAt: r?.consent_at ? new Date(r.consent_at).toISOString() : null,
    dailyCap: r ? Number(r.daily_cap) : DEFAULTS.dailyCap,
    minAts: r ? Number(r.min_ats) : DEFAULTS.minAts,
    minMatch: r ? Number(r.min_match) : DEFAULTS.minMatch,
    blocklist: list(r?.blocklist),
    answers,
    geminiOptIn: r?.gemini_opt_in === true,
    remoteOk: r ? r.remote_ok !== false : true,
    excludeSeniority: list(r?.exclude_seniority),
    onboardedAt: r?.onboarded_at ? new Date(r.onboarded_at).toISOString() : null,
    skipNoSponsorship: r ? r.skip_no_sponsorship !== false : true,
    contractFilter: asContractFilter(r?.contract_filter) ?? 'include_all',
    preferCapExempt: r?.prefer_cap_exempt === true,
  }
}
