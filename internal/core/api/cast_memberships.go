// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/together"
)

// CastMembershipsHeaderName is the header a page sends back the credential and session it was last
// handed for each cast it keeps one for (the owner, 2026-12-03): its castId, sessionId and
// credential, colon-separated, each cast's comma-separated. A secret: never logged, never in a URL.
const CastMembershipsHeaderName = "Orpheum-Cast-Memberships"

// castMembershipsKept bounds how many of a header's casts are read: a device sends or receives a few
// casts at most, and a header naming more is read as far as this. A justified constant.
const castMembershipsKept = 8

// CastMembershipsHeader is the credential and session a page was last handed for each cast it keeps
// one for, which a cast's answer hands back while the cast stays in that session and the hub admits
// it, so a remote loaded again keeps its credential, as its receiver does (HandCast).
type CastMembershipsHeader struct {
	CastMemberships string `doc:"The credential and session this page was last handed for each cast it keeps one for: castId:sessionId:credential, each cast's comma-separated; a cast whose pair is absent, or not as described, is handed a new credential" header:"Orpheum-Cast-Memberships" required:"false"` //nolint:lll // one struct tag
}

// castMemberships is what header names, by cast: each pair read as described; one not as described
// is left out, never an error, its cast handed a new credential as for none.
func castMemberships(header string) map[int64]together.CastHand {
	kept := map[int64]together.CastHand{}
	for index, each := range strings.Split(header, ",") {
		if index == castMembershipsKept {
			break
		}
		parts := strings.Split(strings.TrimSpace(each), ":")
		if len(parts) != 3 || parts[2] == "" {
			continue
		}
		castID, castErr := strconv.ParseInt(parts[0], 10, 64)
		sessionID, sessionErr := strconv.ParseInt(parts[1], 10, 64)
		if castErr != nil || sessionErr != nil || castID <= 0 || sessionID <= 0 {
			continue
		}
		kept[castID] = together.CastHand{
			Credential: parts[2], CastSession: together.CastSession{SessionID: sessionID},
		}
	}
	return kept
}
