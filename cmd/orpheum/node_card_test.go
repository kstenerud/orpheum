// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A card an admin names for a node's VAAPI encodes reaches the running node, which starts again in
// its process and chooses by it: on the fake FFmpeg every trial works, so the node chooses NVENC with no
// card named, and VAAPI on the card named once one is, which bars the others (D599 §2).
func TestRunNode_StartsAgainAndChoosesByTheCardAnAdminNames(t *testing.T) {
	t.Parallel()
	shelved := filmOnNode(t, "nfo")
	config := shelved.config
	const hello, cardNamed = "nodeHello", "cardNamed"
	captured := newCapturedLog("ready", hello, cardNamed)
	t.Cleanup(func() {
		if t.Failed() {
			t.Log(captured.String())
		}
	})
	seams := fakeFFmpegSeams
	seams.gpus = func() []nodeproto.GPU {
		return []nodeproto.GPU{{DevicePath: "/dev/dri/renderD128"}, {DevicePath: "/dev/dri/renderD129"}}
	}
	server := startServing(t, config, captured, hello, func(ctx context.Context) error {
		return runNodeWith(ctx, config, processLog{logger: captured.logger}, seams)
	})
	token := signedInOwner(t, server, shelved.configPath)
	system := func() string {
		return requestAPI(t, http.MethodGet, server.baseURL+"/system", token, nil).body
	}
	pollUntil(t, "the node to say it chose NVENC, the first tried (D663 §1)", func() bool {
		return strings.Contains(system(), `"chosenEncoder":"h264_nvenc"`)
	})
	named := requestAPI(t, http.MethodPut, server.baseURL+"/nodes/"+config.Node.Name+"/card", token,
		map[string]string{"card": "/dev/dri/renderD129"})
	if named.status != http.StatusNoContent {
		t.Fatalf("PUT the card = %d %s; want 204", named.status, named.body)
	}
	testutil.Receive(t, captured.signals[cardNamed], "the node to start again for the card named")
	pollUntil(t, "the node to say it chose VAAPI on the card named", func() bool {
		got := system()
		return strings.Contains(got, `"chosenEncoder":"h264_vaapi"`) &&
			strings.Contains(got, `"chosenCard":"/dev/dri/renderD129"`) &&
			strings.Contains(got, `"cardChosenBy":"/dev/dri/renderD129"`)
	})
	if stopped := server.stop(); stopped != nil {
		t.Errorf("serve returned %v", stopped)
	}
}
