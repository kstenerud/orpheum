// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"log/slog"
	"net/http"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/reachability"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// ReachabilityResult is one hop's check: reached, not checked, or where it failed, with the failing
// layer's words.
type ReachabilityResult struct {
	Outcome reachability.Outcome `enum:"reached,notChecked,nameUnresolved,notAnswering,certificateRefused,anotherServer" json:"outcome"` //nolint:lll // one struct tag
	Detail  string               `json:"detail,omitempty"`
}

// ReachabilityOutput is a check of the server's path from outside in (D243 §7): its public name
// and where it points, HTTPS through it to this server, and the voice relay's port over UDP and
// TCP.
type ReachabilityOutput struct {
	Body struct {
		CheckedAtMs int64              `doc:"Unix milliseconds" json:"checkedAtMs"`
		Name        string             `doc:"The public name; empty when the server has none" json:"name"`
		Addresses   []string           `doc:"Where the name points" json:"addresses"`
		HTTPS       ReachabilityResult `json:"https"`
		RelayUDP    ReachabilityResult `json:"relayUdp"`
		RelayTCP    ReachabilityResult `json:"relayTcp"`
	}
}

// ReachabilityEchoInput is a reachability check's own request coming back from outside.
type ReachabilityEchoInput struct {
	Nonce string `maxLength:"64" minLength:"1" path:"nonce"`
}

func (server *Server) registerReachability() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "checkReachability", Method: http.MethodPost, Path: "/system/reachability",
		Tags:       []string{tagRunningIt},
		Summary:    "Check the public name and voice relay from outside in, naming a failing hop (D243 §7)",
		Extensions: callableBy(capabilityAdmin),
	}, server.checkReachability)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "echoReachability", Method: http.MethodGet, Path: reachability.EchoPath + "{nonce}",
		Tags: []string{tagRunningIt}, DefaultStatus: http.StatusNoContent,
		Summary:    "Answer a reachability check's own request, which came back through the public name",
		Extensions: callableBy(capabilityNone),
	}, server.echoReachability)
}

// checkReachability runs the check now. It is a POST: it sends requests out and waits for them.
func (server *Server) checkReachability(ctx context.Context, input *AuthorizationHeader) (*ReachabilityOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	report := dependencies.Reachability.Check(ctx)
	server.logReachability(ctx, report)
	output := &ReachabilityOutput{}
	output.Body.CheckedAtMs, output.Body.Name = report.CheckedAt.UnixMilli(), report.Name
	output.Body.Addresses = append([]string{}, report.Addresses...)
	output.Body.HTTPS = ReachabilityResult(report.HTTPS)
	output.Body.RelayUDP = ReachabilityResult(report.RelayUDP)
	output.Body.RelayTCP = ReachabilityResult(report.RelayTCP)
	return output, nil
}

// eventReachabilityChecked is slogx.EventKey's value for a check of the server's path from outside in.
const eventReachabilityChecked = "reachabilityChecked"

// logReachability says a check's outcome: at info when a hop's outcome changed since the last check,
// whether the server is reached from outside and by which way, and at debug when it repeats. A "works
// at home, not when out" report found no check's result in the log (the logging drill of 2026-12-01,
// report 7).
func (server *Server) logReachability(ctx context.Context, report reachability.Report) {
	reachedBy := []string{}
	for way, result := range map[string]reachability.Result{
		"https": report.HTTPS, "relayUdp": report.RelayUDP, "relayTcp": report.RelayTCP,
	} {
		if result.Outcome == reachability.Reached {
			reachedBy = append(reachedBy, way)
		}
	}
	slices.Sort(reachedBy)
	level := slog.LevelDebug
	if report.IsChanged {
		level = slog.LevelInfo
	}
	server.logger.Log(ctx, level, "checked the server's path from outside in", slogx.EventKey,
		eventReachabilityChecked, "isReachable", len(reachedBy) > 0, "reachedBy", reachedBy,
		"https", report.HTTPS.Outcome, "httpsDetail", report.HTTPS.Detail,
		"relayUdp", report.RelayUDP.Outcome, "relayUdpDetail", report.RelayUDP.Detail,
		"relayTcp", report.RelayTCP.Outcome, "relayTcpDetail", report.RelayTCP.Detail,
		"addresses", report.Addresses, "isChanged", report.IsChanged)
}

// echoReachability answers 204 for a nonce this server's check made, and as for nothing otherwise:
// it says only "this is the server that asked", to whoever asks. A nonce the discovery's outside
// probe asks for also says the door the internet came in by (judgeTheHomePort; D593 §5).
func (server *Server) echoReachability(ctx context.Context, input *ReachabilityEchoInput) (*struct{}, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	if !dependencies.Reachability.Recognises(input.Nonce) {
		return nil, newError(http.StatusNotFound, CodeNotFound, "no such check")
	}
	if dependencies.Reachability.RecognisesProbe(input.Nonce) {
		server.judgeTheHomePort(ctx)
	}
	return &struct{}{}, nil
}
