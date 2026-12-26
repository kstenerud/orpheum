// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// CommandReadProbe asks the node to read a video's probe again outside a scan (D868 §2): from the
// output ffprobe wrote of it, which the core keeps, where a change to how that output is read is all
// that changed, and from the file itself where the kept output lacks a run the probe asks now, or the
// core keeps none (D868 §3).
const CommandReadProbe CommandType = "readProbe"

// ReadProbe is one video whose probe to read again.
type ReadProbe struct {
	// Video is the file, named by payload hash and checked before it is read (D100).
	Video BytesFile `json:"video"`
	// Output is what ffprobe wrote of the file when it was last probed, as the node kept it
	// (ProbeRead.Output): none where the core keeps none, and the file is read.
	Output []byte `json:"output,omitempty"`
}

// ProbeRead is the node's answer: the probe read again, the output it was read from, and whether
// the file was read for it; or why it could not be.
type ProbeRead struct {
	Probe *Probe `json:"probe,omitempty"`
	// Output is what ffprobe wrote of the file, compressed, for the core to keep beside the probe
	// (Observed.ProbeOutput): the output it was sent, where the probe was read from it alone.
	Output []byte `json:"output,omitempty"`
	// ReadMedia is whether the file was read: the kept output was not enough.
	ReadMedia bool `json:"readMedia,omitempty"`
	// Failure is why no probe could be read: FFprobe's or the platform's words.
	Failure string `json:"failure,omitempty"`
	// Refusal says why the node did not read it: a file that changed since the scan (RefusalCode).
	Refusal     string      `json:"refusal,omitempty"`
	RefusalCode RefusalCode `json:"refusalCode,omitempty"`
	// Stall is set when the read stalled on its disk.
	Stall *Stall `json:"stall,omitempty"`
}

// mediaFile is the video the command reads, where its kept output is not enough.
func (command *ReadProbe) mediaFile() (BytesFile, bool) {
	if command == nil {
		return BytesFile{}, false
	}
	return command.Video, true
}
