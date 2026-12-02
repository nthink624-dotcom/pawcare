import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { buildAppSameOriginApiUrl, buildMobileApiUrl, getMobileApiOrigin } from "@/lib/env";
import { readOwnerAuthRefreshTokenCache, readOwnerAuthTokenCache, setCurrentOwnerAccessToken, writeOwnerAuthTokenCache } from "@/lib/auth/owner-auth-handoff";
import type { BootstrapPayload } from "@/types/domain";
import { assertOwnerStartupWriteReady } from "@petmanager/shared/lib/owner-startup-write-fence";
import { readOwnerAuthResult } from "@petmanager/shared/lib/owner-auth-availability";

export type PublicBootstrapPayload = Pick<
  BootstrapPayload,
  "shop" | "services"
> & {
  mode: BootstrapPayload["mode"];
  priceGuideCore?: unknown;
};

export function buildApiUrl(path: string) {
  return buildMobileApiUrl(path);
}

export class ApiRequestError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.body = body;
  }
}

async function fetchApiJsonAtUrl<T>(url: string, init?: RequestInit, credentials: RequestCredentials = "omit") {
  const response = await fetch(url, {
    ...init,
    credentials,
    redirect: "error",
  });
  const contentType = response.headers.get("content-type") || "";
  const text = await response.text();
  let json: unknown = null;

  if (text) {
    if (contentType.includes("application/json")) {
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error("서버 응답을 읽는 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } else if (text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
      throw new Error("요청한 화면을 찾을 수 없습니다. 경로를 다시 확인해 주세요.");
    }
  }

  if (!response.ok) {
    const message =
      json && typeof json === "object" && "message" in json && typeof json.message === "string"
        ? json.message
        : "요청 처리 중 문제가 발생했습니다.";
    throw new ApiRequestError(message, response.status, json);
  }

  return json as T;
}

export async function fetchApiJson<T>(input: string, init?: RequestInit) {
  assertOwnerStartupWriteReady(init?.method);
  return fetchApiJsonAtUrl<T>(buildApiUrl(input), init);
}

export async function fetchAppApiJson<T>(input: string, init?: RequestInit) {
  assertOwnerStartupWriteReady(init?.method);
  return fetchApiJsonAtUrl<T>(buildAppSameOriginApiUrl(input), init, "same-origin");
}

export async function getPublicBootstrap(shopId?: string) {
  const query = new URLSearchParams({ scope: "public" });
  if (shopId) {
    query.set("shopId", shopId);
  }

  return fetchApiJson<PublicBootstrapPayload>(`/api/bootstrap?${query.toString()}`, {
    cache: "no-store",
  });
}

export async function getAccessTokenWithRecovery() {
  const cachedAccessToken = readOwnerAuthTokenCache();
  if (cachedAccessToken) {
    setCurrentOwnerAccessToken(cachedAccessToken);
    return cachedAccessToken;
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    throw new Error("Supabase 연결을 확인할 수 없습니다.");
  }

  const initialSession = await readOwnerAuthResult(supabase.auth.getSession());
  if (initialSession.data.session?.access_token) {
    writeOwnerAuthTokenCache(initialSession.data.session.access_token, initialSession.data.session.refresh_token);
    return initialSession.data.session.access_token;
  }

  const cachedRefreshToken = readOwnerAuthRefreshTokenCache();
  const refreshedSession = await readOwnerAuthResult(cachedRefreshToken
    ? supabase.auth.refreshSession({ refresh_token: cachedRefreshToken })
    : supabase.auth.refreshSession());
  if (refreshedSession.data.session?.access_token) {
    writeOwnerAuthTokenCache(refreshedSession.data.session.access_token, refreshedSession.data.session.refresh_token);
    return refreshedSession.data.session.access_token;
  }

  const userResult = await readOwnerAuthResult(supabase.auth.getUser());
  if (userResult.data.user) {
    const recoveredSession = await readOwnerAuthResult(supabase.auth.getSession());
    if (recoveredSession.data.session?.access_token) {
      writeOwnerAuthTokenCache(recoveredSession.data.session.access_token, recoveredSession.data.session.refresh_token);
      return recoveredSession.data.session.access_token;
    }
  }

  throw new Error("로그인이 필요합니다.");
}

const OWNER_STARTUP_JOIN_WINDOW_MS = 500;
const ownerStartupReadsInFlight = new Map<string, { pending: Promise<unknown>; startedAt: number }>();

export async function fetchApiJsonWithAuth<T>(input: string, init?: RequestInit) {
  assertOwnerStartupWriteReady(init?.method);
  const requestUrl = buildApiUrl(input);
  if (new URL(requestUrl).origin !== getMobileApiOrigin()) {
    throw new Error("인증 요청 원점을 확인해 주세요.");
  }

  const accessToken = await getAccessTokenWithRecovery();

  const headers = new Headers(init?.headers);
  const hasFormDataBody = typeof FormData !== "undefined" && init?.body instanceof FormData;
  if (!headers.has("Content-Type") && !hasFormDataBody) {
    headers.set("Content-Type", "application/json");
  }
  headers.set("Authorization", `Bearer ${accessToken}`);

  const isOwnerStartupRead =
    (init?.method ?? "GET").toUpperCase() === "GET" &&
    ["/api/bootstrap", "/api/owner/shops", "/api/owner/entry", "/api/subscription"].includes(new URL(requestUrl).pathname);

  const requestInit: RequestInit = {
    ...init,
    // These canonical endpoints send Cache-Control: private, no-store.
    // A fetch-level no-store also bypasses the CORS preflight cache in Chrome;
    // let the response prohibit data caching while OPTIONS can be reused.
    ...(isOwnerStartupRead && init?.cache === "no-store" ? { cache: "default" as RequestCache } : {}),
    headers,
  };

  if ((init?.method ?? "GET").toUpperCase() !== "GET") ownerStartupReadsInFlight.clear();
  const canCoalesce = isOwnerStartupRead && Object.keys(init ?? {}).every((key) => ["method", "cache", "headers"].includes(key));
  if (!canCoalesce) return fetchApiJsonAtUrl<T>(requestUrl, requestInit);

  const key = JSON.stringify([requestUrl, requestInit.cache ?? "default", [...headers.entries()].sort()]);
  const existing = ownerStartupReadsInFlight.get(key);
  if (existing && performance.now() - existing.startedAt < OWNER_STARTUP_JOIN_WINDOW_MS) return existing.pending as Promise<T>;

  const pending = fetchApiJsonAtUrl<T>(requestUrl, requestInit).finally(() => {
    if (ownerStartupReadsInFlight.get(key)?.pending === pending) ownerStartupReadsInFlight.delete(key);
  });
  // Share only near-simultaneous reads; a user retry must not join a hung request.
  ownerStartupReadsInFlight.set(key, { pending, startedAt: performance.now() });
  return pending;
}
