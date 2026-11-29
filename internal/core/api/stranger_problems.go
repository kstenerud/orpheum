// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/discovery/strangerreport"
	"github.com/kstenerud/orpheum/internal/core/clientnet"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// strangerProblemsPath is where a page with no grant reports a failure (D590 §3). Connect takes them
// at the same path of its own API (D591 §1).
const strangerProblemsPath = "/client-problems/stranger"

// StrangerProblemBody is a failure a page with no grant met (the sign-in page, setup, any page
// before sign-in), taken as a stranger's (D590 §3): only these fields, each in its form. It is the
// API document's account of the body alone: strangerreport.Taker reads the body, by its own rules.
type StrangerProblemBody struct {
	Code    string           `doc:"The failure's code: one of the API's error codes, or unknown"               json:"code"`                                                  //nolint:lll // one struct tag
	Message string           `doc:"What failed, in the page's own words, one line"                             json:"message,omitempty" maxLength:"120" required:"false"`    //nolint:lll // one struct tag
	Page    string           `doc:"The page's path, one of the client's routes"                                json:"page"              maxLength:"200"`                     //nolint:lll // one struct tag
	Version string           `doc:"The client's release: v1.2.3"                                               json:"version,omitempty" maxLength:"40"  required:"false"`    //nolint:lll // one struct tag
	Trace   []TraceEntryBody `doc:"The failure's stack trace, the client's own scripts' entries, the innermost first" json:"trace,omitempty" maxItems:"10" required:"false"` //nolint:lll // one struct tag
}

// StrangerProblemInput is a stranger's report. Every answer to it is the same empty one, whether it
// was kept, dropped or refused (D590 §3), so a sender learns nothing of the limits by probing them.
type StrangerProblemInput struct {
	Body StrangerProblemBody
	ClientFacts
}

// strangerRouteForms are the client's routes, each a path's whole form: web/apps/web/src/router.ts's
// shapes, its welcome steps' and settings pages' as one form each. A stranger's report names one.
// TestStrangerRoutes_AreTheClientsRoutes keeps them in step with it.
func strangerRouteForms() []string {
	return []string{
		`^/$`, `^/films/?$`, `^/series/?$`, `^/titles/([1-9]\d{0,15})$`, `^/series/([1-9]\d{0,15})$`,
		`^/play/([1-9]\d{0,15})$`, `^/browse/?$`, `^/identify/?$`, `^/libraries/?$`, `^/libraries/new/?$`,
		`^/libraries/([1-9]\d{0,15})/?$`, `^/libraries/([1-9]\d{0,15})/files$`, `^/about/?$`,
		`^/welcome/?$`, `^/welcome/[a-z]+(-[a-z]+)*/?$`, `^/settings/?$`, `^/settings/[a-z]+(-[a-z]+)*/?$`,
		`^/jobs/?$`, `^/failed-files/?$`, `^/system/?$`, `^/network/?$`, `^/remote-access/?$`, `^/update/?$`,
		`^/needs-attention/?$`, `^/users/?$`, `^/users/([1-9]\d{0,15})$`, `^/people/([1-9]\d{0,15})$`,
		`^/account/?$`, `^/this-device/?$`, `^/this-device/sound-timing/?$`, `^/register/?$`,
		`^/together/?$`, `^/watch-together/?$`, `^/casting/?$`, `^/cast-ready/?$`, `^/ui-gallery/?$`,
	}
}

// strangerCodes are the codes a stranger's failure may carry beside unknown: the API's own.
func strangerCodes() []string {
	known := codes()
	names := make([]string, 0, len(known))
	for _, code := range known {
		names = append(names, string(code))
	}
	return names
}

// NewStrangers is the core's taker of strangers' reports (D590 §3), on clock, its period's line in
// logger: the core's routes and codes.
func NewStrangers(on clock.Clock, logger *slog.Logger) (*strangerreport.Taker, error) {
	taker, err := strangerreport.New(strangerreport.Config{
		Now:    on.Now,
		Wait:   func(wait time.Duration) <-chan time.Time { return on.NewTimer(wait).C() },
		Logger: logger, Routes: strangerRouteForms(), Codes: strangerCodes(),
	})
	if err != nil {
		return nil, fmt.Errorf("strangers' reports: %w", err)
	}
	return taker, nil
}

// StrangerReports are the reports kept from pages with no grant (D590 §3), the oldest first: their
// senders are not known, and nothing an admin is told of or shown a count of comes from them. None
// before the server's dependencies are set.
func (server *Server) StrangerReports() []strangerreport.Report {
	dependencies := server.dependencies.Load()
	if dependencies == nil || dependencies.Strangers == nil {
		return nil
	}
	return dependencies.Strangers.Reports()
}

func (server *Server) registerStrangerProblems() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "reportStrangerProblem", Method: http.MethodPost, Path: strangerProblemsPath,
		Summary:       "A failure a page with no sign-in met, for the server's log as a stranger's (D590 §3)",
		Tags:          []string{tagPlayback},
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilityNone),
		Middlewares:   huma.Middlewares{server.takeStrangerReport},
	}, server.reportStrangerProblem)
}

// takeStrangerReport hands a stranger's report to the taker, at most a byte past
// strangerreport.BodyMost of it, with its sender's site, and answers it with the same empty answer
// whatever came of it: the operation's handler is never reached, so nothing the API's own decoding
// would refuse answers otherwise.
func (server *Server) takeStrangerReport(ctx huma.Context, _ func(huma.Context)) {
	defer ctx.SetStatus(http.StatusNoContent) // after the body is read: an answer may end its reading
	dependencies := server.dependencies.Load()
	if dependencies == nil || dependencies.Strangers == nil {
		return
	}
	body, err := io.ReadAll(io.LimitReader(ctx.BodyReader(), strangerreport.BodyMost+1))
	if err != nil {
		body = nil
	}
	dependencies.Strangers.Take(ctx.Context(), clientnet.SiteOf(remoteHost(ctx.RemoteAddr())), body)
}

// reportStrangerProblem is the operation's handler, which takeStrangerReport answers for: it declares
// the body and the answer in the API's document.
func (*Server) reportStrangerProblem(context.Context, *StrangerProblemInput) (*struct{}, error) {
	return &struct{}{}, nil
}

// remoteHost is a remote address's host, without its port.
func remoteHost(address string) string {
	host, _, found := strings.Cut(strings.TrimPrefix(address, "["), "]:")
	if found {
		return host
	}
	host, _, _ = strings.Cut(address, ":")
	return host
}
