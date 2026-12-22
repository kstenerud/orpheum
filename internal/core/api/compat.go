// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"maps"
	"net/http"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// ServeCompat answers the one question that never changes, "are we compatible?", at compat.Path
// for a core of release, from the moment the server exists and with no sign-in (D586 §3, §6): what
// the core speaks of its protocol (ProtocolVersion, the boundary "protocol", D675 §4), of its
// discovery's protocol, and under the names askers of older releases know (D675, amending D586 §6):
// "together", Watch Together's, now the protocol's range, and "api", the major its prefix names; its
// name and its release (D675 §6); and words for each verdict. The client argument is what the web
// client built into the binary speaks beyond those,
// as its build names it: the discovery's loader interface ("loader"), which a loader asks of before it runs the
// client; nil for a binary built without the client, whose core names no loader interface.
func (server *Server) ServeCompat(release string, client compat.Speaks) {
	statement := compat.Statement{
		Role: compat.RoleCore, Name: coreName, Release: release,
		Speaks: compat.Speaks{
			compat.BoundaryProtocol:      compat.RangeOf(OldestProtocolVersion, ProtocolVersion),
			compat.BoundaryAPI:           compat.RangeOf(PrefixMajor, PrefixMajor),
			compat.BoundaryDiscoveryCore: compat.RangeOf(discoveryproto.ProtocolMajor, discoveryproto.ProtocolMajor),
			compat.BoundaryTogether:      compat.RangeOf(OldestProtocolVersion, ProtocolVersion),
		},
	}
	maps.Copy(statement.Speaks, client)
	server.compatStatement, server.compatWords = &statement, coreWords(release)
	answer := compat.Handler(statement, server.compatWords)
	server.mux.Handle("GET "+compat.Path, http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		question := compat.QuestionOf(request.URL.Query())
		server.logAsker(request, question)
		server.countAsker(request.Context(), question)
		answer.ServeHTTP(writer, request)
	}))
}

// logAsker notes at the debug level who asked request's question, its role and what it claims of
// itself, its name and its release, each capped as a hello's claims are (claimOf, D675 §6): a page
// asks on every load, and a claim is the asker's word, never trusted.
// TestCompat_TheCoreLogsTheAskersClaimsCapped.
func (server *Server) logAsker(request *http.Request, question compat.Question) {
	asker := []any{
		slogx.EventKey, "compatAsked", "role", string(question.Role),
		nameKey, claimOf(question.Name), releaseKey, claimOf(question.Release),
	}
	server.logger.DebugContext(request.Context(), "compat: asked", append(asker, slogx.UserAgent(request))...)
}

// countAsker counts question's asker by the version it asked, its role and its release, and logs the
// count at the info level the first time and at each doubling (compat.Askers): the evidence the owner
// reads before a version of the answer is ever dropped (D785 §3).
// TestCompat_TheCoreCountsAskersByVersionRoleAndRelease.
func (server *Server) countAsker(ctx context.Context, question compat.Question) {
	asker, count, isNotable := server.compatAskers.Count(question)
	if !isNotable {
		return
	}
	server.logger.InfoContext(ctx, "compat: askers of this kind so far", slogx.EventKey, "compatAskersCounted",
		"answerVersion", asker.AnswerVersion, "role", string(asker.Role), releaseKey, asker.Release, "count", count)
}

// coreWords is what a core of release tells a person of each verdict. It names no link to recover
// by: an asker reloads the page it runs, or updates the app, itself, and the person who runs the
// core updates it on its Update page, which has no address of its own.
func coreWords(release string) compat.Words {
	return func(verdict compat.Verdict, asker compat.Role) (said, recovery string) {
		thing := "page"
		if asker == compat.RoleNative {
			thing = "app"
		}
		switch verdict {
		case compat.VerdictOK:
			return "This " + thing + " works with this server, which runs " + release + ".", ""
		case compat.VerdictAskerTooOld:
			switch asker {
			case compat.RoleNative:
				return "This app is older than this server can work with. Update the app.", ""
			case compat.RoleLoader:
				// A reload brings the same loader back: the discovery that serves it is to be updated.
				return "The site this server was opened through is older than the server can work with, " +
					"and needs updating first. Tell the person who runs your server.", ""
			case compat.RoleWebClient, compat.RoleCore, compat.RoleDiscovery, compat.RoleUnknown:
			}
			return "This page is older than this server can work with. Reload it to get the server's own.", ""
		case compat.VerdictAnswererTooOld:
			return "This server runs " + release + ", older than this " + thing +
				" works with. Ask the person who runs it to update it.", ""
		case compat.VerdictUnknown:
		}
		return "This server runs " + release + ", and could not tell whether it works with this " + thing +
			". Reload it, or ask the person who runs the server.", ""
	}
}
