// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
)

// A folder's likeness to one that moved is an admin's alone and changes nothing; a path that is not
// clean, or outside the node's roots, is refused at the query; the repoint's dry run carries the new
// folder's likeness too (file-picker.md §5).
func TestLibraries_AFoldersLikenessToOneThatMovedIsAnAdminsAndTheDryRunSaysIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.nodes.roots = []string{"/media", "/mnt/media"}
	harness.nodeBytes.mutex.Lock()
	harness.nodeBytes.files["file:/mnt/media/Film (2002).mkv"] = ""
	harness.nodeBytes.files["file:/mnt/media/other.txt"] = ""
	harness.nodeBytes.mutex.Unlock()
	asked := "/nodes/local/folders/likeness?path=/mnt/media&fromNodeName=local&fromPath=/media"
	var likeness api.FolderLikenessOutput
	harness.readJSON(t, asked, admin, &likeness.Body)
	if likeness.Body.KnownCount != 3 || likeness.Body.MatchCount != 1 || likeness.Body.ExtraCount != 1 ||
		len(likeness.Body.MissingNames) != 2 || !likeness.Body.IsComplete {
		t.Errorf("the likeness of /mnt/media = %+v; want 1 of the 3 names, 1 not known, 2 missing", likeness.Body)
	}
	wantError(t, harness.do(t, http.MethodGet, asked, harness.signInPartner(t), nil),
		http.StatusForbidden, api.CodeForbidden)
	wantInvalidAt(t, harness.do(t, http.MethodGet, strings.Replace(asked, "path=/mnt/media", "path=/mnt/../etc", 1),
		admin, nil), http.StatusUnprocessableEntity, "query")
	wantInvalidAt(t, harness.do(t, http.MethodGet, strings.Replace(asked, "path=/mnt/media", "path=/etc", 1),
		admin, nil), http.StatusUnprocessableEntity, "query.path")
	move := map[string]string{"nodeName": "local", "path": "/media", "newNodeName": "local", "newPath": "/mnt/media"}
	preview := harness.do(t, http.MethodPost, "/repoints/preview", admin, move)
	const said = `"likeness":{"knownCount":3,"matchCount":1,`
	if preview.status != http.StatusOK || !strings.Contains(preview.body, said) {
		t.Errorf("the dry run = %d %s; want the new folder's likeness, 1 of 3 names", preview.status, preview.body)
	}
}
