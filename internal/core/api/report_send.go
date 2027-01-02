// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/core/reportsend"
)

// SentReportOutput is a report as it would be sent to the project, for its admin to read first
// (D920 §2).
type SentReportOutput struct {
	Body SentReportBody
}

// SentReportBody is SentReportOutput's body.
type SentReportBody struct {
	Markdown string `doc:"The report exactly as it would be sent, in Markdown" json:"markdown"`
	Digest   string `doc:"The text's SHA-256 in hex, which a send names" json:"digest"`
	SendsTo  string `doc:"Where it would be sent" json:"sendsTo"`
}

// SendReportBody is a send of a report its admin read: the digest of the text they were shown.
type SendReportBody struct {
	Digest string `doc:"The digest the report's sent text was shown with" json:"digest" maxLength:"64" minLength:"64"` //nolint:lll // one struct tag
}

// SendFilingReportInput sends a filing report.
type SendFilingReportInput struct {
	FilingReportInput
	Body SendReportBody
}

// SendProblemReportInput sends a problem report.
type SendProblemReportInput struct {
	ProblemReportInput
	Body SendReportBody
}

// SentReportIDOutput is a sent report's id at the project, for its admin to quote.
type SentReportIDOutput struct {
	Body struct {
		ID string `doc:"The id the project gave the report" json:"id"`
	}
}

// registerReportSending registers the sending of filing and problem reports to the project, which
// registerProblemReports calls.
func (server *Server) registerReportSending() {
	tags := []string{tagRunningIt}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "sentFilingReport", Method: http.MethodGet, Path: "/filing-reports/{name}/sent", Tags: tags,
		Summary: "A filing report as it would be sent to the project: people's names, e-mail addresses and " +
			"public IP addresses tagged, all else as it is (D920 §3)",
		Extensions: callableBy(capabilityAdmin),
	}, server.sentFilingReport)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "sendFilingReport", Method: http.MethodPost, Path: "/filing-reports/{name}/send", Tags: tags,
		Summary:    "Send a filing report to the project, as it was shown by its digest (D920 §2)",
		Extensions: callableBy(capabilityAdmin),
	}, server.sendFilingReport)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "sentProblemReport", Method: http.MethodGet, Path: "/problem-reports/{id}/sent", Tags: tags,
		Summary: "A problem report as it would be sent to the project: people's names, e-mail addresses and " +
			"public IP addresses tagged, all else as it is (D920 §3)",
		Extensions: callableBy(capabilityAdmin),
	}, server.sentProblemReport)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "sendProblemReport", Method: http.MethodPost, Path: "/problem-reports/{id}/send", Tags: tags,
		Summary:    "Send a problem report to the project, as it was shown by its digest (D920 §2)",
		Extensions: callableBy(capabilityAdmin),
	}, server.sendProblemReport)
}

func (server *Server) sentFilingReport(ctx context.Context, input *FilingReportInput) (*SentReportOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	sent, err := server.filingReportSent(ctx, dependencies, input.Name)
	if err != nil {
		return nil, err
	}
	return sentReport(dependencies, sent)
}

func (server *Server) sendFilingReport(ctx context.Context, input *SendFilingReportInput) (*SentReportIDOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	sent, err := server.filingReportSent(ctx, dependencies, input.Name)
	if err != nil {
		return nil, err
	}
	return sendReport(ctx, dependencies, reportsend.KindFiling, sent, input.Body.Digest)
}

func (server *Server) sentProblemReport(ctx context.Context, input *ProblemReportInput) (*SentReportOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	sent, err := server.problemReportSent(ctx, dependencies, input.ReportID)
	if err != nil {
		return nil, err
	}
	return sentReport(dependencies, sent)
}

func (server *Server) sendProblemReport(
	ctx context.Context, input *SendProblemReportInput,
) (*SentReportIDOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	sent, err := server.problemReportSent(ctx, dependencies, input.ReportID)
	if err != nil {
		return nil, err
	}
	return sendReport(ctx, dependencies, reportsend.KindProblem, sent, input.Body.Digest)
}

// filingReportSent is the filing report name as it is sent (D920 §3), made again at each ask.
func (server *Server) filingReportSent(ctx context.Context, dependencies *Dependencies, name string) (string, error) {
	markdown, err := dependencies.FilingReports.Read(name)
	switch {
	case errors.Is(err, instancedir.ErrNotFound):
		return "", newError(http.StatusNotFound, CodeNotFound, "no such report")
	case errors.Is(err, instancedir.ErrReportTooLarge):
		return "", providerRefusal(ReasonTooLarge, "the report is larger than the project takes")
	case errors.Is(err, instancedir.ErrBadReportName):
		return "", invalidRequestAt(http.StatusUnprocessableEntity, "path.name", "not a report's name")
	case err != nil:
		return "", server.logInternalError(ctx, "read a filing report to send", err)
	}
	if dependencies.ProblemReports == nil {
		return "", providerRefusal(ReasonNotConfigured, "this server sends no reports")
	}
	sent, err := dependencies.ProblemReports.SentText(ctx, markdown)
	if err != nil {
		return "", server.logInternalError(ctx, "tag a filing report to send", err)
	}
	return sent, nil
}

// problemReportSent is the problem report reportID as it is sent (D920 §3), made again at each ask.
func (server *Server) problemReportSent(
	ctx context.Context, dependencies *Dependencies, reportID int64,
) (string, error) {
	if dependencies.ProblemReports == nil {
		return "", errNoSuchProblemReport()
	}
	sent, err := dependencies.ProblemReports.Sent(ctx, reportID)
	switch {
	case errors.Is(err, problemreport.ErrNoReport):
		return "", errNoSuchProblemReport()
	case err != nil:
		return "", server.logInternalError(ctx, "render a problem report to send", err)
	}
	return sent, nil
}

// sentReport is the answer showing sent, the text a send of it must name by its digest.
func sentReport(dependencies *Dependencies, sent string) (*SentReportOutput, error) {
	if dependencies.ReportSender == nil {
		return nil, providerRefusal(ReasonNotConfigured, "this server sends no reports")
	}
	output := &SentReportOutput{}
	output.Body = SentReportBody{
		Markdown: sent, Digest: reportsend.Digest(sent), SendsTo: dependencies.ReportSender.To(),
	}
	return output, nil
}

// sendReport sends sent as a report of kind when it is the text its admin was shown, digest's, and
// says what the project answered. An error never quotes the report (D920, reportsend's invariant).
func sendReport(
	ctx context.Context, dependencies *Dependencies, kind reportsend.Kind, sent, digest string,
) (*SentReportIDOutput, error) {
	if dependencies.ReportSender == nil {
		return nil, providerRefusal(ReasonNotConfigured, "this server sends no reports")
	}
	if reportsend.Digest(sent) != digest {
		return nil, newError(http.StatusConflict, CodeStale,
			"the report changed since it was shown: read it again before sending it")
	}
	id, err := dependencies.ReportSender.Send(ctx, kind, sent)
	if later, isLater := errors.AsType[*reportsend.TryLaterError](err); isLater {
		return nil, newDetailedError(http.StatusServiceUnavailable, "the project asks for the report later",
			RateLimitedDetailBody{RetryAfterMs: later.RetryAfter.Milliseconds()})
	}
	switch {
	case errors.Is(err, reportsend.ErrTooLarge):
		return nil, providerRefusal(ReasonTooLarge, "the report is larger than the project takes")
	case errors.Is(err, reportsend.ErrMalformed):
		return nil, providerRefusal(ReasonRefused, "the project refused the report")
	case err != nil:
		return nil, providerRefusal(ReasonUnavailable, "the report could not be sent to the project")
	}
	output := &SentReportIDOutput{}
	output.Body.ID = id
	return output, nil
}
