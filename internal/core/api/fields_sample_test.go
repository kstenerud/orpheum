// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// A film played as it is whose report drops more than a tenth of its frames with its buffer full
// queues a sample of its picture's fields where it stands, at a play's priority (D676 §2–§3).
func TestReport_ADirectPlayDroppingFramesWithItsBufferFullAsksForAFieldSample(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	if playing.Delivery != "direct" {
		t.Fatalf("film 1 plays %s; want it played as it is", playing.Delivery)
	}
	body := reportBody(1, 10_000, 0)
	body["totalFrames"], body["droppedFrames"] = 240, 60
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
		t.Fatalf("the report: %d %s", answer.status, answer.body)
	}
	all, err := harness.cache.Read().ListJobs(t.Context(), cachegen.ListJobsParams{MaxRows: 100})
	if err != nil {
		t.Fatal(err)
	}
	var asked []string
	for _, job := range all {
		if job.Kind == string(jobs.KindSampleFields) && job.FileID != nil && *job.FileID == 1 {
			asked = append(asked, job.ArgsJSON)
		}
	}
	if len(asked) != 1 || asked[0] != `{"positionMs":10000}` {
		t.Errorf("the field samples asked of film 1 are %q; want one at 10 s", asked)
	}
	harness.logs.AwaitEvent(t, "fieldSampleAsked", `"fileId":1`)
}
