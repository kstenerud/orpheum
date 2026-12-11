// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"
)

// D671 §6: an admin asks what each change to the libraries' folders would do before making it; the
// answer changes nothing, and what the change would refuse of a folder is refused at body.path.
func TestLibraries_AnAdminAsksWhatAFolderChangeWouldDoBeforeMakingIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.connectNode(t, "/media")
	if created := harness.do(t, http.MethodPost, "/libraries", admin, newShows("/media/video/shows")); created.status !=
		http.StatusCreated {
		t.Fatalf("POST /libraries = %d %s", created.status, created.body)
	}
	listed := harness.do(t, http.MethodGet, "/libraries", admin, nil).body
	inner := newShows("/media/video/shows/Dark")
	inner["name"] = "Dark"
	folder := map[string]any{"nodeName": "local", "path": "/media/video/shows"}
	for _, ask := range []struct {
		method, path string
		body         any
	}{
		{http.MethodPost, "/libraries/preview", inner},
		{
			http.MethodPost, "/libraries/1/roots/preview",
			map[string]any{"nodeName": "local", "path": "/media/video/anime"},
		},
		{http.MethodPost, "/libraries/1/roots/retire/preview", folder},
		{http.MethodPost, "/libraries/1/removal/preview", nil},
	} {
		answer := harness.do(t, ask.method, ask.path, admin, ask.body)
		if answer.status != http.StatusOK || !strings.Contains(answer.body,
			`"libraries":[],"gainsReach":false,"changesKindCount":0,"isInsideOneTitle":false`) {
			t.Errorf("%s %s = %d %s; want what it would do, nothing for a library with no videos",
				ask.method, ask.path, answer.status, answer.body)
		}
	}
	wantInvalidAt(t, harness.do(t, http.MethodPost, "/libraries/1/roots/give/preview", admin,
		map[string]any{"nodeName": "local", "path": "/media/video/shows", "toLibraryId": 1}),
		http.StatusUnprocessableEntity, "body.path")
	if after := harness.do(t, http.MethodGet, "/libraries", admin, nil).body; after != listed {
		t.Errorf("GET /libraries after the previews = %s; want it unchanged, %s", after, listed)
	}
}
