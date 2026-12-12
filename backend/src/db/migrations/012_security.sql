-- Platform security hardening (2026-12-12): account lockout, idle session timeout,
-- TOTP two-factor authentication with single-use recovery codes, password change tracking.
ALTER TABLE users
  ADD COLUMN failed_logins        INT NOT NULL DEFAULT 0,
  ADD COLUMN locked_until         TIMESTAMPTZ,
  ADD COLUMN password_changed_at  TIMESTAMPTZ,
  ADD COLUMN totp_secret          TEXT,          -- sealed (AES-256-GCM), see core/secrets.js
  ADD COLUMN totp_pending_secret  TEXT,          -- sealed, during enrolment only
  ADD COLUMN totp_enabled_at      TIMESTAMPTZ,
  ADD COLUMN totp_last_step       BIGINT;        -- replay protection: a code is accepted once

ALTER TABLE user_sessions
  ADD COLUMN last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN mfa_pending   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN mfa_attempts  INT NOT NULL DEFAULT 0;

CREATE TABLE user_recovery_codes (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_recovery_codes_user ON user_recovery_codes(user_id) WHERE used_at IS NULL;
