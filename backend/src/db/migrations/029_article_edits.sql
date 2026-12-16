-- Article editor (owner 6.77): what a request came back with, when it is neither an article nor a post. Today that is the
-- edit Claude proposes for an article: { slug, bases, edits: [{ lang, fields, body, summary }], decided }.
ALTER TABLE content_runs ADD COLUMN IF NOT EXISTS result JSONB;
