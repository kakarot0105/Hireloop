// Driver for career-ops/auto-submit.cjs (see the protocol in that file's header).
// Node built-ins only; loads in plain Node (node --experimental-strip-types).
import { spawn } from 'node:child_process'
import readline from 'node:readline'
import type { FillPlan, ScannedField } from './form-fill'

export interface SubmitInput {
  scriptPath: string
  applyUrl: string
  pdfPath: string
  screenshotPath: string
  dryRun: boolean
  allowHosts?: string[] | null
  timeoutMs?: number
  answer: (
    fields: ScannedField[],
    ctx: { captcha: boolean; url: string },
  ) => Promise<{ fills: FillPlan['fills'] } | { needsUser: string }>
  env?: Record<string, string | undefined>
}

export interface SubmitResult {
  status: 'applied' | 'dry_run' | 'needs_user' | 'failed'
  reason: string | null
  screenshotPath: string | null
  submitted: boolean
  fields: ScannedField[]
  blocked: number
  /** Values read back from the page after filling (dry run and live). */
  filled: FilledValue[]
  /** The submit control that was located (clicked only on a live run). */
  submitControl: { found: boolean; text: string }
  /** Labels of required fields still empty or invalid after filling. */
  invalid: string[]
  /** New pages (popups) the script closed. */
  popups?: number
  /** The page URL when the script finished. */
  finalUrl?: string | null
}

export interface FilledValue {
  id: string
  label: string
  value: string
  /** File inputs only: attached file name and size in bytes. */
  file?: { name: string; size: number }
}

type ChildResult = {
  status: SubmitResult['status']
  reason: string | null
  screenshot: string | null
  submitted: boolean
  blocked: number
  filled: FilledValue[]
  submitControl: { found: boolean; text: string }
  invalid: string[]
  popups: number
  finalUrl: string | null
}

const NO_CONTROL = { found: false, text: '' }

/**
 * Dry run is the default. A live submit needs AUTOPILOT_DRY_RUN exactly "0" AND
 * NODE_ENV exactly "production". Anything else, on any host, is a dry run.
 */
export function resolveDryRun(opts: { env: Record<string, string | undefined>; applyUrl: string }): boolean {
  if (opts.env.AUTOPILOT_DRY_RUN !== '0') return true
  if (opts.env.NODE_ENV !== 'production') return true
  try {
    const u = new URL(opts.applyUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return true
  } catch {
    return true
  }
  return false
}

const DEFAULT_TIMEOUT_MS = 120000
const KILL_GRACE_MS = 5000
const STATUSES = new Set(['applied', 'dry_run', 'needs_user', 'failed'])

export function runAutoSubmit(input: SubmitInput): Promise<SubmitResult> {
  const env = input.env ?? process.env
  const dryRun = input.dryRun || resolveDryRun({ env, applyUrl: input.applyUrl })
  const timeoutMs = input.timeoutMs && input.timeoutMs > 0 ? input.timeoutMs : DEFAULT_TIMEOUT_MS

  const childEnv = {} as NodeJS.ProcessEnv
  for (const [k, v] of Object.entries({ ...process.env, ...env })) {
    if (typeof v === 'string') childEnv[k] = v
  }
  // Belt and braces: the script forces a dry run on its own when this is "1".
  if (dryRun) childEnv.AUTOPILOT_DRY_RUN = '1'

  return new Promise<SubmitResult>((resolve) => {
    let fields: ScannedField[] = []
    let result: ChildResult | null = null
    let toldToSubmit = false
    let needsUser: string | null = null
    let callbackError: string | null = null
    let killedForTimeout = false
    let settled = false
    let stderrTail = ''

    const child = spawn(process.execPath, [input.scriptPath], { stdio: ['pipe', 'pipe', 'pipe'], env: childEnv })
    child.stdin.on('error', () => {})
    child.stderr.on('data', (d: Buffer) => {
      stderrTail = (stderrTail + d.toString()).slice(-2000)
    })

    const write = (obj: unknown) => {
      if (!child.stdin.destroyed && child.stdin.writable) child.stdin.write(JSON.stringify(obj) + '\n')
    }

    // SIGTERM first so the script can close Chromium; SIGKILL after a grace period.
    let graceTimer: ReturnType<typeof setTimeout> | null = null
    const killTimer = setTimeout(() => {
      killedForTimeout = true
      child.kill('SIGTERM')
      graceTimer = setTimeout(() => child.kill('SIGKILL'), KILL_GRACE_MS)
    }, timeoutMs + Math.min(15000, Math.max(1000, timeoutMs)))

    const done = (r: SubmitResult) => {
      if (settled) return
      settled = true
      clearTimeout(killTimer)
      if (graceTimer) clearTimeout(graceTimer)
      resolve(r)
    }

    const lastLine = () => {
      const lines = stderrTail.trim().split('\n')
      return lines[lines.length - 1] || ''
    }

    const finalize = (exitInfo: string) => {
      if (result) {
        let status = result.status
        let reason = result.reason
        if (callbackError) {
          status = 'failed'
          reason = callbackError
        } else if (needsUser !== null) {
          status = 'needs_user'
          reason = needsUser
        }
        return done({
          status,
          reason,
          screenshotPath: result.screenshot,
          submitted: result.submitted,
          fields,
          blocked: result.blocked,
          filled: result.filled,
          submitControl: result.submitControl,
          invalid: result.invalid,
          popups: result.popups,
          finalUrl: result.finalUrl,
        })
      }
      const why = killedForTimeout ? 'script timed out' : `script ended without a result (${exitInfo})`
      const detail = lastLine() ? `: ${lastLine()}` : ''
      if (toldToSubmit) {
        return done({
          status: 'needs_user',
          reason: `${why} after being told to submit; outcome unknown${detail}`,
          screenshotPath: null,
          submitted: true,
          fields,
          blocked: 0,
          filled: [],
          submitControl: NO_CONTROL,
          invalid: [],
        })
      }
      done({
        status: 'failed',
        reason: `${why}${detail}`,
        screenshotPath: null,
        submitted: false,
        fields,
        blocked: 0,
        filled: [],
        submitControl: NO_CONTROL,
        invalid: [],
      })
    }

    const handle = async (msg: Record<string, unknown>) => {
      if (msg.type === 'fields') {
        fields = Array.isArray(msg.fields) ? (msg.fields as ScannedField[]) : []
        const ctx = { captcha: msg.captcha === true, url: typeof msg.url === 'string' ? msg.url : input.applyUrl }
        if (ctx.captcha) return // the script reports needs_user on its own
        try {
          const ans = await input.answer(fields, ctx)
          if ('needsUser' in ans) {
            needsUser = ans.needsUser
            write({ type: 'abort', reason: ans.needsUser })
          } else {
            toldToSubmit = !dryRun
            write({ type: 'answers', fills: ans.fills })
          }
        } catch (e) {
          callbackError = `answer callback failed: ${e instanceof Error ? e.message : String(e)}`
          write({ type: 'abort', reason: callbackError })
        }
      } else if (msg.type === 'result' && !result) {
        const status = STATUSES.has(String(msg.status)) ? (msg.status as SubmitResult['status']) : 'failed'
        result = {
          status,
          reason: typeof msg.reason === 'string' ? msg.reason : status === 'failed' && msg.status !== 'failed' ? 'bad result status' : null,
          screenshot: typeof msg.screenshot === 'string' ? msg.screenshot : null,
          submitted: msg.submitted === true,
          blocked: typeof msg.blocked === 'number' ? msg.blocked : 0,
          filled: Array.isArray(msg.filled) ? (msg.filled as FilledValue[]) : [],
          submitControl:
            msg.submitControl && typeof msg.submitControl === 'object'
              ? (msg.submitControl as { found: boolean; text: string })
              : NO_CONTROL,
          invalid: Array.isArray(msg.invalid) ? (msg.invalid as string[]) : [],
          popups: typeof msg.popups === 'number' ? msg.popups : 0,
          finalUrl: typeof msg.finalUrl === 'string' ? msg.finalUrl : null,
        }
        // A dry run must never come back as applied.
        if (dryRun && result.status === 'applied') {
          result.status = 'needs_user'
          result.reason = 'script reported applied during a dry run'
        }
      }
    }

    const rl = readline.createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      const s = line.trim()
      if (!s) return
      let msg: unknown
      try {
        msg = JSON.parse(s)
      } catch {
        stderrTail = (stderrTail + '\n[stdout] ' + s).slice(-2000)
        return
      }
      if (msg && typeof msg === 'object') void handle(msg as Record<string, unknown>)
    })

    child.on('error', (e) => {
      clearTimeout(killTimer)
      done({
        status: 'failed',
        reason: `could not start script: ${e.message}`,
        screenshotPath: null,
        submitted: false,
        fields,
        blocked: 0,
        filled: [],
        submitControl: NO_CONTROL,
        invalid: [],
      })
    })
    child.on('close', (code, signal) => {
      // Let readline deliver any buffered final line first.
      setImmediate(() => finalize(signal ? `signal ${signal}` : `exit ${code}`))
    })

    write({
      type: 'start',
      applyUrl: input.applyUrl,
      pdfPath: input.pdfPath,
      screenshotPath: input.screenshotPath,
      dryRun,
      allowHosts: input.allowHosts ?? null,
      timeoutMs,
    })
  })
}
