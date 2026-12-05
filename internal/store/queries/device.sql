-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's devices (schema.md, device; D217 section 8): made at sign-in, named by the client.

-- name: InsertDevice :one
INSERT INTO device (user_id, name, platform, added_at, last_signed_in_at)
VALUES (sqlc.arg(user_id), sqlc.arg(name), sqlc.arg(platform), sqlc.arg(signed_in_at), sqlc.arg(signed_in_at))
RETURNING id;

-- name: ListLiveDevicesOfUser :many
-- A person's devices, most recently used first: when each was last used, by the latest use of any
-- of its sessions, whether any is still live, and whether a live one a code activated (the device
-- scope), which the person's account page names (the device code audit's M4), and its settings: its
-- sound offset, which a Watch Together viewer signed in on it starts from, and its data caps (D493).
-- A guest receiver, a Google Cast device signed in for one cast (D465 section 1), is no device of
-- theirs to list.
SELECT device.id, device.name, device.platform, device.added_at, device.sound_offset_ms,
  device.data_cap_wifi_kbps, device.data_cap_mobile_kbps, device.data_cap_unknown_kbps,
  CAST(coalesce(max("grant".last_used_at), device.added_at) AS INTEGER) AS last_used_at,
  CAST(coalesce(max("grant".revoked_at IS NULL AND ("grant".expires_at IS NULL OR "grant".expires_at > sqlc.arg(now))), 0) AS INTEGER) AS is_signed_in,
  CAST(coalesce(max("grant".scope = 'device' AND "grant".revoked_at IS NULL), 0) AS INTEGER) AS is_by_code
FROM device
LEFT JOIN "grant" ON "grant".device_id = device.id AND "grant".kind = 'session'
WHERE device.user_id = sqlc.arg(user_id) AND device.removed_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "grant" AS guest
    WHERE guest.device_id = device.id AND guest.kind = 'session' AND guest.scope = 'guestReceiver'
  )
GROUP BY device.id
ORDER BY last_used_at DESC, device.id DESC;

-- name: ListLiveDevicesOfSessionScope :many
-- The devices not removed that a session of the scope was signed in on: the guest receivers a core
-- that stopped left kept (D465 section 1), to remove as it starts. Read from the live devices, a
-- household's handful, by their index, and each one's grants by theirs: never every session.
SELECT device.id, device.user_id FROM device
WHERE device.removed_at IS NULL AND device.user_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "grant"
    WHERE "grant".device_id = device.id AND "grant".kind = 'session' AND "grant".scope = sqlc.arg(scope)
  )
ORDER BY device.user_id, device.id;

-- name: RenameDevice :exec
UPDATE device SET name = sqlc.arg(name) WHERE id = sqlc.arg(id);

-- name: SetDeviceSoundOffset :exec
-- How far a device's sound is moved from its picture, in ms: later when positive, earlier when
-- negative, for a device that plays one of them late; its person sets it there.
UPDATE device SET sound_offset_ms = sqlc.arg(sound_offset_ms) WHERE id = sqlc.arg(id);

-- name: SetDeviceDataCaps :exec
-- The most a film may use on each kind of network a device says it is on, kbit/s, all three at
-- once; NULL is No limit (D493).
UPDATE device SET data_cap_wifi_kbps = sqlc.narg(wifi_kbps), data_cap_mobile_kbps = sqlc.narg(mobile_kbps),
  data_cap_unknown_kbps = sqlc.narg(unknown_kbps)
WHERE id = sqlc.arg(id);

-- name: KeepOwnPictureGivenUp :exec
-- A device's player gave a film's own picture up as one it cannot play (D266): kept, when first.
INSERT INTO own_picture_given_up (device_id, file_id, given_up_at)
VALUES (sqlc.arg(device_id), sqlc.arg(file_id), sqlc.arg(given_up_at))
ON CONFLICT (device_id, file_id) DO NOTHING;

-- name: IsOwnPictureGivenUp :one
-- Whether a device's player gave a film's own picture up, so its playback starts at the twin.
SELECT CAST(EXISTS (
  SELECT 1 FROM own_picture_given_up WHERE device_id = sqlc.arg(device_id) AND file_id = sqlc.arg(file_id)
) AS INTEGER) AS is_given_up;

-- name: DiscardOwnPicturesGivenUpOfFiles :execrows
-- Every device's give-up of the own pictures of the files named, a JSON array of ids: a discarding
-- rescan throws each out, so each device tries the file's own picture again (D535 section 10).
DELETE FROM own_picture_given_up
WHERE file_id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT)));

-- name: RemoveDevice :exec
-- A device revoked (D218 section 4): it leaves the list, and its sessions end.
UPDATE device SET removed_at = sqlc.arg(removed_at) WHERE id = sqlc.arg(id);

-- name: RevokeCredentialsOfDevice :many
-- A removed device's sessions and its device secret: it is neither signed in nor resumed again.
-- Each one ended says its kind and its hash, so the sessions ended can be counted and named (D621).
UPDATE "grant" SET revoked_at = sqlc.arg(revoked_at)
WHERE device_id = sqlc.arg(device_id) AND revoked_at IS NULL
  AND (kind = 'session' OR (kind = 'issued_secret' AND scope = 'deviceSecret'))
RETURNING kind, secret_sha256;

-- name: RevokeDeviceSecretsOfDevice :exec
-- The device secrets a device held before a sign-in issued it a new one (the third audit's A8).
UPDATE "grant" SET revoked_at = sqlc.arg(revoked_at)
WHERE device_id = sqlc.arg(device_id) AND kind = 'issued_secret' AND scope = 'deviceSecret'
  AND revoked_at IS NULL;

-- name: GetLiveDeviceOfUser :one
-- One of a person's devices, when it is theirs and has not been removed.
SELECT id, name, platform, sound_offset_ms, data_cap_wifi_kbps, data_cap_mobile_kbps, data_cap_unknown_kbps
FROM device
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND removed_at IS NULL;

-- name: RecordDeviceSignIn :exec
-- A device signed in again (D221): its platform as it says now, and when.
UPDATE device SET platform = sqlc.arg(platform), last_signed_in_at = sqlc.arg(signed_in_at) WHERE id = sqlc.arg(id);
