-- SPDX-License-Identifier: AGPL-3.0-or-later
-- People and their roles (schema.md, People; D125, D130). schema.md defines no live_user view,
-- so these read the table and name the tombstone condition themselves.

-- name: GetRoleByName :one
SELECT id, name, is_builtin, capabilities, revision
FROM role
WHERE name = ?;

-- name: CountLiveUsers :one
SELECT count(*) FROM user WHERE removed_at_ms IS NULL;

-- name: InsertUser :one
INSERT INTO user (name, role_id, password_hash, admin_note, created_at_ms)
VALUES (sqlc.arg(name), sqlc.arg(role_id), sqlc.arg(password_hash), sqlc.arg(admin_note), sqlc.arg(created_at_ms))
RETURNING id;

-- name: GetLiveUserByName :one
-- A name finds its person whatever the case of its ASCII letters (SQLite's NOCASE), and names are
-- unique in the same way, so no two people differ only by a capital (the owner, 2026-09-27).
SELECT user.id, user.name, user.password_hash, role.name AS role_name, role.capabilities,
  user.sign_in_failures
FROM user
JOIN role ON role.id = user.role_id
WHERE user.name = ? COLLATE NOCASE AND user.removed_at_ms IS NULL;

-- name: GetLiveUserByID :one
SELECT user.id, user.name, user.password_hash, user.admin_note, user.role_id, role.name AS role_name,
  role.capabilities, user.sign_in_failures, user.last_sign_in_failure_at_ms, user.last_sign_in_failure_address
FROM user
JOIN role ON role.id = user.role_id
WHERE user.id = ? AND user.removed_at_ms IS NULL;

-- name: ListLivePeopleWithRoles :many
-- Every live person with their role: what the auth service holds in memory, so no request reads the
-- database to learn who is asking (D891 section 2).
SELECT user.id, user.name, user.role_id, role.name AS role_name, role.capabilities
FROM user
JOIN role ON role.id = user.role_id
WHERE user.removed_at_ms IS NULL;

-- name: UpdateUserPasswordHash :exec
UPDATE user SET revision = revision + 1, password_hash = sqlc.arg(password_hash)
WHERE id = sqlc.arg(id) AND removed_at_ms IS NULL;

-- name: RecordSignInFailure :exec
-- A sign-in with the person's name failed (D861 section 5): one more since their last success, at
-- failed_at_ms from address. It changes nothing of the account, so revision stays.
UPDATE user SET sign_in_failures = sign_in_failures + 1,
  last_sign_in_failure_at_ms = sqlc.arg(failed_at_ms), last_sign_in_failure_address = sqlc.arg(address)
WHERE id = sqlc.arg(id) AND removed_at_ms IS NULL;

-- name: ResetSignInFailures :exec
-- The person signed in: the failures before it are forgotten (D861 section 5). A person with none
-- is not written, so a sign-in writes nothing more where nothing failed.
UPDATE user SET sign_in_failures = 0, last_sign_in_failure_at_ms = NULL, last_sign_in_failure_address = NULL
WHERE id = sqlc.arg(id) AND sign_in_failures != 0;

-- name: ListLiveUsers :many
-- Everyone, for the admin's list of people: whether each has set a password yet, and the admin's
-- note of who each is for (D246 section 2). A page: at most max_rows (-1 for everyone) after the
-- person named after_name with after_id, by name ('' and 0 for the first).
SELECT user.id, user.name, role.name AS role_name, user.admin_note, user.password_hash IS NOT NULL AS has_password,
  user.created_at_ms, user.sign_in_failures, user.last_sign_in_failure_at_ms, user.last_sign_in_failure_address
FROM user
JOIN role ON role.id = user.role_id
WHERE user.removed_at_ms IS NULL
  AND (user.name COLLATE NOCASE > CAST(sqlc.arg(after_name) AS TEXT)
    OR (user.name COLLATE NOCASE = CAST(sqlc.arg(after_name) AS TEXT) AND user.id > CAST(sqlc.arg(after_id) AS INTEGER)))
ORDER BY user.name COLLATE NOCASE, user.id
LIMIT sqlc.arg(max_rows);

-- name: SetUserAdminNote :exec
UPDATE user SET revision = revision + 1, admin_note = sqlc.narg(admin_note) WHERE id = sqlc.arg(id) AND removed_at_ms IS NULL;

-- name: RenameUser :exec
UPDATE user SET revision = revision + 1, name = sqlc.arg(name) WHERE id = sqlc.arg(id);

-- A person removed (S40, D305 section 1): what was theirs is deleted, and their row stays only as
-- a nameless tombstone, so ids are never reused and their name is free for someone new.

-- name: RemoveUser :execrows
-- Their row, nameless: no name, password or note of theirs is kept.
UPDATE user SET revision = revision + 1, removed_at_ms = sqlc.arg(removed_at_ms), name = '', password_hash = NULL,
  admin_note = NULL
WHERE id = sqlc.arg(id) AND removed_at_ms IS NULL;

-- name: DeleteLocatorsOfRemovedUser :exec
-- What each of their sessions was found by at a discovery (discovery-core.md K7).
DELETE FROM locator
WHERE session_secret_sha256 IN (SELECT owned.secret_sha256 FROM "grant" AS owned WHERE owned.user_id = sqlc.arg(user_id));

-- name: DeleteInvitationLinksOfRemovedUser :exec
-- The links of the invitation that made their account, and any of theirs (D246 section 2).
DELETE FROM invitation_link
WHERE invitation_id IN (SELECT made.id FROM invitation AS made WHERE made.made_user_id = sqlc.arg(user_id))
   OR secret_sha256 IN (SELECT owned.secret_sha256 FROM "grant" AS owned WHERE owned.user_id = sqlc.arg(user_id));

-- name: DeleteInvitationsOfRemovedUser :exec
-- The invitation that made their account.
DELETE FROM invitation WHERE made_user_id = sqlc.arg(user_id);

-- name: DeleteGrantsDerivedFromRemovedUser :exec
-- The credentials derived from theirs (D177), which held nothing but what theirs gave.
DELETE FROM "grant"
WHERE parent_secret_sha256 IN (SELECT owned.secret_sha256 FROM "grant" AS owned WHERE owned.user_id = sqlc.arg(user_id));

-- name: DeleteGrantsOfRemovedUser :many
-- Every credential of theirs, live or ended: sessions, links, device codes (D154). It names each
-- session that was live, so its live sockets can be told (D621).
DELETE FROM "grant" WHERE user_id = sqlc.arg(user_id)
RETURNING kind, secret_sha256, revoked_at_ms;

-- name: DeleteDevicesOfRemovedUser :exec
-- Their devices, once their plays, which name them, are deleted.
DELETE FROM device WHERE user_id = sqlc.arg(user_id);

-- name: DeleteRealmKeyOfUser :execrows
-- The person's version-1 key: when they are removed, and once their version-2 key is made (D527 section 2.2).
DELETE FROM realm_key WHERE user_id = sqlc.arg(user_id);


-- name: DemoteAdministrators :many
-- Everyone whose role administers, given the built-in user role: the first step of the operator's
-- reset of who administers (orpheum reset-admin). Returns who was demoted.
UPDATE user SET revision = revision + 1, role_id = (SELECT id FROM role WHERE name = 'user' AND is_builtin = 1)
WHERE removed_at_ms IS NULL
  AND role_id IN (SELECT id FROM role WHERE ',' || capabilities || ',' LIKE '%,administer,%')
RETURNING name;
