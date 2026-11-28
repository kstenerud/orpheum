// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

// SquarePixels is FFmpeg's filter that makes a picture of non-square pixels square, at its own
// height, its width even: what a frame still (internal/node/artwork) and the scrub bar's pictures
// (internal/node/trickplay) begin their filters with, so both state a picture as it is shown.
const SquarePixels = "scale='trunc(iw*sar/2)*2':ih,setsar=1"
