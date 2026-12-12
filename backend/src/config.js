'use strict';
require('dotenv').config();

const bool = v => v === true || v === 'true' || v === '1';

const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4000', 10),
  databaseUrl: process.env.DATABASE_URL || 'postgres://localhost:5432/nx_partners',

  sessionSecret: process.env.SESSION_SECRET || 'dev-session-secret-change-me',
  ipSalt: process.env.IP_SALT || 'dev-ip-salt-change-me',
  webhookSecret: process.env.WEBHOOK_SECRET || 'dev-webhook-secret-change-me',

  // Shared secret the site nginx sends with every proxied Hub request (X-NX-Proxy-Secret).
  // Only then is X-NX-Client-IP trusted as the visitor IP: the api.nx.sa Traefik in front of
  // the Hub rewrites X-Forwarded-For to nginx's own address. Under 16 chars = disabled.
  proxySecret: (process.env.HUB_PROXY_SECRET || '').length >= 16 ? process.env.HUB_PROXY_SECRET : null,

  publicOrigin: (process.env.PUBLIC_ORIGIN || 'https://nx.sa').replace(/\/$/, ''),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,

  // Transactional email (Resend). Without an API key the app still runs and the
  // reset flow still answers normally — it just cannot deliver, which is logged
  // loudly rather than surfaced to the visitor (telling them would leak whether
  // the address exists).
  resendApiKey: process.env.RESEND_API_KEY || '',
  mailFrom: process.env.MAIL_FROM || 'NX Solutions <no-reply@server.nx.sa>',
  mailReplyTo: process.env.MAIL_REPLY_TO || 'hello@nx.sa',
  resetTokenMinutes: parseInt(process.env.RESET_TOKEN_MINUTES || '60', 10),
  // Where the "a request came in" alert goes. Comma-separated for a team inbox.
  mailAdmin: (process.env.MAIL_ADMIN || 'hello@nx.sa').split(',').map(x => x.trim()).filter(Boolean),

};

config.isProd = config.env === 'production';
config.secureCookies = config.isProd; // Secure flag only over HTTPS in prod

// Fail fast in production if secrets were left at their dev defaults.
if (config.isProd) {
  for (const k of ['sessionSecret', 'ipSalt', 'webhookSecret']) {
    if (String(config[k]).startsWith('dev-')) {
      throw new Error(`Refusing to start in production with a default ${k}. Set a strong value.`);
    }
  }
}

module.exports = config;
