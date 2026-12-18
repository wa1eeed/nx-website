-- Owner instruction 6.79 (2026-12-18): MCP connections are for any third-party
-- assistant, not Claude only. Each connector key records which client it was
-- issued to so the panel can name, scope, rotate and revoke connections
-- independently. Existing keys keep working: env keys are marked as such and
-- keys whose name mentions Claude are classified as Claude; the rest stay
-- "custom" until the owner reissues them under a named connection.
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS client_type TEXT NOT NULL DEFAULT 'custom';

UPDATE api_tokens SET client_type = 'env' WHERE name = 'env MCP_TOKEN';
UPDATE api_tokens SET client_type = 'claude'
 WHERE client_type = 'custom' AND name ILIKE '%claude%';

CREATE INDEX IF NOT EXISTS api_tokens_client_type ON api_tokens(client_type);
