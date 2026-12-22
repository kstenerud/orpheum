// SPDX-License-Identifier: AGPL-3.0-or-later

package compat

import (
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Version is the newest version of the answer this package writes and reads: what a question
// naming none, or one it does not know, is answered in (D785 §1, amending D586 §7). Every version
// from 1 to it has its shape, its writer from the Answer, its reader back into one, and its golden,
// testdata/golden/compat-v<n>.json, which only the owner changes; raising Version without all four
// fails TestVersions_EachVersionIsWrittenReadAndPinnedByItsGolden. A version is never dropped by a
// raise (D785 §3).
const Version = 2

// version is one version of the answer: how the Answer is written in it, and how a body in it is
// read back into one.
type version struct {
	write func(Answer) any
	read  func(body []byte) (Answer, error)
}

// versions is every version this package writes and reads, by its number, a function as a table no
// caller may change.
func versions() map[int]version {
	return map[int]version{
		1: {write: func(answer Answer) any { return AnswerV1Of(answer) }, read: readV1},
		2: {write: func(answer Answer) any { return greasedV2{AnswerV2: AnswerV2Of(answer)} }, read: readV2},
	}
}

// Written is answer as the version asked writes it, for an encoder; Version's where this package
// writes no such version.
func Written(answer Answer, asked int) any {
	written, isWritten := versions()[asked]
	if !isWritten {
		written = versions()[Version]
	}
	return written.write(answer)
}

// ErrUnreadable is a body that is no answer of a version this package reads.
var ErrUnreadable = errors.New("not a compatibility answer of a version this release reads")

// ReadAnswer reads an answer in any version this package writes, by the version it names
// (answerVersion, else version 1's compat), and says which: a reader reads every version an
// answerer may give it, never one version alone (D785 §1). Keys it does not know are passed over.
func ReadAnswer(body []byte) (Answer, int, error) {
	var named struct {
		AnswerVersion *int `json:"answerVersion"`
		Compat        *int `json:"compat"`
	}
	if err := strictjson.Unmarshal(body, &named); err != nil {
		return Answer{}, 0, fmt.Errorf("%w: %w", ErrUnreadable, err)
	}
	asked := 0
	switch {
	case named.AnswerVersion != nil:
		asked = *named.AnswerVersion
	case named.Compat != nil:
		asked = *named.Compat
	}
	format, isRead := versions()[asked]
	if !isRead {
		return Answer{}, asked, fmt.Errorf("%w: it names version %d", ErrUnreadable, asked)
	}
	answer, err := format.read(body)
	if err != nil {
		return Answer{}, asked, fmt.Errorf("%w: %w", ErrUnreadable, err)
	}
	if answer.Speaks == nil {
		answer.Speaks = Speaks{}
	}
	return answer, asked, nil
}

// AnswerV1 is version 1 of the answer, frozen (D586 §3, §7): testdata/golden/compat-v1.json, which
// only the owner changes.
type AnswerV1 struct {
	Compat int  `json:"compat"`
	Role   Role `json:"role"`
	// Name, the answerer's name (D675 §6), is said where the answerer has one, and is no key of the
	// frozen answer otherwise: an asker of any release passes over a key it does not read.
	Name    string  `json:"name,omitempty"`
	Release string  `json:"release"`
	Speaks  Speaks  `json:"speaks"`
	Verdict Verdict `json:"verdict"`
	Words   string  `json:"words"`
	Recover string  `json:"recover"`
}

// AnswerV1Of is answer written in version 1.
func AnswerV1Of(answer Answer) AnswerV1 {
	return AnswerV1{
		Compat: 1, Role: answer.Role, Name: answer.Name, Release: answer.Release, Speaks: answer.Speaks,
		Verdict: answer.Verdict, Words: answer.VerdictMessage, Recover: answer.RecoveryURL,
	}
}

// readV1 reads a body in version 1.
func readV1(body []byte) (Answer, error) {
	var answer AnswerV1
	if err := strictjson.Unmarshal(body, &answer); err != nil {
		return Answer{}, err
	}
	return Answer{
		Role: answer.Role, Name: answer.Name, Release: answer.Release, Speaks: answer.Speaks,
		Verdict: answer.Verdict, VerdictMessage: answer.Words, RecoveryURL: answer.Recover,
	}, nil
}

// AnswerV2 is version 2 of the answer (D785 §2): version 1's, with its version named answerVersion
// and its words and link verdictMessage and recoveryUrl. Its golden, testdata/golden/compat-v2.json,
// pins it, and only the owner changes it.
type AnswerV2 struct {
	AnswerVersion int  `json:"answerVersion"`
	Role          Role `json:"role"`
	// Name, the answerer's name (D675 §6), is said where the answerer has one.
	Name    string  `json:"name,omitempty"`
	Release string  `json:"release"`
	Speaks  Speaks  `json:"speaks"`
	Verdict Verdict `json:"verdict"`
	// VerdictMessage is what to tell the person of the verdict, in the answerer's words: what an asker
	// shows where it has no words of its own for the verdict and its role.
	VerdictMessage string `json:"verdictMessage"`
	// RecoveryURL is the link the person recovers by; empty for none.
	RecoveryURL string `json:"recoveryUrl"`
}

// AnswerV2Of is answer written in version 2.
func AnswerV2Of(answer Answer) AnswerV2 {
	return AnswerV2{
		AnswerVersion: 2, Role: answer.Role, Name: answer.Name, Release: answer.Release, Speaks: answer.Speaks,
		Verdict: answer.Verdict, VerdictMessage: answer.VerdictMessage, RecoveryURL: answer.RecoveryURL,
	}
}

// readV2 reads a body in version 2.
func readV2(body []byte) (Answer, error) {
	var answer AnswerV2
	if err := strictjson.Unmarshal(body, &answer); err != nil {
		return Answer{}, err
	}
	return Answer{
		Role: answer.Role, Name: answer.Name, Release: answer.Release, Speaks: answer.Speaks,
		Verdict: answer.Verdict, VerdictMessage: answer.VerdictMessage, RecoveryURL: answer.RecoveryURL,
	}, nil
}

// GreaseKey is a key no version of the answer ever has, in any case: GET Path's answer from version
// 2 on carries it, so that a reader that refuses a key it does not know is found by its first
// answer, not by the first version to add one (D785 §4). Its value means nothing.
const GreaseKey = "grease"

// greasedV2 is version 2 as GET Path writes it: with GreaseKey.
type greasedV2 struct {
	AnswerV2

	Grease int `json:"grease"`
}
