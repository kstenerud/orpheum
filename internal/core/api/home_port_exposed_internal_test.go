// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/portmap"
	"github.com/kstenerud/orpheum/internal/core/reachability"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// The ports of the stage: the house's HTTPS port, this machine's, and the one meant for the internet.
const (
	stageHomePort        = 8443
	stageThisMachinePort = 8441
	stageAwayPort        = 8445
)

// exposureStage is a core on a Mac's compose route: the house's network 192.168.1.0/24, this
// machine's port and, unless named 0, the away port; its echo recognises its checker's nonces. It
// keeps administering to home, having no settings to read, as with shouldAdministerFromAway off
// (D860 §1), so where an admin administers
// says where the core judges home.
type exposureStage struct {
	server  *Server
	checker *reachability.Checker
	logs    *bytes.Buffer
}

func newExposureStage(t *testing.T, server *Server, awayPort int, parts reachability.Parts) exposureStage {
	t.Helper()
	logs := &bytes.Buffer{}
	server.logger = slog.New(slog.NewTextHandler(logs, nil))
	server.SetHome(home.Listed(netip.MustParsePrefix("192.168.1.0/24")))
	server.SetThisMachinePort(stageThisMachinePort)
	server.SetAwayPort(awayPort)
	parts.Clock, parts.Random = clocktest.NewFake(time.Date(2026, 11, 29, 20, 0, 0, 0, time.UTC)), rand.Reader
	checker := reachability.New(parts)
	server.Ready(Dependencies{Reachability: checker})
	return exposureStage{server: server, checker: checker, logs: logs}
}

// echoAt asks the echo for nonce on the core's port local, from Docker's VM's gateway, as every
// request reaches a core on a Mac.
func (stage exposureStage) echoAt(t *testing.T, nonce string, local uint16) {
	t.Helper()
	request := requestTo(t, "192.168.65.1:40000", "orpheum.example.com", local, true)
	if _, err := stage.server.echoReachability(request.Context(), &ReachabilityEchoInput{Nonce: nonce}); err != nil {
		t.Fatalf("the echo refused its own nonce: %v", err)
	}
}

// probeAt is the discovery's outside probe asking the echo for a heartbeat's nonce on local.
func (stage exposureStage) probeAt(t *testing.T, local uint16) {
	t.Helper()
	nonce, err := stage.checker.ProbeNonce()
	if err != nil {
		t.Fatal(err)
	}
	stage.echoAt(t, nonce, local)
}

// judged is how a direct request from remote on local is judged: at home, and administering.
func (stage exposureStage) judged(t *testing.T, remote string, local uint16) (isHome, administers bool) {
	t.Helper()
	admin := auth.Principal{Capabilities: []string{"administer"}}
	handler := stage.server.markingHome(http.HandlerFunc(func(_ http.ResponseWriter, request *http.Request) {
		isHome, administers = isFromHome(request.Context()), stage.server.administersHere(request.Context(), admin)
	}))
	handler.ServeHTTP(httptest.NewRecorder(), requestTo(t, remote, "orpheum.example.com", local, true))
	return isHome, administers
}

// D593 §5: when the discovery's outside probe comes in by the house's HTTPS port, the router forwards
// the internet there, so no address is at home and nothing administers there, this machine's port
// alone staying home; the probe coming in by the away port again ends it. Each change is logged once.
func TestEchoReachability_AProbeOnTheHomePortMarksEveryAddressAway(t *testing.T) {
	t.Parallel()
	stage := newExposureStage(t, NewServer(slog.New(slog.DiscardHandler)), stageAwayPort, reachability.Parts{})
	stage.probeAt(t, stageAwayPort)
	if isHome, administers := stage.judged(t, "192.168.1.30:40000", stageHomePort); !isHome || !administers {
		t.Fatalf("with the probe on the away port, a request from home is home %v, administers %v; want both",
			isHome, administers)
	}
	stage.probeAt(t, stageHomePort)
	stage.probeAt(t, stageHomePort)
	if isHome, administers := stage.judged(t, "192.168.1.30:40000", stageHomePort); isHome || administers {
		t.Errorf("with the probe on the home port, a request from home is home %v, administers %v; want neither",
			isHome, administers)
	}
	if isHome, administers := stage.judged(t, "172.19.0.1:40000", stageThisMachinePort); !isHome || !administers {
		t.Errorf("with the probe on the home port, this machine's port is home %v, administers %v; want both",
			isHome, administers)
	}
	stage.probeAt(t, stageAwayPort)
	if isHome, _ := stage.judged(t, "192.168.1.30:40000", stageHomePort); !isHome {
		t.Error("with the probe back on the away port, a request from home is away; want home")
	}
	logs := stage.logs.String()
	if exposed, cleared := strings.Count(logs, "logEvent=homePortExposed"),
		strings.Count(logs, "logEvent=homePortNoLongerExposed"); exposed != 1 || cleared != 1 {
		t.Errorf("logged exposed %d and no longer exposed %d times; want each once:\n%s", exposed, cleared, logs)
	}
}

// roundTripperFunc is an http.RoundTripper made of a function.
type roundTripperFunc func(*http.Request) (*http.Response, error)

func (each roundTripperFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return each(request)
}

// onlyAddress resolves every name to the house's address, as a public name may inside the house.
type onlyAddress string

func (address onlyAddress) LookupHost(context.Context, string) ([]string, error) {
	return []string{string(address)}, nil
}

// D593 §5: the core's own check may rightly reach it by its public name at the house's address, on
// the home port, from inside the house: its nonce says nothing of the router, and exposes nothing.
func TestEchoReachability_TheCoresOwnCheckOnTheHomePortExposesNothing(t *testing.T) {
	t.Parallel()
	var stage exposureStage
	client := &http.Client{Transport: roundTripperFunc(func(request *http.Request) (*http.Response, error) {
		stage.echoAt(t, strings.TrimPrefix(request.URL.Path, "/api/v1"+reachability.EchoPath), stageHomePort)
		return &http.Response{StatusCode: http.StatusNoContent, Body: http.NoBody, Request: request}, nil
	})}
	stage = newExposureStage(t, NewServer(slog.New(slog.DiscardHandler)), stageAwayPort, reachability.Parts{
		Name: "orpheum.example.com", HTTP: client, Resolver: onlyAddress("192.168.1.20"),
	})
	if outcome := stage.checker.Check(t.Context()).HTTPS.Outcome; outcome != reachability.Reached {
		t.Fatalf("the core's own check = %s; want it to reach the echo", outcome)
	}
	if isHome, _ := stage.judged(t, "192.168.1.30:40000", stageHomePort); !isHome {
		t.Error("after the core's own check came in by the home port, a request from home is away; want home")
	}
}

// D593 §5: a deployment with no away port is judged by the address as before (D452 §1): the probe
// on the home port is how its router rightly reaches it, and exposes nothing.
func TestEchoReachability_WithNoAwayPortNothingIsExposed(t *testing.T) {
	t.Parallel()
	stage := newExposureStage(t, NewServer(slog.New(slog.DiscardHandler)), 0, reachability.Parts{})
	stage.probeAt(t, stageHomePort)
	if isHome, _ := stage.judged(t, "192.168.1.30:40000", stageHomePort); !isHome {
		t.Error("with no away port, a probe on the home port made a request from home away; want home")
	}
	if logs := stage.logs.String(); strings.Contains(logs, "homePortExposed") {
		t.Errorf("with no away port, the home port was logged as exposed:\n%s", logs)
	}
}

// D593 §5: while the home port answers the internet, no request is at home by its address, so none
// teaches the address at home (D452 §3, D592 §1).
func TestMarkingHome_NothingTeachesTheAddressAtHomeWhileTheHomePortIsExposed(t *testing.T) {
	t.Parallel()
	for _, isExposed := range []bool{false, true} {
		server, keeper := learningServer(t, home.AddressParts{})
		stage := newExposureStage(t, server, stageAwayPort, reachability.Parts{})
		server.SetHome(home.NewRule(home.Networks{}))
		if isExposed {
			stage.probeAt(t, stageHomePort)
		}
		request := requestTo(t, "192.168.1.30:40000", "192.168.1.20", 443, true)
		server.markingHome(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})).
			ServeHTTP(httptest.NewRecorder(), request)
		if learned := keeper.Known().Address.IsValid(); learned == isExposed {
			t.Errorf("with the home port exposed %v, a request from home taught the address at home: %v",
				isExposed, learned)
		}
	}
}

// D593 §5: the Network page's report says the home port answers the internet and the away port the
// router should forward to instead, and its Needs you holds the problem, while it does.
func TestStandingBody_SaysTheHomePortIsExposedAndWhereToForward(t *testing.T) {
	t.Parallel()
	stage := newExposureStage(t, NewServer(slog.New(slog.DiscardHandler)), stageAwayPort, reachability.Parts{})
	dependencies := &Dependencies{PortMapping: &portmap.Service{}}
	if body := stage.server.standingBody(dependencies, discovery.Status{}); body.IsHomePortExposed ||
		body.AwayPort != stageAwayPort {
		t.Errorf("before any probe, the report = exposed %v, away port %d; want not exposed, %d",
			body.IsHomePortExposed, body.AwayPort, stageAwayPort)
	}
	if items := stage.server.homePortAttention(); len(items) != 0 {
		t.Errorf("before any probe, the Network page needs %+v; want nothing", items)
	}
	stage.probeAt(t, stageHomePort)
	if body := stage.server.standingBody(dependencies, discovery.Status{}); !body.IsHomePortExposed {
		t.Error("with the probe on the home port, the report says it is not exposed")
	}
	items := stage.server.homePortAttention()
	want := AttentionItemBody{Kind: attentionHomePortExposed, IsProblem: true}
	if len(items) != 1 || items[0] != want {
		t.Errorf("with the probe on the home port, the Network page needs %+v; want %+v", items, want)
	}
}
