// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import "testing"

// palWide is a PAL DVD's picture shown at 16:9: 720×576, each pixel 64:45.
func palWide() ProbeVideo {
	return ProbeVideo{Width: 720, Height: 576, SampleAspectWidth: 64, SampleAspectHeight: 45}
}

func TestDisplayWidth_IsTheWidthItsPixelsShapeShowsIt(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name  string
		video ProbeVideo
		want  int
	}{
		{"square", ProbeVideo{Width: 1919, Height: 1080}, 1919},
		{"a probe before the ratio was read", ProbeVideo{Width: 720, Height: 576}, 720},
		{"1:1", ProbeVideo{Width: 720, Height: 576, SampleAspectWidth: 1, SampleAspectHeight: 1}, 720},
		{"a PAL DVD's 16:9", palWide(), 1024},
		{"an NTSC DVD's 4:3", ProbeVideo{Width: 720, Height: 480, SampleAspectWidth: 8, SampleAspectHeight: 9}, 640},
		{"rounded", ProbeVideo{Width: 704, Height: 480, SampleAspectWidth: 40, SampleAspectHeight: 33}, 853},
		{"no width", ProbeVideo{Height: 576, SampleAspectWidth: 64, SampleAspectHeight: 45}, 0},
	}
	for _, each := range cases {
		if got := each.video.DisplayWidth(); got != each.want {
			t.Errorf("%s: %+v is shown %d wide, want %d", each.name, each.video, got, each.want)
		}
	}
}

func TestDisplayWidthAt_IsTheWidthAQualityScaledToAHeightIsShown(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name   string
		video  ProbeVideo
		height int
		want   int
	}{
		// Square pixels: scale=-2's width, the source's scaled, rounded to even as libavfilter does.
		{"square, a cinema shape", ProbeVideo{Width: 1920, Height: 800}, 720, 1728},
		{"square, rounded to even", ProbeVideo{Width: 1920, Height: 696}, 480, 1324},
		{"square, a half rounded up", ProbeVideo{Width: 1000, Height: 600}, 360, 600},
		{"a PAL DVD's 16:9", palWide(), 360, 640},
		{
			"an NTSC DVD's 4:3",
			ProbeVideo{Width: 720, Height: 480, SampleAspectWidth: 8, SampleAspectHeight: 9},
			360,
			480,
		},
		{"not known", ProbeVideo{}, 360, 0},
		{"no height asked", ProbeVideo{Width: 1920, Height: 1080}, 0, 0},
	}
	for _, each := range cases {
		if got := each.video.DisplayWidthAt(each.height); got != each.want {
			t.Errorf("%s: %+v at %d lines is shown %d wide, want %d",
				each.name, each.video, each.height, got, each.want)
		}
	}
}

func TestIsInterlaced_IsAPictureCodedAsFieldsInAnyOrder(t *testing.T) {
	t.Parallel()
	for order, want := range map[string]bool{
		"tt": true, "bb": true, "tb": true, "bt": true, "progressive": false, "unknown": false, "": false,
		"TT": false,
	} {
		if got := (ProbeVideo{FieldOrder: order}).IsInterlaced(); got != want {
			t.Errorf("field order %q: IsInterlaced = %v, want %v", order, got, want)
		}
	}
}
