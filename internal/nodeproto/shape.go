// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// hasSquarePixels is whether the picture's pixels are square: its sample aspect ratio 1:1, or none
// known, as a probe kept before probes read it (D579).
func (video ProbeVideo) hasSquarePixels() bool {
	return video.SampleAspectWidth <= 0 || video.SampleAspectHeight <= 0 ||
		video.SampleAspectWidth == video.SampleAspectHeight
}

// DisplayWidth is how wide the picture is shown at its own height: its Width, each pixel widened
// or narrowed to its sample aspect ratio, rounded to the nearest, a half up (D579); its Width where
// its pixels are square, and 0 when its width is not known.
func (video ProbeVideo) DisplayWidth() int {
	if video.Width <= 0 {
		return 0
	}
	if video.hasSquarePixels() {
		return video.Width
	}
	across, down := int64(video.Width)*int64(video.SampleAspectWidth), int64(video.SampleAspectHeight)
	return int((across + down/2) / down)
}

// DisplayWidthAt is how wide the picture is shown scaled to height lines with its shape, as a
// quality's chunk is made by FFmpeg's scale=-2:<height> (internal/node/encode): its pixels then
// stored the source's width scaled and rounded to even (libavfilter's scale_eval.c), each square
// where the source's are, or of the shape that keeps the source's shown shape where they are not
// (scale's sample aspect ratio), so it is shown DisplayWidth scaled to height, rounded (D579). 0 when
// the picture's size is not known.
func (video ProbeVideo) DisplayWidthAt(height int) int {
	if video.Width <= 0 || video.Height <= 0 || height <= 0 {
		return 0
	}
	if video.hasSquarePixels() {
		across, down := int64(video.Width)*int64(height), 2*int64(video.Height)
		return 2 * int((across+down/2)/down)
	}
	across := int64(video.Width) * int64(video.SampleAspectWidth) * int64(height)
	down := int64(video.SampleAspectHeight) * int64(video.Height)
	return int((across + down/2) / down)
}
