export const SIGN_IN_UNAVAILABLE =
  "Sign-in is temporarily unavailable. Please try again in a few minutes.";
export const SIGN_UP_UNAVAILABLE =
  "Sign-up is temporarily unavailable. Please try again in a few minutes.";
export const PASSWORD_RESET_UNAVAILABLE =
  "Password reset is temporarily unavailable. Please try again in a few minutes.";

export interface AuthClientErrorLike {
  status?: number;
  statusText?: string;
  code?: string;
  message?: string;
}

export interface AuthResponseLike {
  data?: unknown;
  error?: AuthClientErrorLike | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Returns true when an auth client response represents a server failure (5xx)
 * or an empty / non-JSON payload rather than a normal API response.
 */
export function isUnavailableAuthResponse(
  res: AuthResponseLike | null | undefined
): boolean {
  if (!res || typeof res !== "object") return true;

  if (res.error) {
    const { status, code, message } = res.error;
    if (typeof status === "number" && status >= 500) return true;
    const trimmed = typeof message === "string" ? message.trim() : "";
    if (trimmed.startsWith("<")) return true;
    if (!trimmed && !code) return true;
    return false;
  }

  return !isPlainObject(res.data);
}

/**
 * Maps an auth client `{ data, error }` response to a user-safe error message,
 * or `null` when the response succeeded with a valid JSON object.
 */
export function getAuthResponseError(
  res: AuthResponseLike | null | undefined,
  fallbackMessage: string,
  unavailableMessage: string = SIGN_IN_UNAVAILABLE
): string | null {
  if (isUnavailableAuthResponse(res)) {
    return unavailableMessage;
  }

  if (res?.error) {
    const trimmed = typeof res.error.message === "string" ? res.error.message.trim() : "";
    return trimmed || fallbackMessage;
  }

  return null;
}

/**
 * Maps an OAuth `signIn.social` response to a user-safe error message,
 * also catching 2xx JSON payloads that lack a redirect `url` or `token`.
 */
export function getOAuthResponseError(
  res: AuthResponseLike | null | undefined,
  fallbackMessage: string,
  unavailableMessage: string = SIGN_IN_UNAVAILABLE
): string | null {
  const baseError = getAuthResponseError(res, fallbackMessage, unavailableMessage);
  if (baseError) return baseError;

  const data = res?.data as Record<string, unknown>;
  const hasUrl = typeof data.url === "string" && data.url.length > 0;
  const hasToken = typeof data.token === "string" && data.token.length > 0;
  if (!hasUrl && !hasToken) {
    return unavailableMessage;
  }

  return null;
}

/**
 * Maps a thrown auth client error (network failure, aborted request, JSON parse error)
 * to a user-safe error message without leaking raw technical details.
 */
export function getAuthThrownError(
  err: unknown,
  unavailableMessage: string = SIGN_IN_UNAVAILABLE
): string {
  if (isPlainObject(err) && typeof err.status === "number" && err.status < 500) {
    const nested = isPlainObject(err.error) ? err.error : null;
    const msg = nested && typeof nested.message === "string" ? nested.message.trim() : "";
    if (msg && !msg.startsWith("<")) {
      return msg;
    }
  }
  return unavailableMessage;
}
