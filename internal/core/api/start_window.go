// SPDX-License-Identifier: AGPL-3.0-or-later

package api

// StartWindowBody is the window a start on a ladder asks for around where it resumes: how far behind
// and ahead of that point the start may begin. The core starts on the chunk whose start lies closest
// to the point within it, or, where none does, on the chunk holding the point (D628 §1, §2). Absent,
// as a page before D628 and a cast's receiver send, it is none: the chunk holding the point (D626).
type StartWindowBody struct {
	StartBehindMs int64 `doc:"How far before where it resumes, in ms, a start on a ladder may begin: on a chunk's start, which a device seeks to fastest; absent for none" json:"startBehindMs,omitempty" maximum:"10000" minimum:"0" required:"false"` //nolint:lll // one struct tag
	StartAheadMs  int64 `doc:"How far after where it resumes, in ms, a start on a ladder may begin: on a chunk's start, which a device seeks to fastest; absent for none" json:"startAheadMs,omitempty" maximum:"10000" minimum:"0" required:"false"`   //nolint:lll // one struct tag
}

// StartPointBody is where a start asks to begin, which its player alone knows (D628 §6): a Watch
// Together viewer's, ahead of its group by the lead its catch-up would aim (D628 §4). The core begins
// on the chunk the start's window chooses around it, and answers the place chosen (resumePositionMs).
// Absent, as a cast's receiver sends, the start begins where the core holds the film was left.
type StartPointBody struct {
	StartPointMs *int64 `doc:"Where this start asks to begin, in ms, which its player alone knows; the window chooses the chunk around it; absent for where the film was left" json:"startPointMs,omitempty" minimum:"0" required:"false"` //nolint:lll // one struct tag
}
