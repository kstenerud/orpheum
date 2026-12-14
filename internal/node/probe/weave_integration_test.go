// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build integration

package probe

import (
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// D721, with the pinned FFmpeg: a look at the pixels of films coded progressive finds nothing in one
// whose pictures are progressive, a film's fields woven into its pictures, top first, and a film
// telecined, by its repeated fields. The telecined film is of testsrc2, whose moving picture repeats
// telecine's fields where idet sees them; the others are of testsrc, as idet takes testsrc2's fine
// moving stripes below 1080 lines for woven fields (D721 §6).
func TestLookAtFields_FindsWovenAndTelecinedFilmsCodedProgressive(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	directory := t.TempDir()
	for _, test := range []struct {
		name, source, rate, filter string
		want                       nodeproto.FieldsSampled
	}{
		{"progressive", "testsrc", "25", "null", nodeproto.FieldsSampled{}},
		{"woven", "testsrc", "50", "tinterlace=interleave_top", nodeproto.FieldsSampled{FieldOrder: "tt"}},
		{
			"telecined", "testsrc2", "24000/1001", "telecine=pattern=23",
			nodeproto.FieldsSampled{FieldOrder: "tt", IsTelecined: true},
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			path := filepath.Join(directory, test.name+".mkv")
			testutil.GenerateMedia(t, path, slices.Concat([]string{
				"-f", "lavfi", "-i", test.source + "=size=640x480:rate=" + test.rate + ":duration=20",
				"-vf", test.filter,
				"-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
			})...)
			looked, err := NewProber(runner, time.Minute).LookAtFields(t.Context(), execx.Film{Path: path}, 0, 20_000)
			if err != nil {
				t.Fatal(err)
			}
			if looked != test.want {
				t.Errorf("the look found %+v; want %+v", looked, test.want)
			}
		})
	}
}
