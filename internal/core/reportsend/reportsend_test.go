// SPDX-License-Identifier: AGPL-3.0-or-later

package reportsend_test

import (
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/reportsend"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
)

// fakeConnect answers every report with status, header and body, and keeps what it was sent.
type fakeConnect struct {
	status int
	header http.Header
	body   string
	// got is the last request's body; gotPath its method and path, gotType its content type.
	got              map[string]string
	gotPath, gotType string
}

func (fake *fakeConnect) serve(writer http.ResponseWriter, request *http.Request) {
	fake.gotPath, fake.gotType = request.Method+" "+request.URL.Path, request.Header.Get("Content-Type")
	raw, _ := io.ReadAll(request.Body) //nolint:errcheck // a test's fake
	fake.got = map[string]string{}
	_ = json.Unmarshal(raw, &fake.got) //nolint:errcheck // a test's fake
	maps.Copy(writer.Header(), fake.header)
	writer.WriteHeader(fake.status)
	_, _ = writer.Write([]byte(fake.body)) //nolint:errcheck // a test's fake
}

func senderTo(t *testing.T, fake *fakeConnect) *reportsend.Sender {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(fake.serve))
	t.Cleanup(server.Close)
	client, err := outbound.NewClient(5*time.Second, "test")
	if err != nil {
		t.Fatal(err)
	}
	sender, err := reportsend.New(client, server.URL+"/", "v1.2.3")
	if err != nil {
		t.Fatal(err)
	}
	return sender
}

func TestSend_PostsTheReportAsConnectsContractNamesIt(t *testing.T) {
	fake := &fakeConnect{status: http.StatusCreated, body: `{"id":"r-17"}`}
	id, err := senderTo(t, fake).Send(t.Context(), reportsend.KindFiling, "# a report\n")
	if err != nil || id != "r-17" {
		t.Fatalf("sent: %q, %v; want r-17", id, err)
	}
	if fake.gotPath != "POST /reports/v1" || fake.gotType != "application/json" {
		t.Errorf("sent as %q, %q; want POST /reports/v1, application/json", fake.gotPath, fake.gotType)
	}
	want := map[string]string{"kind": "filing", "version": "v1.2.3", "markdown": "# a report\n"}
	for key, value := range want {
		if fake.got[key] != value {
			t.Errorf("sent %s %q, want %q", key, fake.got[key], value)
		}
	}
}

func TestSend_SaysWhatEachOfConnectsAnswersMeans(t *testing.T) {
	cases := []struct {
		name    string
		fake    fakeConnect
		want    error
		waitFor time.Duration
	}{
		{name: "too large", fake: fakeConnect{status: http.StatusRequestEntityTooLarge}, want: reportsend.ErrTooLarge},
		{
			name: "rate limited", fake: fakeConnect{status: http.StatusTooManyRequests, header: http.Header{
				"Retry-After": {"120"},
			}},
			waitFor: 2 * time.Minute,
		},
		{
			name: "queue full", fake: fakeConnect{status: http.StatusServiceUnavailable, header: http.Header{
				"Retry-After": {"30"},
			}},
			waitFor: 30 * time.Second,
		},
		{name: "a wait unnamed", fake: fakeConnect{status: http.StatusTooManyRequests}, waitFor: time.Minute},
		{name: "malformed", fake: fakeConnect{status: http.StatusBadRequest}, want: reportsend.ErrMalformed},
		{name: "anything else", fake: fakeConnect{status: http.StatusInternalServerError}, want: reportsend.ErrFailed},
		{
			name: "a 201 with no id", fake: fakeConnect{status: http.StatusCreated, body: `{}`},
			want: reportsend.ErrFailed,
		},
	}
	for _, each := range cases {
		t.Run(each.name, func(t *testing.T) {
			_, err := senderTo(t, &each.fake).Send(t.Context(), reportsend.KindProblem, "words")
			if each.waitFor > 0 {
				later, isLater := errors.AsType[*reportsend.TryLaterError](err)
				if !isLater || later.RetryAfter != each.waitFor {
					t.Fatalf("got %v; want try later in %s", err, each.waitFor)
				}
				return
			}
			if !errors.Is(err, each.want) {
				t.Fatalf("got %v; want %v", err, each.want)
			}
		})
	}
}

func TestSend_RefusesAReportPastWhatConnectTakesUnsent(t *testing.T) {
	fake := &fakeConnect{status: http.StatusCreated, body: `{"id":"r-1"}`}
	_, err := senderTo(t, fake).Send(t.Context(), reportsend.KindBugreport,
		strings.Repeat("x", reportsend.MostBytes+1))
	if !errors.Is(err, reportsend.ErrTooLarge) || fake.gotPath != "" {
		t.Fatalf("got %v, sent %q; want ErrTooLarge, nothing sent", err, fake.gotPath)
	}
}

func TestSend_AConnectNotReachedFailsWithoutQuotingTheReport(t *testing.T) {
	server := httptest.NewServer(http.NotFoundHandler())
	base := server.URL
	server.Close()
	client, err := outbound.NewClient(5*time.Second, "test")
	if err != nil {
		t.Fatal(err)
	}
	sender, err := reportsend.New(client, base, "v1")
	if err != nil {
		t.Fatal(err)
	}
	_, err = sender.Send(t.Context(), reportsend.KindProblem, "the words of a report")
	if !errors.Is(err, reportsend.ErrFailed) || strings.Contains(err.Error(), "the words of a report") {
		t.Fatalf("got %v; want ErrFailed, the report unquoted", err)
	}
}

func TestNew_RefusesAnAddressThatIsNotAWebOne(t *testing.T) {
	for _, base := range []string{"", "api.example.com", "ftp://api.example.com", "https://a.example?x=1"} {
		if _, err := reportsend.New(&http.Client{}, base, "v1"); err == nil {
			t.Errorf("New(%q) took it", base)
		}
	}
}

func TestDigest_IsTheTextsSHA256InHex(t *testing.T) {
	const emptys = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	if got := reportsend.Digest(""); got != emptys {
		t.Fatalf("Digest(\"\") = %s, want %s", got, emptys)
	}
	if reportsend.Digest("a") == reportsend.Digest("b") {
		t.Fatal("two texts have one digest")
	}
}
