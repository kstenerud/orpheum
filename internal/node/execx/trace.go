// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import (
	"context"

	"github.com/kstenerud/orpheum/internal/node/fdproxy"
)

// Trace is told a watched run's milestones as they happen, as net/http/httptrace tells a request's,
// so the work that runs one can time where its start goes without the runner knowing why (the owner,
// 2026-12-06, "let's get better readings of this"). Each field may be nil, and each is told from
// another goroutine than the run's caller: Started once the process has started, the exec returned;
// FilmOpened once FFmpeg has opened its streamed film (fdproxy.Config.OnOpened); FilmServed the
// length of each read of it served (fdproxy.Config.OnServed). A run reading a file by its path
// tells neither of the film's.
type Trace struct {
	Started    func()
	FilmOpened func()
	FilmServed func(bytes int64)
}

// traceKey is the context key a run's Trace travels under.
type traceKey struct{}

// WithTrace is ctx carrying trace, which every watched run made on it tells (RunWatched).
func WithTrace(ctx context.Context, trace Trace) context.Context {
	return context.WithValue(ctx, traceKey{}, trace)
}

// traceOf is the Trace ctx carries, or an empty one.
func traceOf(ctx context.Context) Trace {
	trace, _ := ctx.Value(traceKey{}).(Trace) //nolint:errcheck // a ctx carrying none traces nothing
	return trace
}

// tracedFilm is film's config for one run, telling trace when FFmpeg opens it and each read served.
func tracedFilm(film fdproxy.Config, trace Trace) fdproxy.Config {
	film.OnOpened, film.OnServed = trace.FilmOpened, trace.FilmServed
	return film
}
