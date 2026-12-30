// SPDX-License-Identifier: AGPL-3.0-or-later

package guard_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// errNotAPanic is an ordinary failure, which Call answers as it is.
var errNotAPanic = errors.New("an ordinary failure")

func TestCall_AnswersAPanicAsAPanicErrorWithItsValueAndStackAndCountsIt(t *testing.T) {
	t.Parallel()
	before := guard.Recovered()
	err := guard.Call(func() error { panic("the value") })
	panicked, isPanic := guard.PanicOf(err)
	if !isPanic || panicked.Value != "the value" || !bytes.Contains(panicked.Stack, []byte("guard_test")) {
		t.Fatalf("Call of a panic = %v; want a *PanicError with the value and the stack it panicked on", err)
	}
	if guard.Recovered() <= before {
		t.Error("a recovered panic was not counted")
	}
	if err := guard.Call(func() error { return errNotAPanic }); !errors.Is(err, errNotAPanic) {
		t.Errorf("Call of an error = %v; want the error itself", err)
	}
}

func TestRun_LogsAPanicWithItsNameValueAndStackAndTheCallerGoesOn(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	if !guard.Run(t.Context(), logger, "theWork", func() { panic("the value") }) {
		t.Fatal("Run of a panic said it did not panic")
	}
	line := testutil.LineWith(t, logged.String(), "panicRecovered")
	for _, part := range []string{"level=ERROR", "work=theWork", "panicValue=\"the value\"", "stack="} {
		if !strings.Contains(line, part) {
			t.Errorf("the panic's line %q lacks %q", line, part)
		}
	}
	if guard.Run(t.Context(), logger, "theNext", func() {}) {
		t.Error("Run of work that returned said it panicked")
	}
}

func TestGo_AGoroutineThatPanicsIsLoggedAndCountedAndEndsAlone(t *testing.T) {
	t.Parallel()
	var logged testutil.Log
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	before := guard.Recovered()
	guard.Go(t.Context(), logger, "theOneShot", func() { panic("the value") })
	logged.AwaitEvent(t, "panicRecovered", "work=theOneShot")
	if guard.Recovered() <= before {
		t.Error("the goroutine's panic was not counted")
	}
}

func TestGoCall_HandsAPanicToItsWaiterAsItsFailure(t *testing.T) {
	t.Parallel()
	answered := make(chan error, 1)
	guard.GoCall(func() error { panic("the value") }, func(err error) { answered <- err })
	err := testutil.Receive(t, answered, "the work's answer")
	if panicked, isPanic := guard.PanicOf(err); !isPanic || panicked.Value != "the value" {
		t.Errorf("the waiter was handed %v; want the panic, as its failure", panicked)
	}
}

func TestAfterContext_AWorkThatPanicsOnceTheContextEndsIsLogged(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithCancel(t.Context())
	var logged testutil.Log
	guard.AfterContext(ctx, slog.New(slog.NewTextHandler(&logged, nil)), "theCloser", func() { panic("the value") })
	cancel()
	logged.AwaitEvent(t, "panicRecovered", "work=theCloser")
}

func TestAfterFunc_AWorkThatPanicsWhenItsTimeComesIsLogged(t *testing.T) {
	t.Parallel()
	var logged testutil.Log
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	guard.AfterFunc(t.Context(), logger, "theTimer", 0, func() { panic("the value") })
	logged.AwaitEvent(t, "panicRecovered", "work=theTimer")
}

func TestCallback_ALibrarysCallbackThatPanicsIsLoggedAndItsCallerGoesOn(t *testing.T) {
	t.Parallel()
	var logged testutil.Log
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	guard.Callback(t.Context(), logger, "theEvent", func() { panic("the value") })()
	logged.AwaitEvent(t, "panicRecovered", "work=theEvent")
	var heard []string
	onEach := guard.CallbackOf(t.Context(), logger, "theMessage", func(message string) {
		heard = append(heard, message)
		if message == "first" {
			panic("the value")
		}
	})
	onEach("first")
	onEach("second")
	logged.AwaitEvent(t, "panicRecovered", "work=theMessage")
	if strings.Join(heard, ",") != "first,second" {
		t.Errorf("the callback was handed %v; want each value, the one after the panic too", heard)
	}
}

// TestLoop_APanickingLoopRunsAgainAfterGrowingWaitsEachTimeAfresh checks that a loop the program
// needs that panics is called again, from the start, after waits doubling from a second, and that
// a run that lasted a minute without panicking starts the waits over.
func TestLoop_APanickingLoopRunsAgainAfterGrowingWaitsEachTimeAfresh(t *testing.T) {
	t.Parallel()
	start := time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)
	fake := clocktest.NewFake(start)
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	var calls []time.Duration
	guard.Loop(t.Context(), logger, fake, "theLoop", func(context.Context) {
		state := map[string]int{} // built again by each call, never reused half written
		calls = append(calls, fake.Now().Sub(start))
		state["calls"] = len(calls)
		switch len(calls) {
		case 4:
			fake.Advance(time.Minute) // a run that lasts a minute before it panics
			panic("after a long run")
		case 6:
			return
		default:
			panic("at once")
		}
	})
	// Waits of 1, 2 and 4 s; the fourth run lasts a minute and panics, so the waits start over: 1, 2 s.
	want := []time.Duration{0, time.Second, 3 * time.Second, 7 * time.Second, 68 * time.Second, 70 * time.Second}
	if len(calls) != len(want) {
		t.Fatalf("the loop was called at %v; want %v", calls, want)
	}
	for index := range want {
		if calls[index] != want[index] {
			t.Errorf("call %d at %s; want %s (all: %v)", index, calls[index], want[index], calls)
		}
	}
	if count := strings.Count(logged.String(), "logEvent=loopRestarting"); count != 5 {
		t.Errorf("logged %d restarts; want 5, one for each panic", count)
	}
}

func TestLoop_EndsWhenItsContextEndsWhileItWaits(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithCancel(t.Context())
	logger := slog.New(slog.NewTextHandler(&bytes.Buffer{}, nil))
	calls := 0
	guard.Loop(ctx, logger, clocktest.NewFake(time.Unix(0, 0)), "theLoop", func(context.Context) {
		calls++
		cancel()
		panic("and then the program stops")
	})
	if calls != 1 {
		t.Errorf("the loop ran %d times; want once, its context ended before its restart", calls)
	}
}

func TestGroup_WaitsForItsGuardedGoroutinesAPanicEndingOnlyItsOwn(t *testing.T) {
	t.Parallel()
	var group guard.Group
	var logged testutil.Log
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	var mutex sync.Mutex
	finished := 0
	for range 3 {
		group.Go(t.Context(), logger, "theFinisher", func() { mutex.Lock(); defer mutex.Unlock(); finished++ })
	}
	group.Go(t.Context(), logger, "thePanicker", func() { panic("the value") })
	group.Wait()
	logged.AwaitEvent(t, "panicRecovered", "work=thePanicker")
	if finished != 3 {
		t.Errorf("%d of the group's 3 others finished; want all", finished)
	}
}

// TestHandler_ARequestThatPanicsIsAnsweredAndTheNextIsServed checks that a server's request that
// panics is answered by the answer given, logged with its path, and the server serves the next.
func TestHandler_ARequestThatPanicsIsAnsweredAndTheNextIsServed(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	served := func(writer http.ResponseWriter, request *http.Request) {
		if request.URL.Path == "/panics" {
			panic("the value")
		}
		writer.WriteHeader(http.StatusNoContent)
	}
	answer := func(writer http.ResponseWriter, _ *http.Request) { writer.WriteHeader(http.StatusTeapot) }
	handler := guard.Handler(logger, "theServer", guard.PathAsSent, http.HandlerFunc(served), answer)
	panicked := httptest.NewRecorder()
	handler.ServeHTTP(panicked, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/panics", nil))
	if panicked.Code != http.StatusTeapot {
		t.Errorf("a request that panicked was answered %d; want the answer given", panicked.Code)
	}
	line := testutil.LineWith(t, logged.String(), "requestPanicked")
	if !strings.Contains(line, "path=/panics") || !strings.Contains(line, "stack=") {
		t.Errorf("the request's panic line %q lacks its path or stack", line)
	}
	next := httptest.NewRecorder()
	handler.ServeHTTP(next, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/served", nil))
	if next.Code != http.StatusNoContent {
		t.Errorf("the request after it was answered %d; want served", next.Code)
	}
}

// TestHandler_APanickingRequestsPathIsSaidAsTheServerSaysIt checks that a panicking request's path
// reaches its log line only as the server's LoggedPath says it, so a credential in it stays out
// (D891 §3).
func TestHandler_APanickingRequestsPathIsSaidAsTheServerSaysIt(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	hiding := func(path string) string { return strings.ReplaceAll(path, "theSecret", "(token)") }
	handler := guard.Handler(logger, "theServer", hiding, http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("the value")
	}), nil)
	handler.ServeHTTP(httptest.NewRecorder(),
		httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/g/theSecret/a", nil))
	line := testutil.LineWith(t, logged.String(), "requestPanicked")
	if strings.Contains(line, "theSecret") || !strings.Contains(line, "path=/g/(token)/a") {
		t.Errorf("the request's panic line %q says its path otherwise than the server's LoggedPath", line)
	}
}

func TestHandler_LetsNetHTTPsOwnAbortThrough(t *testing.T) {
	t.Parallel()
	logger := slog.New(slog.NewTextHandler(&bytes.Buffer{}, nil))
	aborting := http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) })
	handler := guard.Handler(logger, "theServer", guard.PathAsSent, aborting, nil)
	defer func() {
		//nolint:errorlint // net/http's own sentinel, as it panics
		if value := recover(); value != http.ErrAbortHandler {
			t.Errorf("an aborted request's panic = %v; want http.ErrAbortHandler let through", value)
		}
	}()
	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil))
}
