-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Each person's limited networks (D769): the networks they said are limited, by the public address
-- the core saw them at (clientnet.Of), so a film plays there at their quality for limited networks.

-- name: MarkNetworkLimited :exec
-- A person said a network is limited: kept, when first.
INSERT INTO limited_network (user_id, network, marked_at_ms)
VALUES (sqlc.arg(user_id), sqlc.arg(network), sqlc.arg(marked_at_ms))
ON CONFLICT (user_id, network) DO NOTHING;

-- name: ForgetLimitedNetwork :exec
-- A person said a network is not limited, or chose Forget: it is one of theirs no more.
DELETE FROM limited_network WHERE user_id = sqlc.arg(user_id) AND network = sqlc.arg(network);

-- name: IsNetworkLimited :one
-- Whether a person said a network is limited.
SELECT CAST(EXISTS (
  SELECT 1 FROM limited_network WHERE user_id = sqlc.arg(user_id) AND network = sqlc.arg(network)
) AS INTEGER) AS is_limited;

-- name: DeleteLimitedNetworksOfUser :exec
-- A removed person's limited networks go with them (D173 section 4.6).
DELETE FROM limited_network WHERE user_id = sqlc.arg(user_id);
