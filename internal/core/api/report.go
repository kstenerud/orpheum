// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/platform/chars"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// ReportInput is a player's report on one playback (cut-a §5, D165). ReportSeq numbers the playback's
// reports from 1, and one sent again is taken once. Every time is the device's monotonic clock in
// milliseconds, which the server anchors to its own on arrival: SentMonoMs when the report was
// sent, PositionReadMonoMs when PositionMs was read. Events are the changes of play state since the
// last report, and Spans the runs of watching they closed.
type ReportInput struct {
	AuthorizationHeader
	Token string `doc:"The playback's media token" path:"token"`
	Body  struct {
		ReportSeq          int64       `json:"reportSeq"            minimum:"1"`
		SentMonoMs         int64       `json:"sentMonoMs"     minimum:"0"`
		PositionMs         int64       `json:"positionMs"     minimum:"0"`
		PositionReadMonoMs int64       `json:"positionReadMonoMs" minimum:"0"`
		Events             []EventBody `json:"events"`
		Spans              []SpanBody  `json:"spans"`
		// Stalls are where the player stalled since its last report (D247 §2), which the play log
		// does not keep; LinkKbps is its link's speed as it measured it, 0 when it has not.
		Stalls   []StallBody `json:"stalls,omitempty" required:"false"`
		LinkKbps int64       `json:"linkKbps,omitempty" minimum:"0" required:"false"`
		// LinkSpread is the spread of the natural logs of the samples LinkKbps rests on, which the
		// core keeps beside it for the player's next playback on this network
		// (bandwidth-sampling-2026-10-29.md P2); absent from a player that says none.
		LinkSpread float64 `json:"linkSpread,omitempty" maximum:"10" minimum:"0" required:"false"`
		// Steadiness is the steadiness level a chunked player stands at (D352 §3), which the core
		// keeps beside the speed for its next playback on this network (D352 Q2); absent from a
		// player with none.
		Steadiness *int `json:"steadiness,omitempty" maximum:"3" minimum:"0" required:"false"`
		// Startup is how long the playback took to start, sent once, with the report after its
		// first frame: what makes a slow start show in the log.
		Startup *StartupBody `json:"startup,omitempty" required:"false"`
		// Unplayables are the qualities the player gave up as ones its device cannot play since its
		// last report, each sent once (D266).
		Unplayables []UnplayableBody `json:"unplayables,omitempty" required:"false"`
		// Seeks are how long each of the person's seeks since the last report took to play again.
		Seeks []SeekBody `json:"seeks,omitempty" required:"false"`
		// Standstills are where the player, asked to play, kept its position without saying it
		// waited, each told once.
		Standstills []StandstillBody `json:"standstills,omitempty" required:"false"`
		// PathMoves are the paths to the core the page moved to since its last report (PathMoveBody).
		PathMoves []PathMoveBody `json:"pathMoves,omitempty" maxItems:"20" required:"false"`
		// TotalFrames and DroppedFrames are the frames the video showed or dropped, and those it
		// dropped, since the player's last report, as its browser counts them
		// (getVideoPlaybackQuality); absent where the browser counts none. A stutter on a Fire TV
		// showed in no log (the owner, 2026-10-28).
		TotalFrames   *int64 `json:"totalFrames,omitempty"   minimum:"0" required:"false"`
		DroppedFrames *int64 `json:"droppedFrames,omitempty" minimum:"0" required:"false"`
		// LinkNotes are the chunked player's notes on its link since its last report, oldest first,
		// which the core logs: its prior, each sample with the time the estimate before it expected
		// and its bound's, so the estimate's calibration can be read from the log, and each chunk given
		// up or stuck, with the transport and the WebRTC connection that carried it and how long since
		// that connection last delivered bytes (bandwidth-sampling-2026-10-29.md P6; the owner,
		// 2026-10-29: the logs are to show whether stalls are per-connection).
		LinkNotes []string `json:"linkNotes,omitempty" maxItems:"20" required:"false"`
		// PictureFreezes are where the player's picture stood still while its clock ran since its last
		// report, the longest pictureFreezesSentAtMost of them, each with what it read as it found it
		// (PictureFreezeBody); PictureFreezesOmitted counts the shorter ones it left out. A Fire TV's
		// picture stopped for half a second now and then, the sound playing on, and no report said
		// so (the owner, 2026-12-01).
		PictureFreezes        []PictureFreezeBody `json:"pictureFreezes,omitempty"        maxItems:"5" required:"false"`
		PictureFreezesOmitted int64               `json:"pictureFreezesOmitted,omitempty" minimum:"0" required:"false"`
		// SoundQuiets are where the player's sound went quiet while its picture played on, and where it
		// came back (SoundQuietBody); SoundHoles, each hole in its sound's buffer that its picture's does
		// not share (SoundHoleBody); VolumeChanges, each change of its volume or muting and its cause
		// (VolumeChangeBody); ProblemReportsOpened, each moment its viewer opened Report a problem, with
		// its last minute of events (ReportOpenedBody). A guest's sound went quiet for about 11
		// minutes and the log said only of a 0.38 s hole in the sound alone (D898).
		SoundQuiets          []SoundQuietBody   `json:"soundQuiets,omitempty"   maxItems:"20" required:"false"`
		SoundHoles           []SoundHoleBody    `json:"soundHoles,omitempty"    maxItems:"20" required:"false"`
		VolumeChanges        []VolumeChangeBody `json:"volumeChanges,omitempty" maxItems:"20" required:"false"`
		ProblemReportsOpened []ReportOpenedBody `json:"problemReportsOpened,omitempty" maxItems:"5" required:"false"`
	}
	ClientFacts
}

// PictureFreezeBody is one place a player's picture stood still while its clock ran: no new frame
// shown for StoodStillMs, the video playing, not seeking, not waiting for data, its page shown, and
// its position moved on by ClockRanMs meanwhile; and what the player read as the next frame came,
// which tells the causes apart: what it held, what it was loading, its main thread and its memory. A
// Fire TV's picture stopped for 1.5 s with a 16.9 MB chunk arriving, its memory short and its
// decoder given nothing, in one reproduction; one does not prove the chain (the owner, 2026-12-01).
// Each field the player could not read is absent.
type PictureFreezeBody struct {
	// PositionMs is where the picture stood; StoodStillMs, how long no new frame was shown, from the
	// frame before to the next, as the browser presented them; ClockRanMs, how far the position moved
	// meanwhile; MediaJumpMs, how far the next frame's own time was past the frame before's, which
	// says how many frames the picture skipped to catch up.
	PositionMs   int64 `json:"positionMs"   minimum:"0"`
	StoodStillMs int64 `json:"stoodStillMs" minimum:"0"`
	ClockRanMs   int64 `json:"clockRanMs"   minimum:"0"`
	MediaJumpMs  int64 `json:"mediaJumpMs"  minimum:"0"`
	// DecodedFrames and DroppedFrames are the browser's counts since the video's source began, as a
	// standstill's are, so a freeze can be matched with the frames dropped near it.
	DecodedFrames *int64 `json:"decodedFrames,omitempty" minimum:"0" required:"false"`
	DroppedFrames *int64 `json:"droppedFrames,omitempty" minimum:"0" required:"false"`
	// AheadMs and BehindMs are what the video held ahead of the position and behind it; VideoAheadMs
	// to AudioBehindMs, a chunked playback's picture's and sound's buffers each, as their last append
	// left them.
	AheadMs       *int64 `json:"aheadMs,omitempty"       minimum:"0" required:"false"`
	BehindMs      *int64 `json:"behindMs,omitempty"      minimum:"0" required:"false"`
	VideoAheadMs  *int64 `json:"videoAheadMs,omitempty"  minimum:"0" required:"false"`
	VideoBehindMs *int64 `json:"videoBehindMs,omitempty" minimum:"0" required:"false"`
	AudioAheadMs  *int64 `json:"audioAheadMs,omitempty"  minimum:"0" required:"false"`
	AudioBehindMs *int64 `json:"audioBehindMs,omitempty" minimum:"0" required:"false"`
	// PlayingLevel is the quality of the chunk playing, PlayingLevelKbps its rate in the master
	// playlist and VideoCodec its codec there.
	PlayingLevel     *int64 `json:"playingLevel,omitempty"     minimum:"0" required:"false"`
	PlayingLevelKbps *int64 `json:"playingLevelKbps,omitempty" minimum:"0" required:"false"`
	VideoCodec       string `json:"videoCodec,omitempty"       maxLength:"100" required:"false"`
	// LoadingLevel, LoadingForMs and LoadingBytes are the picture's chunk on its way as the next frame
	// came, its quality, how long since it was asked for and its bytes come so far; absent for none.
	LoadingLevel *int64 `json:"loadingLevel,omitempty" minimum:"0" required:"false"`
	LoadingForMs *int64 `json:"loadingForMs,omitempty" minimum:"0" required:"false"`
	LoadingBytes *int64 `json:"loadingBytes,omitempty" minimum:"0" required:"false"`
	// LastChunkLevel to LastChunkAgoMs are the picture's chunk loaded last: its quality, bytes, the
	// film it holds, how long it took to load, its bytes over its film (its rate) and how long before
	// the next frame its load ended.
	LastChunkLevel  *int64 `json:"lastChunkLevel,omitempty"  minimum:"0" required:"false"`
	LastChunkBytes  *int64 `json:"lastChunkBytes,omitempty"  minimum:"0" required:"false"`
	LastChunkMs     *int64 `json:"lastChunkMs,omitempty"     minimum:"0" required:"false"`
	LastChunkLoadMs *int64 `json:"lastChunkLoadMs,omitempty" minimum:"0" required:"false"`
	LastChunkKbps   *int64 `json:"lastChunkKbps,omitempty"   minimum:"0" required:"false"`
	LastChunkAgoMs  *int64 `json:"lastChunkAgoMs,omitempty"  minimum:"0" required:"false"`
	// LastAppendMs is how long the picture's buffer took to take its last append, and LastAppendAgoMs
	// how long before the next frame that append ended.
	LastAppendMs    *int64 `json:"lastAppendMs,omitempty"    minimum:"0" required:"false"`
	LastAppendAgoMs *int64 `json:"lastAppendAgoMs,omitempty" minimum:"0" required:"false"`
	// LongestTaskMs is the longest of the page's long tasks that overlapped the freeze, where the
	// browser reports them; FrameCallbackLateMs, how long after the next frame was shown the page's
	// main thread was free to hear of it, absent for a freeze found by the browser's count of frames
	// shown standing while the clock ran, where the browser tells of no frame (a Chromecast): there
	// StoodStillMs is from the count's last rise to its next, and MediaJumpMs the clock's run.
	LongestTaskMs       *int64 `json:"longestTaskMs,omitempty"       minimum:"0" required:"false"`
	FrameCallbackLateMs *int64 `json:"frameCallbackLateMs,omitempty" minimum:"0" required:"false"`
	// LongestTaskCause is what took that task's time, where the browser tells its long tasks as long
	// animation frames: its longest script, by what ran it, its function, file and place, and the
	// frame's rendering. A Fire TV's picture stood 0.7 s with the page busy 0.67 s of it, and nothing
	// said on what: only a freeze of the whole page of a second or more named its script (the owner,
	// production, 2026-12-09).
	LongestTaskCause string `json:"longestTaskCause,omitempty" maxLength:"300" required:"false"`
	// JsHeapUsedMb and JsHeapLimitMb are the page's script heap and its limit (performance.memory),
	// where the browser says them.
	JsHeapUsedMb  *int64 `json:"jsHeapUsedMb,omitempty"  minimum:"0" required:"false"`
	JsHeapLimitMb *int64 `json:"jsHeapLimitMb,omitempty" minimum:"0" required:"false"`
}

// String is the freeze as its JSON, which is how a text log writes it: a text log formats a list's
// members with %+v, and wrote each optional reading as its pointer's address, so production's first
// freezes said nothing of what the player read (2026-12-02).
func (freeze PictureFreezeBody) String() string {
	type plain PictureFreezeBody
	written, err := json.Marshal(plain(freeze))
	if err != nil {
		return "unwritable: " + err.Error()
	}
	return string(written)
}

// SeekBody is how long one of the person's seeks took to play again, as the player measured it:
// from the seek to playing, or, for a paused video, to being able to play. A jump that felt slow
// on staging could only be guessed at, the server seeing none of a player's own seeks (the owner,
// 2026-10-12).
type SeekBody struct {
	FromPositionMs int64 `json:"fromPositionMs" minimum:"0"`
	ToPositionMs   int64 `json:"toPositionMs"   minimum:"0"`
	ReadyAfterMs   int64 `json:"readyAfterMs"   minimum:"0"`
	// IsPaused is whether the video was paused, so ReadyAfterMs is to being able to play.
	IsPaused bool `json:"isPaused,omitempty" required:"false"`
	// PictureAfterMs and SoundAfterMs are when the first chunk of picture and of sound arrived after
	// the seek, absent when none had: a slow seek waited on one of them, or on neither.
	PictureAfterMs *int64 `json:"pictureAfterMs,omitempty" minimum:"0" required:"false"`
	SoundAfterMs   *int64 `json:"soundAfterMs,omitempty"   minimum:"0" required:"false"`
	// Steps are the player's last steps when the seek was ready, its quality's choices among them,
	// each with why: a player that dropped to 360p after a jump on a 77 Mb/s link said nothing of
	// why (the owner's Firefox on the production NAS, 2026-10-20).
	Steps string `json:"steps,omitempty" maxLength:"400" required:"false"`
	// LinkSamples are the link's last samples when the seek was ready (LinkSamplesBody).
	LinkSamples string `json:"linkSamples,omitempty" maxLength:"300" required:"false"`
	StartGateBody
}

// StartGateBody is how much film a player had loaded ahead as it played, and, where it waited for
// it before it played, the film loaded ahead it waited for and the next chunk's expected load time
// that was set against, where its player said one: a player that is not a follower starts, and plays
// on after a seek, only once what it loaded outlasts loading its next chunk, with a margin, and a
// Fire TV that played at once with 1.4 s loaded stalled (the owner's cast, staging, 2026-10-28).
type StartGateBody struct {
	LoadedAheadMs    *int64 `json:"loadedAheadMs,omitempty"    minimum:"0" required:"false"`
	WaitedForAheadMs *int64 `json:"waitedForAheadMs,omitempty" minimum:"0" required:"false"`
	NextChunkLoadMs  *int64 `json:"nextChunkLoadMs,omitempty"  minimum:"0" required:"false"`
	// NextChunkLoadFrom is what the next chunk's expected load rested on: its player's estimate of
	// its link from its own samples, the link its device last measured on its network blended in
	// (confident), that remembered link alone before any sample (remembered), or none, so it waited
	// refillAheadMs (bandwidth-sampling-2026-10-29.md P5). firstSample, its first chunk's speed where
	// that was lower than the remembered link, is a player's of before 2026-10-29, still taken from a
	// page of a release before. A lone fast first chunk let a Fire TV start with 1 s loaded (staging,
	// 2026-10-28).
	//nolint:lll // one struct tag
	NextChunkLoadFrom string `enum:"confident,remembered,firstSample,none" json:"nextChunkLoadFrom,omitempty" required:"false"`
}

// attributes are the start gate's for the log: each that was told.
func (gate StartGateBody) attributes() []any {
	var attributes []any
	if gate.LoadedAheadMs != nil {
		attributes = append(attributes, "loadedAheadMs", *gate.LoadedAheadMs)
	}
	if gate.WaitedForAheadMs != nil {
		attributes = append(attributes, "waitedForAheadMs", *gate.WaitedForAheadMs)
	}
	if gate.NextChunkLoadMs != nil {
		attributes = append(attributes, "nextChunkLoadMs", *gate.NextChunkLoadMs)
	}
	if gate.NextChunkLoadFrom != "" {
		attributes = append(attributes, "nextChunkLoadFrom", gate.NextChunkLoadFrom)
	}
	return attributes
}

// StandstillBody is what a video showed when, asked to play and not waiting, it had kept its
// position for ForMs: whether it held the film, decoded a frame, met an error, or played with the page
// hidden. A phone's Brave said "playing" at 0:00 and stood there through every film, direct or
// chunked, and the log said only that it started and paused (the owner's friend, 2026-10-12).
type StandstillBody struct {
	PositionMs int64 `json:"positionMs" minimum:"0"`
	ForMs      int64 `json:"forMs"      minimum:"0"`
	// ReadyState and NetworkState are the element's own.
	ReadyState   int64 `json:"readyState"   minimum:"0" maximum:"4"`
	NetworkState int64 `json:"networkState" minimum:"0" maximum:"3"`
	// Buffered is what the element holds; VideoBuffered and AudioBuffered, a chunked playback's
	// picture and sound, as "from-to" ranges in seconds.
	Buffered      string `json:"buffered"                maxLength:"400"`
	VideoBuffered string `json:"videoBuffered,omitempty" maxLength:"400" required:"false"`
	AudioBuffered string `json:"audioBuffered,omitempty" maxLength:"400" required:"false"`
	LastError     string `json:"lastError"               maxLength:"200"`
	// VideoWidth and VideoHeight are 0 until a frame is decoded; DecodedFrames and DroppedFrames are
	// the browser's count, absent where it keeps none.
	VideoWidth    int64   `json:"videoWidth"              minimum:"0"`
	VideoHeight   int64   `json:"videoHeight"             minimum:"0"`
	DecodedFrames *int64  `json:"decodedFrames,omitempty" minimum:"0" required:"false"`
	DroppedFrames *int64  `json:"droppedFrames,omitempty" minimum:"0" required:"false"`
	IsMuted       bool    `json:"isMuted"`
	Volume        float64 `json:"volume"                  minimum:"0" maximum:"1"`
	IsPageHidden  bool    `json:"isPageHidden"`
}

// SoundQuietBody is where a player's sound went quiet while its picture played on (Kind "quiet"): its
// browser's count of decoded sound (DecodedBytes) grew no more for QuietForMs while its position moved
// on from PositionMs, the film playing and not muted (D898 §1); or where it came back ("back"), after
// QuietForMs. Volume is the element's, 0 to 1; VideoBuffered and AudioBuffered, a chunked playback's
// picture's and sound's buffers as "from-to" ranges in seconds.
type SoundQuietBody struct {
	Kind          string  `enum:"quiet,back"        json:"kind"`
	PositionMs    int64   `json:"positionMs"        minimum:"0"`
	QuietForMs    int64   `json:"quietForMs"        minimum:"0"`
	DecodedBytes  int64   `json:"decodedBytes"      minimum:"0"`
	Volume        float64 `json:"volume"            minimum:"0" maximum:"1"`
	VideoBuffered string  `json:"videoBuffered,omitempty" maxLength:"400" required:"false"`
	AudioBuffered string  `json:"audioBuffered,omitempty" maxLength:"400" required:"false"`
}

// SoundHoleBody is a hole in a chunked player's sound buffer that its picture's buffer does not share,
// from HoleStartMs to HoleEndMs, as it found it with the video at PositionMs after a seek or a chunk
// appended (After), and both buffers then (D898 §2).
type SoundHoleBody struct {
	PositionMs    int64  `json:"positionMs"    minimum:"0"`
	HoleStartMs   int64  `json:"holeStartMs"   minimum:"0"`
	HoleEndMs     int64  `json:"holeEndMs"     minimum:"0"`
	After         string `enum:"seek,append"   json:"after"`
	VideoBuffered string `json:"videoBuffered" maxLength:"400"`
	AudioBuffered string `json:"audioBuffered" maxLength:"400"`
}

// VolumeChangeBody is a change of a player's volume or muting, settled, at PositionMs: the element's
// Volume, 0 to 1, whether it IsMuted, and its Cause, where the player can tell it: the viewer's control
// on the screen, a key, the player's own code (a muted autoplay, the levelling), or "browser" for none
// it was told of, the browser's or the system's own (D898 §3).
type VolumeChangeBody struct {
	PositionMs int64   `json:"positionMs" minimum:"0"`
	Volume     float64 `json:"volume"     minimum:"0" maximum:"1"`
	IsMuted    bool    `json:"isMuted"`
	Cause      string  `enum:"control,keyboard,player,browser" json:"cause"`
}

// ReportOpenedBody is a moment a viewer opened Report a problem from the player's ⚙, at
// PositionMs, and the player's events of the minute before, oldest first, each with how long before
// it (D898 §4).
type ReportOpenedBody struct {
	PositionMs   int64    `json:"positionMs"   minimum:"0"`
	RecentEvents []string `json:"recentEvents" maxItems:"100"`
}

// UnplayableBody is a quality a player gave up as one its device cannot play: its rate, and where
// the video stood still while its chunks arrived (D266).
type UnplayableBody struct {
	QualityKbps int64 `json:"qualityKbps" minimum:"0"`
	PositionMs  int64 `json:"positionMs"  minimum:"0"`
	// ReadyState, IsPaused, VideoBuffered, AudioBuffered and LastError are the video as it was when
	// the quality was given up, before its decoding was built anew, as a stall's are: an autoplaying
	// video stands paused until it can play (D266 §1).
	ReadyState    int64  `json:"readyState,omitempty"    minimum:"0"       maximum:"4" required:"false"`
	IsPaused      bool   `json:"isPaused,omitempty"      required:"false"`
	VideoBuffered string `json:"videoBuffered,omitempty" maxLength:"400" required:"false"`
	AudioBuffered string `json:"audioBuffered,omitempty" maxLength:"400" required:"false"`
	LastError     string `json:"lastError,omitempty"     maxLength:"200" required:"false"`
	// IsFilmsOwnPicture is whether the quality was the film's own picture, copied as it is: the
	// server then offers it to none of the device's later playbacks of the film.
	IsFilmsOwnPicture bool `json:"isFilmsOwnPicture,omitempty" required:"false"`
}

// StartupBody is how long a playback took to start, each from when the player asked how the file
// plays, in milliseconds: to the answer, to the first frame's data, and to playing.
type StartupBody struct {
	DecidedAfterMs   int64 `json:"decidedAfterMs"  minimum:"0"`
	FirstDataAfterMs int64 `json:"firstDataAfterMs" minimum:"0"`
	PlayingAfterMs   int64 `json:"playingAfterMs"   minimum:"0"`
	// PreloadSteps are the last steps of the film page's hidden player that loaded the playback's
	// first buffer (D260 §3), oldest first, as a stall's are: on the owner's LAN it stepped down to
	// the lowest quality before Play was pressed, and nothing said why (staging, 2026-10-18).
	PreloadSteps string `json:"preloadSteps,omitempty" maxLength:"400" required:"false"`
	// Sound is how the player's sound reaches the speakers, said once it plays: the owner's TCL TV in
	// TV Bro played every film's sound half a second late, YouTube's in time, and nothing in the log
	// said why (2026-10-24).
	Sound *StartupSoundBody `json:"sound,omitempty" required:"false"`
	// DeviceMemoryGb and HardwareConcurrency are the device's memory, in the browser's buckets, and its
	// processors, where the browser says them (navigator.deviceMemory, hardwareConcurrency); a Fire TV
	// Stick of 922 MB froze its picture with its memory short (the owner, 2026-12-01).
	DeviceMemoryGb      *float64 `json:"deviceMemoryGb,omitempty"      minimum:"0" required:"false"`
	HardwareConcurrency *int64   `json:"hardwareConcurrency,omitempty" minimum:"0" required:"false"`
	// IsPictureWatched is whether the player watches its picture for freezes (pictureFreezes): false
	// where the browser has no requestVideoFrameCallback, whose reports then say none.
	IsPictureWatched bool `json:"isPictureWatched,omitempty" required:"false"`
	StartGateBody
	StartStepsBody
}

// StartupSoundBody is how a player's sound reaches the speakers: through Web Audio for its gain or
// straight from the element, the latencies its audio context reports when through Web Audio, the
// codecs its buffers took, and where its player placed each track's first chunk (the mapping).
type StartupSoundBody struct {
	IsThroughWebAudio bool `json:"isThroughWebAudio,omitempty" required:"false"`
	// BaseLatencyMs and OutputLatencyMs are the audio context's baseLatency and outputLatency, absent
	// when the sound is not through Web Audio or the browser does not say.
	BaseLatencyMs   *int64 `json:"baseLatencyMs,omitempty"   minimum:"0" required:"false"`
	OutputLatencyMs *int64 `json:"outputLatencyMs,omitempty" minimum:"0" required:"false"`
	// EarlierMs is how much earlier the player moves the sound's chunks; DelayMs, how long Web Audio
	// holds it back; LatencyCountedMs, Web Audio's latency it counted toward the device's sound offset
	// (the owner's TCL TV, 2026-11-06: the timing changed between runs with Level loudness on).
	EarlierMs        int64  `json:"earlierMs,omitempty"        maximum:"2000" minimum:"0" required:"false"`
	DelayMs          int64  `json:"delayMs,omitempty"          maximum:"2000" minimum:"0" required:"false"`
	LatencyCountedMs int64  `json:"latencyCountedMs,omitempty" maximum:"10000" minimum:"0" required:"false"`
	Codecs           string `json:"codecs,omitempty"          maxLength:"200" required:"false"`
	Mapping          string `json:"mapping,omitempty"         maxLength:"300" required:"false"`
}

// StallBody is one stall: a wait for data, while the player played, where it was; and the video's
// readyState and whether it was paused then, which say whether it lacked data or could not play
// what it had (D266: the owner's film's video sat paused at readyState 1, which only a guess
// found).
type StallBody struct {
	PositionMs int64 `json:"positionMs"           minimum:"0"`
	ReadyState int64 `json:"readyState,omitempty" minimum:"0" maximum:"4" required:"false"`
	IsPaused   bool  `json:"isPaused,omitempty"   required:"false"`
	// VideoBuffered and AudioBuffered are what the picture's and the sound's buffers held, as
	// "from-to" ranges in seconds; LastError, the player's last error, recovered or not.
	VideoBuffered string `json:"videoBuffered,omitempty" maxLength:"400" required:"false"`
	AudioBuffered string `json:"audioBuffered,omitempty" maxLength:"400" required:"false"`
	LastError     string `json:"lastError,omitempty"     maxLength:"200" required:"false"`
	// Steps are the player's last steps, oldest first: the quality it chose, each playlist and chunk
	// it loaded, aborted or failed, and its video detached and attached. A Mac's Firefox, its film's
	// own picture given up at 0:00, stood with nothing loaded and asked for nothing more, and no
	// report said where its player had stopped (the owner's test, 2026-10-18).
	Steps string `json:"steps,omitempty" maxLength:"400" required:"false"`
	// LinkSamples are the chunked player's last samples of its link, each its quality, bytes, time
	// to arrive and wait for its first byte (D352 §5), in a field of their own so the steps' 400
	// characters are not shared with them and the log can be searched for them.
	LinkSamples string `json:"linkSamples,omitempty" maxLength:"300" required:"false"`
}

// EventBody is one change of play state.
type EventBody struct {
	Kind           string `enum:"started,paused,seeked,completed,abandoned" json:"kind"`
	PositionMs     int64  `json:"positionMs" minimum:"0"`
	HappenedMonoMs int64  `json:"happenedMonoMs"     minimum:"0"`
	// Context is what was true of the page as it paused or moved (EventContextBody).
	Context *EventContextBody `json:"context,omitempty" required:"false"`
}

// SpanBody is a run of watching, from one position to another between two moments.
type SpanBody struct {
	FromPositionMs int64 `json:"fromPositionMs" minimum:"0"`
	ToPositionMs   int64 `json:"toPositionMs"   minimum:"0"`
	StartedMonoMs  int64 `json:"startedMonoMs"  minimum:"0"`
	EndedMonoMs    int64 `json:"endedMonoMs"    minimum:"0"`
	IsUnattended   bool  `doc:"Played after nobody answered still watching (D188)" json:"isUnattended,omitempty"`
}

func (server *Server) registerReport() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "reportPlayback", Method: http.MethodPost, Path: "/playback/{token}/report",
		Summary:    "Report where a playback is and what changed; the position never moves back (D217 §7)",
		Tags:       []string{tagPlayback},
		Extensions: callableBy(capabilityMember, schemeSession, schemeMembership),
	}, server.reportPlayback)
}

// ReportOutput answers a play report: empty, or the lower quality a stalled playback moves to (D253 §1).
// It carries nothing that stops a playback: no one but its player ends it (D643).
type ReportOutput struct {
	Body struct {
		//nolint:lll // one struct tag
		LowerQuality *LadderBody `doc:"The lower quality the first stall started, ready or not (D253 §1)" json:"lowerQuality,omitempty"`
	}
}

// LadderBody is a film's ladder, the film cut into chunks at every quality, and where on it a player
// starts: a playback's start (D260), or the lower quality a stalled player moves to (D247 §2, §6,
// §10).
type LadderBody struct {
	URL string `doc:"The chunked master playlist" json:"url"`
	// StartBitRateKbps is the chosen quality's BANDWIDTH in the master playlist, which names it there,
	// rounded up to whole kbit/s.
	StartBitRateKbps int64 `json:"startBitRateKbps"`
	QualityKbps      int   `json:"qualityKbps"`
	Height           int   `json:"height"`
	// IsBelowTheLowest is whether even the lowest quality is beyond the link as measured (D247 §8).
	IsBelowTheLowest bool `json:"isBelowTheLowest"`
	// SoundCarriedGainDB is the levelling gain the sound's chunks carry,
	// which the player does not add again (D226 §4).
	SoundCarriedGainDB float64 `json:"soundCarriedGainDb"`
	// IsReady is whether the quality is made from where the player is, ready to move to; until it
	// is, the player asks again (D253 §1). Always false at a start, whose player waits for its chunks.
	IsReady bool `json:"isReady"`
	// FilmPictureKbps is the film's own picture's average rate, which the player weighs its link
	// against once the quality is ready (D253 §2); 0 when not known.
	FilmPictureKbps int64 `json:"filmPictureKbps"`
	// LinkSharePercent is the share of a measured link a quality may take, by which the server chose
	// this one and the player chooses its own: linkShareForQualityPercent (D247 §6).
	LinkSharePercent int64 `json:"linkSharePercent"`
	// Steadiness is the steadiness level the player starts at (D352 §3): the one its last playback on
	// this network ended at, relaxed by the time since; 0 for none remembered (D352 Q2).
	Steadiness int `json:"steadiness" maximum:"3" minimum:"0"`
	// IsStartHeldByNodeSpeed is whether, at a playback's start, its node's speed held the quality it
	// starts on below what its link and its upload allow (start-quality-by-node-speed.md §2): its
	// player then asks once for the quality its link carries, ten seconds loaded ahead (§4, S4).
	// False on a lower quality offered after a stall.
	IsStartHeldByNodeSpeed bool `json:"isStartHeldByNodeSpeed"`
	// RememberedLinkKbps is, at a playback's start, the link its device last measured on this
	// network (D257 §1), which its player's estimate starts from as a prior, and its start gate reads
	// before any chunk (bandwidth-sampling-2026-10-29.md P2, P5): one fast first chunk let a Fire TV
	// start with 1 s loaded, its next chunk taking four times what that chunk promised (staging,
	// 2026-10-28). Absent for none, and on a lower quality offered after a stall.
	RememberedLinkKbps *int64 `json:"rememberedLinkKbps,omitempty" minimum:"1" required:"false"`
	// RememberedLinkSpread is the spread of the natural logs of the samples RememberedLinkKbps rested
	// on, absent where its player said none, and RememberedLinkSamples how many of the playback's own
	// samples it counts as in its player's estimate: two while under an hour old, less in step with
	// its age after, none at linkSpeedFreshHours (bandwidth-sampling-2026-10-29.md P2). Each absent
	// with RememberedLinkKbps.
	RememberedLinkSpread  *float64 `json:"rememberedLinkSpread,omitempty"  minimum:"0" required:"false"`
	RememberedLinkSamples *float64 `json:"rememberedLinkSamples,omitempty" minimum:"0" required:"false"`
	// Playlists are, at a playback's start, its master playlist and the playlists of the quality and
	// the sound it starts on, which its player hands hls.js as loaded rather than asking for each, one
	// after the other (D502 §3). Absent while the film has no grid, and on a lower quality offered
	// after a stall: its player asks for them.
	Playlists *StartingPlaylistsBody `json:"playlists,omitempty" required:"false"`
}

// StartingPlaylistsBody are the playlists a playback's player loads first, each as it would be
// answered asking for it.
type StartingPlaylistsBody struct {
	Master  PlaylistBody  `json:"master"`
	Picture PlaylistBody  `json:"picture"`
	Sound   *PlaylistBody `json:"sound,omitempty" required:"false"`
}

// PlaylistBody is one of a playback's playlists, as its player would be answered asking for it.
type PlaylistBody struct {
	URL  string `doc:"The path its player asks for it at" json:"url"`
	Text string `doc:"The playlist, as that path answers it" json:"text"`
}

// ladderBody is a place on a film's ladder offered to the playback a media token names, by its
// chunks' master playlist, whether it is ready, the steadiness level its player starts at and the
// link its device last measured on its network, the zero value for none.
func ladderBody(
	token string, offer chunks.Offer, isReady bool, steadiness int, remembered playback.RememberedLink,
) *LadderBody {
	body := &LadderBody{
		URL: Prefix + "/bytes/media/chunks/" + token + "/master.m3u8", StartBitRateKbps: offer.StartBitRateKbps,
		QualityKbps: offer.Quality.Kbps, Height: offer.Quality.Height, IsBelowTheLowest: offer.IsBelowTheLowest,
		SoundCarriedGainDB: offer.SoundCarriedGainDB, IsReady: isReady, FilmPictureKbps: offer.FilmPictureKbps,
		LinkSharePercent: offer.LinkSharePercent, Steadiness: steadiness,
	}
	if remembered.Kbps > 0 {
		body.RememberedLinkKbps = &remembered.Kbps
		body.RememberedLinkSamples = &remembered.CountsAsSamples
		if remembered.LogSpread > 0 {
			body.RememberedLinkSpread = &remembered.LogSpread
		}
	}
	return body
}

func (server *Server) reportPlayback(ctx context.Context, input *ReportInput) (*ReportOutput, error) {
	reporter, err := server.reporterOf(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	report := playback.Report{
		ReportSeq: input.Body.ReportSeq, SentMonoMs: input.Body.SentMonoMs, PositionMs: input.Body.PositionMs,
		PositionReadMonoMs: input.Body.PositionReadMonoMs, LinkKbps: input.Body.LinkKbps,
		LinkLogSpread: input.Body.LinkSpread,
		Steadiness:    input.Body.Steadiness, ClientAddress: input.clientAddress,
		LinkNotes: linkNotesKept(input.Body.LinkNotes),
		Frames:    framesOf(input.Body.TotalFrames, input.Body.DroppedFrames),
	}
	for _, stall := range input.Body.Stalls {
		report.Stalls = append(report.Stalls, playback.Stall{PositionMs: stall.PositionMs})
	}
	for _, event := range input.Body.Events {
		report.Events = append(report.Events, playback.Event{
			Kind: playback.EventKind(event.Kind), PositionMs: event.PositionMs, HappenedMonoMs: event.HappenedMonoMs,
		})
	}
	for _, span := range input.Body.Spans {
		report.Spans = append(report.Spans, playback.Span{
			FromPositionMs: span.FromPositionMs, ToPositionMs: span.ToPositionMs,
			StartedMonoMs: span.StartedMonoMs, EndedMonoMs: span.EndedMonoMs, IsUnattended: span.IsUnattended,
		})
	}
	for _, unplayable := range input.Body.Unplayables {
		report.IsOwnPictureUnplayable = report.IsOwnPictureUnplayable || unplayable.IsFilmsOwnPicture
	}
	answer, err := reporter.dependencies.Playback.Report(ctx, input.Token, reporter.holder, reporter.deviceID, report)
	if err != nil {
		return nil, server.playbackError(ctx, "keep a play report", err)
	}
	reporter.playback = answer.Playback
	if !answer.IsRepeat {
		server.logEvents(ctx, reporter, input.Body.Events)
		server.logPathMoves(ctx, reporter, input.Body.PathMoves)
	}
	server.logReport(ctx, reporter, report, answer, input.Body.Stalls)
	server.logStartup(ctx, reporter, input.Body.Startup, input.Body.LinkKbps)
	server.logUnplayables(ctx, reporter, input.Body.Unplayables)
	server.logSeeks(ctx, reporter, input.Body.Seeks, input.Body.LinkKbps)
	server.logStandstills(ctx, reporter, input.Body.Standstills, input.Body.LinkKbps)
	server.logDroppedFrames(ctx, reporter, input.Body.TotalFrames, input.Body.DroppedFrames, input.Body.PositionMs)
	server.logFramesNotCounted(ctx, reporter, answer.FramesNotCounted, input.Body.PositionMs)
	if !answer.IsRepeat {
		server.logLinkNotes(ctx, reporter, answer.LinkNotes, input.Body.PositionMs)
		server.logPictureFreezes(ctx, reporter, input.Body.PictureFreezes, input.Body.PictureFreezesOmitted)
		server.logSound(ctx, reporter, input.Body.SoundQuiets, input.Body.SoundHoles, input.Body.VolumeChanges)
		server.logProblemReportsOpened(ctx, reporter, input.Body.ProblemReportsOpened)
	}
	output := &ReportOutput{}
	if offer := answer.LowerQuality; offer != nil {
		output.Body.LowerQuality = ladderBody(
			input.Token, *offer, answer.IsLowerQualityReady, answer.LowerQualitySteadiness, playback.RememberedLink{})
	}
	return output, nil
}

// logReport says what a report brought that a person would ask about: stalls, with where and the
// link's speed, and the lower quality offered for them, ready or not (D253 §1). A viewer in Singapore saw a still
// frame every few seconds, and nothing said what her player reported or was offered (staging,
// 2026-10-06). Who is the holder's user, 0 for a viewer, and the file they may play; never the
// session's key.
func (server *Server) logReport(
	ctx context.Context, reporter reporter, report playback.Report, answer playback.Answer, stalls []StallBody,
) {
	who := append(reporter.logAttributes(), "positionMs", report.PositionMs, "linkKbps", report.LinkKbps)
	if len(report.Stalls) == 0 {
		return
	}
	positions := make([]int64, 0, len(report.Stalls))
	for _, stall := range report.Stalls {
		positions = append(positions, stall.PositionMs)
	}
	server.logger.InfoContext(ctx, "a player reported stalls",
		append(append(who, slogx.EventKey, "stallsReported", "stallPositionsMs", positions),
			stallDiagnosis(stalls)...)...)
	if offer := answer.LowerQuality; offer != nil {
		server.logger.InfoContext(ctx, "a stalling player was offered a lower quality",
			append(who, slogx.EventKey, "lowerQualityOffered",
				"qualityKbps", offer.Quality.Kbps, "height", offer.Quality.Height,
				"isBelowTheLowest", offer.IsBelowTheLowest, "isReady", answer.IsLowerQualityReady)...)
	}
}

// logEvents says each change of a player's play state a report brought, and where: a start, a pause,
// a seek, the end, or the player closed. A Mac playing alone had paused and closed before the owner
// told of it, and the log said only that it had started (the owner, 2026-10-12: "We should be logging
// that").
func (server *Server) logEvents(ctx context.Context, reporter reporter, events []EventBody) {
	for _, event := range events {
		server.logger.InfoContext(ctx, "a player's play state changed",
			append(append(reporter.logAttributes(), slogx.EventKey, "playStateChanged",
				"kind", event.Kind, "positionMs", event.PositionMs), eventContextAttributes(event)...)...)
	}
}

// logStartup says how long a playback took to start, as its player measured it, with its link's
// speed: from asking how the file plays to the answer, to the first frame's data, and to playing.
// A start of a minute or more was told of only by the owner (2026-10-07); the playback's own
// "started" line says how it plays.
func (server *Server) logStartup(ctx context.Context, reporter reporter, startup *StartupBody, linkKbps int64) {
	if startup == nil {
		return
	}
	server.logger.InfoContext(ctx, "a playback started playing",
		append(append(reporter.logAttributes(), slogx.EventKey, "playbackPlaying",
			"decidedAfterMs", startup.DecidedAfterMs, "firstDataAfterMs", startup.FirstDataAfterMs,
			"playingAfterMs", startup.PlayingAfterMs, "linkKbps", linkKbps, "preloadSteps", startup.PreloadSteps),
			append(append(startup.StartGateBody.attributes(), startup.StartStepsBody.attributes()...),
				startup.deviceAttributes()...)...)...)
	if sound := startup.Sound; sound != nil {
		server.logger.InfoContext(ctx, "a playback's sound",
			append(reporter.logAttributes(), slogx.EventKey, "playbackSound",
				"isThroughWebAudio", sound.IsThroughWebAudio,
				"baseLatencyMs", msOrNone(sound.BaseLatencyMs), "outputLatencyMs", msOrNone(sound.OutputLatencyMs),
				"earlierMs", sound.EarlierMs, "delayMs", sound.DelayMs, "latencyCountedMs", sound.LatencyCountedMs,
				"codecs", sound.Codecs,
				"mapping", sound.Mapping)...)
	}
}

// deviceAttributes are, for the log, whether the player watches its picture for freezes, and the
// device's memory and processors, each its player said.
func (startup StartupBody) deviceAttributes() []any {
	attributes := []any{"isPictureWatched", startup.IsPictureWatched}
	if startup.DeviceMemoryGb != nil {
		attributes = append(attributes, "deviceMemoryGb", *startup.DeviceMemoryGb)
	}
	if startup.HardwareConcurrency != nil {
		attributes = append(attributes, "hardwareConcurrency", *startup.HardwareConcurrency)
	}
	return attributes
}

// msOrNone is a reported latency for the log: its milliseconds, or "none" where the browser said none.
func msOrNone(ms *int64) any {
	if ms == nil {
		return "none"
	}
	return *ms
}

// logUnplayables says each quality a player gave up as one its device cannot play, and where: the
// owner's film froze in Firefox on macOS at any start but its beginning, and only the owner's test
// said why (D266).
func (server *Server) logUnplayables(ctx context.Context, reporter reporter, unplayables []UnplayableBody) {
	for _, unplayable := range unplayables {
		server.logger.InfoContext(ctx, "a player found a quality its device cannot play",
			append(reporter.logAttributes(), slogx.EventKey, "qualityUnplayable",
				"qualityKbps", unplayable.QualityKbps, "positionMs", unplayable.PositionMs,
				"readyState", unplayable.ReadyState, "isPaused", unplayable.IsPaused,
				"videoBuffered", unplayable.VideoBuffered, "audioBuffered", unplayable.AudioBuffered,
				"lastError", unplayable.LastError, "isFilmsOwnPicture", unplayable.IsFilmsOwnPicture)...)
	}
}

// logSeeks says how long each of the person's seeks took to play again, with the link's speed.
func (server *Server) logSeeks(ctx context.Context, reporter reporter, seeks []SeekBody, linkKbps int64) {
	for _, seek := range seeks {
		attributes := append(reporter.logAttributes(),
			"fromPositionMs", seek.FromPositionMs, "toPositionMs", seek.ToPositionMs,
			"readyAfterMs", seek.ReadyAfterMs, "isPaused", seek.IsPaused, "linkKbps", linkKbps)
		if seek.PictureAfterMs != nil {
			attributes = append(attributes, "pictureAfterMs", *seek.PictureAfterMs)
		}
		if seek.SoundAfterMs != nil {
			attributes = append(attributes, "soundAfterMs", *seek.SoundAfterMs)
		}
		if seek.Steps != "" {
			attributes = append(attributes, "steps", seek.Steps)
		}
		if seek.LinkSamples != "" {
			attributes = append(attributes, "linkSamples", seek.LinkSamples)
		}
		attributes = append(attributes, seek.attributes()...)
		server.logger.InfoContext(ctx, "a player's seek was ready to play",
			append(attributes, slogx.EventKey, "seekReady")...)
	}
}

// logStandstills says each place a player, asked to play, kept its position without waiting, and
// what its video showed there.
func (server *Server) logStandstills(
	ctx context.Context, reporter reporter, standstills []StandstillBody, linkKbps int64,
) {
	for _, still := range standstills {
		attributes := append(reporter.logAttributes(),
			"positionMs", still.PositionMs, "forMs", still.ForMs,
			"readyState", still.ReadyState, "networkState", still.NetworkState,
			"buffered", still.Buffered, "videoBuffered", still.VideoBuffered, "audioBuffered", still.AudioBuffered,
			"lastError", still.LastError, "videoWidth", still.VideoWidth, "videoHeight", still.VideoHeight,
			"isMuted", still.IsMuted, "volume", still.Volume, "isPageHidden", still.IsPageHidden,
			"linkKbps", linkKbps)
		if still.DecodedFrames != nil {
			attributes = append(attributes, "decodedFrames", *still.DecodedFrames)
		}
		if still.DroppedFrames != nil {
			attributes = append(attributes, "droppedFrames", *still.DroppedFrames)
		}
		server.logger.InfoContext(ctx, "a playing player's position stood still",
			append(attributes, slogx.EventKey, "positionStoodStill")...)
	}
}

// linkNoteMostRunes is how much of each of a report's notes on its link the log keeps: the player's
// own bound (linkNoteMost in link-estimate.ts), so a report written past it logs no more. Both sides
// cut the notes of testdata/link-note-cut.json, so neither bound changes alone.
const linkNoteMostRunes = 200

// linkNotesKept are a report's notes on its link, each cut to what the log keeps of it.
func linkNotesKept(notes []string) []string {
	kept := make([]string, 0, len(notes))
	for _, note := range notes {
		kept = append(kept, chars.First(note, linkNoteMostRunes))
	}
	return kept
}

// logLinkNotes says a chunked player's notes on its link since its last report, where it sent any:
// its samples, each with the time expected and its bound's, and its chunks given up or stuck with
// what carried them (bandwidth-sampling-2026-10-29.md P6). A chunk its page's long task excused is
// said at info once a playback, those after it at debug, and its ended line counts them: one Fire TV
// playback logged 302 notes, most of them those (playback.LinkNotes; the owner, 2026-12-01).
func (server *Server) logLinkNotes(ctx context.Context, reporter reporter, notes playback.LinkNotes, positionMs int64) {
	if len(notes.Listed) > 0 {
		server.logger.InfoContext(ctx, "a player's notes on its link", append(reporter.logAttributes(),
			slogx.EventKey, "linkNotes", "positionMs", positionMs, "linkNotes", notes.Listed)...)
	}
	if len(notes.Held) > 0 {
		server.logger.DebugContext(ctx, "a player's notes of chunks a long task excused", append(
			reporter.logAttributes(), slogx.EventKey, "linkNotesExcused", "positionMs", positionMs,
			"linkNotes", notes.Held)...)
	}
}

// logPictureFreezes says, in one line, where a player's picture stood still while its clock ran since
// its last report, each with what its player read there (PictureFreezeBody), and how many shorter ones
// it left out: a Fire TV's picture stopped for half a second now and then, the sound playing on, and
// the log said nothing of it (the owner, 2026-12-01).
func (server *Server) logPictureFreezes(
	ctx context.Context, reporter reporter, freezes []PictureFreezeBody, omitted int64,
) {
	if len(freezes) == 0 {
		return
	}
	server.logger.InfoContext(ctx, "a player's picture stood still while its clock ran",
		append(reporter.logAttributes(), slogx.EventKey, "pictureStoodStill",
			"pictureFreezes", freezes, "pictureFreezesOmitted", omitted)...)
}

// logSound says, a line each, where a player's sound went quiet while its picture played on and where
// it came back, each hole in its sound's buffer alone, and each change of its volume with its cause: a
// guest's sound went quiet for about 11 minutes, and the log said only of a hole (D898 §1–3).
func (server *Server) logSound(
	ctx context.Context, reporter reporter,
	quiets []SoundQuietBody, holes []SoundHoleBody, volumes []VolumeChangeBody,
) {
	for _, quiet := range quiets {
		attributes := append(reporter.logAttributes(),
			"positionMs", quiet.PositionMs, "quietForMs", quiet.QuietForMs, "decodedBytes", quiet.DecodedBytes,
			"volume", quiet.Volume, "videoBuffered", quiet.VideoBuffered, "audioBuffered", quiet.AudioBuffered)
		if quiet.Kind == "back" {
			server.logger.InfoContext(ctx, "a player's sound came back",
				append(attributes, slogx.EventKey, "soundCameBack")...)
			continue
		}
		server.logger.InfoContext(ctx, "a player's sound went quiet while its picture played on",
			append(attributes, slogx.EventKey, "soundWentQuiet")...)
	}
	for _, hole := range holes {
		server.logger.InfoContext(ctx, "a player's sound has a hole its picture does not",
			append(reporter.logAttributes(), slogx.EventKey, "soundHole",
				"positionMs", hole.PositionMs, "holeStartMs", hole.HoleStartMs, "holeEndMs", hole.HoleEndMs,
				"after", hole.After, "videoBuffered", hole.VideoBuffered, "audioBuffered", hole.AudioBuffered)...)
	}
	for _, volume := range volumes {
		server.logger.InfoContext(ctx, "a player's volume changed",
			append(reporter.logAttributes(), slogx.EventKey, "volumeChanged",
				"positionMs", volume.PositionMs, "volume", volume.Volume, "isMuted", volume.IsMuted,
				"cause", volume.Cause)...)
	}
}

// recentEventMostRunes is how much of each of a problem report's events the log keeps: the player's own
// bound (recentEventMost in recent-events.ts).
const recentEventMostRunes = 200

// logProblemReportsOpened says each moment a viewer opened Report a problem, with its player's events
// of the minute before, so a viewer's report has a time in the log, sent or not (D898 §4). A
// warning: a person saw a fault.
func (server *Server) logProblemReportsOpened(
	ctx context.Context, reporter reporter, opened []ReportOpenedBody,
) {
	for _, mark := range opened {
		events := make([]string, 0, len(mark.RecentEvents))
		for _, event := range mark.RecentEvents {
			events = append(events, chars.First(event, recentEventMostRunes))
		}
		server.logger.WarnContext(ctx, "a viewer opened Report a problem",
			append(reporter.logAttributes(), slogx.EventKey, "problemReportOpened",
				"positionMs", mark.PositionMs, "recentEvents", events)...)
	}
}

// stallDiagnosis is each stall's video as its player saw it, for the log: its readyState, whether
// it was paused, what its picture's and sound's buffers held, its last error (D266), and its player's
// last steps.
func stallDiagnosis(stalls []StallBody) []any {
	readyStates := make([]int64, 0, len(stalls))
	paused := make([]bool, 0, len(stalls))
	videoBuffered := make([]string, 0, len(stalls))
	audioBuffered := make([]string, 0, len(stalls))
	lastErrors := make([]string, 0, len(stalls))
	steps := make([]string, 0, len(stalls))
	samples := make([]string, 0, len(stalls))
	for _, stall := range stalls {
		steps, samples = append(steps, stall.Steps), append(samples, stall.LinkSamples)
		readyStates, paused = append(readyStates, stall.ReadyState), append(paused, stall.IsPaused)
		videoBuffered = append(videoBuffered, stall.VideoBuffered)
		audioBuffered = append(audioBuffered, stall.AudioBuffered)
		lastErrors = append(lastErrors, stall.LastError)
	}
	return []any{
		"stallReadyStates", readyStates, "stallsPaused", paused,
		"stallVideoBuffered", videoBuffered, "stallAudioBuffered", audioBuffered, "stallLastErrors", lastErrors,
		"stallSteps", steps, "stallLinkSamples", samples,
	}
}

// reporter is who reports on a playback, and from which device: 0 for none; and the playback, once
// the request found it.
type reporter struct {
	dependencies *Dependencies
	holder       playback.Holder
	deviceID     int64
	playback     playback.Identity
}

// logAttributes are who reported, for the log: the holder's user, 0 for a viewer, their device, and
// the file they may play; never the session's key; and the playback reported on, by its number and
// its file, which every line about a playback carries so the playback can be put back together from
// the log (the logging audit of 2026-12-01, C1).
func (reporter reporter) logAttributes() []any {
	return []any{
		"userId", reporter.holder.UserID, "deviceId", reporter.deviceID, "viewerOfFileId", reporter.holder.OnlyFileID,
		logKeyPlaybackID, reporter.playback.PlaybackID, logKeyFileID, reporter.playback.FileID,
	}
}

// reporterOf is who reports on a playback: a signed-in person, on their device, or a Watch Together
// viewer by their membership, whose reports keep their watching as their person's when a device of
// theirs joined signed in and nothing for a guest by link alone (D191, D243 §2), and whose stalls are
// answered as anyone's (D247 §2).
func (server *Server) reporterOf(ctx context.Context, authorization string) (reporter, error) {
	// A guest receiver reports on the playbacks of its cast's film, the only ones it holds (D465 §2).
	// A viewer's membership credential is no session: its refusal as one is said only where it is
	// no viewer's either.
	signedIn, err := server.signedInOrGuestUnsaid(ctx, authorization)
	if err == nil {
		holder := playback.HolderOf(signedIn.principal)
		return reporter{dependencies: signedIn.dependencies, holder: holder, deviceID: signedIn.principal.DeviceID}, nil
	}
	ready, readyErr := server.readyDependencies()
	if readyErr != nil {
		return reporter{}, err
	}
	if viewer, isViewer := server.viewerHolder(ctx, ready, bearerToken(authorization)); isViewer {
		return reporter{dependencies: ready, holder: viewer}, nil
	}
	signedIn.sayRefused()
	return reporter{}, err
}
