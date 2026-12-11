// SPDX-License-Identifier: AGPL-3.0-or-later

package compat

import (
	"encoding/json"
	"net/http"
)

// Statement is what an answerer is: its role, its release and what it speaks.
type Statement struct {
	Role Role
	// Name is the answerer's codebase's name (D675 §6), "orpheum-core"; empty for none said.
	Name    string
	Release string
	Speaks  Speaks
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

// Words is what an answerer has a person told of a verdict when they ask as asker, and the link
// they recover by, empty for none.
type Words func(verdict Verdict, asker Role) (said, recovery string)

// AnswerOf is the answer to question from the answerer statement says, in what said gives, in
// version 1, the only version there is.
func AnswerOf(question Question, statement Statement, said Words) AnswerV1 {
	verdict := VerdictOf(question.Speaks, statement.Speaks)
	words, recovery := said(verdict, question.Role)
	speaks := statement.Speaks
	if speaks == nil {
		speaks = Speaks{}
	}
	return AnswerV1{
		Compat: Version, Role: statement.Role, Name: statement.Name, Release: statement.Release, Speaks: speaks,
		Verdict: verdict, Words: words, Recover: recovery,
	}
}

// Handler answers the question at Path for the answerer statement says, in what said gives: 200
// with JSON to any GET, never kept by a cache and readable from any origin. Any other method is
// not found, as the well-known files a discovery serves answer one (trust.Served).
func Handler(statement Statement, said Words) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodGet {
			http.NotFound(writer, request)
			return
		}
		body, err := json.Marshal(AnswerOf(QuestionOf(request.URL.Query()), statement, said))
		if err != nil {
			http.Error(writer, http.StatusText(http.StatusInternalServerError), http.StatusInternalServerError)
			return
		}
		writer.Header().Set("Content-Type", "application/json")
		writer.Header().Set("Cache-Control", "no-store")
		writer.Header().Set("Access-Control-Allow-Origin", "*")
		//nolint:errcheck // a client gone is nothing to do
		_, _ = writer.Write(body)
	})
}
