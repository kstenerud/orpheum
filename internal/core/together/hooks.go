// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"reflect"
)

// The hub's hooks, what it asks or tells outside it, each set by a setter the server's wiring calls
// before the hub is used: none can go to the hub's constructor, since what they call is made after the
// hub, by what the hub is given (the live registry hands casts by the hub; the chunks are made after
// it). NewHub sets each to a named no-op, so an unset one is a no-op its call site need not check for,
// and Unwired names those the wiring left so, which the server's assembly test expects none of.

// snapToNoKeyframe finds no keyframe: a seek lands where it asks (SnapSeeksBy).
func snapToNoKeyframe(context.Context, int64, int64) (int64, bool) { return 0, false }

// findNoNeighbour finds no film after or before: a next or a previous is refused (MovesAlongBy).
func findNoNeighbour(context.Context, int64, Played, bool) (Played, bool) { return Played{}, false }

// nameNoFilm names no film: a guest's bar calls it a film (NamesFilmsBy).
func nameNoFilm(context.Context, int64, Played) FilmName { return FilmName{} }

// listNoTracks finds no playback's tracks: a castee's remote lists none (ListsTracksBy).
func listNoTracks(int64) (FoundTracks, bool) { return FoundTracks{}, false }

// tellNoLinksChanged tells no one a link or a locator was made (OnLinksChanged).
func tellNoLinksChanged() {}

// tellNoCastMoved tells no one a cast moved home (OnCastMoved).
func tellNoCastMoved(context.Context, EndedCast) {}

// tellNoCastMovedAlong tells no one a cast moved along with its session's film (OnCastMovedAlong).
func tellNoCastMovedAlong(EndedCast) {}

// tellNoPartChanged tells no one a person's part changed (OnPartChanged).
func tellNoPartChanged(int64) {}

// tellNoPlayingChanged tells no one what a person's devices play changed (OnPlayingChanged).
func tellNoPlayingChanged(int64) {}

// Unwired names, by their setters, the hooks the server needs set that are still at the no-op NewHub
// gave them: none once the server's wiring is whole. OnLinksChanged is set only where the core runs a
// discovery, so it is not named.
func (hub *Hub) Unwired() []string {
	var unwired []string
	for _, hook := range []struct {
		setter    string
		isUnwired bool
	}{
		{"SnapSeeksBy", isNoOp(hub.keyframeAtOrBefore, snapToNoKeyframe)},
		{"MovesAlongBy", isNoOp(hub.neighbour, findNoNeighbour)},
		{"NamesFilmsBy", isNoOp(hub.namesFilm, nameNoFilm)},
		{"ListsTracksBy", isNoOp(hub.listsTracks, listNoTracks)},
		{"OnCastMoved", isNoOp(hub.onCastMoved, tellNoCastMoved)},
		{"OnCastMovedAlong", isNoOp(hub.onCastMovedAlong, tellNoCastMovedAlong)},
		{"OnPartChanged", isNoOp(hub.onPartChanged, tellNoPartChanged)},
		{"OnPlayingChanged", isNoOp(hub.onPlayingChanged, tellNoPlayingChanged)},
		{"TellsCastsEndedTo", hub.castEnded == nil},
	} {
		if hook.isUnwired {
			unwired = append(unwired, hook.setter)
		}
	}
	return unwired
}

// isNoOp is whether hook is the named function noOp: a func compares only to nil, so by its code, which
// a named function has its own of and no closure or method value shares.
func isNoOp[F any](hook, noOp F) bool {
	return reflect.ValueOf(hook).Pointer() == reflect.ValueOf(noOp).Pointer()
}
