export const OWNER_AUTH_UNAVAILABLE_MESSAGE =
  "로그인 확인 서비스가 잠시 응답하지 않습니다. 잠시 후 다시 시도해 주세요.";

export class OwnerAuthUnavailableError extends Error {
  constructor() {
    super(OWNER_AUTH_UNAVAILABLE_MESSAGE);
    this.name = "OwnerAuthUnavailableError";
  }
}

export function isTransientOwnerAuthError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { name, status, code } = error as { name?: string; status?: number; code?: string };
  return name === "AuthRetryableFetchError" || name === "AuthUnknownError" ||
    name === "AbortError" || name === "TimeoutError" || name === "TypeError" ||
    status === 0 || status === 408 || status === 429 || (typeof status === "number" && status >= 500) ||
    code === "request_timeout" || code === "over_request_rate_limit" || code === "unexpected_failure";
}

export function isRejectedOwnerSession(error: unknown) {
  if (!error || typeof error !== "object" || isTransientOwnerAuthError(error)) return false;
  const { name, code } = error as { name?: string; code?: string };
  return name === "AuthSessionMissingError" || name === "AuthInvalidJwtError" || code === "bad_jwt" ||
    code === "session_expired" || code === "session_not_found" ||
    code === "refresh_token_not_found" || code === "refresh_token_already_used" ||
    code === "user_not_found" || code === "user_banned";
}

export async function readOwnerAuthResult<T extends { error: unknown }>(request: Promise<T>): Promise<T> {
  let result: T;
  try {
    result = await request;
  } catch (error) {
    if (isTransientOwnerAuthError(error)) throw new OwnerAuthUnavailableError();
    throw error;
  }
  if (result.error && !isRejectedOwnerSession(result.error)) throw new OwnerAuthUnavailableError();
  return result;
}
