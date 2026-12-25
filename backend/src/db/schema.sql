-- NX Business Hub — baseline applied on every migrate run (idempotent).
-- The legacy NX Partners tables were retired in M8 (owner decision, 2026-12-12):
-- migration 009 drops them from databases that still have them. Only the two
-- tables the Hub shares are created here; everything else lives in migrations/.

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  JSONB NOT NULL
);

-- What NX sells (used by payments, campaigns and commission rules). Edited by admins;
-- the seed below only adds missing rows and never overwrites an edit.
CREATE TABLE IF NOT EXISTS products (
  id       SERIAL PRIMARY KEY,
  slug     TEXT UNIQUE NOT NULL,
  name_ar  TEXT,
  name_en  TEXT,
  kind     TEXT,            -- service | solution | platform
  path     TEXT,            -- site path, e.g. /services/grow/
  sort     INT NOT NULL DEFAULT 0
);

INSERT INTO products(slug, name_ar, name_en, kind, path, sort) VALUES
  ('services/launch',        'NX Build',  'NX Build',  'service', '/services/launch/',        1),
  ('services/grow',          'NX Upgrade',    'NX Upgrade',    'service', '/services/grow/',          2),
  ('services/automation360', 'NX Automate',     'NX Automate',     'service', '/services/automation360/', 3),
  ('services/connect',       'NX Connect', 'NX Connect', 'service', '/services/connect/',       4),
  ('services/scale',         'NX Scale',   'NX Scale',   'service', '/services/scale/',         5),
  ('solutions/commerce',     'بنية التجارة والمدفوعات', 'Commerce & Payments Infrastructure', 'solution', '/solutions/commerce/', 10),
  ('solutions/delivery',     'منصة شحن وتوصيل الطرود', 'White-Label Parcel Delivery Platform', 'solution', '/solutions/delivery/', 11),
  ('solutions/plate-market', 'منصّة مزادات اللوحات المميّزة', 'Plate Auctions Platform', 'solution', '/solutions/plate-market/', 20)
ON CONFLICT (slug) DO NOTHING;
