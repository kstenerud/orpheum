// SPDX-License-Identifier: AGPL-3.0-or-later

package strangerreport

import (
	"strconv"
	"testing"
	"time"
)

// newTaker is a taker of the routes / and /welcome/<step>, on a clock that does not move.
func newTaker(t *testing.T) *Taker {
	t.Helper()
	at := time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC)
	taker, err := New(Config{
		Now:    func() time.Time { return at },
		Wait:   func(time.Duration) <-chan time.Time { return nil },
		Routes: []string{`^/$`, `^/welcome/[a-z]+(-[a-z]+)*/?$`},
	})
	if err != nil {
		t.Fatal(err)
	}
	return taker
}

// Only the newest reports are kept, in a store of their own (D590 §3).
func TestTaker_OnlyTheNewestAreKept(t *testing.T) {
	t.Parallel()
	taker := newTaker(t)
	for index := range reportsKept + 5 {
		taker.keep(Report{Page: "/", Message: strconv.Itoa(index)})
	}
	reports := taker.Reports()
	if len(reports) != reportsKept || reports[0].Message != "5" {
		t.Errorf("kept %d, the oldest %q", len(reports), reports[0].Message)
	}
}
