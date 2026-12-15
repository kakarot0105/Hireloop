// Server-side lookup of an employer's H-1B approvals (see lib/h1b.ts).
// The table is parsed once, on first use.
import { findH1bHistory, parseH1bTable, type H1bHistory } from './h1b'
import { H1B_FISCAL_YEAR, H1B_TABLE } from './h1b-employers-data'

let table: ReturnType<typeof parseH1bTable> | null = null

export function lookupH1b(company: string): H1bHistory | null {
  if (!table) table = parseH1bTable(H1B_TABLE)
  return findH1bHistory(company, table, H1B_FISCAL_YEAR)
}
