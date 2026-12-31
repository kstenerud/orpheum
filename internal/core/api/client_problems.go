// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/discovery/strangerreport"
	"github.com/kstenerud/orpheum/internal/core/failedfiles"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// ClientLogArchiveInput is a page's log entries, uploaded together (D901 §1): its failures and its
// notes for the log (D590 §2), which it otherwise writes only to the browser's console, where on a
// phone no one reads them, and a phone's playback that started over by itself left nothing to say
// why (staging, 2026-10-14). The page keeps them in its browser's storage until the core takes them
// and uploads them every 30 s (D901 §3). Signed in, a cast receiver's guest session, whose
// television's failures lived on its own screen alone (D590 §4), or a Watch Together member by their
// membership (D590 §3); bounded, and only logged, as a player's report is.
type ClientLogArchiveInput struct {
	AuthorizationHeader
	Body ClientLogArchiveBody
	ClientFacts
}

// ClientLogArchiveBody is the entries a page uploads, oldest first, at most 50 (D901 §1), and how
// many its device dropped before them, its oldest, its store being full (D901 §3).
type ClientLogArchiveBody struct {
	Entries       []ClientLogEntryBody `doc:"The page's log entries, oldest first" json:"entries" maxItems:"50" minItems:"1"`                                                                                   //nolint:lll // one struct tag
	DroppedBefore int64                `doc:"How many entries the device dropped before these, its oldest, its store being full" json:"droppedBefore,omitempty" maximum:"1000000" minimum:"0" required:"false"` //nolint:lll // one struct tag
}

// ClientLogEntryBody is one failure a page met, or one note of what it did. A player's fatal failure
// carries its code, what failed and the file beside the viewer's words, which were all the log had
// (D590 §2).
type ClientLogEntryBody struct {
	Message string `doc:"What failed, in the page's own words, one line" json:"message" maxLength:"500" minLength:"1" pattern:"^[^\\p{Cc}\\p{Zl}\\p{Zp}]*$"` //nolint:lll // one struct tag
	Page    string `doc:"The page's path when it failed, one line" json:"page" maxLength:"200" pattern:"^[^\\p{Cc}\\p{Zl}\\p{Zp}]*$"`                        //nolint:lll // one struct tag
	// MetAtMs is when the page met the failure, or noted what it did, on the device's clock: the
	// entry reaches the log up to 30 s later, and later still where it waited for a session
	// (D901 §1).
	MetAtMs int64 `doc:"When the page met it, on the device's clock, in Unix milliseconds" json:"metAtMs" minimum:"0"`
	// Level is "debug" or "info" for a note of what the page did rather than a failure, logged at
	// that level (a Fire TV's sign-in that submitted on a checkbox's OK, the owner, 2026-10-30): info
	// for a note kept as long as a failure, a cast receiver's of what its remote did (D851 §4).
	Level string `doc:"debug or info for a note of what the page did, logged at that level; absent for a failure" enum:"debug,info" json:"level,omitempty" required:"false"` //nolint:lll // one struct tag
	// Code is a player's failure's code (the player's PlaybackFailure): a word, not an enum, so a
	// newer client's code is logged rather than its failure refused.
	Code       string `doc:"A player's failure's code, as the player names it: network, decode, cannotMake..." json:"code,omitempty" maxLength:"40" pattern:"^[A-Za-z0-9_]+$" required:"false"` //nolint:lll // one struct tag
	WhatFailed string `doc:"What failed where the player says, for the log alone, one line" json:"whatFailed,omitempty" maxLength:"500" pattern:"^[^\\p{Cc}\\p{Zl}\\p{Zp}]*$" required:"false"` //nolint:lll // one struct tag
	FileID     int64  `doc:"The file that was playing" json:"fileId,omitempty" minimum:"1" required:"false"`
	// Trace is the failure's stack trace as entries the page parsed from its error's stack, its own
	// scripts' alone; an entry not of a trace entry's form is dropped (D590 §3).
	Trace []TraceEntryBody `doc:"The failure's stack trace, the client's own scripts' entries, the innermost first" json:"trace,omitempty" maxItems:"20" required:"false"` //nolint:lll // one struct tag
	// ProblemCode, RequestID and PlaybackID join the page's line to the core's own: the refusal's
	// code, the failed request's ID as its answer's X-Request-ID named it, which every line the
	// core logged for that request carries as requestId (D347), and the playback that failed (the
	// logging audit, 2026-12-01). Each is of a closed form, so none carries free text.
	ProblemCode string `doc:"The server's code where the failure's cause was a refusal, or the client's own for an answer not in the server's shape" json:"problemCode,omitempty" maxLength:"60" pattern:"^[A-Za-z0-9_]+$" required:"false"` //nolint:lll // one struct tag
	RequestID   string `doc:"The failed request's ID, as its answer's X-Request-ID named it: the core's log carries it as requestId" json:"requestId,omitempty" maxLength:"40" pattern:"^[A-Za-z0-9]+$" required:"false"`                    //nolint:lll // one struct tag
	PlaybackID  int64  `doc:"The playback that failed" json:"playbackId,omitempty" minimum:"1" required:"false"`
	// DroppedBefore is how many of the page's lines its bounds dropped since the last it sent, so
	// a page that went quiet at its bound says how much it left unsaid (the logging audit,
	// 2026-12-01).
	DroppedBefore int64 `doc:"How many of the page's lines its bounds dropped since the last it sent" json:"droppedBefore,omitempty" maximum:"1000000" minimum:"0" required:"false"` //nolint:lll // one struct tag
	// PageBuild and ClientScript are the client the failure came from: the build its page names
	// and the built script it runs, so a failure that is one client's can be told from another's
	// (the logging drill, 2026-12-01). Each is of a closed form, so neither carries free text.
	PageBuild    string `doc:"The build the page names, as its orpheum-build meta says it" json:"pageBuild,omitempty" maxLength:"60" pattern:"^[A-Za-z0-9._+-]+$" required:"false"` //nolint:lll // one struct tag
	ClientScript string `doc:"The built client's script the page runs: index-<hash>.js" json:"clientScript,omitempty" maxLength:"64" pattern:"^[A-Za-z0-9._-]+$" required:"false"`  //nolint:lll // one struct tag
}

// logKeyTrace is the log's key for a failure's stack trace, its entries on one line.
const logKeyTrace = "trace"

// The Levels of a page's note of what it did, not of a failure: logged at the debug level, or at the
// info level, which the log keeps as long as a failure (D851 §4).
const (
	clientNoteLevel     = "debug"
	clientInfoNoteLevel = "info"
)

// logKeyClientMessage is the log's key for a page's own words of what failed or what it did.
const logKeyClientMessage = "message"

// The kinds of session a page's line came from, in the log: a person's, a cast receiver's for its
// cast alone (D465 §2), or a Watch Together member's by their membership (D590 §3).
const (
	clientSessionPerson        = "person"
	clientSessionGuestReceiver = "guestReceiver"
	clientSessionTogetherGuest = "togetherGuest"
)

func (server *Server) registerClientLogArchives() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "uploadClientLogArchive", Method: http.MethodPost, Path: "/client-log-archives",
		Summary:       "The failures the page met and its notes of what it did, for the server's log",
		Tags:          []string{tagPlayback},
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilityMember, schemeSession, schemeMembership),
	}, server.uploadClientLogArchive)
}

// pageReporter is whose page reported a failure: a session's principal, or a Watch Together member
// by their membership, whose session and member ids name them in place of a user and a device.
type pageReporter struct {
	dependencies      *Dependencies
	userID, deviceID  int64
	session           string
	togetherSessionID int64
	togetherMemberID  int64
}

// pageReporterOf is who reports a page's failure: a person or a guest receiver by their session, or
// a Watch Together member by their membership, as a playback's reporter is (D590 §3: a guest
// reports by the grant it holds); a request holding neither is refused.
func (server *Server) pageReporterOf(ctx context.Context, authorization string) (pageReporter, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, authorization)
	if err == nil {
		session := clientSessionPerson
		if principal.IsGuestReceiver() {
			session = clientSessionGuestReceiver
		}
		return pageReporter{
			dependencies: dependencies, userID: principal.UserID, deviceID: principal.DeviceID, session: session,
		}, nil
	}
	ready, readyErr := server.readyDependencies()
	if readyErr != nil {
		return pageReporter{}, err
	}
	sessionID, memberID, isMember := ready.Together.MemberOf(bearerToken(authorization))
	if !isMember {
		return pageReporter{}, err
	}
	return pageReporter{
		dependencies: ready, session: clientSessionTogetherGuest, togetherSessionID: sessionID,
		togetherMemberID: memberID,
	}, nil
}

// logAttributes are who reported, for the log: the user and device of a session, or the Watch
// Together session and member of a membership; never a name.
func (reporter pageReporter) logAttributes() []any {
	if reporter.session == clientSessionTogetherGuest {
		return []any{
			"session", reporter.session, logKeySessionID, reporter.togetherSessionID, logKeyMemberID,
			reporter.togetherMemberID,
		}
	}
	return []any{logKeyUserID, reporter.userID, logKeyDeviceID, reporter.deviceID, "session", reporter.session}
}

func (server *Server) uploadClientLogArchive(ctx context.Context, input *ClientLogArchiveInput) (*struct{}, error) {
	// A guest receiver's session is taken, so a television's failures reach the log (D590 §4), and a
	// Watch Together member's membership, so a guest's do too (D590 §3); a request holding neither is
	// refused still.
	reporter, err := server.pageReporterOf(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if input.Body.DroppedBefore != 0 {
		server.logger.InfoContext(ctx, "a page's device dropped log entries before they were uploaded",
			append(reporter.logAttributes(), logKeyUserAgent, input.userAgent, "droppedBefore",
				input.Body.DroppedBefore, slogx.EventKey, "pageEntriesDropped")...)
	}
	for _, entry := range input.Body.Entries {
		if err := server.logClientEntry(ctx, reporter, input.userAgent, entry); err != nil {
			return nil, err
		}
	}
	return &struct{}{}, nil
}

// logClientEntry writes body, one of a page's log entries, to the core's log as the line D590's
// POST /client-problems wrote, so a log searched for a client's failures reads the same (D901 §1),
// with when the device met it; and hands a player's failure to the list of files that failed.
func (server *Server) logClientEntry(
	ctx context.Context, reporter pageReporter, userAgent string, body ClientLogEntryBody,
) error {
	attributes := append(reporter.logAttributes(),
		"page", body.Page, logKeyClientMessage, body.Message, logKeyUserAgent, userAgent, "metAtMs", body.MetAtMs)
	if body.Code != "" {
		attributes = append(attributes, "code", body.Code)
	}
	if body.WhatFailed != "" {
		attributes = append(attributes, "whatFailed", body.WhatFailed)
	}
	if body.FileID != 0 {
		attributes = append(attributes, "fileId", body.FileID)
	}
	if trace := traceEntries(body.Trace); len(trace) > 0 {
		attributes = append(attributes, logKeyTrace, strangerreport.TraceText(trace))
	}
	attributes = append(attributes, joiningAttributes(body.ProblemCode, body.RequestID, body.PlaybackID)...)
	if body.DroppedBefore != 0 {
		attributes = append(attributes, "droppedBefore", body.DroppedBefore)
	}
	if body.PageBuild != "" {
		attributes = append(attributes, "pageBuild", body.PageBuild)
	}
	if body.ClientScript != "" {
		attributes = append(attributes, "clientScript", body.ClientScript)
	}
	switch body.Level {
	case clientNoteLevel:
		server.logger.DebugContext(ctx, "a page noted", append(attributes, slogx.EventKey, "pageNoted")...)
	case clientInfoNoteLevel:
		server.logger.InfoContext(ctx, "a page noted", append(attributes, slogx.EventKey, "pageNoted")...)
	default:
		server.logger.InfoContext(ctx, "a page reported a failure", append(attributes, slogx.EventKey, "pageFailed")...)
		// A member's failure to decode is not kept: it waits for a second device, and a member holds
		// none of their own (the owner's answer to the logging proposal's E2).
		isKept := reporter.session != clientSessionTogetherGuest || body.Code == failedfiles.CodeCannotMake
		if isKept {
			if err := keepPlayerFailure(ctx, reporter.dependencies, reporter.deviceID, body.Code, body.FileID,
				cmp.Or(body.WhatFailed, body.Message)); err != nil {
				return server.logInternalError(ctx, "keep a player's failure", err)
			}
		}
	}
	return nil
}

// logKeyFailedRequestID is the log's key for the ID of the request a page's failure answered: not
// requestId, which the ID of the line's own request takes.
const logKeyFailedRequestID = "failedRequestId"

// joiningAttributes are the log's attributes of what joins a page's line to the core's own lines: the
// refusal's code, the failed request's ID and the playback, each only where the page gave it.
func joiningAttributes(problemCode, requestID string, playbackID int64) []any {
	var attributes []any
	if problemCode != "" {
		attributes = append(attributes, "problemCode", problemCode)
	}
	if requestID != "" {
		attributes = append(attributes, logKeyFailedRequestID, requestID)
	}
	if playbackID != 0 {
		attributes = append(attributes, "playbackId", playbackID)
	}
	return attributes
}

// keepPlayerFailure has the list of files that failed keep a player's failure of fileID with code,
// reported from deviceID in words, where it is the file's fault (D590 §1): the list says which.
func keepPlayerFailure(
	ctx context.Context, dependencies *Dependencies, deviceID int64, code string, fileID int64, words string,
) error {
	if dependencies.FailedFiles == nil || code == "" || fileID == 0 {
		return nil
	}
	_, err := dependencies.FailedFiles.PlayerFailed(ctx, failedfiles.PlayerFailure{
		FileID: fileID, DeviceID: deviceID, Code: code, Words: words,
	})
	if err != nil {
		return fmt.Errorf("list a player's failure of file %d: %w", fileID, err)
	}
	return nil
}

// ClientPathInput is how a page served by a discovery chose its path to the core, and what WebRTC's
// pair is as its browser sees it: settling why a page at home went out through the provider and back
// took a database read, two services' logs and the sandbox's interfaces, where this line would have
// said it (local-path-2026-10-27.md §4 items 1, 2). Signed in only, bounded, sent once per reach, and
// only logged, as a page's failure is.
type ClientPathInput struct {
	AuthorizationHeader
	Body ClientPathBody
	ClientFacts
}

// ClientPathBody is a page's choice of its path to the core, and its reasons.
type ClientPathBody struct {
	Browser       string              `doc:"The browser's family, as the page judged it: firefox, chrome, safari or other" json:"browser" maxLength:"40"`                                                                     //nolint:lll // one struct tag
	IsLANNameUsed bool                `doc:"Whether the page tries the core's LAN name in this browser at all" json:"isLanNameUsed"`                                                                                          //nolint:lll // one struct tag
	LocalNetwork  string              `doc:"The browser's local-network permission as the page read it" enum:"granted,denied,prompt,unknown" json:"localNetwork"`                                                             //nolint:lll // one struct tag
	DirectOffered int64               `doc:"How many of the core's names the discovery offered" json:"directOffered" maximum:"100" minimum:"0"`                                                                               //nolint:lll // one struct tag
	LANOffered    int64               `doc:"How many of those are LAN names" json:"lanOffered" maximum:"100" minimum:"0"`                                                                                                     //nolint:lll // one struct tag
	Reached       string              `doc:"What the page reached the core by: \"webrtc\", or \"direct\" and the name's origin" json:"reached" maxLength:"300" minLength:"1"`                                                 //nolint:lll // one struct tag
	Names         []RacedNameBody     `doc:"Each of the core's names the page raced or left out, with what came of it" json:"names" maxItems:"16"`                                                                            //nolint:lll // one struct tag
	WebRTCPairs   []CandidatePairBody `doc:"Over WebRTC, its first connection's candidate pairs, the selected one and those to the core's host candidates first" json:"webrtcPairs,omitempty" maxItems:"16" required:"false"` //nolint:lll // one struct tag
	// PageOpened says whether a page replaced just after a player was a reload or a Back that loaded
	// it again, which the log could not tell (the owner, staging, 2026-11-14; D484 §4).
	PageOpened string `doc:"How the page was opened, its navigation's type (the browser's back_forward as backForward), on its first report alone" enum:"navigate,reload,backForward,prerender" json:"pageOpened,omitempty" required:"false"` //nolint:lll // one struct tag
}

// RacedNameBody is one of the core's names and what came of it in the page's first race.
type RacedNameBody struct {
	Name    string `json:"name"    maxLength:"300"`
	Outcome string `doc:"answered; failed, and how; not waited for; or left out, and why" json:"outcome" maxLength:"300"` //nolint:lll // one struct tag
}

// CandidatePairBody is one of a WebRTC connection's candidate pairs as the page's browser sees it
// (RTCPeerConnection.getStats): its state, and each end by candidate type, protocol and address, the
// browser's as it gives it (an mDNS name for a host candidate it hides). The pairs to the core's host
// candidates, its LAN address's among them, say whether a device in the house reached the core's LAN
// UDP port.
type CandidatePairBody struct {
	State      string `doc:"succeeded, failed, in-progress, waiting or frozen" json:"state" maxLength:"20"`
	Browser    string `doc:"The browser's end: type, protocol, address" json:"browser" maxLength:"200"`
	Core       string `doc:"The core's end: type, protocol, address" json:"core" maxLength:"200"`
	IsSelected bool   `doc:"Whether it is the pair the connection selected" json:"isSelected,omitempty" required:"false"` //nolint:lll // one struct tag
}

func (server *Server) registerClientPaths() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "reportClientPath", Method: http.MethodPost, Path: "/client-paths",
		Summary:       "How a page chose its path to the core, and why, for the server's log",
		Tags:          []string{tagPlayback},
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilitySignedIn),
	}, server.reportClientPath)
}

func (server *Server) reportClientPath(ctx context.Context, input *ClientPathInput) (*struct{}, error) {
	_, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	body := input.Body
	names := make([]string, 0, len(body.Names))
	for _, name := range body.Names {
		names = append(names, name.Name+" "+name.Outcome)
	}
	attributes := []any{
		logKeyUserID, principal.UserID, logKeyDeviceID, principal.DeviceID, logKeyUserAgent, input.userAgent,
		logKeyOver, input.over, "browser", body.Browser, "isLanNameUsed", body.IsLANNameUsed,
		"localNetwork", body.LocalNetwork, "directOffered", body.DirectOffered, "lanOffered", body.LANOffered,
		"names", strings.Join(names, "; "), "reached", body.Reached,
	}
	if len(body.WebRTCPairs) > 0 {
		selected, others := "not one", make([]string, 0, len(body.WebRTCPairs))
		for _, pair := range body.WebRTCPairs {
			text := pair.State + " " + pair.Browser + " -> " + pair.Core
			if pair.IsSelected {
				selected = text
			} else {
				others = append(others, text)
			}
		}
		attributes = append(attributes, "selectedPair", selected, "otherPairs", strings.Join(others, "; "))
	}
	if body.PageOpened != "" {
		attributes = append(attributes, "pageOpened", body.PageOpened)
	}
	server.logger.InfoContext(ctx, "a page chose its path to the core",
		append(attributes, slogx.EventKey, "pagePathChosen")...)
	return &struct{}{}, nil
}
