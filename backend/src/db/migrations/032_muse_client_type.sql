-- The owner's Muse assistant was first issued keys under client_type
-- 'fares' (its given name); the type is now 'muse' everywhere (owner,
-- 2026-12-18). Existing keys keep working; only the type label changes.
UPDATE api_tokens SET client_type = 'muse' WHERE client_type = 'fares';
UPDATE blog_keys SET client_type = 'muse' WHERE client_type = 'fares';
