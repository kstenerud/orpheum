// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// CommandSampleFields asks the node to sample a video's picture for interlaced fields at one place:
// the scan's sampling of five places, at the one where a play that copies the picture dropped its
// frames with its buffer full (D676). With LooksAtPixels it asks instead for a look at the pixels
// themselves at the scan's five places, for fields woven into pictures coded progressive (D721).
const CommandSampleFields CommandType = "sampleFields"

// SampleFields is one picture to sample at one place, or to look at the pixels of at five.
type SampleFields struct {
	// Video is the file, named by payload hash and checked before it is read (D100).
	Video BytesFile `json:"video"`
	// StreamIndex is the picture's stream, as the probe numbers it.
	StreamIndex int `json:"streamIndex"`
	// PositionMs is where in the film the pictures are decoded, from its start; unused by a look at the
	// pixels.
	PositionMs int64 `json:"positionMs"`
	// LooksAtPixels asks for FFmpeg's idet over the pictures at the five places the probe samples,
	// along the film's DurationMs, in place of the pictures' flags at PositionMs (D721): fields woven into a
	// picture coded progressive, or a film telecined, are found only there.
	LooksAtPixels bool `json:"looksAtPixels,omitempty"`
	// DurationMs is the film's length, for a look at the pixels: its places are the middle of each
	// fifth of it.
	DurationMs int64 `json:"durationMs,omitempty"`
}

// FieldsSampled is the node's answer: the field order of the first picture decoded at the place that
// is coded as interlaced fields, FieldOrderTopFirst or FieldOrderBottomFirst, none where every picture
// is progressive; or why none could be decoded. A look at the pixels says the field order most of the
// woven pictures it found have, or, for a film found telecined alone, top first where no more were
// found bottom first.
type FieldsSampled struct {
	FieldOrder string `json:"fieldOrder,omitempty"`
	// IsTelecined is a look at the pixels that found a film's fields repeated as telecine repeats
	// them (D721); its FieldOrder is set too, as it is deinterlaced like any interlaced picture.
	IsTelecined bool `json:"isTelecined,omitempty"`
	// Failure is why no picture could be read there: FFprobe's or the platform's words.
	Failure string `json:"failure,omitempty"`
	// Refusal says why the node did not read it: a file that changed since the scan (RefusalCode).
	Refusal     string      `json:"refusal,omitempty"`
	RefusalCode RefusalCode `json:"refusalCode,omitempty"`
	// Stall is set when the read stalled on its disk.
	Stall *Stall `json:"stall,omitempty"`
}

// mediaFile is the video the command samples.
func (command *SampleFields) mediaFile() (BytesFile, bool) {
	if command == nil {
		return BytesFile{}, false
	}
	return command.Video, true
}
