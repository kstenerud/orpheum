// SPDX-License-Identifier: AGPL-3.0-or-later

package compat

import (
	"maps"
	"strings"
	"sync"
	"unicode"
)

// Asker is one kind of asker an answerer counts: the version of the answer it asked for, its role
// and its release as it claims it, capped (AskerOf).
type Asker struct {
	AnswerVersion int
	Role          Role
	Release       string
}

// The bounds of what Askers keeps, as a claim is the asker's word and never trusted: a release is
// cut to releaseCap runes of a release's own characters, and past askersCap kinds every new one is
// counted as one of unlisted releases. Justified constants: a release is "v0.8.44-12-gabcdef0" at its
// longest, and a few releases of each role ask at once.
const (
	releaseCap = 40
	askersCap  = 256
	// OtherRelease is the release of every kind of asker counted past askersCap.
	OtherRelease = "(other)"
)

// AskerOf is the kind of asker question is, its release capped to what a release is written in.
func AskerOf(question Question) Asker {
	release := strings.Map(func(letter rune) rune {
		if letter < unicode.MaxASCII && (unicode.IsLetter(letter) || unicode.IsDigit(letter) ||
			strings.ContainsRune(".-+_", letter)) {
			return letter
		}
		return -1
	}, question.Release)
	if len(release) > releaseCap {
		release = release[:releaseCap]
	}
	return Asker{AnswerVersion: question.AnswerVersion, Role: question.Role, Release: release}
}

// Askers counts the askers an answerer has answered, by version, role and release, the evidence on
// which the owner may one day drop a version (D785 §3). Safe for concurrent use; its zero value is
// ready.
type Askers struct {
	mutex  sync.Mutex
	counts map[Asker]int
}

// Count counts one more asker of question's kind, and says how many of its kind there have been and
// whether that is worth logging: the first, and every count that doubles it (1, 2, 4, 8, …), so a
// log holds every kind and its order of magnitude in a few lines however many pages ask.
func (askers *Askers) Count(question Question) (Asker, int, bool) {
	asker := AskerOf(question)
	askers.mutex.Lock()
	defer askers.mutex.Unlock()
	if askers.counts == nil {
		askers.counts = map[Asker]int{}
	}
	if _, isCounted := askers.counts[asker]; !isCounted && len(askers.counts) >= askersCap {
		asker.Release = OtherRelease
	}
	askers.counts[asker]++
	count := askers.counts[asker]
	return asker, count, count&(count-1) == 0
}

// Counts is every kind of asker counted and how many of it, a copy.
func (askers *Askers) Counts() map[Asker]int {
	askers.mutex.Lock()
	defer askers.mutex.Unlock()
	return maps.Clone(askers.counts)
}
