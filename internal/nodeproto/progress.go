// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// PathProgress is where the node posts where an attempt it holds is: a Progress. Progress is best
// effort: the newest supersedes the rest, and one lost is not sent again (D234 §5). How the work
// ended goes to PathResult instead.
const PathProgress = "/node/v1/progress"

// ProgressState is where an attempt the node holds is.
type ProgressState string

// The states progress names.
const (
	// ProgressWaiting is an attempt waiting for a slot of its kind (cut-a §5.3).
	ProgressWaiting ProgressState = "waiting"
	// ProgressRunning is an attempt whose work runs.
	ProgressRunning ProgressState = "running"
	// ProgressPaused is an attempt whose run the node paused for play-driven work on its device
	// (D240 §6), said at each status tick, since a paused run says nothing of itself.
	ProgressPaused ProgressState = "paused"
)

// Progress is the node's word on where an attempt it holds is, said when it starts to wait or to
// run, at each status tick while it does, and, for a read-through, as FFmpeg moves on, at most every
// Tuning.ProgressEverySeconds. The core hears from it that the node still holds the work.
type Progress struct {
	JobID        int64         `json:"jobId"`
	AttemptToken string        `json:"attemptToken"`
	State        ProgressState `json:"state"`
	// ReadThroughMs is how far into its film a running read-through is, in milliseconds of its time;
	// zero for other work (D324 §6).
	ReadThroughMs int64 `json:"readThroughMs,omitempty"`
	// ChunksMadeThrough is the last chunk a running run of chunks has made, absent until it has
	// made one (CommandMakeChunks).
	ChunksMadeThrough *int `json:"chunksMadeThrough,omitempty"`
	// Fraction is how far a running attempt is, from 0 to 1, by its command's own measure: a whole-file
	// hash by the bytes it has read, a run of trickplay by its sheets, a batch by the items it has done
	// (node-work-design-2026-12-07 §3.6). Absent for work that says how far it is otherwise
	// (ReadThroughMs, ChunksMadeThrough) or cannot tell, as a listing, which has no total to measure
	// against; the core keeps it as its job's progress.
	Fraction *float64 `json:"fraction,omitempty"`
	// SpeedWindow is a run of a quality's figures, on the progress of the chunk that closed its
	// speed window and on no other (D573): a run cancelled after it still gives the core its reading,
	// which its end, never reported, would not.
	SpeedWindow *SpeedWindow `json:"speedWindow,omitempty"`
}
