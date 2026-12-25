// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/build"
)

// checkSentence fails a finding without a short sentence for a person, one ending in a full stop and
// holding no path (D837 §3, D831 §5).
func checkSentence(t *testing.T, finding api.FindingBody) {
	t.Helper()
	if finding.Sentence == "" || !strings.HasSuffix(finding.Sentence, ".") ||
		strings.Contains(finding.Sentence, "/") || len(finding.Sentence) > 100 {
		t.Errorf("%q (%s) says %q; want one short sentence, with no path", finding.Check, finding.Verdict,
			finding.Sentence)
	}
}

// Every check's finding, well or not, gives a person a short sentence (D837 §3).
func TestFinding_EveryCheckSaysWhatItFoundInASentence(t *testing.T) {
	t.Parallel()
	gpu := []nodeproto.GPU{{DevicePath: "/dev/dri/renderD128", NoAccessReason: "permission denied"}}
	full := nodeproto.PreparedUsage{UsedBytes: 200, BudgetBytes: 100, DiskUsedPercent: 99, DiskUsedLimitPercent: 95}
	roomy := nodeproto.PreparedUsage{UsedBytes: 1, BudgetBytes: 100, DiskUsedLimitPercent: 95}
	hairpin := rtcapi.Hairpin{LastAt: time.Unix(1, 0), Client: "11.22.33.144", Count: 1}
	waits := []nodeproto.Device{{MountPaths: []string{"/m"}, WhenGone: nodeproto.ShareWaitsForever}}
	passed := []nodeproto.Device{{MountPaths: []string{"/m"}, WhenGone: nodeproto.ShareMayWaitForever}}
	findings := []api.FindingBody{
		api.ShareFinding("local", nil),
		api.ShareFinding("local", waits),
		api.ShareFinding("local", passed),
		api.FilmReadingFinding("local", nodeproto.Hardware{ReadsFilmsThroughNode: true}),
		api.FilmReadingFinding("local", nodeproto.Hardware{}),
		api.PreparedFinding("local", roomy),
		api.PreparedFinding("local", full),
		api.ConfinementFinding("node local", []nodeproto.Confinement{{Mechanism: "landlock", IsInForce: true}}),
		api.ConfinementFinding("this machine", nil),
		api.HairpinFinding(rtcapi.Hairpin{}, false),
		api.HairpinFinding(hairpin, true),
		api.HardwareFinding("local", nodeproto.Hardware{ChosenEncoder: "h264_vaapi"}),
		api.HardwareFinding("local", nodeproto.Hardware{ChosenEncoder: "x264"}),
		api.HardwareFinding("local", nodeproto.Hardware{GPUs: gpu, ChosenEncoder: "x264"}),
		api.NodeBuildFinding("local", build.Provenance{Version: "v1"}, build.Provenance{Version: "v1"}),
		api.NodeBuildFinding("local", build.Provenance{Version: "v1"}, build.Provenance{Version: "v2"}),
	}
	for _, finding := range findings {
		checkSentence(t, finding)
	}
}

// The findings GET /system lists, the artwork cache's and the places' among them, each carry a
// sentence (D837 §3).
func TestSystem_EachFindingCarriesASentence(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media/films")
	got := harness.do(t, http.MethodGet, "/system", admin, nil)
	if got.status != http.StatusOK {
		t.Fatalf("GET /system = %d %s", got.status, got.body)
	}
	var system struct {
		Findings []api.FindingBody `json:"findings"`
	}
	if err := json.Unmarshal([]byte(got.body), &system); err != nil {
		t.Fatal(err)
	}
	if len(system.Findings) < 3 {
		t.Fatalf("the findings are %+v; want the artwork cache's, the places' and the node's", system.Findings)
	}
	for _, finding := range system.Findings {
		checkSentence(t, finding)
	}
}

// A GPU the node's user cannot open is named for what it is, not by its device path, and the System
// page, gone, is not named (D831 §5, D837).
func TestHardwareFinding_TheActionHoldsNoDevicePath(t *testing.T) {
	t.Parallel()
	blocked := api.HardwareFinding("local", nodeproto.Hardware{
		GPUs:          []nodeproto.GPU{{DevicePath: "/dev/dri/renderD128", NoAccessReason: "permission denied"}},
		ChosenEncoder: "x264",
	})
	if strings.Contains(blocked.Action, "/dev/") || strings.Contains(blocked.Action, "System page") ||
		!strings.Contains(blocked.Action, "render or video") {
		t.Errorf("the action is %q; want the group to join, with no device path", blocked.Action)
	}
}
