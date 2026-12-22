// SPDX-License-Identifier: AGPL-3.0-or-later

package library

// The closed sets the schema's checks name (schema.md) that both the ingest and identification
// write or read: a file's filing (D163), a title's kind (D162), and the kinds of image an item
// shows. Defined here, the lower of the two packages, so each value is written once.
const (
	// How a kind of library's identification filed a video (file_filing, D363 §5).
	FilingListed       = "listed"
	FilingUnidentified = "unidentified"
	FilingExtra        = "extra"
	// How a scan filed what it found at a place (place.read_outcome, D426 §4): read, or a path skipped or
	// that could not be read.
	FilingRead = "read"
	// How a read place is reported, from the file it holds: a video, which each kind of library that
	// covers it files; a copy of a video found first at another place, that video's place (D363 §2);
	// a sidecar, which belongs to a video beside it.
	FilingVideo    = "video"
	FilingCopy     = "copy"
	FilingAttached = "attached"
	FilingSkipped  = "skipped"
	FilingErrored  = "errored"
	// ReasonNoPicture is why a read video is filed skipped when its probe found no picture, only
	// sound or covers (media-kinds-and-sets.md §11.2): a problem the admin is shown, not a video. The
	// skip rules the node applies are nodeproto.SkipRule's; this one is the core's, from the probe.
	ReasonNoPicture = "noPicture"

	// LibraryKindMovie is a library of films, whose names may also make episodes (D363 removed the
	// mixed kind).
	LibraryKindMovie = "movie"
	// LibraryKindSeries is a series library, every video of which is an episode of a series (the
	// owner, 2026-10-13).
	LibraryKindSeries = "series"
	// LibraryKindOther is a library of videos that are neither films nor series, home movies,
	// concerts, lectures and clips, every one a title of the kind other and none identified online
	// (D349 §3).
	LibraryKindOther = "other"

	TitleKindMovie   = "movie"
	TitleKindEpisode = "episode"
	TitleKindExtra   = "extra"
	// TitleKindOther is a video of an other library: one file, never matched (D349 §3).
	TitleKindOther = "other"

	// The kinds itemKindSeries and itemKindPerson are an item's kinds beside a title's (D303, D426 §2).
	itemKindSeries = "series"
	itemKindPerson = "person"

	ArtPoster   = "poster"
	ArtBackdrop = "backdrop"
	ArtLogo     = "logo"
	ArtStill    = "still"

	// ArtSourceFrame is the source of a frame still the node took from an item's own video: the last
	// resort of a film, an episode or an other video nothing else gives a picture (D362).
	ArtSourceFrame = "frame"
)

// MetadataSourceTMDB is a library that takes its data from TMDB only; the others take NFO files
// first, or only (D184).
const MetadataSourceTMDB = "tmdb"

// MetadataSourceNFO is a library that takes its data from NFO files only, as every other library does
// (D349 §10).
const MetadataSourceNFO = "nfo"

// PrefersImagesBesideTheMedia is whether a library shows an image beside the media over its
// provider's of the same kind: every library but one that takes TMDB only (D215 §1), as
// ListShownArtwork orders them.
func PrefersImagesBesideTheMedia(metadataSource string) bool {
	return metadataSource != MetadataSourceTMDB
}
