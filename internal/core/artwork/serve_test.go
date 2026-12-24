// SPDX-License-Identifier: AGPL-3.0-or-later

package artwork

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/jobs/jobstest"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// smallWebP is a 32×32 frame of FFmpeg's testsrc2, as libwebp encodes it: our own encoder's
// output, which is all the core decodes (D212 §5).
const smallWebP = "UklGRtIBAABXRUJQVlA4IMYBAABQDACdASogACAAPpE4l0eloyIhMAgAsBIJbACdMoRwN67w5+4XBLlggwH/o9MfPdP6B+uX" +
	"ALf132Of0z9gDypPY2/cP0xrlLzgqDZv/SGfpp/5XmJzKurMNxQ4t0KS0rVz2XdfPfJdt+7HwAD+9HvtGfR0CRsnua42HwzA" +
	"PqLND4PEptHlm925+iNiBzdqHhzubMouLJek5QaGKcAhjVAbK9Gbg1gT0vfvp7sL8e0mnNnMd0y8JwlKC6MPVKIx33/xMQmS" +
	"vz/xKJRSX9L/uwEG3mzRP2K/hLoMO5OIemTpJuftC5woNRtxBYEJ7zTV6wYfy2wH9wm+WHA2K3DkKwK/JPZWyIxKN2wfwMEI" +
	"NPMtGftcVgoyEHgzOqWBOWjNMSUtaU9DJkVqs82kXIrXmFKSfwhbvUuaQa2ygTCBl2s+Fq8GBE+WN4p0MaM7MhPpFOADOqBk" +
	"SxEtHEre30LEJ8XU6nOCC/tPM5/43edp/9mE3LqUQUJ5hez3ivZwk/HPebRDWBs0XW8fUfTuOa8ON35u+PJd/8koByoY/olh" +
	"b/ySgHKhoylBP2+2IbFXjZDhffIZOUE0WKD/uVlE/zRxs+ZMNv80cIAA"

func TestServe_AJPEGIsCutAtTheQualityTheSettingSays(t *testing.T) {
	t.Parallel()
	webp, err := base64.StdEncoding.DecodeString(smallWebP)
	if err != nil {
		t.Fatal(err)
	}
	cutAt := func(quality string) int {
		t.Helper()
		bench := newBench(t, fakeFetcher{})
		settingstest.Set(t, bench.settings, settings.ArtworkJPEGQuality, quality)
		sourceSha256Hex := Received([]byte("poster")).sourceSha256Hex()
		if err := bench.art.WriteArt(sourceSha256Hex, "portrait-s.webp", webp); err != nil {
			t.Fatal(err)
		}
		served, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitS, FormatJPEG)
		if err != nil {
			t.Fatal(err)
		}
		return len(served.Bytes)
	}
	if low, high := cutAt("5"), cutAt("100"); low >= high {
		t.Errorf("cut at artworkJpegQuality 5: %d bytes; at 100: %d; want the lower quality smaller", low, high)
	}
}

// storePoster gives the bench a poster stored at the sizes named, from source, as the item's poster.
func (bench *bench) storePoster(t *testing.T, source []byte, sizes ...nodeproto.ArtSizeName) string {
	t.Helper()
	bench.node.answer = func(nodeproto.Artwork) nodeproto.ArtworkResult {
		var images []nodeproto.ArtImage
		for _, size := range sizes {
			images = append(images, nodeproto.ArtImage{SizeName: size, WebP: ourWebP})
		}
		return nodeproto.ArtworkResult{Images: images}
	}
	bench.handle(t, Ref{Kind: library.ArtPoster, SourceRef: "/poster.jpg"})
	return Received(source).sourceSha256Hex()
}

func TestServe_AStoredSizeIsServedAndAnythingElseIsNoArt(t *testing.T) {
	t.Parallel()
	source := []byte("poster")
	bench := newBench(t, fakeFetcher{"/poster.jpg": source})
	bench.service.parts.Queue = &jobstest.Queue{}
	sourceSha256Hex := bench.storePoster(t, source, nodeproto.PortraitS)
	served, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitS, FormatWebP)
	if err != nil || string(served.Bytes) != string(ourWebP) || served.StandInName != "" {
		t.Errorf("a stored size: %+v, %v", served, err)
	}
	for _, request := range []struct {
		sourceSha256Hex string
		size            nodeproto.ArtSizeName
		format          string
	}{
		{sourceSha256Hex, "portrait-xxl", FormatWebP},
		{sourceSha256Hex, nodeproto.PortraitS, "png"},
		{"../state", nodeproto.PortraitS, FormatWebP},
		{strings.Repeat("0", 64), nodeproto.PortraitS, FormatWebP},
		{sourceSha256Hex, nodeproto.LandscapeS, FormatWebP}, // no size of that shape
	} {
		_, err := bench.service.Serve(t.Context(), request.sourceSha256Hex, request.size, request.format)
		if !errors.Is(err, ErrNoArt) {
			t.Errorf("Serve(%+v) = %v, want ErrNoArt", request, err)
		}
	}
}

func TestServe_ASizeNotMadeIsAnsweredByTheNearestAndOnlyAnOnRequestSizeIsQueued(t *testing.T) {
	t.Parallel()
	source := []byte("poster")
	bench := newBench(t, fakeFetcher{"/poster.jpg": source})
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	sourceSha256Hex := bench.storePoster(t, source, nodeproto.PortraitS, nodeproto.PortraitM)

	served, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitL, FormatWebP)
	if err != nil || served.StandInName != "portrait-m.webp" || len(served.Bytes) == 0 {
		t.Fatalf("portrait-l: %+v, %v; want portrait-m in its place", served, err)
	}
	if len(*queue) != 1 || (*queue)[0].ItemID != bench.itemID || (*queue)[0].Kind != jobs.KindMakeArtworkSizes {
		t.Fatalf("queued %+v; want one job to make portrait-l", *queue)
	}
	var args artworkJobArgs
	if err = json.Unmarshal([]byte((*queue)[0].ArgsJSON), &args); err != nil || args.SourceSha256 != sourceSha256Hex ||
		!slices.Equal(args.SizeNames,
			[]nodeproto.ArtSizeName{nodeproto.PortraitL}) || args.Refs[0].SourceRef != "/poster.jpg" {
		t.Errorf("the job's args %+v (%v)", args, err)
	}
}

// A JPEG of a size not made is answered by the nearest size's JPEG, cut from its WebP (D828).
func TestServe_AJPEGOfASizeNotMadeIsTheNearestSizesJPEG(t *testing.T) {
	t.Parallel()
	source := []byte("poster")
	bench := newBench(t, fakeFetcher{"/poster.jpg": source})
	bench.service.parts.Queue = &jobstest.Queue{}
	sourceSha256Hex := bench.storePoster(t, source, nodeproto.PortraitS, nodeproto.PortraitM)
	webp, err := base64.StdEncoding.DecodeString(smallWebP)
	if err != nil {
		t.Fatal(err)
	}
	if err = bench.art.WriteArt(sourceSha256Hex, "portrait-m.webp", webp); err != nil {
		t.Fatal(err)
	}
	served, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitL, FormatJPEG)
	if err != nil || served.StandInName != "portrait-m.jpeg" || !bytes.HasPrefix(served.Bytes, []byte{0xff, 0xd8}) {
		t.Errorf("portrait-l JPEG: %v, %v; want portrait-m's JPEG in its place", served.StandInName, err)
	}
}

func TestServe_NothingIsQueuedForASizeTheSourceCannotMake(t *testing.T) {
	t.Parallel()
	source := []byte("poster")
	bench := newBench(t, fakeFetcher{"/poster.jpg": source})
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	// Only portrait-s: the source was smaller than portrait-m, so it is smaller than portrait-l.
	sourceSha256Hex := bench.storePoster(t, source, nodeproto.PortraitS)
	for _, size := range []nodeproto.ArtSizeName{nodeproto.PortraitM, nodeproto.PortraitL} {
		if served, err := bench.service.Serve(t.Context(), sourceSha256Hex, size, FormatWebP); err != nil ||
			served.StandInName != "portrait-s.webp" || len(served.Bytes) == 0 {
			t.Errorf("%s: %+v, %v", size, served, err)
		}
	}
	if len(*queue) != 0 {
		t.Errorf("queued %+v for a source too small", *queue)
	}
}

func TestHandle_MakesAnOnRequestSizeAndNotesOneThatCannotBeMade(t *testing.T) {
	t.Parallel()
	source := []byte("poster")
	bench := newBench(t, fakeFetcher{"/poster.jpg": source})
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	sourceSha256Hex := bench.storePoster(t, source, nodeproto.PortraitS, nodeproto.PortraitM)
	if _, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitL, FormatWebP); err != nil {
		t.Fatal(err)
	}
	job := jobs.Job{
		ID: 2, Kind: jobs.KindMakeArtworkSizes, Target: jobs.Target{ItemID: bench.itemID},
		ArgsJSON: (*queue)[0].ArgsJSON,
	}

	// The node finds the source too small for portrait-l: noted, and never queued again.
	bench.node.answer = func(command nodeproto.Artwork) nodeproto.ArtworkResult {
		if !slices.Equal(command.SizeNames, []nodeproto.ArtSizeName{nodeproto.PortraitL}) {
			t.Errorf("asked for %v, want portrait-l only", command.SizeNames)
		}
		if command.SourceSha256 != sourceSha256Hex {
			t.Errorf("the command named source %q, want %s, which its sizes are recorded under",
				command.SourceSha256, sourceSha256Hex)
		}
		return nodeproto.ArtworkResult{}
	}
	if err := bench.run(t, job); err != nil {
		t.Fatal(err)
	}
	if ids := bench.node.sentJobIDs; len(ids) == 0 || ids[len(ids)-1] != job.ID {
		t.Errorf("the commands named jobs %v, want the last the job that makes it, %d", ids, job.ID)
	}
	if _, noted := bench.art[sourceSha256Hex+"/portrait-l.none"]; !noted {
		t.Fatalf("stored %v; want portrait-l noted as impossible", storedNames(bench.art))
	}
	*queue = nil
	_, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitL, FormatWebP)
	if err != nil || len(*queue) != 0 {
		t.Errorf("after the note: %v, queued %+v", err, *queue)
	}

	// Made: portrait-l is stored under the same hash.
	delete(bench.art, sourceSha256Hex+"/portrait-l.none")
	bench.node.answer = func(nodeproto.Artwork) nodeproto.ArtworkResult {
		return nodeproto.ArtworkResult{Images: []nodeproto.ArtImage{
			{SizeName: nodeproto.PortraitL, WebP: ourWebP},
		}}
	}
	if err := bench.run(t, job); err != nil {
		t.Fatal(err)
	}
	if served, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitL, FormatWebP); err != nil ||
		served.StandInName != "" {
		t.Errorf("after making it: %+v, %v", served, err)
	}
}

func TestHandle_ASourceThatChangedMakesNoSizeUnderTheOldHash(t *testing.T) {
	t.Parallel()
	images := fakeFetcher{"/poster.jpg": []byte("poster")}
	bench := newBench(t, images)
	queue := &jobstest.Queue{}
	bench.service.parts.Queue = queue
	sourceSha256Hex := bench.storePoster(t, []byte("poster"), nodeproto.PortraitS, nodeproto.PortraitM)
	if _, err := bench.service.Serve(t.Context(), sourceSha256Hex, nodeproto.PortraitL, FormatWebP); err != nil {
		t.Fatal(err)
	}
	images["/poster.jpg"] = []byte("a different poster at the same path")
	sent := len(bench.node.sent)
	job := jobs.Job{
		ID: 2, Kind: jobs.KindMakeArtworkSizes, Target: jobs.Target{ItemID: bench.itemID},
		ArgsJSON: (*queue)[0].ArgsJSON,
	}
	if err := bench.run(t, job); err != nil {
		t.Fatal(err)
	}
	if len(bench.node.sent) != sent {
		t.Error("a changed source was re-encoded into the old image's sizes")
	}
	if _, noted := bench.art[sourceSha256Hex+"/portrait-l.none"]; !noted {
		t.Errorf("stored %v; want portrait-l noted as not makeable", storedNames(bench.art))
	}
}
