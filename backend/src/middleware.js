'use strict';
const config = require('./config');
const { HttpError } = require('./lib/http');

const net = require('net');
const crypto = require('crypto');

/** Hosts a browser request may come from: the Hub's own host and the public site (nx.sa). */
function isSiteHost(req, host) {
  if (!host) return false;
  if (host === req.get('host')) return true;
  try { return host === new URL(config.publicOrigin).host; } catch (_) { return false; }
}

/**
 * The site nginx proxies Hub paths to https://api.nx.sa, whose Traefik replaces
 * X-Forwarded-For, so req.ip would be nginx for every visitor. nginx proves itself
 * with HUB_PROXY_SECRET and passes the visitor's address in X-NX-Client-IP.
 */
function siteProxy(req, _res, next) {
  const given = req.get('x-nx-proxy-secret');
  if (config.proxySecret && given) {
    const a = Buffer.from(given), b = Buffer.from(config.proxySecret);
    const ip = String(req.get('x-nx-client-ip') || '').split(',')[0].trim();
    if (a.length === b.length && crypto.timingSafeEqual(a, b) && net.isIP(ip)) {
      Object.defineProperty(req, 'ip', { value: ip, configurable: true, enumerable: true });
    }
  }
  next();
}

// CSRF-lite: for state-changing requests, the Origin (if present) must be an allowed host.
function originGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser client (curl, server-to-server)
  let host;
  try { host = new URL(origin).host; } catch (_) { return next(new HttpError(403, 'Bad origin', 'forbidden')); }
  return isSiteHost(req, host) ? next() : next(new HttpError(403, 'Bad origin', 'forbidden'));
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
  // Never leak internals (DB errors, stack details) to the browser in production.
  const message = status >= 500 && config.isProd ? 'Server error' : (err.message || 'Server error');
  res.status(status).json({ ok: false, error: message, code: err.code || 'error', ...(err.details && status < 500 ? { details: err.details } : {}) });
}

module.exports = { isSiteHost, siteProxy, originGuard, cors, errorHandler };
