// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"io"
	"math"
	"mime"
	"net/http"
	"strconv"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// scanPathsPath is where an outside tool asks for a scan of paths (D619): the one route promised to
// outside tools.
const scanPathsPath = "/libraries/scan-paths"

// scanPathsBodyMost is the most of a request for scans read: an import of a season's many files,
// each described at length, fits.
const scanPathsBodyMost = 1 << 20

// The limits on each calling address's requests for scans, in a minute and the paths they name in an
// hour (D619 §5, the lead's numbers).
const (
	scanRequestsAMinuteMost = 60
	scanPathsAnHourMost     = 600
)

// scanBodyType is the one media type a request for scans may declare.
const scanBodyType = "application/json"

// PathScans scan what changed at paths an outside tool names, saying how many of them a library
// folder held: library.ScanSchedule.
type PathScans interface {
	TakePaths(ctx context.Context, paths []string) (int, error)
}

// ScanPathsInput is a request for scans. Every answer to one taken is the same, whatever its paths
// matched, so a caller learns nothing of what the libraries hold.
type ScanPathsInput struct {
	Body ScanPathsBody
}

func (server *Server) registerScanPaths() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "scanPaths", Method: http.MethodPost, Path: scanPathsPath,
		Summary: "Ask for a scan of the paths that changed (D619)",
		Description: "The one route promised to outside tools, such as Sonarr, Radarr and Bazarr: it takes, " +
			"from the server's home network alone and with no sign-in, the paths that changed, and scans the " +
			"library folders holding them. It takes Sonarr's and Radarr's webhook bodies as they send them " +
			"too. A request carrying an Origin header, as a browser's does, is refused, and so is any from " +
			"away, as a route that does not exist is. It answers 202 whatever the paths matched, and 429 " +
			"past 60 requests a minute or 600 paths an hour from one address.",
		Tags:          []string{tagLibraries},
		DefaultStatus: http.StatusAccepted,
		Extensions:    callableBy(capabilityNone),
		Middlewares:   huma.Middlewares{server.takeScanPaths},
	}, server.scanPaths)
}

// takeScanPaths answers a request for scans (D619), the operation's handler never reached: from away,
// or from a browser (an Origin header), as a route that does not exist; one that is not JSON, or names
// too many paths, as invalid; past the calling address's limit with 429 and when to retry; otherwise
// 202, whatever its paths matched. Home is its whole condition, by the owner's exemption (D619 §2).
func (server *Server) takeScanPaths(ctx huma.Context, _ func(huma.Context)) {
	request, writer := humago.Unwrap(ctx)
	if !isFromHome(ctx.Context()) || ctx.Header("Origin") != "" {
		answerNoSuchRoute(writer, request)
		return
	}
	mediaType, _, err := mime.ParseMediaType(ctx.Header("Content-Type"))
	if err != nil || mediaType != scanBodyType {
		_ = huma.WriteErr(server.humaAPI, ctx, http.StatusBadRequest, //nolint:errcheck // the client went
			"the body must be JSON")
		return
	}
	body, err := io.ReadAll(io.LimitReader(ctx.BodyReader(), scanPathsBodyMost+1))
	if err == nil && len(body) > scanPathsBodyMost {
		err = errScanPathsRefused
	}
	var paths []string
	if err == nil {
		paths, err = toldPaths(body)
	}
	if err != nil {
		_ = huma.WriteErr(server.humaAPI, ctx, http.StatusBadRequest, //nolint:errcheck // the client went
			"the body must name at most 100 paths, each at most 4096 bytes")
		return
	}
	dependencies := server.dependencies.Load()
	if dependencies == nil || dependencies.PathScans == nil || dependencies.ScanCalls == nil {
		ctx.SetStatus(http.StatusAccepted)
		return
	}
	caller := remoteHost(ctx.RemoteAddr())
	now := dependencies.Clock.Now()
	wait, isAllowed := dependencies.ScanCalls.Take(caller,
		auth.CallLimit{Most: scanRequestsAMinuteMost, Window: time.Minute},
		auth.CallLimit{Most: scanPathsAnHourMost, Window: time.Hour}, len(paths))
	if !isAllowed {
		server.scanAsks.limited(caller, now)
		server.logger.InfoContext(ctx.Context(), "an outside tool asked for more scans than it may",
			slogx.EventKey, "outsideScansLimited", "caller", caller, "pathCount", len(paths))
		ctx.SetHeader("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
		_ = huma.WriteErr(server.humaAPI, ctx, http.StatusTooManyRequests, //nolint:errcheck // the client went
			"too many scans asked; try again later")
		return
	}
	held, err := dependencies.PathScans.TakePaths(ctx.Context(), paths)
	if err != nil {
		server.logger.WarnContext(ctx.Context(), "an outside tool's scans could not all be asked for",
			slogx.EventKey, "outsideScansFailed", "err", err)
	} else if len(paths) > 0 {
		server.scanAsks.answered(caller, held > 0, now)
	}
	server.logger.DebugContext(ctx.Context(), "an outside tool asked for scans",
		slogx.EventKey, "outsideScansAsked", "caller", caller, "pathCount", len(paths), "heldCount", held)
	ctx.SetStatus(http.StatusAccepted)
}

// scanPaths is the operation's handler, which takeScanPaths answers for: it declares the body and
// the answer in the API's document.
func (*Server) scanPaths(context.Context, *ScanPathsInput) (*struct{}, error) {
	return &struct{}{}, nil
}
