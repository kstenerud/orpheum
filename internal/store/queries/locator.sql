-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Device locators: what a signed-in device finds its core by at a discovery, one per session, kept
-- as their hashes (discovery-core.md K7; the discovery protocol's section 3.1).

-- name: SetLocator :exec
-- The session's locator, replacing the one it had: each visit gets a fresh one.
INSERT INTO locator (session_secret_sha256, hash, issued_at_ms)
VALUES (sqlc.arg(session_secret_sha256), sqlc.arg(hash), sqlc.arg(issued_at_ms))
ON CONFLICT (session_secret_sha256) DO UPDATE SET hash = excluded.hash, issued_at_ms = excluded.issued_at_ms
-- Only when it changes something (D303, DL9).
WHERE (locator.hash, locator.issued_at_ms) IS NOT (excluded.hash, excluded.issued_at_ms);

-- name: ListUnrevokedLocators :many
-- The locators of every session not revoked, with when it was signed in and last used, from which
-- the core decides which are alive (auth's isSessionAlive).
-- Driven from locator, one row per signed-in device, never from grant, which keeps every grant ever
-- issued: CROSS JOIN fixes the order, which the planner cannot know without statistics (D303).
SELECT locator.hash, "grant".issued_at_ms, "grant".last_used_at_ms FROM locator
CROSS JOIN "grant" ON "grant".secret_sha256 = locator.session_secret_sha256
WHERE "grant".kind = 'session' AND "grant".revoked_at_ms IS NULL
ORDER BY locator.hash;

-- name: GetUnrevokedSessionOfLocator :one
-- The session a locator belongs to, by the locator's hash, if not revoked, with when it was signed
-- in and last used, from which the core decides whether it is alive (auth's isSessionAlive): what
-- an offer made under it is proven under is that session's hash.
SELECT locator.session_secret_sha256, "grant".issued_at_ms, "grant".last_used_at_ms FROM locator
CROSS JOIN "grant" ON "grant".secret_sha256 = locator.session_secret_sha256
WHERE locator.hash = sqlc.arg(hash) AND "grant".kind = 'session' AND "grant".revoked_at_ms IS NULL;
