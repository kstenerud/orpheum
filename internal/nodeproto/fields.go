// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// CommandSampleFields asks the node to sample a video's picture for interlaced fields at one place:
// the scan's sampling of five places, at the one where a play that copies the picture dropped its
// frames with its buffer full (D676).
const CommandSampleFields CommandType = "sampleFields"

// SampleFields is one picture to sample at one place.
type SampleFields struct {
	// Video is the file, named by payload hash and checked before it is read (D100).
	Video BytesFile `json:"video"`
	// StreamIndex is the picture's stream, as the probe numbers it.
	StreamIndex int `json:"streamIndex"`
	// AtMs is where in the film the pictures are decoded, from its start.
	AtMs int64 `json:"atMs"`
}

// FieldsSampled is the node's answer: the field order of the first picture decoded at the place that
// is coded as interlaced fields, FieldOrderTopFirst or FieldOrderBottomFirst, none where every picture
// is progressive; or why none could be decoded.
type FieldsSampled struct {
	FieldOrder string `json:"fieldOrder,omitempty"`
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
