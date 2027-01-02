// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/reportsend"
)

// fakeConnect is the project's Connect, as the API's tests send reports to it (D920 §5): it answers
// each report as a test sets it, 201 and an id unless told otherwise, and keeps each it was sent.
type fakeConnect struct {
	*httptest.Server

	mutex  sync.Mutex
	status int
	header http.Header
	sent   []map[string]string
}

func newFakeConnect(t *testing.T) *fakeConnect {
	t.Helper()
	fake := &fakeConnect{status: http.StatusCreated}
	fake.Server = httptest.NewServer(http.HandlerFunc(fake.answer))
	t.Cleanup(fake.Close)
	return fake
}

func (fake *fakeConnect) answer(writer http.ResponseWriter, request *http.Request) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	raw, _ := io.ReadAll(request.Body) //nolint:errcheck // a test's fake
	var body map[string]string
	_ = json.Unmarshal(raw, &body) //nolint:errcheck // a test's fake
	body["at"] = request.Method + " " + request.URL.Path
	fake.sent = append(fake.sent, body)
	maps.Copy(writer.Header(), fake.header)
	writer.WriteHeader(fake.status)
	if fake.status == http.StatusCreated {
		id := `{"id":"r-` + strconv.Itoa(len(fake.sent)) + `"}`
		_, _ = writer.Write([]byte(id)) //nolint:errcheck // a test's fake
	}
}

// answering has the fake answer every report with status and header from now on.
func (fake *fakeConnect) answering(status int, header http.Header) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.status, fake.header = status, header
}

// reports is every report the fake was sent.
func (fake *fakeConnect) reports() []map[string]string {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	return append([]map[string]string(nil), fake.sent...)
}

// previewed is GET path's sent report, as an admin reads it before sending it.
func previewed(t *testing.T, harness testHarness, path, token string) api.SentReportBody {
	t.Helper()
	got := harness.do(t, http.MethodGet, path, token, nil)
	var sent api.SentReportBody
	if err := json.Unmarshal([]byte(got.body), &sent); err != nil || got.status != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, got.status, got.body)
	}
	return sent
}

// wantHiddenAndKept fails the test when markdown shows one of hidden or leaves out one of kept.
func wantHiddenAndKept(t *testing.T, markdown string, hidden, kept []string) {
	t.Helper()
	for _, each := range hidden {
		if strings.Contains(markdown, each) {
			t.Errorf("the sent report shows %q:\n%s", each, markdown)
		}
	}
	for _, each := range kept {
		if !strings.Contains(markdown, each) {
			t.Errorf("the sent report leaves out %q:\n%s", each, markdown)
		}
	}
}

// An admin reads a filing report as it would be sent, people's names, e-mail addresses and public
// IP addresses tagged and all else as it is, and sends exactly that text, by its digest; a digest of
// another text is refused unsent, and no one else may read or send it (D920 §2, §3).
func TestReportSend_AnAdminSendsAFilingReportExactlyAsShown(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	person := signInPartner(t, harness)
	harness.shelve(t)
	made := harness.do(t, http.MethodPost, "/items/20/filing-report", admin, nil)
	var report api.FilingReportBody
	if err := json.Unmarshal([]byte(made.body), &report); err != nil || made.status != http.StatusCreated {
		t.Fatalf("POST /items/20/filing-report = %d %s", made.status, made.body)
	}
	written := "# Filed wrongly: Brass Arena\nAsked by partner, partner@example.com, from 203.0.113.9; " +
		"the server is 192.168.1.20.\n- `/m/Brass Arena/a.mkv`\n"
	if err := os.WriteFile(report.Path, []byte(written), 0o600); err != nil {
		t.Fatal(err)
	}
	path := "/filing-reports/" + report.Name
	sent := previewed(t, harness, path+"/sent", admin)
	wantHiddenAndKept(t, sent.Markdown, []string{"partner", "203.0.113.9"},
		[]string{"Brass Arena", "192.168.1.20", "`/m/Brass Arena/a.mkv`", "user:", "email:"})
	if sent.Digest != reportsend.Digest(sent.Markdown) || sent.SendsTo != harness.connect.URL+reportsend.ReportsPath {
		t.Errorf("shown with digest %s, sending to %s", sent.Digest, sent.SendsTo)
	}
	if got := harness.do(t, http.MethodGet, path+"/sent", person, nil); got.status != http.StatusForbidden {
		t.Errorf("GET %s/sent by a person not an admin = %d", path, got.status)
	}
	send := map[string]string{"digest": sent.Digest}
	if got := harness.do(t, http.MethodPost, path+"/send", person, send); got.status != http.StatusForbidden {
		t.Errorf("POST %s/send by a person not an admin = %d", path, got.status)
	}
	wantError(t, harness.do(t, http.MethodPost, path+"/send", admin,
		map[string]string{"digest": reportsend.Digest("another text")}), http.StatusConflict, api.CodeStale)
	if len(harness.connect.reports()) != 0 {
		t.Fatal("a send naming another text's digest was sent")
	}
	got := harness.do(t, http.MethodPost, path+"/send", admin, map[string]string{"digest": sent.Digest})
	if got.status != http.StatusOK || !strings.Contains(got.body, `"id":"r-1"`) {
		t.Fatalf("POST %s/send = %d %s; want Connect's id", path, got.status, got.body)
	}
	reports := harness.connect.reports()
	if len(reports) != 1 || reports[0]["kind"] != "filing" || reports[0]["markdown"] != sent.Markdown ||
		reports[0]["at"] != "POST /reports/v1" {
		t.Fatalf("Connect was sent %v; want the text shown, once, as a filing report", reports)
	}
}

// A problem report is sent in its sent form, exactly as the admin read it (D920 §1, §2).
func TestReportSend_AnAdminSendsAProblemReportExactlyAsShown(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	person := signInPartner(t, harness)
	path := "/problem-reports/" + strconv.FormatInt(makeProblemReport(t, harness, person), 10)
	sent := previewed(t, harness, path+"/sent", admin)
	if !strings.Contains(sent.Markdown, problemReportWords) || strings.Contains(sent.Markdown, "partner") ||
		!strings.Contains(sent.Markdown, "Sent to the Orpheum project") {
		t.Errorf("the sent problem report is not its sent form:\n%s", sent.Markdown)
	}
	got := harness.do(t, http.MethodPost, path+"/send", admin, map[string]string{"digest": sent.Digest})
	if got.status != http.StatusOK {
		t.Fatalf("POST %s/send = %d %s", path, got.status, got.body)
	}
	reports := harness.connect.reports()
	if len(reports) != 1 || reports[0]["kind"] != "problem" || reports[0]["markdown"] != sent.Markdown {
		t.Fatalf("Connect was sent %v; want the text shown, as a problem report", reports)
	}
}

// Each of Connect's refusals is a problem a page has words for: asked to wait, with how long; too
// large; refused; not sent (D920 §5).
func TestReportSend_EachOfConnectsRefusalsIsAProblemThePageSays(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	path := "/problem-reports/" + strconv.FormatInt(makeProblemReport(t, harness, admin), 10)
	digest := map[string]string{"digest": previewed(t, harness, path+"/sent", admin).Digest}
	for _, each := range []struct {
		status int
		header http.Header
		code   api.Code
		detail string
	}{
		{http.StatusTooManyRequests, http.Header{"Retry-After": {"90"}}, api.CodeRateLimited, `"retryAfterMs":90000`},
		{http.StatusServiceUnavailable, http.Header{"Retry-After": {"3"}}, api.CodeRateLimited, `"retryAfterMs":3000`},
		{http.StatusRequestEntityTooLarge, nil, api.CodeProviderError, `"reason":"tooLarge"`},
		{http.StatusBadRequest, nil, api.CodeProviderError, `"reason":"refused"`},
		{http.StatusBadGateway, nil, api.CodeProviderError, `"reason":"unavailable"`},
	} {
		harness.connect.answering(each.status, each.header)
		got := harness.do(t, http.MethodPost, path+"/send", admin, digest)
		wantError(t, got, http.StatusServiceUnavailable, each.code)
		if !strings.Contains(got.body, each.detail) {
			t.Errorf("Connect's %d was answered %s; want %s in it", each.status, got.body, each.detail)
		}
	}
}
