// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"strconv"
	"strings"
)

// A chunked player's notes on its link are free text, each built by the player with no field naming
// its kind, so a note's kind is read from its fixed leading words. The one kind told apart is a chunk
// the page's long task excused (busyText in web/packages/player/src/abr-busy.ts: "excused a chunk of
// 4 … , the page busy: a long task of 812 ms"): one Fire TV playback logged 302 notes, most of them
// that, each with its own numbers (the owner, 2026-12-01). The player's busyText writes, and longTaskOf
// reads, the notes of testdata/busy-note.json, so the words change on both sides together.
const (
	excusedChunkWords = "excused a chunk of "
	longTaskWords     = ", the page busy: a long task of "
)

// LinkNotes are a report's notes on its link, sorted for the log: Listed, those its line says at info,
// and Held, the chunks a long task excused after the playback's first, which its line says only at
// debug and its ended line counts.
type LinkNotes struct {
	Listed, Held []string
}

// longTaskTally is what a playback's notes said of the chunks its page's long tasks excused: how
// many, and the longest task, in ms, as the notes that could be read said it.
type longTaskTally struct {
	excused       int64
	longestTaskMs int64
}

// sortLinkNotes sorts a report's notes on its link (LinkNotes): every note is listed but a chunk a
// long task excused, which is listed only as the playback's first, and counted in tally either way.
func sortLinkNotes(tally *longTaskTally, notes []string) LinkNotes {
	var sorted LinkNotes
	for _, note := range notes {
		taskMs, isExcused := longTaskOf(note)
		if !isExcused {
			sorted.Listed = append(sorted.Listed, note)
			continue
		}
		if tally.excused == 0 {
			sorted.Listed = append(sorted.Listed, note)
		} else {
			sorted.Held = append(sorted.Held, note)
		}
		tally.excused++
		tally.longestTaskMs = max(tally.longestTaskMs, taskMs)
	}
	return sorted
}

// longTaskOf is whether note says a chunk a long task excused, and the task's length in ms, 0 where
// the note, cut short, no longer says it.
func longTaskOf(note string) (taskMs int64, isExcused bool) {
	if !strings.HasPrefix(note, excusedChunkWords) {
		return 0, false
	}
	_, task, isFound := strings.Cut(note, longTaskWords)
	if !isFound {
		return 0, false
	}
	taskMs, err := strconv.ParseInt(strings.TrimSuffix(task, " ms"), 10, 64)
	if err != nil {
		return 0, true
	}
	return taskMs, true
}

// sortLinkNotes sorts a report's notes on its link by what the token's playback has noted before
// (LinkNotes); every note is listed where the token is gone.
func (all *tokens) sortLinkNotes(token string, notes []string) LinkNotes {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	known, found := all.playbackByToken[token]
	if !found {
		return LinkNotes{Listed: notes}
	}
	return sortLinkNotes(&known.longTasks, notes)
}
