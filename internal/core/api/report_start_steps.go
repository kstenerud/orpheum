// SPDX-License-Identifier: AGPL-3.0-or-later

package api

// StartStepsBody is where a playback's start spent its time, each in milliseconds and each where its
// player knew it, so one start is attributed end to end from the core's log alone (the owner,
// 2026-12-06, "measure where the time goes"). PressedBeforeAskMs is from the person's press that
// opened the Play page, or the page's own load where none did, to when the player asked how the file
// plays; ScreenCodeMs, of that, the Play page's code loading, 0 where it was in already; and
// MountedBeforeAskMs, the Play page's mounting before the ask. For a warm-up played, the ask is the
// Play page's taking of it, not the warm-up's own ask. The rest are after the ask, as DecidedAfterMs
// is: a chunked playback's first playlist loaded (ManifestAfterMs), its first media fragment's load
// first begun (FirstFragmentAskedAfterMs: from it to FirstFragmentAfterMs, less FirstFragmentLoadMs,
// went in asking again after the core's 425), its first media fragment loaded (FirstFragmentAfterMs,
// its own load FirstFragmentLoadMs), the last of its streams' (picture, sound) first media fragment
// loaded (LastFirstFragmentAfterMs: hls.js appends nothing until each has) and its first append to a
// buffer done (FirstAppendAfterMs); a direct one's metadata loaded (MetadataAfterMs).
type StartStepsBody struct {
	PressedBeforeAskMs        *int64 `json:"pressedBeforeAskMs,omitempty"        minimum:"0" required:"false"`
	ScreenCodeMs              *int64 `json:"screenCodeMs,omitempty"              minimum:"0" required:"false"`
	MountedBeforeAskMs        *int64 `json:"mountedBeforeAskMs,omitempty"        minimum:"0" required:"false"`
	ManifestAfterMs           *int64 `json:"manifestAfterMs,omitempty"           minimum:"0" required:"false"`
	FirstFragmentAskedAfterMs *int64 `json:"firstFragmentAskedAfterMs,omitempty" minimum:"0" required:"false"`
	FirstFragmentAfterMs      *int64 `json:"firstFragmentAfterMs,omitempty"      minimum:"0" required:"false"`
	FirstFragmentLoadMs       *int64 `json:"firstFragmentLoadMs,omitempty"       minimum:"0" required:"false"`
	LastFirstFragmentAfterMs  *int64 `json:"lastFirstFragmentAfterMs,omitempty"  minimum:"0" required:"false"`
	FirstAppendAfterMs        *int64 `json:"firstAppendAfterMs,omitempty"        minimum:"0" required:"false"`
	MetadataAfterMs           *int64 `json:"metadataAfterMs,omitempty"           minimum:"0" required:"false"`
}

// attributes are the start's steps for the log: each that was told, in the order they happen.
func (steps StartStepsBody) attributes() []any {
	var attributes []any
	for _, step := range []struct {
		key string
		ms  *int64
	}{
		{"pressedBeforeAskMs", steps.PressedBeforeAskMs},
		{"screenCodeMs", steps.ScreenCodeMs},
		{"mountedBeforeAskMs", steps.MountedBeforeAskMs},
		{"manifestAfterMs", steps.ManifestAfterMs},
		{"metadataAfterMs", steps.MetadataAfterMs},
		{"firstFragmentAskedAfterMs", steps.FirstFragmentAskedAfterMs},
		{"firstFragmentAfterMs", steps.FirstFragmentAfterMs},
		{"firstFragmentLoadMs", steps.FirstFragmentLoadMs},
		{"lastFirstFragmentAfterMs", steps.LastFirstFragmentAfterMs},
		{"firstAppendAfterMs", steps.FirstAppendAfterMs},
	} {
		if step.ms != nil {
			attributes = append(attributes, step.key, *step.ms)
		}
	}
	return attributes
}
