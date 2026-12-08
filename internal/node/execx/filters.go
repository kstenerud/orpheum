// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

// SquarePixels is FFmpeg's filter that makes a picture of non-square pixels square, at its own
// height, its width even: what a frame still (internal/node/artwork) and the scrub bar's pictures
// (internal/node/trickplay) begin their filters with, so both state a picture as it is shown.
const SquarePixels = "scale='trunc(iw*sar/2)*2':ih,setsar=1"

// Deinterlace is FFmpeg's filter that weaves the two fields of each frame of a picture coded as
// interlaced fields into one picture, in the field order the picture says, adaptively from the
// frames beside it (bwdif), one picture out for each frame in, so what is made of it keeps the
// source's frame rate and times. Every run that decodes and scales such a picture, a quality's encode
// (internal/node/encode), a frame still (internal/node/artwork) and the scrub bar's pictures
// (internal/node/trickplay), begins its filters with it (D645). One picture for each field, at twice
// the rate, is not made: that is the owner's to choose.
const Deinterlace = "bwdif=mode=send_frame:parity=auto:deint=all"
