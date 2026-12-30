// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
)

// The operations of a restore onto a new server (file-picker.md §9.4).
var setupRestorePaths = []string{
	"/setup/backups/places", "/setup/backups/folder", "/setup/backups/check",
	"/setup/backups/cancel", "/setup/backups/restore",
}

// A new server, with no account yet, lists its backups, checks one, ends a check and asks for a
// restore by the setup code alone: the order waits, the server is told to exit, and the setup code is
// gone with the order, so no first admin is made before the restart (file-picker.md §9.4).
func TestSetupRestore_ANewServerRestoresABackupByTheSetupCode(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	name := harness.backupFromAnotherServer(t)
	code, err := harness.authService.EnsureSetupCode(t.Context(), harness.setupCodes)
	if err != nil {
		t.Fatal(err)
	}

	harness.wantSetupFoldersBrowsed(t, code, name)
	check := harness.checkForSetupRestore(t, code, name)
	if ended := harness.do(t, http.MethodPost, "/setup/backups/cancel", "",
		map[string]string{"setupCode": code, "checkId": check.Body.CheckID}); ended.status != http.StatusNoContent {
		t.Fatalf("POST /setup/backups/cancel = %d %s; want 204", ended.status, ended.body)
	}
	wantError(t, harness.do(t, http.MethodPost, "/setup/backups/restore", "",
		map[string]string{"setupCode": code, "checkId": check.Body.CheckID}), http.StatusNotFound, api.CodeCheckExpired)

	check = harness.checkForSetupRestore(t, code, name)
	asked := harness.do(t, http.MethodPost, "/setup/backups/restore", "",
		map[string]string{"setupCode": code, "checkId": check.Body.CheckID})
	if asked.status != http.StatusAccepted || !strings.Contains(asked.body, `"restoreId":"`) {
		t.Fatalf("POST /setup/backups/restore = %d %s; want 202 with its restoreId", asked.status, asked.body)
	}
	if exits := harness.restoreExits.Load(); exits != 1 {
		t.Errorf("after a restore was asked the server was told to exit %d times; want once", exits)
	}
	if isWaiting, waitErr := backup.RestoreWaits(harness.directories); waitErr != nil || !isWaiting {
		t.Errorf("after a restore was asked, an order waits = %t, %v; want one", isWaiting, waitErr)
	}
	if harness.setupCodes.Code != "" {
		t.Error("the setup code outlived the restore's order: a first admin could be made before the restart")
	}
	wantError(t, harness.do(t, http.MethodPost, "/setup", "",
		map[string]string{"setupCode": code, "name": "intruder", "password": "x"}), http.StatusConflict,
		api.CodeConflict)
}

// wantSetupFoldersBrowsed browses by the setup code: the places, the backups folder holding name, the
// folder above it, as an admin's is (D888), and a step up refused.
func (harness testHarness) wantSetupFoldersBrowsed(t *testing.T, code, name string) {
	t.Helper()
	listed := harness.do(t, http.MethodPost, "/setup/backups/places", "", map[string]string{"setupCode": code})
	var places api.RestorePlacesOutput
	if err := json.Unmarshal([]byte(listed.body), &places.Body); err != nil || listed.status != http.StatusOK {
		t.Fatalf("POST /setup/backups/places = %d %s", listed.status, listed.body)
	}
	if len(places.Body.Places) != 1 || len(places.Body.BackupEndings) == 0 {
		t.Fatalf("the places listed = %+v; want the backups and a backup's endings", places.Body)
	}
	backups := places.Body.Places[0].Directory
	if folder := harness.setupRestoreFolder(t, code, backups); len(folder.Files) != 1 || folder.Files[0] != name {
		t.Fatalf("the backups folder listed = %+v; want it holding %s", folder, name)
	}
	if above := harness.setupRestoreFolder(t, code, filepath.Dir(backups)); !slices.Contains(above.Folders,
		filepath.Base(backups)) {
		t.Errorf("the folder above the backups = %+v; want it listed, as an admin's is (D888)", above)
	}
	refused := harness.do(t, http.MethodPost, "/setup/backups/folder", "",
		map[string]string{"setupCode": code, "path": backups + "/../persistent"})
	if refused.status != http.StatusUnprocessableEntity || !strings.Contains(refused.body, "body.path") {
		t.Errorf("a folder by a .. step = %d %s; want 422 at body.path", refused.status, refused.body)
	}
}

// A wrong setup code is refused before any file is looked at, a name that is no file and a name that is
// a path alike, and counts in a limit of its own, past which the right code is refused too.
func TestSetupRestore_AWrongCodeIsRefusedBeforeAnyFileAndIsLimited(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	name := harness.backupFromAnotherServer(t)
	code, err := harness.authService.EnsureSetupCode(t.Context(), harness.setupCodes)
	if err != nil {
		t.Fatal(err)
	}
	backups := harness.directories.BackupDirectory()
	for _, unchecked := range []string{
		"no-such-file", backups + "/../persistent/persistent.db",
		filepath.Join(backups, name),
	} {
		wantError(t, harness.do(t, http.MethodPost, "/setup/backups/check", "",
			map[string]string{"setupCode": "AAAA-AAAA-AAAA", "path": unchecked}),
			http.StatusForbidden, api.CodeForbidden)
	}
	wantError(t, harness.do(t, http.MethodPost, "/setup/backups/folder", "",
		map[string]string{"setupCode": "AAAA-AAAA-AAAA", "path": "/"}), http.StatusForbidden, api.CodeForbidden)
	restoreDirectory := instancedir.RestoreDirectoryBeside(harness.directories.PersistentDirectory())
	if copies, readErr := os.ReadDir(restoreDirectory); readErr != nil || len(copies) != 0 {
		t.Errorf("after wrong codes the restore directory holds %v, %v; want no check's copy", copies, readErr)
	}
	for tries := 0; ; tries++ {
		wrong := harness.do(t, http.MethodPost, "/setup/backups/places", "",
			map[string]string{"setupCode": "AAAA-AAAA-AAAA"})
		if wrong.status == http.StatusTooManyRequests {
			break
		}
		if wrong.status != http.StatusForbidden || tries > 50 {
			t.Fatalf("wrong setup code %d = %d %s; want 403 until the limit, then 429", tries, wrong.status, wrong.body)
		}
	}
	wantError(t, harness.do(t, http.MethodPost, "/setup/backups/check", "",
		map[string]string{"setupCode": code, "path": filepath.Join(backups, name)}),
		http.StatusTooManyRequests, api.CodeRateLimited)
	if exits := harness.restoreExits.Load(); exits != 0 {
		t.Errorf("wrong setup codes told the server to exit %d times", exits)
	}
}

// Once any account exists, each operation refuses, the setup code it was asked with being the old one.
func TestSetupRestore_EachRefusesOnceAnAccountExists(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	name := harness.backupFromAnotherServer(t)
	code, err := harness.authService.EnsureSetupCode(t.Context(), harness.setupCodes)
	if err != nil {
		t.Fatal(err)
	}
	check := harness.checkForSetupRestore(t, code, name)
	harness.createAdminAndSignIn(t)
	backups := harness.directories.BackupDirectory()
	for path, body := range map[string]map[string]string{
		"/setup/backups/places":  {"setupCode": code},
		"/setup/backups/folder":  {"setupCode": code, "path": backups},
		"/setup/backups/check":   {"setupCode": code, "path": filepath.Join(backups, name)},
		"/setup/backups/cancel":  {"setupCode": code, "checkId": check.Body.CheckID},
		"/setup/backups/restore": {"setupCode": code, "checkId": check.Body.CheckID},
	} {
		wantError(t, harness.do(t, http.MethodPost, path, "", body), http.StatusConflict, api.CodeConflict)
	}
	if exits := harness.restoreExits.Load(); exits != 0 {
		t.Errorf("a restore by the setup code after the first account told the server to exit %d times", exits)
	}
}

// The setup code is taken from the body alone, never the address, where logs and history keep it.
func TestSetupRestore_TheCodeIsNeverTakenFromTheAddress(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	code, err := harness.authService.EnsureSetupCode(t.Context(), harness.setupCodes)
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range setupRestorePaths {
		asked := harness.do(t, http.MethodPost, path+"?setupCode="+code, "", map[string]string{})
		if asked.status != http.StatusUnprocessableEntity || !strings.Contains(asked.body, "setupCode") {
			t.Errorf("POST %s with the code in the address = %d %s; want 422 for the body's missing setupCode",
				path, asked.status, asked.body)
		}
	}
}

// backupFromAnotherServer makes a backup on another server and puts it in this one's backups, as a
// person moving to a new server does; it is the backup's name.
func (harness testHarness) backupFromAnotherServer(t *testing.T) string {
	t.Helper()
	other := newHarness(t)
	admin := other.createAdminAndSignIn(t)
	other.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	other.runBackups(t)
	name := other.listBackups(t, admin).Backups[0].Name
	contents, err := os.ReadFile(filepath.Join(other.directories.BackupDirectory(), name))
	if err != nil {
		t.Fatal(err)
	}
	destination := filepath.Join(harness.directories.BackupDirectory(), filepath.Base(name))
	if err = os.WriteFile(destination, contents, 0o600); err != nil { //nolint:gosec // a plain name, as listed
		t.Fatal(err)
	}
	return name
}

// setupRestoreFolder lists path for a restore's picker by the setup code, wanting it listed.
func (harness testHarness) setupRestoreFolder(t *testing.T, code, path string) api.RestoreFolderBody {
	t.Helper()
	listed := harness.do(t, http.MethodPost, "/setup/backups/folder", "",
		map[string]string{"setupCode": code, "path": path})
	var folder api.RestoreFolderBody
	if err := json.Unmarshal([]byte(listed.body), &folder); err != nil || listed.status != http.StatusOK {
		t.Fatalf("POST /setup/backups/folder of %s = %d %s", path, listed.status, listed.body)
	}
	return folder
}

// checkForSetupRestore checks name, in the backups, for a restore by the setup code, and is the check's
// facts.
func (harness testHarness) checkForSetupRestore(t *testing.T, code, name string) api.CheckRestoreOutput {
	t.Helper()
	checked := harness.do(t, http.MethodPost, "/setup/backups/check", "",
		map[string]string{"setupCode": code, "path": filepath.Join(harness.directories.BackupDirectory(), name)})
	var check api.CheckRestoreOutput
	if err := json.Unmarshal([]byte(checked.body), &check.Body); err != nil || checked.status != http.StatusOK {
		t.Fatalf("POST /setup/backups/check = %d %s", checked.status, checked.body)
	}
	return check
}
