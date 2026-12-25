// SPDX-License-Identifier: AGPL-3.0-or-later

package artwork

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

func names(sizes []plannedSize) []nodeproto.ArtSizeName {
	var list []nodeproto.ArtSizeName
	for _, size := range sizes {
		list = append(list, size.name)
	}
	return list
}

func TestPlan_NeverUpscalesAndAlwaysMakesTheSmallest(t *testing.T) {
	t.Parallel()
	all := []nodeproto.ArtSizeName{"portrait-s", "portrait-m", "portrait-l", "landscape-l", "logo-s", "logo-m"}
	for _, check := range []struct {
		what          string
		shape         nodeproto.Shape
		width, height int
		want          []nodeproto.ArtSizeName
	}{
		{
			"a TMDB original poster", nodeproto.ShapePortrait, 2000, 3000,
			[]nodeproto.ArtSizeName{"portrait-s", "portrait-m", "portrait-l"},
		},
		{
			"a 600×900 poster: no 960×1440", nodeproto.ShapePortrait, 600, 900,
			[]nodeproto.ArtSizeName{"portrait-s", "portrait-m"},
		},
		{
			"a thumbnail smaller than every size", nodeproto.ShapePortrait, 100, 150,
			[]nodeproto.ArtSizeName{"portrait-s"},
		},
		{
			"only the sizes asked for, of the shape", nodeproto.ShapeLandscape, 1920, 1080,
			[]nodeproto.ArtSizeName{"landscape-l"},
		},
		{"a small logo", nodeproto.ShapeLogo, 300, 100, []nodeproto.ArtSizeName{"logo-s"}},
	} {
		if got := names(plan(check.shape, all, check.width, check.height)); !slices.Equal(got, check.want) {
			t.Errorf("%s: planned %v, want %v", check.what, got, check.want)
		}
	}
}

func TestIsSVG_TellsAnSVGByItsContent(t *testing.T) {
	t.Parallel()
	for _, check := range []struct {
		what   string
		source string
		want   bool
	}{
		{"a bare svg element", `<svg xmlns="http://www.w3.org/2000/svg" width="10"/>`, true},
		{"after a declaration, a comment and a doctype", "\xEF\xBB\xBF<?xml version=\"1.0\"?>\n" +
			"<!-- Generator: an editor -->\n<!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"x.dtd\">\n<svg>", true},
		{"after a doctype with an internal subset", `<!DOCTYPE svg [ <!ENTITY a "b"> ]><svg>`, true},
		{"a PNG", "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", false},
		{"HTML", "<html><svg></svg></html>", false},
		{"an element only named like svg", "<svgx>", false},
		{"a comment never closed", "<!-- <svg>", false},
		{"empty", "", false},
	} {
		if got := isSVG([]byte(check.source)); got != check.want {
			t.Errorf("%s: isSVG = %v, want %v", check.what, got, check.want)
		}
	}
}

// An SVG named anything is skipped without a run of FFmpeg, which decodes none; what FFmpeg finds no
// picture in, and is no SVG, is refused (the owner, 2026-12-25: "Skip svg").
func TestDerive_SkipsAnSVGAndRefusesABrokenImage(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{Stdout: `{"streams":[]}`})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	deriver := NewDeriver(runner, time.Minute)
	derive := func(source string) nodeproto.ArtworkResult {
		return deriver.Derive(t.Context(), nodeproto.Artwork{
			SourceImage: []byte(source), Shape: nodeproto.ShapeLogo, MaxSourcePixels: 1 << 30, WebPQuality: 82,
			SizeNames: []nodeproto.ArtSizeName{nodeproto.LogoS},
		})
	}
	svg := derive(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>`)
	if svg.Skipped != nodeproto.ArtSkipSVG || svg.Refusal == "" || len(svg.Images) != 0 {
		t.Errorf("an SVG: skipped %q, refused %q, %d images; want skipped as an SVG, refused, none",
			svg.Skipped, svg.Refusal, len(svg.Images))
	}
	if calls := fake.Calls(t); len(calls) != 0 {
		t.Errorf("an SVG ran FFmpeg %d times, want none", len(calls))
	}
	broken := derive("\x89PNG\r\n\x1a\nnot the rest of one")
	if broken.Skipped != "" || broken.Refusal == "" || len(broken.Images) != 0 {
		t.Errorf("a broken PNG: skipped %q, refused %q, %d images; want refused, not skipped, none",
			broken.Skipped, broken.Refusal, len(broken.Images))
	}
}

func TestDerive_FFmpegReadsTheSourceOnlyFromThePipe(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{Stdout: `{"streams":[{"width":600,"height":900}]}`})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	deriver := NewDeriver(runner, time.Minute)
	deriver.Derive(t.Context(), nodeproto.Artwork{
		SourceImage: []byte("the source"), Shape: nodeproto.ShapePortrait, MaxSourcePixels: 1 << 30, WebPQuality: 82,
		SizeNames: []nodeproto.ArtSizeName{"portrait-s"},
	})
	calls := fake.Calls(t)
	if len(calls) != 2 {
		t.Fatalf("%d runs, want a probe and one encode", len(calls))
	}
	for _, call := range calls {
		pipeOnly := slices.Contains(call.Arguments, "pipe:0") &&
			slices.Index(call.Arguments, "-protocol_whitelist") == slices.Index(call.Arguments, "pipe")-1
		if !pipeOnly || string(call.Stdin) != "the source" {
			t.Errorf("%s ran with %q and read %q; want the pipe protocol only, fed the source",
				call.Tool, call.Arguments, call.Stdin)
		}
	}
}
