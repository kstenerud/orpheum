// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"maps"
	"slices"
	"unicode/utf8"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// CastingKind is the kind of cast a device's browser makes itself, which the core never sends.
type CastingKind string

const (
	// CastingGoogleCast is a cast to a Google Cast device, which the device's browser names.
	CastingGoogleCast CastingKind = "googleCast"
	// CastingAirPlay is a cast by AirPlay, whose receiver a page never learns.
	CastingAirPlay CastingKind = "airPlay"
)

// maxCastingNameRunes is the longest receiver's name a device says, as a guest receiver's grant takes it.
const maxCastingNameRunes = 100

// Casting is the cast a device's browser says it makes (MessageCasting), which a move of its part away
// offers the device moved to again (Joined.CastAgain, D871 §8): its kind, and the Google Cast
// device's name; none for AirPlay.
type Casting struct {
	Kind         CastingKind `json:"kind"`
	ReceiverName string      `json:"receiverName,omitempty"`
}

// isKnown is whether a device may say it: a Google Cast device named, within the length a name has,
// or AirPlay unnamed.
func (said Casting) isKnown() bool {
	switch said.Kind {
	case CastingGoogleCast:
		return said.ReceiverName != "" && utf8.RuneCountInString(said.ReceiverName) <= maxCastingNameRunes
	case CastingAirPlay:
		return said.ReceiverName == ""
	default:
		return false
	}
}

// takeCasting keeps a device's word on the cast its browser makes, nil for none, and logs each change;
// a word no device may say is refused and changes nothing.
func (current *session) takeCasting(ctx context.Context, who *member, from *device, said *Casting) {
	if said != nil && !said.isKnown() {
		from.send(Refusal(codeInvalid, "no cast a device may say it makes", 0))
		return
	}
	if (said == nil && from.casting == nil) || (said != nil && from.casting != nil && *said == *from.casting) {
		return
	}
	from.casting = said
	kind := CastingKind("")
	if said != nil {
		kind = said.Kind
	}
	current.logger.InfoContext(ctx, "watch together: a device said the cast its browser makes",
		append([]any{slogx.EventKey, "togetherDeviceCasting"},
			append(current.deviceAttributes(who, from), "castingKind", string(kind))...)...)
}

// castingOf is the cast the first of devices by id says its browser makes, nil where none says one:
// what a move cutting them off offers again (D871 §8).
func castingOf(devices map[int64]*device) *Casting {
	for _, id := range slices.Sorted(maps.Keys(devices)) {
		if said := devices[id].casting; said != nil {
			return said
		}
	}
	return nil
}
