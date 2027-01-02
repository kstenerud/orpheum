// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
)

// MakeProblemReportInput is a person's problem report, made from the page they met it on (D524 §2):
// their words, the device's facts and the player's state if they played. The core adds its own
// recent log and each node's.
type MakeProblemReportInput struct {
	AuthorizationHeader
	Body MakeProblemReportBody
	ClientFacts
}

// MakeProblemReportBody is what the device sends of a report.
type MakeProblemReportBody struct {
	Words    string                     `doc:"What went wrong, in the person's own words" json:"words" maxLength:"2000" minLength:"1"`                  //nolint:lll // one struct tag
	Page     string                     `doc:"The page's path when the report was made" json:"page" maxLength:"200"`                                    //nolint:lll // one struct tag
	Device   []ProblemReportFactBody    `doc:"What the device says of itself, in its order: its browser, screen, network" json:"device" maxItems:"30"`  //nolint:lll // one struct tag
	Playback *ProblemReportPlaybackBody `doc:"The player's state, when the report was made from the player" json:"playback,omitempty" required:"false"` //nolint:lll // one struct tag
	// SoundOffset is the person's word that a file needs a sound offset, and the one they suggest
	// (D537 §5, kept by D754 §3), which the admin may make every person's.
	SoundOffset *ProblemReportSoundOffsetBody `doc:"The file the person says needs a sound offset, and the one they suggest" json:"soundOffset,omitempty" required:"false"` //nolint:lll // one struct tag
	// ClientFailures are the failures the page met in its load before the report, which it keeps
	// whether or not it could send each to the core's log, signed out among them (D590 §2).
	ClientFailures []ProblemReportClientFailureBody `doc:"The failures the page met in its load, oldest first, sent to the log or not" json:"clientFailures,omitempty" maxItems:"20" required:"false"` //nolint:lll // one struct tag
	// DeviceNowMs is the device's clock as it sends the report, so the report says how far it is
	// from the core's (proposals-2026-12-02 E3a).
	DeviceNowMs int64 `doc:"The device's clock as it sends the report, in Unix milliseconds; absent for none" json:"deviceNowMs,omitempty" minimum:"1" required:"false"` //nolint:lll // one struct tag
}

// ProblemReportClientFailureBody is one failure the page met: its words, a player's failure's code
// and what failed, and when. A text holds no control character, line end or terminal escape (D590
// §3), and is refused for one, as the page makes each one line before it sends it.
type ProblemReportClientFailureBody struct {
	Message    string `doc:"What failed, in the page's own words, one line" json:"message" maxLength:"500" minLength:"1" pattern:"^[^\\p{Cc}\\p{Zl}\\p{Zp}]*$"`                                 //nolint:lll // one struct tag
	Code       string `doc:"A player's failure's code, as the player names it: network, decode, cannotMake..." json:"code,omitempty" maxLength:"40" pattern:"^[A-Za-z0-9_]+$" required:"false"` //nolint:lll // one struct tag
	WhatFailed string `doc:"What failed where the player says, one line" json:"whatFailed,omitempty" maxLength:"500" pattern:"^[^\\p{Cc}\\p{Zl}\\p{Zp}]*$" required:"false"`                    //nolint:lll // one struct tag
	FailedAtMs int64  `doc:"When the page met it, in Unix milliseconds" json:"failedAtMs" minimum:"0"`
}

// ProblemReportSoundOffsetBody is a report's suggestion of a file's sound offset (D537), in
// milliseconds, later when positive and earlier when negative, as a device's is.
type ProblemReportSoundOffsetBody struct {
	FileID        int64 `json:"fileId" minimum:"1"`
	SoundOffsetMs int64 `json:"soundOffsetMs" maximum:"2000" minimum:"-2000"`
}

// ProblemReportFactBody is one of the device's facts: "Screen", "1920×1080".
type ProblemReportFactBody struct {
	Name  string `json:"name" maxLength:"60" minLength:"1"`
	Value string `json:"value" maxLength:"300"`
}

// ProblemReportPlaybackBody is the player's state as the device knew it.
type ProblemReportPlaybackBody struct {
	PlaybackID int64  `json:"playbackId" minimum:"0" required:"false"`
	ItemID     int64  `json:"itemId" minimum:"0" required:"false"`
	FileID     int64  `json:"fileId" minimum:"0" required:"false"`
	PositionMs int64  `doc:"Where the player was, in milliseconds" json:"positionMs" minimum:"0"`
	Quality    string `doc:"The quality it played at, as the player names it" json:"quality" maxLength:"60" required:"false"` //nolint:lll // one struct tag
	State      string `doc:"What it was doing: playing, stalled, paused" json:"state" maxLength:"60" required:"false"`
	// Route is how the film's chunks came to the page (D761 §6): direct over HTTP, over WebRTC on
	// the household's network or across the internet, or through a relay, the household's, the paid
	// one, or one the page could not tell.
	Route string `doc:"How the film's chunks came to the page" enum:"http,lan,internet,householdRelay,paidRelay,relay" json:"route,omitempty" required:"false"` //nolint:lll // one struct tag
	// History is the player's recent history, oldest first (D761 §2), which the page keeps in memory.
	History []ProblemReportMomentBody `doc:"The player's last ten minutes, oldest first" json:"history,omitempty" maxItems:"600" required:"false"` //nolint:lll // one struct tag
}

// ProblemReportMomentBody is one moment of the player's recent history (problemreport.Moment): a
// chunk it loaded, a step of its quality, or its video waiting or playing again. Its why is one
// line, refused for a control character or line end, as a failure's text is (D590 §3).
type ProblemReportMomentBody struct {
	AgoMs      int64  `doc:"How long before the report it was" json:"agoMs" minimum:"0"`
	AheadMs    int64  `doc:"How much the player had loaded ahead of where it played, in milliseconds" json:"aheadMs" minimum:"0"` //nolint:lll // one struct tag
	Kind       string `doc:"What it was" enum:"chunk,switch,waiting,playing" json:"kind"`
	Track      string `doc:"A chunk's track" enum:"picture,sound" json:"track,omitempty" required:"false"`
	Rung       int64  `doc:"A picture chunk's quality, or the one a switch went to, the lowest 0" json:"rung" maximum:"99" minimum:"0" required:"false"` //nolint:lll // one struct tag
	Bytes      int64  `doc:"How much a chunk was" json:"bytes,omitempty" minimum:"0" required:"false"`
	FetchMs    int64  `doc:"How long a chunk's load took" json:"fetchMs,omitempty" minimum:"0" required:"false"`
	MadeWaitMs int64  `doc:"How long a chunk being made was waited for, from its first 425 to its load" json:"madeWaitMs,omitempty" minimum:"0" required:"false"` //nolint:lll // one struct tag
	LinkKbps   int64  `doc:"The player's estimate of the link as it switched, kbit/s" json:"linkKbps,omitempty" minimum:"0" required:"false"`                     //nolint:lll // one struct tag
	Why        string `doc:"A switch's reason, one line" json:"why,omitempty" maxLength:"300" pattern:"^[^\\p{Cc}\\p{Zl}\\p{Zp}]*$" required:"false"`             //nolint:lll // one struct tag
}

// MakeProblemReportOutput is POST /problem-reports's answer.
type MakeProblemReportOutput struct {
	Body struct {
		ID int64 `doc:"The report, which the household's admin downloads" json:"id"`
	}
}

// ProblemReportsOutput is GET /problem-reports's answer.
type ProblemReportsOutput struct {
	Body ProblemReportsOutputBody
}

// ProblemReportsOutputBody is ProblemReportsOutput's body, which Problem reports's first read
// carries too (the client-server audit's finding 10).
type ProblemReportsOutputBody struct {
	Reports    []ProblemReportSummaryBody `doc:"Newest first, for the 60 days each is kept" json:"reports"`
	NextCursor string                     `doc:"The next page's cursor; absent on the last page" json:"nextCursor,omitempty"` //nolint:lll // one struct tag
}

// ProblemReportsInput asks for a page of the problem reports kept, newest first (D891 §3).
type ProblemReportsInput struct {
	AuthorizationHeader
	PageInput
}

// ProblemReportSummaryBody is one kept report as the admin's list names it.
type ProblemReportSummaryBody struct {
	ID       int64  `json:"id"`
	UserName string `doc:"Who made it; absent once their account is deleted" json:"userName,omitempty"`
	MadeAtMs int64  `doc:"When it was made, in Unix milliseconds" json:"madeAtMs"`
	Version  string `doc:"The version that made it" json:"version"`
	Words    string `doc:"Their own words" json:"words"`
	// SoundOffset is the file's sound offset the report suggests, which the admin makes every
	// person's with PUT /files/{fileId}/sound-offset (D537); absent for none, or once the file is gone.
	SoundOffset *ProblemReportSoundOffsetBody `doc:"The file's sound offset the report suggests; absent for none" json:"soundOffset,omitempty"` //nolint:lll // one struct tag
	// IsSeen is whether an admin has seen it listed: one not seen is new, and the new ones are a
	// notice on Diagnostics until an admin looks (D837 §8).
	IsSeen bool `doc:"Whether an admin has seen it listed; one not seen is new" json:"isSeen"`
}

// SeeProblemReportsInput keeps that the admin has seen the reports listed, up to the newest they
// were shown.
type SeeProblemReportsInput struct {
	AuthorizationHeader
	Body struct {
		NewestID int64 `doc:"The newest report the admin was shown; one made after stays new" json:"newestId" minimum:"1"` //nolint:lll // one struct tag
	}
}

// ProblemReportInput names one kept report.
type ProblemReportInput struct {
	AuthorizationHeader
	ReportID int64 `minimum:"1" path:"id"`
}

// DownloadProblemReportInput is one report in the form the admin chose: there is no default, so
// each download is a choice to share it or to keep it at home (D524 §4).
type DownloadProblemReportInput struct {
	ProblemReportInput
	Form         string `doc:"shareable hides every name; full holds them, with the table of the tags" enum:"shareable,full" query:"form" required:"true"` //nolint:lll // one struct tag
	IncludeOther bool   `doc:"Put an other library's names in the full form too (D349 §10)" query:"includeOther"`                                          //nolint:lll // one struct tag
}

// DownloadProblemReportOutput is GET /problem-reports/{id}'s answer.
type DownloadProblemReportOutput struct {
	Body struct {
		Whole   string `doc:"The whole report, in Markdown, to attach as a file" json:"whole"`
		Summary string `doc:"Its newest lines that fit a GitHub issue's body, in Markdown" json:"summary"`
	}
}

// CopyDetailsInput is Diagnostics' Copy details, asked by an admin on a device.
type CopyDetailsInput struct {
	AuthorizationHeader
	ClientFacts
}

// CopyDetailsOutput is GET /diagnostics/details' answer.
type CopyDetailsOutput struct {
	Body struct {
		Text string `doc:"The shareable report of now, in Markdown, every name hidden; it is not kept" json:"text"`
	}
}

// copyDetailsPage is the page a Copy details report names: Diagnostics, where its button is.
const copyDetailsPage = "/diagnostics"

func (server *Server) registerProblemReports() {
	server.registerReportSending()
	tags := []string{tagRunningIt}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "makeProblemReport", Method: http.MethodPost, Path: "/problem-reports",
		Summary:       "Report a problem to the household's admin, with the server's and nodes' recent logs (D524)",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
		Extensions:    callableBy(capabilitySignedIn),
	}, server.makeProblemReport)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listProblemReports", Method: http.MethodGet, Path: "/problem-reports",
		Summary: "The problem reports kept, newest first (D524)", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.listProblemReports)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "downloadProblemReport", Method: http.MethodGet, Path: "/problem-reports/{id}",
		Summary: "One problem report, shareable or full, as Markdown (D524 §4)", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.downloadProblemReport)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "deleteProblemReport", Method: http.MethodDelete, Path: "/problem-reports/{id}",
		Summary: "Delete one problem report", Tags: tags,
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilityAdmin),
	}, server.deleteProblemReport)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "seeProblemReports", Method: http.MethodPut, Path: "/problem-reports/seen",
		Summary: "Keep that an admin has seen the problem reports up to one, for every admin (D837 §8)",
		Tags:    tags, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilityAdmin),
	}, server.seeProblemReports)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "copyDetails", Method: http.MethodGet, Path: "/diagnostics/details",
		Summary: "The version, the machine and recent errors, every name hidden, as a shareable report " +
			"made now and not kept (D837 §2)",
		Tags: tags, Extensions: callableBy(capabilityAdmin),
	}, server.copyDetails)
}

func (server *Server) copyDetails(ctx context.Context, input *CopyDetailsInput) (*CopyDetailsOutput, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if dependencies.ProblemReports == nil {
		return nil, server.logInternalError(ctx, "copy the details", errNoProblemReports)
	}
	request := problemreport.Request{
		UserID: principal.UserID, DeviceID: principal.DeviceID, Page: copyDetailsPage,
		DeviceName: server.problemReportDevice(ctx, dependencies, principal.UserID, principal.DeviceID),
	}
	if input.userAgent != "" {
		request.Device = []problemreport.Fact{{Name: problemReportUserAgentFact, Value: input.userAgent}}
	}
	text, err := dependencies.ProblemReports.Details(ctx, request, principal.Name)
	if err != nil {
		return nil, server.logInternalError(ctx, "copy the details", err)
	}
	output := &CopyDetailsOutput{}
	output.Body.Text = text
	return output, nil
}

func (server *Server) seeProblemReports(ctx context.Context, input *SeeProblemReportsInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if dependencies.ProblemReports == nil {
		return &struct{}{}, nil
	}
	if err = dependencies.ProblemReports.MarkSeen(ctx, input.Body.NewestID); err != nil {
		return nil, server.logInternalError(ctx, "keep the problem reports seen", err)
	}
	return &struct{}{}, nil
}

// errNoProblemReports is a server built without its problem reports: a test's.
var errNoProblemReports = errors.New("this server keeps no problem reports")

// problemReportUserAgentFact is the fact the server adds of the browser's own words for itself.
const problemReportUserAgentFact = "User agent"

func (server *Server) makeProblemReport(
	ctx context.Context, input *MakeProblemReportInput,
) (*MakeProblemReportOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if dependencies.ProblemReports == nil {
		return nil, server.logInternalError(ctx, "make a problem report", errNoProblemReports)
	}
	request := problemreport.Request{
		UserID: principal.UserID, DeviceID: principal.DeviceID, Words: input.Body.Words, Page: input.Body.Page,
		DeviceName: server.problemReportDevice(ctx, dependencies, principal.UserID, principal.DeviceID),
		Device:     make([]problemreport.Fact, 0, len(input.Body.Device)+1),
		Playback:   problemReportPlayback(input.Body.Playback),
	}
	if input.Body.DeviceNowMs != 0 {
		request.DeviceNow = time.UnixMilli(input.Body.DeviceNowMs).UTC()
	}
	if suggested := input.Body.SoundOffset; suggested != nil {
		if reachErr := dependencies.Browser.ReachFile(ctx, principal.Reach, suggested.FileID); reachErr != nil {
			return nil, server.playbackError(ctx, "reach a file", reachErr)
		}
		request.SoundOffset = &problemreport.SoundOffset{
			FileID: suggested.FileID, OffsetMs: suggested.SoundOffsetMs,
		}
	}
	for _, failure := range input.Body.ClientFailures {
		request.ClientFailures = append(request.ClientFailures, problemreport.ClientFailure{
			At: time.UnixMilli(failure.FailedAtMs).UTC(), Code: failure.Code, WhatFailed: failure.WhatFailed,
			Text: failure.Message,
		})
	}
	for _, fact := range input.Body.Device {
		request.Device = append(request.Device, problemreport.Fact{Name: fact.Name, Value: fact.Value})
	}
	if input.userAgent != "" {
		request.Device = append(request.Device,
			problemreport.Fact{Name: problemReportUserAgentFact, Value: input.userAgent})
	}
	reportID, err := dependencies.ProblemReports.Make(ctx, request)
	if errors.Is(err, problemreport.ErrTooMany) {
		return nil, newError(http.StatusTooManyRequests, CodeRateLimited,
			"you have reported many problems in the last hour; wait and report again")
	}
	if err != nil {
		return nil, server.logInternalError(ctx, "make a problem report", err)
	}
	output := &MakeProblemReportOutput{}
	output.Body.ID = reportID
	return output, nil
}

// problemReportDevice is the name of the device a report is made from, empty for a session with no
// device, or one gone since.
func (*Server) problemReportDevice(ctx context.Context, dependencies *Dependencies, userID, deviceID int64) string {
	if deviceID == 0 {
		return ""
	}
	device, err := dependencies.Auth.DeviceOf(ctx, userID, deviceID)
	if err != nil {
		return ""
	}
	return device.Name
}

// problemReportPlayback is the player's state as the keeper takes it, nil for none.
func problemReportPlayback(body *ProblemReportPlaybackBody) *problemreport.PlaybackRequest {
	if body == nil {
		return nil
	}
	return &problemreport.PlaybackRequest{
		PlaybackID: body.PlaybackID, ItemID: body.ItemID, FileID: body.FileID,
		Position: time.Duration(body.PositionMs) * time.Millisecond, Quality: body.Quality, State: body.State,
		Route: body.Route, History: problemReportHistory(body.History),
	}
}

// problemReportHistory is the player's history as the keeper takes it.
func problemReportHistory(body []ProblemReportMomentBody) []problemreport.Moment {
	history := make([]problemreport.Moment, 0, len(body))
	for _, each := range body {
		history = append(history, problemreport.Moment(each))
	}
	return history
}

func (server *Server) listProblemReports(
	ctx context.Context, input *ProblemReportsInput,
) (*ProblemReportsOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.problemReportsListed(ctx, dependencies, input.PageInput)
}

// problemReportsListed is a page of GET /problem-reports' answer, the first of which Diagnostics'
// first read carries too. Its cursor is the last report's time and id (D891 §3).
func (server *Server) problemReportsListed(
	ctx context.Context, dependencies *Dependencies, page PageInput,
) (*ProblemReportsOutput, error) {
	madeAt, beforeID, err := decodeCursor(page.Cursor)
	if err != nil {
		return nil, err
	}
	before := problemreport.Before{}
	if page.Cursor != "" {
		madeAtMs, isTime := library.KeyInt64(madeAt)
		if !isTime || beforeID < 1 {
			return nil, errBadCursor()
		}
		before = problemreport.Before{MadeAtMs: madeAtMs, ID: beforeID}
	}
	output := &ProblemReportsOutput{}
	output.Body.Reports = []ProblemReportSummaryBody{}
	if dependencies.ProblemReports == nil {
		return output, nil
	}
	summaries, err := dependencies.ProblemReports.List(ctx, before, page.Limit)
	if err != nil {
		return nil, server.logInternalError(ctx, "list the problem reports", err)
	}
	output.Body.NextCursor = nextCursorOf(len(summaries), page.Limit, func() string {
		last := summaries[len(summaries)-1]
		return library.EncodeCursor(library.Int64Key(last.MadeAt.UnixMilli()), last.ID)
	})
	for _, summary := range summaries {
		body := ProblemReportSummaryBody{
			ID: summary.ID, UserName: summary.UserName, MadeAtMs: summary.MadeAt.UnixMilli(), Version: summary.Version,
			Words: summary.Words, IsSeen: summary.IsSeen,
		}
		if suggested := summary.SoundOffset; suggested != nil {
			body.SoundOffset = &ProblemReportSoundOffsetBody{
				FileID: suggested.FileID, SoundOffsetMs: suggested.OffsetMs,
			}
		}
		output.Body.Reports = append(output.Body.Reports, body)
	}
	return output, nil
}

func (server *Server) downloadProblemReport(
	ctx context.Context, input *DownloadProblemReportInput,
) (*DownloadProblemReportOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if dependencies.ProblemReports == nil {
		return nil, errNoSuchProblemReport()
	}
	rendered, err := dependencies.ProblemReports.Download(ctx, input.ReportID, problemreport.Options{
		Form: problemreport.Form(input.Form), IncludeOther: input.IncludeOther,
	})
	switch {
	case errors.Is(err, problemreport.ErrNoReport):
		return nil, errNoSuchProblemReport()
	case errors.Is(err, problemreport.ErrNoForm):
		return nil, invalidRequestAt(http.StatusBadRequest, "query.form", err.Error())
	case err != nil:
		return nil, server.logInternalError(ctx, "download a problem report", err)
	}
	output := &DownloadProblemReportOutput{}
	output.Body.Whole, output.Body.Summary = rendered.Whole, rendered.Summary
	return output, nil
}

func (server *Server) deleteProblemReport(ctx context.Context, input *ProblemReportInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if dependencies.ProblemReports == nil {
		return nil, errNoSuchProblemReport()
	}
	deleted, err := dependencies.ProblemReports.Delete(ctx, input.ReportID)
	if err != nil {
		return nil, server.logInternalError(ctx, "delete a problem report", err)
	}
	if !deleted {
		return nil, errNoSuchProblemReport()
	}
	return &struct{}{}, nil
}

// errNoSuchProblemReport is a report there is not, or is no longer: 60 days on, or deleted.
func errNoSuchProblemReport() error {
	return newError(http.StatusNotFound, CodeNotFound, "there is no such problem report, or it is kept no longer")
}
