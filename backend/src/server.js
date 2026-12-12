'use strict';
const app = require('./app');
const config = require('./config');
const { pool } = require('./db/pool');
const { ensureAdminFromEnv } = require('./db/ensure-admin');
const { ensureMcpTokenFromEnv, ensureHubAdminFromEnv } = require('./core/users');
const events = require('./core/events');
const landing = require('./modules/landing/service');
const tracking = require('./modules/tracking/service');
const finance = require('./modules/finance/service');

let server;
let lifecycle;
function shutdown(sig) {
  console.log(`[nx-hub] ${sig} — shutting down`);
  events.stopWorker();
  if (lifecycle) clearInterval(lifecycle);
  if (server) server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 8000).unref();
}
['SIGINT', 'SIGTERM'].forEach(s => process.on(s, () => shutdown(s)));

(async () => {
  // optional bootstraps from env — never block boot
  try { await ensureAdminFromEnv(); } catch (e) { console.error('[admin] bootstrap failed:', e.message); }
  try { if (await ensureHubAdminFromEnv()) console.log('[hub-admin] super admin ready'); } catch (e) { console.error('[hub-admin] bootstrap failed:', e.message); }
  try { if (await ensureMcpTokenFromEnv()) console.log('[mcp] MCP_TOKEN identity ready'); } catch (e) { console.error('[mcp] token bootstrap failed:', e.message); }
  events.startWorker(pool);
  // scheduled publishing and campaign expiry (Spec §21)
  const tick = () => {
    landing.runLifecycle().then(c => c.length && console.log('[landing] lifecycle:', c.join(', '))).catch(e => console.error('[landing] lifecycle', e.message));
    tracking.expireAttributions().then(n => n && console.log('[tracking] expired attributions:', n)).catch(e => console.error('[tracking] expiry', e.message));
    // commission holding periods (§49): approved → payable when the hold ends
    finance.releaseDue().then(n => n && console.log('[finance] commissions now payable:', n)).catch(e => console.error('[finance] release', e.message));
  };
  lifecycle = setInterval(tick, 60e3); lifecycle.unref(); tick();
  server = app.listen(config.port, () => console.log(`[nx-hub] listening on :${config.port} (${config.env})`));
})();
