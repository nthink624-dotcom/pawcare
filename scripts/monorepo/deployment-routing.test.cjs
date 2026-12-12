const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');
const postcss = require('postcss');
const resolveMobileImports = require('../../apps/web/scripts/resolve-mobile-imports.cjs');
const localMobileStyles = require('../../apps/web/scripts/postcss-local-mobile.cjs');
const root = path.resolve(__dirname, '../..');

function loadConfig(mode, vercelEnvironment) {
  const filename = path.join(root, 'apps/web/next.config.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require, __dirname: path.dirname(filename), process: { env: { NODE_ENV: mode, VERCEL_ENV: vercelEnvironment } } };
  vm.runInNewContext(code, context);
  return context.exports.default;
}

test('development serves the local mobile entry without a redirect', async () => {
  const config = loadConfig('development');
  assert.equal((await config.redirects()).some(rule => rule.source === '/owner/mobile'), false);
  assert.ok(config.turbopack.rules['*.tsx']);
  assert.match(config.turbopack.resolveAlias['@petmanager/local-mobile'], /\/local-mobile\.jsx$/);
});

test('production routes the mobile hostname through the same frontend', async () => {
  const config = loadConfig('production', 'production');
  const redirects = await config.redirects();
  const rootRedirect = redirects.find(rule => rule.source === '/');
  const owner = redirects.find(rule => rule.source === '/owner');
  assert.equal(rootRedirect.destination, '/login?next=/owner/mobile');
  assert.equal(owner.destination, '/owner/mobile');
  assert.equal(owner.has[0].value, 'app\\.petmanager\\.co\\.kr');
  assert.equal(redirects.some(rule => rule.source === '/owner/mobile'), false);
  assert.equal(config.env.NEXT_PUBLIC_PETMANAGER_UNIFIED_WEB, '1');
  assert.match(config.turbopack.resolveAlias['@petmanager/local-mobile'], /\/local-mobile\.jsx$/);

  const rewrites = await config.rewrites();
  const login = rewrites.beforeFiles.find(rule => rule.source === '/login');
  assert.equal(login.destination, '/mobile-web/login');
  assert.equal(login.has[0].value, owner.has[0].value);
  const previousMobilePages = [
    '/admin/alimtalk', '/demo/book', '/demo/book/info', '/demo/book/manage', '/demo/book/start', '/demo/owner',
    '/demo/staff-mobile', '/owner/demo', '/owner/mobile/mongshop', '/owner/web-preview',
  ];
  const implementation = fs.readFileSync(path.join(root, 'apps/web/src/app/owner/mobile/local-mobile.jsx'), 'utf8');
  for (const route of previousMobilePages) {
    const rewrite = rewrites.beforeFiles.find(rule => rule.source === route);
    assert.equal(rewrite?.destination, '/mobile-web' + route);
    assert.equal(rewrite.has[0].value, owner.has[0].value);
    assert.ok(implementation.includes(`"${route.slice(1)}": () => import(`), `Missing local implementation for ${route}`);
  }
  assert.equal(rewrites.fallback.length, 0);
  assert.equal(redirects.some(rule => rule.destination.startsWith('https://')), false);
});

test('the preview does not forward requests to the legacy production deployment', async () => {
  const config = loadConfig('production', 'preview');
  assert.equal((await config.rewrites()).fallback.length, 0);
  assert.equal((await config.redirects()).some(rule => rule.destination.startsWith('https://')), false);
});

test('previous mobile API paths mount their existing handlers inside the unified server', () => {
  const endpoints = {
    'admin/alimtalk/relay/diagnostics': ['getRelayDiagnostics as GET'],
    'admin/alimtalk/relay': ['getRelayConfig as GET', 'updateRelayConfig as PUT'],
    'admin/alimtalk/relay/templates': ['getRelayTemplates as GET'],
    'admin/alimtalk/test': ['sendAlimtalkTest as POST'],
    'notifications/schedule': ['getNotificationSchedule as GET', 'runNotificationSchedule as POST'],
    'owner/call-events/android/choices': ['getAndroidCallChoiceOptions as OPTIONS', 'recordAndroidCallChoice as POST'],
  };
  const adapters = fs.readFileSync(path.join(root, 'apps/web/src/server/local-mobile-api.js'), 'utf8');
  assert.match(adapters, /import "server-only"/);
  for (const [route, handlers] of Object.entries(endpoints)) {
    const source = fs.readFileSync(path.join(root, 'apps/web/src/app/api', route, 'route.ts'), 'utf8');
    const nextModule = `../../../mobile/src/app/api/${route}/route`;
    assert.ok(source.includes('from "@/server/local-mobile-api"'));
    const adapter = adapters.split('\n').find(line => line.includes(`from "${nextModule}"`));
    assert.ok(adapter, `The original API implementation must be reused for ${route}`);
    for (const handler of handlers) {
      assert.ok(source.includes(handler), `The unified route is missing ${handler}`);
      const [name, method] = handler.split(' as ');
      assert.ok(adapter.includes(`${method} as ${name}`), `The original ${method} must be preserved for ${route}`);
    }
  }
});

test('embedded development bookings cannot be read from a hosted deployment', async () => {
  const filename = path.join(root, 'apps/web/src/app/api/embed/mongshop/bookings/route.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  let reads = 0;
  const context = {
    exports: {},
    process: { env: { NODE_ENV: 'production' } },
    Response,
    require(moduleName) {
      assert.equal(moduleName, '@/server/local-mobile-api');
      return { getMongshopBookings: async () => { reads += 1; return new Response(); } };
    },
  };
  vm.runInNewContext(code, context);
  const read = hostname => context.exports.GET({ nextUrl: { hostname } });
  assert.equal((await read('app.petmanager.co.kr')).status, 404);
  assert.equal((await read('localhost')).status, 404);
  context.process.env.NODE_ENV = 'development';
  assert.equal((await read('example.com')).status, 404);
  assert.equal(reads, 0);
  assert.equal((await read('localhost')).status, 200);
  assert.equal(reads, 1);
});

test('local mobile resolution covers both static and nested dynamic imports', () => {
  const filename = path.join(root, 'apps/mobile/src/components/owner/sample.tsx');
  const source = [
    'import type { Profile } from "@/lib/profile";',
    'const load = () => import("@/lib/profile").then(({ profile }) => profile);',
    'const keep = "@/lib/profile";',
  ].join('\n');
  const transformed = resolveMobileImports.call({ resourcePath: filename }, source);
  assert.equal(transformed, source
    .replace('from "@/lib/profile"', 'from "../../lib/profile"')
    .replace('import("@/lib/profile")', 'import("../../lib/profile")'));
});

test('mobile styles apply to the mobile document only', async () => {
  const from = path.join(root, 'apps/web/src/app/owner/mobile/local-mobile.css');
  const input = fs.readFileSync(from, 'utf8');
  const development = await postcss([localMobileStyles()]).process(input, { from });
  assert.match(development.css, /html:has\(\.pm-local-mobile-owner\) body/);
  assert.match(development.css, /html:has\(\.pm-local-mobile-owner\)\[data-pm-native-platform="ios"\]/);
  assert.equal(development.messages.some(message => message.type === 'dependency' && message.file.endsWith(path.join('app', 'globals.css'))), true);
});

test('mobile services resolve canonical source directories; only web owns cron jobs', () => {
  const mobile = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json')));
  assert.equal(mobile.services.frontend.root, 'apps/mobile');
  assert.equal(mobile.services.backend.root, 'backend');
  for (const service of Object.values(mobile.services)) {
    assert.ok(fs.existsSync(path.join(root, service.root, 'package.json')));
  }
  assert.equal(mobile.crons, undefined);
  assert.equal(mobile.rewrites[0].destination.service, 'backend');
  assert.equal(mobile.rewrites[1].destination.service, 'frontend');
  const web = JSON.parse(fs.readFileSync(path.join(root, 'apps/web/vercel.json')));
  assert.equal(web.framework, 'nextjs');
  assert.deepEqual(web.crons.map(({ path }) => path), [
    '/api/cron/alimtalk-template-cleanup',
    '/api/cron/alimtalk-approvals',
    '/api/cron/operational-errors/cleanup',
    '/api/notifications/visit-reminders',
    '/api/media/cleanup-expired?dryRun=false',
    '/api/cron/booking-deposit-expiry',
  ]);
  const schedules = new Map(web.crons.map(({ path, schedule }) => [path, schedule]));
  assert.equal(schedules.get('/api/cron/alimtalk-approvals'), '*/5 * * * *');
  assert.equal(schedules.get('/api/cron/alimtalk-template-cleanup'), '2-59/5 * * * *');
});
