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

// Answer is the one answer an answerer works out, in the newest version's terms, before it is
// written in the version the question asked (versions.go): what the answerer is, its verdict, and
// what to show a person (D785 §1).
type Answer struct {
	Role Role
	// Name is the answerer's codebase's name (D675 §6); empty for none said.
	Name    string
	Release string
	// Speaks is never nil: an answerer speaking nothing says an empty map.
	Speaks  Speaks
	Verdict Verdict
	// VerdictMessage is what to tell the person of the verdict, in the answerer's words.
	VerdictMessage string
	// RecoveryURL is the link the person recovers by; empty for none.
	RecoveryURL string
}

// Words is what an answerer has a person told of a verdict when they ask as asker, and the link
// they recover by, empty for none.
type Words func(verdict Verdict, asker Role) (said, recovery string)

// AnswerOf is the answer to question from the answerer statement says, in what said gives.
func AnswerOf(question Question, statement Statement, said Words) Answer {
	verdict := VerdictOf(question.Speaks, statement.Speaks)
	words, recovery := said(verdict, question.Role)
	speaks := statement.Speaks
	if speaks == nil {
		speaks = Speaks{}
	}
	return Answer{
		Role: statement.Role, Name: statement.Name, Release: statement.Release, Speaks: speaks,
		Verdict: verdict, VerdictMessage: words, RecoveryURL: recovery,
	}
}

// Handler answers the question at Path for the answerer statement says, in what said gives, in the
// version the question asks (Written): 200 with JSON to any GET, never kept by a cache and readable
// from any origin. Any other method is not found, as the well-known files a discovery serves answer
// one (trust.Served).
func Handler(statement Statement, said Words) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodGet {
			http.NotFound(writer, request)
			return
		}
		question := QuestionOf(request.URL.Query())
		body, err := json.Marshal(Written(AnswerOf(question, statement, said), question.AnswerVersion))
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
