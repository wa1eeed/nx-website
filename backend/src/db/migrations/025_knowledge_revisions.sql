-- Marketing knowledge base in Settings (owner 6.60, 2026-12-15): every change to a knowledge entry
-- (create, edit, approve, needs-confirmation, retire, restore) is kept as a numbered revision with a
-- full snapshot, so the owner can see who changed what and restore an older wording.
-- Append-only: rows are never updated or deleted.
CREATE TABLE IF NOT EXISTS knowledge_revisions (
  id          BIGSERIAL PRIMARY KEY,
  key         TEXT NOT NULL,
  rev         INTEGER NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('import','create','update','approved','needs_confirmation','retired','restore')),
  snapshot    JSONB NOT NULL,          -- { kind, lang, title, body, data, source, status }
  note        TEXT,
  created_by  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key, rev)
);
CREATE INDEX IF NOT EXISTS knowledge_revisions_key ON knowledge_revisions(key, rev DESC);

-- Starting point: one revision per existing entry, as it stands today.
INSERT INTO knowledge_revisions(key, rev, action, snapshot, created_by, created_at)
SELECT k.key, 1, 'import',
       jsonb_build_object('kind', k.kind, 'lang', k.lang, 'title', k.title, 'body', k.body, 'data', k.data, 'source', k.source, 'status', k.status),
       COALESCE(k.approved_by, 'system'), k.updated_at
FROM knowledge_entries k
WHERE NOT EXISTS (SELECT 1 FROM knowledge_revisions r WHERE r.key = k.key);
