-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Trakt links: each person's own link to their Trakt account, its tokens sealed for its row (D610
-- section 2; plans/trakt.md, stage a). Written by internal/core/providers/trakt alone.

-- name: SetTraktLink :exec
-- A person's link as Trakt last answered it: made by linking, or its tokens replaced by a refresh.
-- Either way the link works again.
INSERT INTO trakt_link (user_id, access_token, refresh_token, expires_at, account_name, linked_at, needs_link_again)
VALUES (sqlc.arg(user_id), sqlc.arg(access_token), sqlc.arg(refresh_token), sqlc.arg(expires_at),
  sqlc.arg(account_name), sqlc.arg(linked_at), 0)
ON CONFLICT (user_id) DO UPDATE SET access_token = excluded.access_token,
  refresh_token = excluded.refresh_token, expires_at = excluded.expires_at,
  account_name = excluded.account_name, linked_at = excluded.linked_at, needs_link_again = 0
-- Only when it changes something (D303, DL9).
WHERE (trakt_link.access_token, trakt_link.refresh_token, trakt_link.expires_at, trakt_link.account_name,
  trakt_link.linked_at, trakt_link.needs_link_again)
  IS NOT (excluded.access_token, excluded.refresh_token, excluded.expires_at, excluded.account_name,
  excluded.linked_at, 0);

-- name: GetTraktLink :one
SELECT user_id, access_token, refresh_token, expires_at, account_name, linked_at, needs_link_again
FROM trakt_link WHERE user_id = sqlc.arg(user_id);

-- name: ListTraktLinksDueForRefresh :many
-- The links whose access token expires before a time and that still work: those a refresh keeps.
SELECT user_id FROM trakt_link
WHERE expires_at < sqlc.arg(expires_before) AND needs_link_again = 0
ORDER BY expires_at, user_id;

-- name: MarkTraktLinkNeedsLinkAgain :exec
-- Trakt refused the link's tokens: revoked at trakt.tv, or a refresh token already spent.
UPDATE trakt_link SET needs_link_again = 1 WHERE user_id = sqlc.arg(user_id) AND needs_link_again = 0;

-- name: DeleteTraktLink :exec
-- Unlinking, and a person's removal, which unlinks first.
DELETE FROM trakt_link WHERE user_id = sqlc.arg(user_id);
