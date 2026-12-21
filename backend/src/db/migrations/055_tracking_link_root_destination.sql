-- Tracking link to the site root (owner 6.134).
-- The destination check from 003_tracking.sql required a second character
-- ('^/[^/]'), so a custom destination of exactly '/' -- the company home
-- page, e.g. for an email-signature link -- passed application validation
-- and then failed the database check, surfacing as a bare "Server error".
-- Allow the root path itself while still rejecting protocol-relative
-- destinations ('//host'), which the application guard also blocks.

ALTER TABLE tracking_links DROP CONSTRAINT IF EXISTS tracking_links_destination_check;
ALTER TABLE tracking_links ADD CONSTRAINT tracking_links_destination_check
  CHECK (destination ~ '^/($|[^/])');
