// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// fakeOwn is a household's own relay or discovery: its log or its error, or slow, answering only as
// its asking ends; and how many times it was asked.
type fakeOwn struct {
	mutex  sync.Mutex
	asked  int
	status discovery.Status
	lines  []slogx.Line
	err    error
	slow   bool
}

func (fake *fakeOwn) RecentLog(ctx context.Context) (nodeproto.RecentLog, error) {
	fake.mutex.Lock()
	fake.asked++
	fake.mutex.Unlock()
	if fake.slow {
		<-ctx.Done()
		return nodeproto.RecentLog{}, context.Cause(ctx)
	}
	if fake.err != nil {
		return nodeproto.RecentLog{}, fake.err
	}
	var log nodeproto.RecentLog
	log.Add(fake.lines...)
	return log, nil
}

func (fake *fakeOwn) Status() discovery.Status { return fake.status }

func (fake *fakeOwn) timesAsked() int {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	return fake.asked
}

// ownDiscoveryStatus is a core claimed by a household's own discovery: no realm, no account, not
// the suggested one.
func ownDiscoveryStatus() discovery.Status {
	return discovery.Status{
		Issuer: "https://discovery.example.invalid", BaseURL: "https://discovery.example.invalid/core",
		State: discoveryproto.StateClaimed, SuggestedIssuer: "https://suggested.example.invalid",
		IsStatedHouseholdsOwn: true,
	}
}

// section is the report's section of the component named name, present or absent: from its
// heading's end to the next heading.
func section(t *testing.T, whole, name string) string {
	t.Helper()
	for _, heading := range []string{"### " + name + "\n", "### " + name + ": absent\n"} {
		_, rest, found := strings.Cut(whole, heading)
		if !found {
			continue
		}
		own, _, _ := strings.Cut(rest, "\n#")
		return own
	}
	t.Fatalf("the report has no section %q:\n%s", name, whole)
	return ""
}

// A report names the household's own relay and discovery absent, each with why, and the error said
// with no address: none paired, enrolled with none, a hosted discovery, or what failed (proposals-2026-12-02 E3d).
func TestMake_NamesEachHouseholdServiceAbsentWithWhy(t *testing.T) {
	t.Parallel()
	unreached := fmt.Errorf("reach the relay at relay.example.invalid:5349: %w", &net.OpError{
		Op: "dial", Net: "tcp", Addr: &net.TCPAddr{IP: net.IPv4(203, 0, 113, 9), Port: 5349},
		Err: errors.New("connect: connection refused"),
	})
	unresolved := fmt.Errorf("reach the discovery: %w", &url.Error{
		Op: "Get", URL: "https://discovery.example.invalid/core/recent-log",
		Err: &net.OpError{Op: "dial", Net: "tcp", Err: &net.DNSError{
			Name: "discovery.example.invalid", Err: "no such host", IsNotFound: true,
		}},
	})
	answering := ownDiscoveryStatus()
	for _, each := range []struct {
		name                     string
		services                 problemreport.OwnServices
		wantRelay, wantDiscovery string
	}{
		{
			"none handed over",
			problemreport.OwnServices{},
			"no own relay is paired", "the core is enrolled with no discovery",
		},
		{
			"none paired, none enrolled",
			problemreport.OwnServices{
				Relay: &fakeOwn{err: ownrelay.ErrNoRelay}, Discovery: &fakeOwn{},
			},
			"no own relay is paired", "the core is enrolled with no discovery",
		},
		{
			"each failing",
			problemreport.OwnServices{
				Relay: &fakeOwn{err: unreached}, Discovery: &fakeOwn{status: answering, err: unresolved},
			},
			"no recent log: it cannot be reached (dial): connect: connection refused",
			"no recent log: its name does not resolve",
		},
	} {
		t.Run(each.name, func(t *testing.T) {
			t.Parallel()
			fixture := newKeeperFixture(t)
			fixture.keeper.AskOwnServices(each.services)
			whole := fixture.download(t, fixture.report(t, "it stalled"), problemreport.FormFull)
			wants := map[string]string{"own relay": each.wantRelay, "own discovery": each.wantDiscovery}
			for name, want := range wants {
				if got := section(t, whole, name); !strings.Contains(got, want) {
					t.Errorf("the %s's section does not say %q:\n%s", name, want, got)
				}
			}
			for _, address := range []string{"203.0.113.9", "example.invalid"} {
				if strings.Contains(whole, address) {
					t.Errorf("the full report names the address %q:\n%s", address, whole)
				}
			}
		})
	}
}

// At the keeper, a discovery that does not say it is a household's own is never asked, whatever
// else it gave: the suggested one, one that gave the core a realm, an account or an account site,
// and an operator's that gave none of those (D638); the report says it is hosted. Nor is a paid relay, which
// the keeper is never handed: with no own relay the report says a paid one is never asked (D524 §1).
func TestMake_NeverAsksAHostedDiscoveryOrThePaidRelay(t *testing.T) {
	t.Parallel()
	for name, hosted := range map[string]func(*discovery.Status){
		"suggested":    func(status *discovery.Status) { status.SuggestedIssuer = status.Issuer },
		"realm":        func(status *discovery.Status) { status.Realm = "a-realm" },
		"account":      func(status *discovery.Status) { status.Account = "someone@example.invalid" },
		"account site": func(status *discovery.Status) { status.AccountOrigin = "https://account.example.invalid" },
		// An operator's discovery with no realm, no account and no account site, which an inference
		// from those passed (D638).
		"operator's with no realm": func(*discovery.Status) {},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			fixture := newKeeperFixture(t)
			status := ownDiscoveryStatus()
			// A hosted discovery says nothing of being a household's own (D638).
			status.IsStatedHouseholdsOwn = false
			hosted(&status)
			found := &fakeOwn{status: status, lines: []slogx.Line{{
				Time: keeperStart.Add(-time.Minute), Level: slog.LevelInfo, Message: "the operator's line",
			}}}
			fixture.keeper.AskOwnServices(problemreport.OwnServices{Discovery: found})
			whole := fixture.download(t, fixture.report(t, "it stalled"), problemreport.FormFull)
			if found.timesAsked() != 0 || strings.Contains(whole, "the operator's line") {
				t.Errorf("a hosted discovery was asked %d times for its log:\n%s", found.timesAsked(), whole)
			}
			if got := section(t, whole, "own discovery"); !strings.Contains(got, "a hosted service, never asked") {
				t.Errorf("the report does not say the discovery is hosted:\n%s", got)
			}
			if got := section(t, whole, "own relay"); !strings.Contains(got, "a paid relay is never asked") {
				t.Errorf("the report does not say no paid relay is asked:\n%s", got)
			}
		})
	}
}

// A relay and a discovery that do not answer hold the report no longer than NodeAnswerWithin, on
// the keeper's clock, and are named absent for it.
func TestMake_ASlowHouseholdServiceDoesNotHoldTheReportPastTheAnswerTime(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	relay, found := &fakeOwn{slow: true}, &fakeOwn{slow: true, status: ownDiscoveryStatus()}
	fixture.keeper.AskOwnServices(problemreport.OwnServices{Relay: relay, Discovery: found})
	made := make(chan int64, 1)
	go func() { made <- fixture.report(t, "it stalled") }()
	if !fixture.clock.AwaitArmed(t.Context(), 2) {
		t.Fatal("the keeper set no answer time for the relay and the discovery")
	}
	fixture.clock.Advance(problemreport.NodeAnswerWithin)
	whole := fixture.download(t, testutil.Receive(t, made, "the report"), problemreport.FormFull)
	for _, name := range []string{"own relay", "own discovery"} {
		if got := section(t, whole, name); !strings.Contains(got, "no answer within 5s") {
			t.Errorf("the %s is not named absent for its slowness:\n%s", name, got)
		}
	}
	if relay.timesAsked() != 1 || found.timesAsked() != 1 {
		t.Errorf("asked the relay %d and the discovery %d times; want once each",
			relay.timesAsked(), found.timesAsked())
	}
}

// A relay's line has its client's address pseudonymised in a field and scrubbed in free text in the
// shareable form, through the path every component's lines take, and kept in the full form (D524
// "How", D604 §4).
func TestDownload_TheShareableFormHidesARelayLinesClientAddress(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	relay := &fakeOwn{lines: []slogx.Line{{
		Time: keeperStart.Add(-time.Minute), Level: slog.LevelWarn, Message: "an allocation was refused",
		Fields: []slogx.Field{
			{Key: slogx.EventKey, Value: slog.StringValue("relayAllocationRefused")},
			{Key: "source", Value: slog.StringValue("203.0.113.0/24")},
			{Key: "err", Value: slog.StringValue("allocate for 198.51.100.23:40000: quota reached")},
		},
	}}}
	fixture.keeper.AskOwnServices(problemreport.OwnServices{Relay: relay})
	reportID := fixture.report(t, "it stalled")
	shareable := section(t, fixture.download(t, reportID, problemreport.FormShareable), "own relay")
	if !strings.Contains(shareable, "relayAllocationRefused") || !strings.Contains(shareable, "quota reached") {
		t.Fatalf("the shareable form does not hold the relay's line:\n%s", shareable)
	}
	for _, address := range []string{"203.0.113", "198.51.100.23"} {
		if strings.Contains(shareable, address) {
			t.Errorf("the shareable form names the client address %q:\n%s", address, shareable)
		}
	}
	if !strings.Contains(shareable, "address:") {
		t.Errorf("the shareable form does not tag the free text's address:\n%s", shareable)
	}
	full := section(t, fixture.download(t, reportID, problemreport.FormFull), "own relay")
	for _, address := range []string{"203.0.113.0/24", "198.51.100.23"} {
		if !strings.Contains(full, address) {
			t.Errorf("the full form does not name %q:\n%s", address, full)
		}
	}
}
