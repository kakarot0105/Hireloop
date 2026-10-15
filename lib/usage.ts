import { getPool } from "@/lib/db";

/**
 * Free-tier limits.
 * Set HIRELOOP_FREE_TIER_LIMITS=production to enforce production caps (5).
 * Default stays elevated for local/dev testing.
 */
const PRODUCTION_LIMIT = 5;
const DEV_LIMIT = 999;

function freeLimit(): number {
  return process.env.HIRELOOP_FREE_TIER_LIMITS === "production"
    ? PRODUCTION_LIMIT
    : DEV_LIMIT;
}

export const FREE_LIMITS = {
  get searches() {
    return freeLimit();
  },
  get cv_generations() {
    return freeLimit();
  },
  get evaluations() {
    return freeLimit();
  },
  get tailors() {
    return freeLimit();
  },
  get interview_prep() {
    return freeLimit();
  },
};

export async function getUserUsage(userId: string) {
  const pool = getPool();

  const { rows } = await pool.query(
    `INSERT INTO user_usage (user_id, search_count, cv_generate_count, evaluate_count, tailor_count, interview_prep_count)
     VALUES ($1, 0, 0, 0, 0, 0)
     ON CONFLICT (user_id)
     DO UPDATE SET updated_at = now()
     RETURNING *`,
    [userId]
  );

  return rows[0];
}

export async function incrementSearchCount(userId: string): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE user_usage
     SET search_count = search_count + 1, updated_at = now()
     WHERE user_id = $1
     RETURNING search_count`,
    [userId]
  );
  return rows[0]?.search_count || 0;
}

export async function incrementCVCount(userId: string): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE user_usage
     SET cv_generate_count = cv_generate_count + 1, updated_at = now()
     WHERE user_id = $1
     RETURNING cv_generate_count`,
    [userId]
  );
  return rows[0]?.cv_generate_count || 0;
}

export async function incrementEvaluateCount(userId: string): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE user_usage
     SET evaluate_count = evaluate_count + 1, updated_at = now()
     WHERE user_id = $1
     RETURNING evaluate_count`,
    [userId]
  );
  return rows[0]?.evaluate_count || 0;
}

export async function incrementTailorCount(userId: string): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE user_usage
     SET tailor_count = tailor_count + 1, updated_at = now()
     WHERE user_id = $1
     RETURNING tailor_count`,
    [userId]
  );
  return rows[0]?.tailor_count || 0;
}

export async function incrementInterviewPrepCount(userId: string): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query(
    `UPDATE user_usage
     SET interview_prep_count = COALESCE(interview_prep_count, 0) + 1, updated_at = now()
     WHERE user_id = $1
     RETURNING interview_prep_count`,
    [userId]
  );
  return rows[0]?.interview_prep_count || 0;
}

export function hasFreeSearchesRemaining(usage: { search_count: number }): boolean {
  return usage.search_count < FREE_LIMITS.searches;
}

export function hasFreeCVRemaining(usage: { cv_generate_count: number }): boolean {
  return usage.cv_generate_count < FREE_LIMITS.cv_generations;
}

export function hasFreeEvaluationsRemaining(usage: { evaluate_count: number }): boolean {
  return usage.evaluate_count < FREE_LIMITS.evaluations;
}

export function hasFreeTailorsRemaining(usage: { tailor_count: number }): boolean {
  return (usage.tailor_count || 0) < FREE_LIMITS.tailors;
}

export function hasFreeInterviewPrepRemaining(usage: {
  interview_prep_count?: number;
}): boolean {
  return (usage.interview_prep_count || 0) < FREE_LIMITS.interview_prep;
}

export function getRemainingFreeSearches(usage: { search_count: number }): number {
  return Math.max(0, FREE_LIMITS.searches - usage.search_count);
}

export function getRemainingFreeCV(usage: { cv_generate_count: number }): number {
  return Math.max(0, FREE_LIMITS.cv_generations - usage.cv_generate_count);
}

export function getRemainingFreeEvaluations(usage: { evaluate_count: number }): number {
  return Math.max(0, FREE_LIMITS.evaluations - usage.evaluate_count);
}

export function getRemainingFreeTailors(usage: { tailor_count: number }): number {
  return Math.max(0, FREE_LIMITS.tailors - (usage.tailor_count || 0));
}

export function getRemainingFreeInterviewPrep(usage: {
  interview_prep_count?: number;
}): number {
  return Math.max(
    0,
    FREE_LIMITS.interview_prep - (usage.interview_prep_count || 0)
  );
}
