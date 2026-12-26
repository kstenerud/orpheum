// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import "slices"

// ProbeVersion is the version of what the node's probe says of a file: raised with any change to it,
// a fact added, removed or read otherwise, so a file read by an older probe is read again on its own
// (D535 §1, §2). A fact added or removed fails until it is raised and the facts recorded:
// TestProbeVersion_IsRaisedWithAnyChangeToWhatTheProbeReads. A change only to how a fact is spelled
// raises ProbeShapeVersion instead, and reads no file (D868 §1). Raising it raises ProtocolVersion
// too, as the wire's shape counts it, so a core and its nodes always probe at one version.
//
// 1 is the probe with a sound's first packet's stretch (D534 §1), the first version that counts. 2
// measures where each picture's and sound's data ends (ProbeStream.DataEndMs) and takes the film's
// length from those ends, not from the container's (D578). 3 reads each picture's sample aspect
// ratio, the shape of one of its pixels (ProbeVideo.SampleAspectWidth, D579). 4 reads each picture's
// field order, whether it is coded as interlaced fields (ProbeVideo.FieldOrder, D645). 5 also says a
// picture whose stream says it is progressive is interlaced where a few of its pictures, decoded at
// places along the film, are coded as interlaced fields (the 12-13 batch's item 3): the shape is 4's.
const ProbeVersion = 5

// ProbeShapeVersion is the version of how the kept probe is spelled: raised with a change to a fact's
// name, unit or place that says nothing new of a file, each raise with a step upgrading a probe kept at
// the shape before, so no file is read again for a spelling (D868 §1). A change to the probe's fields
// fails until it is raised and the shape recorded:
// TestProbeShapeVersion_IsRaisedWithAnyChangeToHowTheProbeIsSpelled.
//
// 1 is every probe kept before shapes had a version, which says none: its bit rates in bits per
// second, bitRateBps, or already in kbit/s. 2 names its bit rates in whole kbit/s, bitRateKbps (D784
// §6), and says its shape.
const ProbeShapeVersion = 2

// TrackEndToleranceMs is how long before its film's end a picture's or a sound's data may end and still
// be taken to last the film: a few frames' rounding of a container, never a track that ends early. A
// track ending sooner is held to the film's end, its last picture shown or silence, by the run that
// makes it, and a sound so is made, not copied (D578).
const TrackEndToleranceMs = 500

// Probe is what the node observed inside one media file: the parsed, bounded record the core
// stores verbatim as file.probe_json (schema.md) and re-derives from. It is built by the node from
// ffprobe's output, never passed through; hostile bytes stop at the node (D126). Every string
// is valid UTF-8 and bounded in length, and the lists are bounded in count.
type Probe struct {
	// Version is the ProbeVersion of the node that read it; zero for a probe kept before probes
	// had a version, which is older than every version that counts (D535 §1).
	Version int `json:"version,omitempty"`
	// ShapeVersion is the ProbeShapeVersion the probe is spelled at; zero for a probe kept before
	// shapes had a version, which is of shape 1 (D868 §1).
	ShapeVersion int            `json:"shapeVersion,omitempty"`
	Format       ProbeFormat    `json:"format"`
	Streams      []ProbeStream  `json:"streams"`
	Chapters     []ProbeChapter `json:"chapters"`
}

// ProbeFormat is the container.
type ProbeFormat struct {
	// FormatNames are the demuxer's names for the container, most specific last, as ffprobe lists
	// them ("matroska", "webm"). The extension is a hint; this is what the file is.
	FormatNames []string `json:"formatNames"`
	// DurationMs is the film's length: where the later of its pictures' and its sounds' data really
	// ends (ProbeStream.DataEndMs, a sound's less its FirstPacketStretchMs, as it plays), so a film
	// plays to the end of the longer, never to a length field saying more than is there (D578); the
	// container's own length where no track's end was measured, as of a disc's title.
	DurationMs     int64  `json:"durationMs"`
	BitRateKbps    int64  `json:"bitRateKbps"`
	ContainerTitle string `json:"containerTitle"`
	// RecordedAtMs is when the file says it was recorded, in Unix milliseconds: a QuickTime file's
	// creationdate, else its container's creation_time tag, else its first video track's; 0 when it
	// says none, or a time no camera keeps (before 1950, the zero of a QuickTime or Unix clock). A
	// home video's date (D349 §4).
	RecordedAtMs int64 `json:"recordedAtMs,omitempty"`
	// Disc, for a DVD's or a Blu-ray's image, says which disc and which of its titles the record is
	// of (D350): its main title, never the image's own bytes, so it never plays direct.
	Disc *ProbeDisc `json:"disc,omitempty"`
}

// ProbeDisc is the disc a disc image holds and the title of it a probe describes.
type ProbeDisc struct {
	// Kind is "dvd" or "bluray".
	Kind string `json:"kind"`
	// TitleNumber is the title's number on a DVD, its playlist's on a Blu-ray.
	TitleNumber int `json:"titleNumber"`
}

// ProbeStream is one track, as the container describes it (scanner.md, Track facts).
type ProbeStream struct {
	StreamIndex int `json:"streamIndex"`
	// Kind is ffprobe's codec_type: video, audio, subtitle, attachment or data.
	Kind         string `json:"kind"`
	Codec        string `json:"codec"`
	CodecProfile string `json:"codecProfile"`
	// ContainerLanguage is the tag exactly as the container carried it ("ger", "deu", "en").
	ContainerLanguage string `json:"containerLanguage"`
	// Language is ContainerLanguage in BCP 47 form ("de" for both "ger" and "deu"), or empty when the
	// container carried none, "und", or a code no standard knows (scanner.md, D206).
	Language string `json:"language"`
	// ContainerTitle is the track title, verbatim: often the only signal of a track's kind.
	ContainerTitle string `json:"containerTitle"`
	// Disposition lists the flags ffprobe reported as set, sorted: "default", "forced",
	// "hearing_impaired", "comment", "descriptions", "dub", "original", ...
	Disposition []string `json:"disposition"`
	// DurationMs is the length the container gives the track, which may say more than is there.
	DurationMs int64 `json:"durationMs"`
	// DataEndMs is, for a picture (not an attached cover) or a sound, where its data really ends in
	// the film's time, from the file's start: the end of its last packet, read from near the file's
	// end (D578). Zero where it was not measured: another kind, a disc's title, or a track of which
	// no packet was found.
	DataEndMs   int64 `json:"dataEndMs,omitempty"`
	BitRateKbps int64 `json:"bitRateKbps"`

	Video ProbeVideo `json:"video"`
	Audio ProbeAudio `json:"audio"`
	// Attachment names an attached file, such as a font for ASS subtitles.
	Attachment ProbeAttachment `json:"attachment"`
}

// IsPicture is whether the stream is a picture of the film: a video stream that is not an attached
// cover (the disposition attached_pic). It is the one test of a cover, which the node's probe
// measures a picture's end by and the raises choose a file's main picture by.
func (stream ProbeStream) IsPicture() bool {
	return stream.Kind == "video" && !slices.Contains(stream.Disposition, "attached_pic")
}

// ProbeVideo holds a video stream's picture facts; zero for other kinds.
type ProbeVideo struct {
	Width       int    `json:"width"`
	Height      int    `json:"height"`
	PixelFormat string `json:"pixelFormat"`
	// FrameRate is ffprobe's r_frame_rate, a ratio such as "24000/1001".
	FrameRate      string `json:"frameRate"`
	ColorTransfer  string `json:"colorTransfer"`
	ColorPrimaries string `json:"colorPrimaries"`
	// SampleAspectWidth and SampleAspectHeight are the shape of one of the picture's pixels, ffprobe's
	// sample_aspect_ratio ("64:45" is 64 wide by 45 high): a picture whose pixels are not square, as
	// a DVD's 720×576 shown at 16:9, is shown Width × SampleAspectWidth / SampleAspectHeight wide
	// (DisplayWidth, D579). Both zero for square pixels, and where the file says none, "0:1" or
	// "N/A", or a probe kept before probes read it (ProbeVersion 3), which are taken as square.
	SampleAspectWidth  int `json:"sampleAspectWidth,omitempty"`
	SampleAspectHeight int `json:"sampleAspectHeight,omitempty"`
	// FieldOrder is, for a picture coded as interlaced fields, ffprobe's field_order, which field comes
	// first: "tt" or "bb" (top or bottom, coded and shown in that order), "tb" or "bt" (coded in one
	// order, shown in the other). Empty for a progressive picture, as for one whose file says none or
	// "unknown", or a probe kept before probes read it (ProbeVersion 4), all taken as progressive: a
	// progressive picture's facts, and so the keys of what is made of it, are as they were (D392 §3).
	// An interlaced picture is never copied, and is deinterlaced wherever it is converted
	// (IsInterlaced, D645).
	FieldOrder string `json:"fieldOrder,omitempty"`
	// NeedsRetiming is whether the picture's display times must be rebuilt before a browser plays it:
	// an H.264 or HEVC picture that says it reorders its frames (has_b_frames), whose every packet
	// among the file's first the probe reads is shown at its decode time (pts = dts), so a copy
	// carries no composition offsets and a browser drops the reordered frames. Each FFmpeg run of
	// it re-times it from the bitstream's picture order (dts2pts; MakeChunks.NeedsPictureRetiming).
	NeedsRetiming bool `json:"needsRetiming,omitempty"`
}

// ProbeAudio holds an audio stream's sound facts; zero for other kinds.
type ProbeAudio struct {
	ChannelCount  int    `json:"channelCount"`
	ChannelLayout string `json:"channelLayout"`
	SampleRateHz  int    `json:"sampleRateHz"`
	// FirstPacketStretchMs is, for a track whose first packet alone lasts seconds (more than a
	// second, the packets after it a frame each), how much longer it lasts than the packet after it:
	// a wrong time, the samples after it belonging straight after it, with the picture (D534 §1). A
	// player taking the file's times plays the sound that much late, so the track is made, never
	// copied or played directly (§2), and the sound made reads it that much later in the file than the
	// film's time (MakeChunks.SoundFirstPacketStretchMs). Zero for every other track.
	FirstPacketStretchMs int64 `json:"firstPacketStretchMs,omitempty"`
}

// ProbeAttachment names an attached file; zero for other kinds.
type ProbeAttachment struct {
	Filename string `json:"filename"`
	MimeType string `json:"mimeType"`
}

// ProbeChapter is one chapter mark.
type ProbeChapter struct {
	StartMs        int64  `json:"startMs"`
	EndMs          int64  `json:"endMs"`
	ContainerTitle string `json:"containerTitle"`
}
