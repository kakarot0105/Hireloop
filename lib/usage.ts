import { getPool } from "@/lib/db";

const FREE_SEARCHES = 999;    // TODO: Change to 5 for production
const FREE_CV_GENERATIONS = 999;
const FREE_EVALUATIONS = 999;
const FREE_TAILORS = 999;

export async function getUserUsage(userId: string) {
  const pool = getPool();
  
  // Get or create usage record
  const { rows } = await pool.query(
    `INSERT INTO user_usage (user_id, search_count, cv_generate_count, evaluate_count, tailor_count)
     VALUES ($1, 0, 0, 0, 0)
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

export function hasFreeSearchesRemaining(usage: { search_count: number }): boolean {
  return usage.search_count < FREE_SEARCHES;
}

export function hasFreeCVRemaining(usage: { cv_generate_count: number }): boolean {
  return usage.cv_generate_count < FREE_CV_GENERATIONS;
}

export function hasFreeEvaluationsRemaining(usage: { evaluate_count: number }): boolean {
  return usage.evaluate_count < FREE_EVALUATIONS;
}

export function hasFreeTailorsRemaining(usage: { tailor_count: number }): boolean {
  return (usage.tailor_count || 0) < FREE_TAILORS;
}

export function getRemainingFreeSearches(usage: { search_count: number }): number {
  return Math.max(0, FREE_SEARCHES - usage.search_count);
}

export function getRemainingFreeCV(usage: { cv_generate_count: number }): number {
  return Math.max(0, FREE_CV_GENERATIONS - usage.cv_generate_count);
}

export function getRemainingFreeEvaluations(usage: { evaluate_count: number }): number {
  return Math.max(0, FREE_EVALUATIONS - usage.evaluate_count);
}

export function getRemainingFreeTailors(usage: { tailor_count: number }): number {
  return Math.max(0, FREE_TAILORS - (usage.tailor_count || 0));
}

