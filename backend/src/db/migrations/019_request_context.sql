-- Visit context on requests (owner 6.50): device, language, time zone and the session's pages with
-- active seconds, as sent by the site/landing scripts with a form and the request's User-Agent.
-- Built and clipped by core/visit-context.js. No IP address or precise location.
ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS context JSONB NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN form_submissions.context IS 'Visit context: device {type, os, browser, in_app, screen, viewport, touch}, lang, tz, pages [{path,title,at,secs}], session {started_at, secs_before_submit, active_secs, page_count, landing, referrer_host}';
