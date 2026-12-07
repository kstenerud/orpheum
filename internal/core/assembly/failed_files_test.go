// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/core/unexpected"
	"github.com/kstenerud/orpheum/internal/store/rowstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// TestProblemReports_AReportMadeByTheAssembledServerHoldsTheFilesThatFailed is the report's list of
// files that failed wired (D583 §5): Build hands the keeper the API's lister, so a file whose play
// failed is in a report a person makes.
func TestProblemReports_AReportMadeByTheAssembledServerHoldsTheFilesThatFailed(t *testing.T) {
	t.Parallel()
	parts := testParts(t)
	storetest.ExecRaw(t, parts.Database.Path(),
		rowstest.Node(rowstest.NodeSpec{ID: 1}),
		rowstest.File(rowstest.FileSpec{ID: 7, NodeID: 1, Path: "/m/x.mkv", PayloadHash: []byte{0x0a}}))
	services, err := Build(t.Context(), parts)
	if err != nil {
		t.Fatal(err)
	}
	err = services.UnknownFailures.Record(t.Context(), unexpected.Failure{
		Kind: string(jobs.KindMakeChunks), Subject: jobs.Subject(jobs.Target{FileID: 7}),
		Error: "ffmpeg: /m/x.mkv: Invalid data found", Output: "frame=0",
	})
	if err != nil {
		t.Fatal(err)
	}
	userID, err := services.API.Auth.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser})
	if err != nil {
		t.Fatal(err)
	}
	reportID, err := services.API.ProblemReports.Make(t.Context(),
		problemreport.Request{UserID: userID, Words: "it will not play", Page: "/watch/12"})
	if err != nil {
		t.Fatal(err)
	}
	rendered, err := services.API.ProblemReports.Download(t.Context(), reportID,
		problemreport.Options{Form: problemreport.FormFull})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(rendered.Whole, "The files that failed") || !strings.Contains(rendered.Whole, "| file 7 |") {
		t.Errorf("the report = %s; want file 7 among the files that failed", rendered.Whole)
	}
}

// TestProblemReports_AReportMadeByTheAssembledServerHoldsTheStrangersReports is the report's section
// of strangers' reports wired (D590 §3, D591 §2): Build hands the keeper its taker's Newest, so a
// report a stranger sent is in a report a person makes.
func TestProblemReports_AReportMadeByTheAssembledServerHoldsTheStrangersReports(t *testing.T) {
	t.Parallel()
	services, err := Build(t.Context(), testParts(t))
	if err != nil {
		t.Fatal(err)
	}
	services.API.Strangers.Take(t.Context(), "192.0.2.7",
		[]byte(`{"code":"unknown","message":"the welcome page broke","page":"/welcome","version":"v0.9.0"}`))
	userID, err := services.API.Auth.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser})
	if err != nil {
		t.Fatal(err)
	}
	reportID, err := services.API.ProblemReports.Make(t.Context(),
		problemreport.Request{UserID: userID, Words: "the welcome page", Page: "/watch/12"})
	if err != nil {
		t.Fatal(err)
	}
	rendered, err := services.API.ProblemReports.Download(t.Context(), reportID,
		problemreport.Options{Form: problemreport.FormFull})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(rendered.Whole, "## Strangers' reports") ||
		!strings.Contains(rendered.Whole, " unknown /welcome v0.9.0 the welcome page broke") {
		t.Errorf("the report = %s; want the stranger's report among the strangers' reports", rendered.Whole)
	}
}

// TestProblemReports_AReportMadeByTheAssembledServerNamesTheHouseholdsOwnServices is the household's
// own relay and discovery wired (proposals-2026-12-02 E3d): handed to the assembly, a report names
// each, here absent, with why.
func TestProblemReports_AReportMadeByTheAssembledServerNamesTheHouseholdsOwnServices(t *testing.T) {
	t.Parallel()
	services, err := Build(t.Context(), testParts(t))
	if err != nil {
		t.Fatal(err)
	}
	services.AskOwnServices(nil, nil)
	userID, err := services.API.Auth.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser})
	if err != nil {
		t.Fatal(err)
	}
	reportID, err := services.API.ProblemReports.Make(t.Context(),
		problemreport.Request{UserID: userID, Words: "it stalled", Page: "/watch/12"})
	if err != nil {
		t.Fatal(err)
	}
	rendered, err := services.API.ProblemReports.Download(t.Context(), reportID,
		problemreport.Options{Form: problemreport.FormFull})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"### own relay: absent", "no own relay is paired",
		"### own discovery: absent", "the core is enrolled with no discovery",
	} {
		if !strings.Contains(rendered.Whole, want) {
			t.Errorf("the report = %s; want %q", rendered.Whole, want)
		}
	}
}
