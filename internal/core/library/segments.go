// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// SegmentType is what a media segment is, as media_segment.type holds it (D82, D159;
// plans/media-segments.md): what a player does with it follows from it.
type SegmentType string

// The types of segment.
const (
	SegmentIntro      SegmentType = "intro"
	SegmentRecap      SegmentType = "recap"
	SegmentPreview    SegmentType = "preview"
	SegmentCredits    SegmentType = "credits"
	SegmentCommercial SegmentType = "commercial"
	// SegmentUnknown is a range marked but of no type known: shown, never acted on.
	SegmentUnknown SegmentType = "unknown"
	// SegmentEpisodeBoundary is where one episode ends and the next begins inside one file (D159).
	SegmentEpisodeBoundary SegmentType = "episode_boundary"
)

// SegmentProvider is what found a segment, as media_segment.provider holds it.
type SegmentProvider string

// The providers of segments.
const (
	// ProviderChapters found it as a chapter of the file whose title names it.
	ProviderChapters SegmentProvider = "chapters"
	// ProviderFingerprint is audio found repeated across a season's episodes (D115), kept by
	// internal/core/repeats.
	ProviderFingerprint SegmentProvider = "fingerprint"
	// ProviderPerson is a person's correction, which beats every detector and survives re-detection.
	ProviderPerson SegmentProvider = "person"
)

// chapterConfidence is how sure a segment found from a chapter's title is: the file's author named it.
const chapterConfidence = 1.0

// chapterTitleType is the segment a chapter's title names, given lowercased and trimmed, as its whole
// title: any other chapter is a chapter and nothing more. "op" and "ed" are anime's opening and ending.
func chapterTitleType(title string) (SegmentType, bool) {
	switch title {
	case "intro", "opening", "op", "opening credits", "opening theme", "title sequence":
		return SegmentIntro, true
	case "recap", "previously", "previously on":
		return SegmentRecap, true
	case "preview", "next episode", "next time":
		return SegmentPreview, true
	case "credits", "ending", "ed", "end credits", "closing credits", "outro":
		return SegmentCredits, true
	}
	return "", false
}

// Segment is one typed range of a file's timeline, and what found it.
type Segment struct {
	Type     SegmentType     `json:"type"`
	StartMs  int64           `json:"startMs"`
	EndMs    int64           `json:"endMs"`
	Provider SegmentProvider `json:"-"`
}

// chapterSegments are the segments a probe's chapters name, in order, each once: a chapter whose title,
// trimmed, is one chapterTitleType names, whatever its case. A chapter that ends where or before it
// starts, or past the file's length where the probe gives one, marks nothing it can be trusted for.
func chapterSegments(probe nodeproto.Probe) []Segment {
	found := []Segment{}
	for _, chapter := range probe.Chapters {
		segmentType, isNamed := chapterTitleType(strings.ToLower(strings.TrimSpace(chapter.ContainerTitle)))
		if !isNamed || chapter.StartMs < 0 || chapter.EndMs <= chapter.StartMs {
			continue
		}
		if length := probe.Format.DurationMs; length > 0 && chapter.EndMs > length {
			continue
		}
		found = append(found, Segment{Type: segmentType, StartMs: chapter.StartMs, EndMs: chapter.EndMs})
	}
	slices.SortFunc(found, func(one, other Segment) int {
		return cmp.Or(cmp.Compare(one.StartMs, other.StartMs), cmp.Compare(one.EndMs, other.EndMs),
			strings.Compare(string(one.Type), string(other.Type)))
	})
	return slices.Compact(found)
}

// syncChapterSegments makes a file's chapter-named segments those its probe's chapters name: the chapter
// provider's rows it no longer names go and those it newly names come, and no other provider's row is
// touched, a person's above all. A file read again unchanged writes nothing.
func (batch *ingestBatch) syncChapterSegments(ctx context.Context, fileID int64, probe nodeproto.Probe) error {
	encoded, err := json.Marshal(chapterSegments(probe))
	if err != nil {
		return fmt.Errorf("encode the chapter segments of file %d: %w", fileID, err)
	}
	err = batch.queries.DeleteDetectedSegmentsNotIn(ctx, sqlcgen.DeleteDetectedSegmentsNotInParams{
		FileID: fileID, Provider: string(ProviderChapters), Found: string(encoded),
	})
	if err == nil {
		err = batch.queries.InsertDetectedSegmentsMissing(ctx, sqlcgen.InsertDetectedSegmentsMissingParams{
			FileID: fileID, Provider: string(ProviderChapters), ConfidenceShare: chapterConfidence,
			Found: string(encoded),
		})
	}
	if err != nil {
		return fmt.Errorf("keep the chapter segments of file %d: %w", fileID, err)
	}
	return nil
}

// DetectedSegment is one range a detector found of a file, and how sure it is.
type DetectedSegment struct {
	Type       SegmentType
	StartMs    int64
	EndMs      int64
	Confidence float64
}

// ReplaceDetectedSegments makes a file's segments of one detector's, provider, those found, in the
// caller's transaction: the provider's earlier rows go, and no other provider's row is touched, a
// person's above all. It is how a detector outside this package keeps what it found
// (internal/core/repeats' fingerprint), for this package alone writes media_segment.
func ReplaceDetectedSegments(
	ctx context.Context, queries *sqlcgen.Queries, fileID int64, provider SegmentProvider, found []DetectedSegment,
) error {
	err := queries.DeleteProviderSegmentsOfFile(ctx, sqlcgen.DeleteProviderSegmentsOfFileParams{
		FileID: fileID, Provider: string(provider),
	})
	if err != nil {
		return fmt.Errorf("forget file %d's %s segments: %w", fileID, provider, err)
	}
	for _, segment := range found {
		err := queries.InsertSegment(ctx, sqlcgen.InsertSegmentParams{
			FileID: fileID, Type: string(segment.Type), StartMs: segment.StartMs, EndMs: segment.EndMs,
			Provider: string(provider), ConfidenceShare: segment.Confidence,
		})
		if err != nil {
			return fmt.Errorf("keep file %d's %s: %w", fileID, segment.Type, err)
		}
	}
	return nil
}

// SegmentsOfFile is a file's segments as its player takes them, in order: of each type, a person's
// where they set any, else every detector's. The caller has checked the person reaches the file.
func (browser *Browser) SegmentsOfFile(ctx context.Context, fileID int64) ([]Segment, error) {
	segments, err := segmentsOfFiles(ctx, browser.database.Read(), []int64{fileID})
	if err != nil {
		return nil, err
	}
	if segments[fileID] == nil {
		return []Segment{}, nil
	}
	return segments[fileID], nil
}

// segmentsOfFiles are each of fileIDs' segments as SegmentsOfFile gives them, in one statement; a
// file with none is not in the map.
func segmentsOfFiles(ctx context.Context, queries *sqlcgen.Queries, fileIDs []int64) (map[int64][]Segment, error) {
	encoded, err := json.Marshal(fileIDs)
	if err != nil {
		return nil, fmt.Errorf("encode %d file ids: %w", len(fileIDs), err)
	}
	rows, err := queries.ListSegmentsOfFiles(ctx, string(encoded))
	if err != nil {
		return nil, fmt.Errorf("read the segments of %d files: %w", len(fileIDs), err)
	}
	segments := make(map[int64][]Segment, len(fileIDs))
	for _, row := range rows {
		segments[row.FileID] = append(segments[row.FileID], Segment{
			Type: SegmentType(row.Type), StartMs: row.StartMs, EndMs: row.EndMs,
			Provider: SegmentProvider(row.Provider),
		})
	}
	return segments, nil
}

// CreditsStartOf is where a file's credits start, of its segments as SegmentsOfFile gives them: the
// latest credits segment's start, where it has one. It is the point Up next is offered at, and where
// a play of the file is finished (D615 §1). The web SDK's creditsStartOf
// (web/packages/sdk/src/up-next-lead.ts) is its twin: the two change together. No segment is passed
// over here for how sure its finder was; one that starts before half of its file is not believed,
// by FileEnd.believesItsCredits and the SDK's believedCreditsStartMs (D615 §4).
func CreditsStartOf(segments []Segment) (startMs int64, isKnown bool) {
	for _, segment := range segments {
		if segment.Type == SegmentCredits && (!isKnown || segment.StartMs > startMs) {
			startMs, isKnown = segment.StartMs, true
		}
	}
	return startMs, isKnown
}

// CreditsStarts are where files' credits start (CreditsStartOf), by file id; a file whose credits are
// not known is not in it.
type CreditsStarts map[int64]int64

// ReadCreditsStarts are where each of fileIDs' credits start, where they are known, in one statement.
func ReadCreditsStarts(ctx context.Context, queries *sqlcgen.Queries, fileIDs []int64) (CreditsStarts, error) {
	starts := CreditsStarts{}
	if len(fileIDs) == 0 {
		return starts, nil
	}
	segments, err := segmentsOfFiles(ctx, queries, fileIDs)
	if err != nil {
		return nil, fmt.Errorf("read where %d files' credits start: %w", len(fileIDs), err)
	}
	for fileID, ofFile := range segments {
		if startMs, isKnown := CreditsStartOf(ofFile); isKnown {
			starts[fileID] = startMs
		}
	}
	return starts, nil
}

// EndOf is what says where fileID, durationMs long (0 where unknown), is finished: its length, and
// its credits' start where they are known; isTitleWatched is whether its person watched a title it
// is filed as, which every caller must say (FileEnd.IsTitleWatched, D641).
func (starts CreditsStarts) EndOf(fileID, durationMs int64, isTitleWatched bool) FileEnd {
	startMs, isKnown := starts[fileID]
	return FileEnd{DurationMs: durationMs, CreditsStartMs: startMs, HasCredits: isKnown, IsTitleWatched: isTitleWatched}
}
