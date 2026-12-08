// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"fmt"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/chunks/qualities"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// interlacedFilmOne reads film 1 again as its picture coded as interlaced fields, top first, as a
// probe that reads field orders says of file 3133's (D645).
func interlacedFilmOne(t *testing.T, service *Service) {
	t.Helper()
	durationMs := int64(filmMinutes * 60_000)
	librarytest.Probe(t, service.database, librarytest.ProbeSpec{
		FileID: 1, DurationMs: durationMs,
		ProbeJSON: fmt.Sprintf(`{"format":{"durationMs":%d,"bitRateBps":4000000},"streams":[`+
			`{"kind":"video","codec":"h264","video":{"width":1920,"height":1080,"fieldOrder":"tt"}},`+
			`{"streamIndex":1,"kind":"audio","codec":"ac3","language":"en","audio":{"channelCount":6}},`+
			`{"streamIndex":2,"kind":"audio","codec":"aac","audio":{"channelCount":2}}]}`, durationMs),
	})
}

// A film whose picture is coded as interlaced fields is never offered its picture copied, though its
// player decodes it: its ladder is topped by its twin, encoded and so deinterlaced, which a playback
// starts at, as a player that cannot decode it does. Read so, its picture's stores, copied and at
// each quality, are named anew, so no chunk made of it before, its fields copied or encoded combed,
// is served again (D645; file 3133).
func TestOffered_AnInterlacedPictureIsNeverCopied(t *testing.T) {
	t.Parallel()
	service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
	twin := Stream{Kind: nodeproto.StreamQuality, Quality: qualities.Quality{Kbps: 4000, Height: 1080}}
	gridID := mustGrid(t, service).ID()
	copiedBefore, twinBefore := testStoreKey(t, service, Stream{Kind: nodeproto.StreamPicture}, gridID),
		testStoreKey(t, service, twin, gridID)
	interlacedFilmOne(t, service)
	offered, err := service.Offered(t.Context(), Playback{FileID: 1, IsSourcePictureDecodable: true})
	if err != nil {
		t.Fatal(err)
	}
	var named []string
	for _, picture := range offered.Pictures {
		named = append(named, picture.Name())
	}
	if slices.Contains(named, "picture") || !slices.Contains(named, "q4000k1080p") {
		t.Errorf("an interlaced film is offered %v; want its twin at the top and no copy", named)
	}
	if offer := startedOnLadder(t, service, 0, true); offer.StreamName != "q4000k1080p" {
		t.Errorf("an interlaced film starts at %+v; want its twin", offer)
	}
	gridID = mustGrid(t, service).ID()
	if after := testStoreKey(t, service, twin, gridID); after == twinBefore {
		t.Errorf("the twin's store is %s after the picture was read as interlaced; want another", after)
	}
	if after := testStoreKey(t, service, Stream{Kind: nodeproto.StreamPicture}, gridID); after == copiedBefore {
		t.Errorf("the copy's store is %s after the picture was read as interlaced; want another", after)
	}
}
