'use strict';
const config = require('./config');
const { HttpError } = require('./lib/http');

// CSRF-lite: for state-changing requests, the Origin (if present) must be an allowed host.
function originGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser client (curl, server-to-server)
  let host;
  try { host = new URL(origin).host; } catch (_) { return next(new HttpError(403, 'Bad origin', 'forbidden')); }
  const allowed = new Set([req.get('host')]);
  try { allowed.add(new URL(config.publicOrigin).host); } catch (_) {}
  return allowed.has(host) ? next() : next(new HttpError(403, 'Bad origin', 'forbidden'));
}

// Minimal CORS for the marketing-site origin, with credentials (cookies).
function cors(req, res, next) {
  const origin = req.get('origin');
  let allow = null;
  try { if (origin && new URL(origin).host === new URL(config.publicOrigin).host) allow = origin; } catch (_) {}
  if (allow) {
    res.set('Access-Control-Allow-Origin', allow);
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
}

function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  if (status >= 500) console.error('[error]', err);
  res.status(status).json({ ok: false, error: err.message || 'Server error', code: err.code || 'error', ...(err.details && status < 500 ? { details: err.details } : {}) });
}

module.exports = { originGuard, cors, errorHandler };
