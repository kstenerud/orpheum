// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"context"
	"log/slog"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/raises"
)

// beforeAnyRunner is what a start does once every kind's runner is registered and before any runner
// or sweep starts: the failures an earlier start gave up for an unknown cause are tried once more
// (D511 §4), and the work each kind's raises leave owed is logged before a sweep starts redoing it
// (D649 §6).
func (services *Services) beforeAnyRunner(ctx context.Context, logger *slog.Logger) {
	services.UnknownFailures.RetryEarlierStarts(ctx)
	logOwedWork(ctx, logger, owedWork(services))
}

// owedWork are the owners of each kind of derived work that say, at a start, how many files owe it
// (D649 §6): one line each, as a kind's owner comes to choose its files by the raises. None does
// yet; the probe's would decode every kept probe at each start, so it says nothing until its sweep
// counts as it goes.
func owedWork(*Services) []raises.OwedWork {
	return nil
}

// logOwedWork logs, once at a start, each kind of work that files owe: what it is, the version it is
// wanted at, why that was raised, and for how many files, so the work a new version is about to
// redo is in the log before it starts (D649 §6). A kind no file owes logs nothing; one whose count
// fails is warned of, and the start goes on.
func logOwedWork(ctx context.Context, logger *slog.Logger, owed []raises.OwedWork) {
	for _, work := range owed {
		count, err := work.CountFiles(ctx)
		if err != nil {
			logger.WarnContext(ctx, "the files owing a kind of work at this version are uncounted",
				slogx.EventKey, "raisesOwedUncounted", "work", string(work.Kind), "err", err)
			continue
		}
		if count == 0 {
			continue
		}
		newest := raises.Newest(work.Kind)
		why := ""
		if raised := raises.Since(work.Kind, newest-1); len(raised) > 0 {
			why = raised[len(raised)-1].Why
		}
		logger.InfoContext(ctx, "files owe work this version raised; it is redone for them alone",
			slogx.EventKey, "raisesOwed", "work", string(work.Kind), "what", raises.What(work.Kind),
			"version", newest, "why", why, "files", count)
	}
}
