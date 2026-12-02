import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import { createClient } from "@supabase/supabase-js";
import * as authAvailability from "../../../shared/lib/owner-auth-availability.ts";
import { probeSupabaseAuth } from "../../../shared/lib/supabase-auth-health.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { runProductionEndpointChecks } = require("../../../../scripts/check-production-endpoints.cjs");
const workspace = new URL("../../../../", import.meta.url);
const authModule = "@petmanager/shared/lib/owner-auth-availability";
const publishableKey = "local-fixture-key";

function loadAppModule(app, path, deps, globals = {}) {
  const source = readFileSync(new URL(`apps/${app}/src/${path}.ts`, workspace), "utf8");
  const runtime = { exports: {} };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    module: runtime,
    exports: runtime.exports,
    require(name) {
      if (name === authModule) return authAvailability;
      assert.ok(name in deps, `unmocked dependency: ${name}`);
      return deps[name];
    },
    process, performance, fetch, Headers, URL, URLSearchParams, FormData, Error,
    AbortSignal, AbortController, setTimeout, clearTimeout,
    ...globals,
  });
  return runtime.exports;
}

async function setupServices(t) {
  const state = { authDown: false, dbDown: false, queries: 0 };
  const readiness = {};
  function json(response, status, data) {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(data));
  }
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://127.0.0.1").pathname;
    if (path.startsWith("/auth/v1/") && state.authDown) {
      response.writeHead(522, { "Content-Type": "text/html" });
      response.end("Auth unavailable");
    } else if (path === "/auth/v1/health") {
      json(response, 200, { name: "fixture-auth" });
    } else if (path === "/auth/v1/user") {
      json(response, 401, { code: "bad_jwt", message: "Fixture token rejected" });
    } else if (path === "/rest/v1/shops") {
      state.queries++;
      if (state.dbDown) json(response, 503, { code: "PGRST000", message: "Fixture DB unavailable" });
      else json(response, 200, [{ id: "fixture-shop" }]);
    } else {
      const [, app, , route] = path.split("/");
      if (route === "healthz") {
        response.setHeader("x-request-id", "fixture");
        json(response, 200, { release: "a".repeat(40), requestId: "fixture" });
      } else if (route === "readyz" && readiness[app]) {
        const result = await readiness[app](new Request(origin + path));
        response.writeHead(result.status, Object.fromEntries(result.headers));
        response.end(await result.text());
      } else {
        json(response, 404, {});
      }
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const sdk = createClient(origin, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const services = {
    getSupabaseAdmin: () => sdk,
    getSupabaseAuthClient: () => sdk,
    checkSupabaseAuthReadiness: () => probeSupabaseAuth(origin, publishableKey),
  };
  const observability = { getReleaseId: () => "a".repeat(40), getRequestId: () => "fixture", logOperationalEvent: () => {} };
  for (const app of ["web", "mobile"]) {
    readiness[app] = loadAppModule(app, "app/api/readyz/route", {
      "next/server": { NextResponse: Response },
      "@/server/observability": observability,
      "@/lib/observability": observability,
      "@/lib/supabase/server": services,
    }).GET;
  }
  return { origin, services, sdk, state };
}

test("local Auth-only outage, database outage, and recovery reach the external monitor", async (t) => {
  const { origin, state } = await setupServices(t);
  const targets = ["web", "mobile"].map(name => ({ name, baseUrl: `${origin}/${name}` }));
  const check = () => runProductionEndpointChecks({ targets, requireSupabaseAuth: true });
  const assertState = (result, status, http, checks) => {
    assert.equal(result.status, status);
    assert.deepEqual(result.results.map(({ readiness }) => [readiness.status, readiness.checks]), [[http, checks], [http, checks]]);
  };

  state.authDown = true;
  assertState(await check(), "FAIL", 503, { database: "ok", auth: "failed" });
  state.authDown = false;
  state.dbDown = true;
  assertState(await check(), "FAIL", 503, { database: "failed", auth: "ok" });
  state.dbDown = false;
  assertState(await check(), "PASS", 200, { database: "ok", auth: "ok" });
});

test("PC and mobile owner APIs reject access with 503 on Auth outage and 401 for rejected credentials", async (t) => {
  const { origin, services, state } = await setupServices(t);
  const deps = {
    "@/lib/supabase/server": services,
    "@/lib/server-env": { hasSupabaseServerEnv: () => true },
    "@/server/owner-billing": {},
    "@/lib/billing/owner-subscription": {},
  };
  const pc = loadAppModule("web", "server/owner-api-auth", deps);
  const mobile = loadAppModule("mobile", "server/owner-api-auth", deps);
  const request = new Request(origin, { headers: { Authorization: "Bearer fixture-token" } });
  const guards = [pc.requireOwnerShop, mobile.requireCanonicalOwnerIdentity];

  state.authDown = true;
  for (const guard of guards) await assert.rejects(guard(request), { status: 503, message: authAvailability.OWNER_AUTH_UNAVAILABLE_MESSAGE });
  state.authDown = false;
  for (const guard of guards) await assert.rejects(guard(request), { status: 401 });
  assert.equal(state.queries, 0, "an unavailable or rejected identity must not reach shop queries");
});

class MemoryStorage {
  #values = new Map();
  getItem(key) { return this.#values.get(key) ?? null; }
  setItem(key, value) { this.#values.set(key, value); }
  removeItem(key) { this.#values.delete(key); }
}

function token(expSeconds) {
  return `header.${Buffer.from(JSON.stringify({ exp: expSeconds })).toString("base64url")}.signature`;
}

test("the same PC/mobile session can refresh after an outage without entering credentials again", async (t) => {
  const { sdk, state } = await setupServices(t);
  state.authDown = true;
  const unavailable = (await sdk.auth.getUser("fixture-token")).error;
  assert.equal(unavailable.name, "AuthRetryableFetchError");
  state.authDown = false;

  const now = Math.floor(Date.now() / 1_000);
  const access = token(now + 1_800);
  const expired = token(now - 1_800);
  const restored = token(now + 3_600);
  const format = (session, error = null) => ({ data: { session }, error });

  for (const app of ["web", "mobile"]) {
    let error = unavailable;
    let refreshCalls = 0;
    let appStatus = 503;
    const window = { localStorage: new MemoryStorage(), sessionStorage: new MemoryStorage(), atob };
    const cache = loadAppModule(app, "lib/auth/owner-auth-handoff", {
      "@petmanager/shared/lib/owner-startup-store": { ownerStartupPrincipalHint: () => null, clearOwnerStartupSnapshots: async () => {} },
    }, { window });
    const api = loadAppModule(app, "lib/api", {
      "@/lib/env": { env: {} },
      "@/lib/auth/owner-auth-handoff": cache,
      "@/lib/supabase/client": { getSupabaseBrowserClient: () => ({ auth: {
        getSession: async () => format(null),
        refreshSession: async (session) => {
          refreshCalls++;
          assert.equal(session.refresh_token, "original-refresh");
          return error ? format(null, error) : format({ access_token: restored, refresh_token: "renewed-refresh" });
        },
      } }) },
      "@petmanager/shared/lib/owner-startup-write-fence": { assertOwnerStartupWriteReady() {} },
    }, { window, fetch: async (_url, request) => {
      if (appStatus !== 200) return Response.json({ message: authAvailability.OWNER_AUTH_UNAVAILABLE_MESSAGE }, { status: appStatus });
      assert.equal(request.headers.get("authorization"), `Bearer ${restored}`);
      return Response.json({ ok: true });
    } });

    cache.writeOwnerAuthTokenCache(app === "web" ? access : expired, "original-refresh");
    if (app === "web") {
      await assert.rejects(api.fetchApiJsonWithAuth("/api/owner/shops"), { status: 503 });
      assert.equal(refreshCalls, 0);
      appStatus = 401;
      await assert.rejects(api.fetchApiJsonWithAuth("/api/owner/shops"), { name: "OwnerAuthUnavailableError" });
    } else {
      await assert.rejects(api.getAccessTokenWithRecovery(), { name: "OwnerAuthUnavailableError" });
    }
    assert.equal(cache.readOwnerAuthTokenCache(), null);
    assert.equal(cache.readOwnerAuthRefreshTokenCache(), "original-refresh");

    error = null;
    appStatus = 200;
    if (app === "web") assert.equal((await api.fetchApiJsonWithAuth("/api/owner/shops")).ok, true);
    else assert.equal(await api.getAccessTokenWithRecovery(), restored);
    assert.equal(cache.readOwnerAuthRefreshTokenCache(), "renewed-refresh");

    if (app === "web") {
      // A definitive rejection still needs reauthentication.
      cache.writeOwnerAuthTokenCache(access, "original-refresh");
      appStatus = 401;
      error = { name: "AuthApiError", status: 400, code: "refresh_token_not_found" };
      await assert.rejects(api.fetchApiJsonWithAuth("/api/owner/shops"), { message: "로그인이 필요합니다." });
      assert.equal(cache.readOwnerAuthRefreshTokenCache(), null);
    }
  }
});
