// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/core/chunks/qualities"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A film whose pixels are not square, a PAL DVD's 720×576 shown at 16:9, is offered at the shape it
// is shown: its own picture 1024×576, and a quality of 360 lines 640 wide, as its chunk, 450×360 of
// the same shape's pixels, is shown, never 450 (D579).
func TestVariantOf_AFilmOfPixelsNotSquareIsOfferedAtTheShapeItIsShown(t *testing.T) {
	t.Parallel()
	film := cutFilm{picture: nodeproto.ProbeStream{Kind: "video", Codec: "mpeg2video", Video: nodeproto.ProbeVideo{
		Width: 720, Height: 576, SampleAspectWidth: 64, SampleAspectHeight: 45,
	}}}
	own := film.variantOf(Stream{Kind: nodeproto.StreamPicture}, 96)
	if own.width != 1024 || own.height != 576 {
		t.Errorf("its own picture is offered %d×%d, want 1024×576", own.width, own.height)
	}
	lowest := Stream{Kind: nodeproto.StreamQuality, Quality: qualities.Quality{Kbps: 800, Height: 360}}
	quality := film.variantOf(lowest, 96)
	if quality.width != 640 || quality.height != 360 {
		t.Errorf("its 360-line quality is offered %d×%d, want 640×360", quality.width, quality.height)
	}
}
