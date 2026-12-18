-- A run queued from /admin (or a command) can be assigned to one MCP connection
-- chosen by the owner for that run only; NULL keeps the pinned-executor rule.
ALTER TABLE content_runs ADD COLUMN IF NOT EXISTS assigned_token_id BIGINT REFERENCES api_tokens(id);
