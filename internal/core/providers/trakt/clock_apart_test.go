// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"net/http"
	"strings"
	"testing"
	"time"
)

// recheckDated lets the hour between Trakt's checks pass, and ticks until the last activities are
// asked, Trakt's answer dated date: "" for no Date, else a Date header's text.
func (fixture linksFixture) recheckDated(t *testing.T, date func(now time.Time) string) {
	t.Helper()
	fixture.clock.Advance(checkInterval)
	fixture.fake.mutex.Lock()
	if text := date(fixture.clock.Now()); text == "" {
		delete(fixture.fake.headerByPath, "/sync/last_activities")
	} else {
		fixture.fake.headerByPath["/sync/last_activities"] = http.Header{"Date": {text}}
	}
	fixture.fake.mutex.Unlock()
	fixture.ticks(t, 8)
}

// offBy is a Date offset from this server's clock.
func offBy(offset time.Duration) func(now time.Time) string {
	return func(now time.Time) string { return now.Add(offset).UTC().Format(http.TimeFormat) }
}

// undated is an answer's Date header, text whatever the clock.
func undated(text string) func(now time.Time) string {
	return func(time.Time) string { return text }
}

// Trakt's Date more than two minutes from this server's clock warns, logged once with how many
// seconds apart however many answers say it; back within two minutes it clears, logged once.
func TestDrift_ADateHeaderMoreThanTwoMinutesOffWarnsAndClears(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.recheckDated(t, offBy(90*time.Second))
	if _, isApart := fixture.links.ClockApart(); isApart {
		t.Error("a minute and a half apart warned; want no warning within two minutes")
	}
	fixture.recheckDated(t, offBy(5*time.Minute))
	fixture.recheckDated(t, offBy(5*time.Minute))
	if by, isApart := fixture.links.ClockApart(); !isApart || by > -4*time.Minute || by < -6*time.Minute {
		t.Errorf("Trakt's clock five minutes ahead is %v apart, warned %v; want about -5m0s, warned", by, isApart)
	}
	if got := fixture.logged("traktClockApart"); got != 1 {
		t.Errorf("the clock apart was logged %d times over two answers; want once", got)
	}
	if !strings.Contains(fixture.log.String(), "seconds=-") {
		t.Errorf("the clock apart was logged as %q; want the seconds apart", fixture.log.String())
	}
	fixture.recheckDated(t, offBy(0))
	if _, isApart := fixture.links.ClockApart(); isApart {
		t.Error("back within two minutes of Trakt's, the warning stays; want it cleared")
	}
	if got := fixture.logged("traktClockTogether"); got != 1 {
		t.Errorf("the clock back together was logged %d times; want once", got)
	}
}

// An answer with no Date, or one that is not a date, changes nothing: no warning is made, and one
// made stays.
func TestDrift_NoDateHeaderChangesNothing(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.recheckDated(t, undated(""))
	if _, isApart := fixture.links.ClockApart(); isApart {
		t.Error("answers with no Date warned; want no warning")
	}
	fixture.recheckDated(t, offBy(-time.Hour))
	for _, date := range []string{"", "not a date"} {
		fixture.recheckDated(t, undated(date))
		if _, isApart := fixture.links.ClockApart(); !isApart {
			t.Errorf("an answer whose Date is %q cleared the warning; want it kept", date)
		}
	}
	if got := fixture.logged("traktClockTogether"); got != 0 {
		t.Errorf("answers with no Date logged the clock back together %d times; want never", got)
	}
}
