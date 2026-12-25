// SPDX-License-Identifier: AGPL-3.0-or-later

package release

import (
	"maps"
	"slices"
)

// KeptReleases is how many releases the record names, the newest: an older one's lines are dropped
// at the next release, so the record stays well under the signed format's 64 KiB, which would
// otherwise refuse it some hundred releases on and stop every update (D812 §5).
// A core seen a digest keeps it (ChangedDigest), so a release dropped is not one changed, and a
// release older than the record's latest is refused, so one dropped is never named again.
const KeptReleases = 20

// Longest a security summary and a build's URL may be: a pending line repeats its summary for every
// release that lacks the fix, so the record's size is bounded only with these bounded.
const (
	maxSummaryBytes  = 280
	maxBuildURLBytes = 256
)

// pruned is the record naming its newest KeptReleases releases alone: each older one's image,
// pending fix, needs, provenance, withdrawal and schema are dropped.
func (record Record) pruned() Record {
	tags := newestFirst(slices.Collect(maps.Keys(record.Images)))
	if len(tags) <= KeptReleases {
		return record
	}
	for _, tag := range tags[KeptReleases:] {
		delete(record.Images, tag)
		delete(record.Pending, tag)
		delete(record.Needs, tag)
		delete(record.Provenance, tag)
		delete(record.Withdrawn, tag)
		delete(record.Schemas, tag)
	}
	return record
}

// pendingFor is the fix version lacks: its own pending line's, or, for a release older than every
// one the record names, dropped from it, the oldest named release's, which it lacks too.
func (record Record) pendingFor(version string) (Fix, bool) {
	if fix, isPending := record.Pending[version]; isPending {
		return fix, true
	}
	if _, isNamed := record.Images[version]; isNamed || len(record.Images) == 0 {
		return Fix{}, false
	}
	tags := newestFirst(slices.Collect(maps.Keys(record.Images)))
	oldest := tags[len(tags)-1]
	if order, isRelease := Compare(version, oldest); !isRelease || order >= 0 {
		return Fix{}, false
	}
	fix, isPending := record.Pending[oldest]
	return fix, isPending
}
