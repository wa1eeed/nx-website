-- Company pages polish (owner 6.171): free subscription plan name, and the
-- owner's MCP assistants may read/write compliance records so they can add
-- company records (there is no compliance delete MCP tool; panel delete
-- stays with compliance.write holders in the panel).
ALTER TABLE compliance_items ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT '';
INSERT INTO role_permissions(role_key, permission_key) VALUES
 ('ai_agent','compliance.read'),('ai_agent','compliance.write')
ON CONFLICT DO NOTHING;
