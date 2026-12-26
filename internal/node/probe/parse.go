// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"errors"
	"fmt"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/langtag"
)

// Bounds on what one file may make the node report. A real film has a few dozen streams and
// chapters; a file past these is hostile or broken, and is refused rather than truncated, so
// the core never stores a record that silently lost part of a file.
const (
	maxStreams     = 1024
	maxChapters    = 4096
	maxStringBytes = 1024
	maxFormatNames = 16
	// The bound on each term of a picture's sample aspect ratio: FFmpeg's own are reduced and small
	// (64:45, 32:27), and a term past it is a broken file's, read as square.
	maxSampleAspectTerm = 65535
)

// videoKind is ffprobe's codec_type of a picture.
const videoKind = "video"

// ErrTooLarge is returned for a file whose probe exceeds the bounds above.
var ErrTooLarge = errors.New("the file's probe exceeds the node's bounds")

// rawOutput is the part of ffprobe's JSON (-show_format -show_streams -show_chapters, and the first
// packets' times) the node reads. Its keys are ffprobe's.
type rawOutput struct {
	Format   rawFormat    `json:"format"`
	Streams  []rawStream  `json:"streams"`
	Chapters []rawChapter `json:"chapters"`
	Packets  []rawPacket  `json:"packets"`
}

// rawPacket is one of the file's first packets: its stream, its times and how long it lasts, in its
// stream's time base, each absent when the container gives none.
type rawPacket struct {
	StreamIndex int    `json:"stream_index"`
	Pts         *int64 `json:"pts"`
	Dts         *int64 `json:"dts"`
	Duration    *int64 `json:"duration"`
}

type rawFormat struct {
	FormatName string            `json:"format_name"`
	Duration   string            `json:"duration"`
	StartTime  string            `json:"start_time"`
	BitRate    string            `json:"bit_rate"`
	Tags       map[string]string `json:"tags"`
}

type rawStream struct {
	Index          int               `json:"index"`
	ID             string            `json:"id"`
	CodecType      string            `json:"codec_type"`
	CodecName      string            `json:"codec_name"`
	Profile        string            `json:"profile"`
	Width          int               `json:"width"`
	Height         int               `json:"height"`
	HasBFrames     int               `json:"has_b_frames"`
	PixFmt         string            `json:"pix_fmt"`
	SampleAspect   string            `json:"sample_aspect_ratio"`
	RFrameRate     string            `json:"r_frame_rate"`
	FieldOrder     string            `json:"field_order"`
	ColorTransfer  string            `json:"color_transfer"`
	ColorPrimaries string            `json:"color_primaries"`
	Channels       int               `json:"channels"`
	ChannelLayout  string            `json:"channel_layout"`
	SampleRate     string            `json:"sample_rate"`
	TimeBase       string            `json:"time_base"`
	Duration       string            `json:"duration"`
	BitRate        string            `json:"bit_rate"`
	Disposition    map[string]int    `json:"disposition"`
	Tags           map[string]string `json:"tags"`
}

type rawChapter struct {
	StartTime string            `json:"start_time"`
	EndTime   string            `json:"end_time"`
	Tags      map[string]string `json:"tags"`
}

func (raw rawOutput) toProbe() (nodeproto.Probe, error) {
	if len(raw.Streams) > maxStreams || len(raw.Chapters) > maxChapters {
		return nodeproto.Probe{}, fmt.Errorf("%w: %d streams (at most %d), %d chapters (at most %d)",
			ErrTooLarge, len(raw.Streams), maxStreams, len(raw.Chapters), maxChapters)
	}
	names := strings.Split(raw.Format.FormatName, ",")
	if len(names) > maxFormatNames {
		return nodeproto.Probe{}, fmt.Errorf("%w: %d container names", ErrTooLarge, len(names))
	}
	record := nodeproto.Probe{
		Version:      nodeproto.ProbeVersion,
		ShapeVersion: nodeproto.ProbeShapeVersion,
		Format: nodeproto.ProbeFormat{
			FormatNames:    make([]string, 0, len(names)),
			DurationMs:     parseSecondsAsMs(raw.Format.Duration),
			BitRateKbps:    kbpsOf(raw.Format.BitRate),
			ContainerTitle: tagValue(raw.Format.Tags, "title"),
			RecordedAtMs:   raw.recordedAtMs(),
		},
		Streams:  make([]nodeproto.ProbeStream, 0, len(raw.Streams)),
		Chapters: make([]nodeproto.ProbeChapter, 0, len(raw.Chapters)),
	}
	for _, name := range names {
		if name = boundedText(name); name != "" {
			record.Format.FormatNames = append(record.Format.FormatNames, name)
		}
	}
	for _, stream := range raw.Streams {
		probed := stream.toProbeStream()
		probed.Video.NeedsRetiming = raw.needsRetiming(stream)
		probed.Audio.FirstPacketStretchMs = stream.firstPacketStretchMs(raw.Packets)
		record.Streams = append(record.Streams, probed)
	}
	for _, chapter := range raw.Chapters {
		record.Chapters = append(record.Chapters, nodeproto.ProbeChapter{
			StartMs:        parseSecondsAsMs(chapter.StartTime),
			EndMs:          parseSecondsAsMs(chapter.EndTime),
			ContainerTitle: tagValue(chapter.Tags, "title"),
		})
	}
	return record, nil
}

// leastPacketsToJudgeRetiming is how many of a picture's packets, among the first packetsRead, must
// have been read to judge it needs re-timing: a second of a film, so a picture is not judged by its
// first few frames alone.
const leastPacketsToJudgeRetiming = 24

// needsRetiming is whether a stream is a picture whose display times must be rebuilt
// (nodeproto.ProbeVideo.NeedsRetiming): H.264 or HEVC, saying it reorders frames (has_b_frames), yet
// each of its packets among the first read, at least leastPacketsToJudgeRetiming of them, shown at its
// decode time. A packet without both times, or shown at another, is not of such a picture. A picture
// marked wrongly loses nothing: re-timing a picture without B-frames gives it the times it had
// (design/plans/audio-switch-and-retiming-2026-11-01.md §2.4).
func (raw rawOutput) needsRetiming(stream rawStream) bool {
	if stream.CodecType != videoKind || (stream.CodecName != "h264" && stream.CodecName != "hevc") ||
		stream.HasBFrames <= 0 {
		return false
	}
	packets := 0
	for _, packet := range raw.Packets[:min(len(raw.Packets), packetsRead)] {
		if packet.StreamIndex != stream.Index {
			continue
		}
		if packet.Pts == nil || packet.Dts == nil || *packet.Pts != *packet.Dts {
			return false
		}
		packets++
	}
	return packets >= leastPacketsToJudgeRetiming
}

// recordedTags are the tags a file says it was recorded at by, the most telling first: a QuickTime
// file's creationdate keeps the camera's own time and zone, where its creation_time may be the
// moment it was copied.
func recordedTags() []string { return []string{"com.apple.quicktime.creationdate", "creation_time"} }

// recordedAtMs is when the file says it was recorded, in Unix milliseconds, or 0 (ProbeFormat).
func (raw rawOutput) recordedAtMs() int64 {
	for _, key := range recordedTags() {
		if at := recordedTime(tagValue(raw.Format.Tags, key)); at != 0 {
			return at
		}
	}
	for _, stream := range raw.Streams {
		if stream.CodecType == videoKind {
			return recordedTime(tagValue(stream.Tags, "creation_time"))
		}
	}
	return 0
}

// recordedLayouts are the shapes a recorded time comes in: ffprobe's ISO 8601 with microseconds
// and a Z, a QuickTime creationdate with its zone, and a space or no zone for the rest.
func recordedLayouts() []string {
	return []string{time.RFC3339Nano, "2006-01-02T15:04:05-0700", "2006-01-02 15:04:05", "2006-01-02T15:04:05"}
}

// earliestRecordingYear is the earliest year taken as a recording's: a container that keeps none
// writes its clock's zero, 1904 (QuickTime) or 1970 (Unix), and no video file is older than 1950.
const earliestRecordingYear = 1950

// recordedTime is a tag's time in Unix milliseconds, or 0 for none, nonsense or a clock's zero.
func recordedTime(value string) int64 {
	for _, layout := range recordedLayouts() {
		recorded, err := time.Parse(layout, strings.TrimSpace(value))
		if err != nil {
			continue
		}
		if recorded.Year() < earliestRecordingYear || recorded.Equal(time.Unix(0, 0)) {
			return 0
		}
		return recorded.UnixMilli()
	}
	return 0
}

func (stream rawStream) toProbeStream() nodeproto.ProbeStream {
	record := nodeproto.ProbeStream{
		StreamIndex:       stream.Index,
		Kind:              boundedText(stream.CodecType),
		Codec:             boundedText(stream.CodecName),
		CodecProfile:      boundedText(stream.Profile),
		ContainerLanguage: tagValue(stream.Tags, "language"),
		Language:          langtag.BCP47(tagValue(stream.Tags, "language")),
		ContainerTitle:    tagValue(stream.Tags, "title"),
		Disposition:       dispositionFlagsSet(stream.Disposition),
		DurationMs:        streamDurationMs(stream),
		BitRateKbps:       kbpsOf(stream.BitRate),
	}
	switch stream.CodecType {
	case videoKind:
		record.Video = nodeproto.ProbeVideo{
			Width:          stream.Width,
			Height:         stream.Height,
			PixelFormat:    boundedText(stream.PixFmt),
			FrameRate:      boundedText(stream.RFrameRate),
			FieldOrder:     fieldOrder(stream.FieldOrder),
			ColorTransfer:  boundedText(stream.ColorTransfer),
			ColorPrimaries: boundedText(stream.ColorPrimaries),
		}
		record.Video.SampleAspectWidth, record.Video.SampleAspectHeight = sampleAspect(stream.SampleAspect)
	case "audio":
		record.Audio = nodeproto.ProbeAudio{
			ChannelCount:  stream.Channels,
			ChannelLayout: boundedText(stream.ChannelLayout),
			SampleRateHz:  int(parseNonNegativeInt(stream.SampleRate)),
		}
	case "attachment":
		record.Attachment = nodeproto.ProbeAttachment{
			Filename: tagValue(stream.Tags, "filename"),
			MimeType: tagValue(stream.Tags, "mimetype"),
		}
	}
	return record
}

// fieldOrder is ffprobe's field_order as the record keeps it: its word, but none for "progressive", so
// a progressive picture's facts are as an older probe's were, and for "unknown", which says no more
// than its absence (nodeproto.ProbeVideo.FieldOrder, D645).
func fieldOrder(text string) string {
	if text == "progressive" || text == "unknown" {
		return ""
	}
	return boundedText(text)
}

// sampleAspect is ffprobe's sample_aspect_ratio ("64:45") as its width and height, or zeros for a
// square pixel: 1:1, none said, "0:1" or "N/A" (FFmpeg's word for none known), or a term not a
// positive number at most maxSampleAspectTerm (nodeproto.ProbeVideo, D579).
func sampleAspect(text string) (width, height int) {
	widthText, heightText, isRatio := strings.Cut(text, ":")
	if !isRatio {
		return 0, 0
	}
	width, widthErr := strconv.Atoi(widthText)
	height, heightErr := strconv.Atoi(heightText)
	if widthErr != nil || heightErr != nil || width <= 0 || height <= 0 || width == height ||
		width > maxSampleAspectTerm || height > maxSampleAspectTerm {
		return 0, 0
	}
	return width, height
}

// tagValue returns a tag's value whatever case the container wrote its key in ("title", "TITLE").
// The exact key wins; otherwise the first match in sorted order, so the record is the same on
// every run however the map iterates.
func tagValue(tags map[string]string, key string) string {
	if value, found := tags[key]; found {
		return boundedText(value)
	}
	for _, name := range slices.Sorted(maps.Keys(tags)) {
		if strings.EqualFold(name, key) {
			return boundedText(tags[name])
		}
	}
	return ""
}

// dispositionFlagsSet lists the disposition flags that are set, sorted.
func dispositionFlagsSet(disposition map[string]int) []string {
	flags := make([]string, 0, len(disposition))
	for name, value := range disposition {
		if value != 0 {
			flags = append(flags, boundedText(name))
		}
	}
	slices.Sort(flags)
	return flags
}

// parseSecondsAsMs parses ffprobe's seconds ("12.345000"); "N/A", empty or nonsense is zero.
func parseSecondsAsMs(seconds string) int64 {
	value, err := strconv.ParseFloat(seconds, 64)
	if err != nil || math.IsNaN(value) || value < 0 || value > math.MaxInt64/1000 {
		return 0
	}
	return int64(math.Round(value * 1000))
}

// streamDurationMs is the stream's duration field, or, where the container keeps it only as a
// tag (Matroska's DURATION, "00:00:02.002000000"), that tag.
func streamDurationMs(stream rawStream) int64 {
	if duration := parseSecondsAsMs(stream.Duration); duration != 0 {
		return duration
	}
	hours, rest, foundHours := strings.Cut(tagValue(stream.Tags, "duration"), ":")
	minutes, seconds, foundMinutes := strings.Cut(rest, ":")
	if !foundHours || !foundMinutes {
		return 0
	}
	return parseNonNegativeInt(hours)*3_600_000 + parseNonNegativeInt(minutes)*60_000 + parseSecondsAsMs(seconds)
}

// kbpsOf is the bit/s ffprobe says in whole kbit/s, rounded to the nearest, as a person reads a
// track's rate ("128 kb/s" for an encoder's 128k, which ffprobe says as a little over 128000 bit/s),
// and never 0 for a rate that is there: 0 says the rate is unknown (D784 §7). The core reads an older
// kept probe's rates the same way (internal/core/library kbpsOrOlder). Divided before it is rounded,
// so the largest rate a file can claim does not wrap.
func kbpsOf(bpsText string) int64 {
	bps := parseNonNegativeInt(bpsText)
	if bps == 0 {
		return 0
	}
	kbps := bps / 1000
	if bps%1000 >= 500 {
		kbps++
	}
	return max(1, kbps)
}

// parseNonNegativeInt parses ffprobe's integers-as-strings; "N/A", empty or nonsense is zero.
func parseNonNegativeInt(text string) int64 {
	value, err := strconv.ParseInt(text, 10, 64)
	if err != nil || value < 0 {
		return 0
	}
	return value
}

// boundedText makes a string from the file valid UTF-8 and at most maxStringBytes long, cut at a
// character boundary.
func boundedText(text string) string {
	text = strings.ToValidUTF8(text, "�")
	if len(text) <= maxStringBytes {
		return text
	}
	cut := maxStringBytes
	for cut > 0 && !utf8.RuneStart(text[cut]) {
		cut--
	}
	return text[:cut]
}
