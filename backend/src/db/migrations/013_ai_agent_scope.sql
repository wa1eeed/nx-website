-- Owner decision D-23 (2026-12-12): Claude (the default MCP identity, role ai_agent) may manage
-- everything in the platform except money. Finance stays read-only for it: payments.read and
-- commissions.read only, no recording, confirming, refunding, commission rules, approvals or payouts.
-- Kept with people on purpose: users.manage (accounts, roles, API tokens: would let a token grant
-- itself more power) and knowledge.approve (approving facts is the human check behind the
-- "never invent claims" rule). Secret settings (mail, storage, Tap, Claude API, security policy)
-- have no MCP tool at all.
INSERT INTO role_permissions(role_key, permission_key)
SELECT 'ai_agent', unnest(ARRAY[
  'landing.publish', 'hub.manage', 'leads.write', 'customers.write', 'affiliates.manage', 'referrals.manage',
  'notifications.manage', 'integrations.manage', 'settings.manage', 'audit.read'])
ON CONFLICT DO NOTHING;

UPDATE roles SET description = 'Default MCP identity: manages content, publishing, leads, affiliates, settings and integrations; finance read-only; no users, tokens or knowledge approval'
WHERE key = 'ai_agent';
