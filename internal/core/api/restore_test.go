// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/home"
)

// An admin lists the places a restore may take a backup from, checks one, and asks for its restore by
// their own password: the order waits, the server is told to exit, and the check is gone; a wrong
// password, a check the server no longer holds and a file that is not a backup are refused, each as
// file-picker.md §9.2 names it.
func TestRestore_AnAdminChecksABackupAndAsksForItsRestore(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)

	name := harness.backupToRestore(t, admin)
	wantError(t, harness.do(t, http.MethodPost, "/backups/restore/check", admin,
		map[string]string{"path": filepath.Join(harness.directories.BackupDirectory(), "notes.txt")}),
		http.StatusUnprocessableEntity, api.CodeNotABackup)

	check := harness.checkForRestore(t, admin, name)
	if check.Body.CheckID == "" || check.Body.Name != name || check.Body.SizeBytes <= 0 || check.Body.Summary == "" {
		t.Errorf("the check's facts = %+v; want its id, the file's name and size, and what it does", check.Body)
	}
	wrong := harness.do(t, http.MethodPost, "/backups/restore", admin,
		map[string]string{"checkId": check.Body.CheckID, "ownPassword": "not-it"})
	if wrong.status != http.StatusUnprocessableEntity || !strings.Contains(wrong.body, "body.ownPassword") {
		t.Errorf("a restore by a wrong password = %d %s; want 422 at body.ownPassword", wrong.status, wrong.body)
	}
	wantError(t, harness.do(t, http.MethodPost, "/backups/restore", admin,
		map[string]string{"checkId": "not-a-check", "ownPassword": "owner-password"}), http.StatusNotFound,
		api.CodeCheckExpired)
	if exits := harness.restoreExits.Load(); exits != 0 {
		t.Fatalf("the server was told to exit %d times before a restore was asked", exits)
	}

	asked := harness.do(t, http.MethodPost, "/backups/restore", admin,
		map[string]string{"checkId": check.Body.CheckID, "ownPassword": "owner-password"})
	if asked.status != http.StatusAccepted || !strings.Contains(asked.body, `"restoreId":"`) {
		t.Fatalf("POST /backups/restore = %d %s; want 202 with its restoreId", asked.status, asked.body)
	}
	if exits := harness.restoreExits.Load(); exits != 1 {
		t.Errorf("after a restore was asked the server was told to exit %d times; want once", exits)
	}
	if isWaiting, err := backup.RestoreWaits(harness.directories); err != nil || !isWaiting {
		t.Errorf("after a restore was asked, an order waits = %t, %v; want one", isWaiting, err)
	}
	wantError(t, harness.do(t, http.MethodDelete, "/backups/restore/check/"+check.Body.CheckID, admin, nil),
		http.StatusNotFound, api.CodeCheckExpired)
}

// An admin ends a check, which removes its copy; the check can then not be restored.
func TestRestore_AnEndedCheckIsNotRestored(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	name := harness.listBackups(t, admin).Backups[0].Name
	check := harness.checkForRestore(t, admin, name)
	if ended := harness.do(t, http.MethodDelete, "/backups/restore/check/"+check.Body.CheckID, admin,
		nil); ended.status != http.StatusNoContent {
		t.Fatalf("DELETE the check = %d %s; want 204", ended.status, ended.body)
	}
	wantError(t, harness.do(t, http.MethodPost, "/backups/restore", admin,
		map[string]string{"checkId": check.Body.CheckID, "ownPassword": "owner-password"}), http.StatusNotFound,
		api.CodeCheckExpired)
	if exits := harness.restoreExits.Load(); exits != 0 {
		t.Errorf("an ended check's restore told the server to exit %d times", exits)
	}
}

// A check asked from away of a backup whose settings have administering from away off says that the
// admin may be locked out until at home; asked from home, it does not (D866, file-picker.md §9.3).
func TestRestore_ACheckFromAwaySaysTheAdminMayBeLockedOut(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.server.SetHome(home.Listed(netip.MustParsePrefix("127.0.0.0/8"), netip.MustParsePrefix("::1/128")))
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	name := harness.listBackups(t, admin).Backups[0].Name
	if check := harness.checkForRestore(t, admin, name); check.Body.MayLockOutFromAway || check.Body.IsReachChanged {
		t.Errorf("a check from home of the server's own backup = %+v; want no warning", check.Body)
	}
	if set := harness.do(t, http.MethodPut, "/config", admin, map[string]any{
		"valuesByKey": map[string]any{"shouldAdministerFromAway": true},
	}); set.status != http.StatusOK {
		t.Fatalf("turning shouldAdministerFromAway on: PUT /config = %d %s", set.status, set.body)
	}
	harness.server.SetHome(home.Listed(netip.MustParsePrefix("192.168.1.0/24")))
	if check := harness.checkForRestore(t, admin, name); !check.Body.MayLockOutFromAway {
		t.Errorf("a check from away of a backup with administering from away off = %+v; want the warning",
			check.Body)
	}
}

// backupToRestore lists the places a restore's picker opens at, wants the backups alone and a backup's
// endings, lists the backups folder, holding the admin's one backup, and puts a file that is not a
// backup beside it; it is the backup's name.
func (harness testHarness) backupToRestore(t *testing.T, admin string) string {
	t.Helper()
	listed := harness.do(t, http.MethodGet, "/backups/places", admin, nil)
	var places api.RestorePlacesOutput
	if err := json.Unmarshal([]byte(listed.body), &places.Body); err != nil || listed.status != http.StatusOK {
		t.Fatalf("GET /backups/places = %d %s", listed.status, listed.body)
	}
	if len(places.Body.Places) != 1 || places.Body.Places[0].Place != backup.PlaceBackups ||
		places.Body.Places[0].Directory != harness.directories.BackupDirectory() ||
		!slices.Equal(places.Body.BackupEndings, backup.NameEndings()) {
		t.Fatalf("the places listed = %+v; want the backups and a backup's endings", places.Body)
	}
	folder := harness.restoreFolder(t, admin, places.Body.Places[0].Directory)
	if len(folder.Files) != 1 || backup.KindOf(folder.Files[0]) != backup.KindByAdmin {
		t.Fatalf("the backups folder listed = %+v; want the admin's backup", folder)
	}
	if err := os.WriteFile(filepath.Join(places.Body.Places[0].Directory, "notes.txt"), []byte("no"),
		0o600); err != nil {
		t.Fatal(err)
	}
	return folder.Files[0]
}

// restoreFolder lists path for a restore's picker, wanting it listed.
func (harness testHarness) restoreFolder(t *testing.T, admin, path string) api.RestoreFolderBody {
	t.Helper()
	listed := harness.do(t, http.MethodGet, "/backups/folder?path="+url.QueryEscape(path), admin, nil)
	var folder api.RestoreFolderBody
	if err := json.Unmarshal([]byte(listed.body), &folder); err != nil || listed.status != http.StatusOK {
		t.Fatalf("GET /backups/folder of %s = %d %s", path, listed.status, listed.body)
	}
	return folder
}

// An admin's picker lists any folder the server can read, above the backups folder too; a path not
// absolute and clean is refused before anything is read, as is someone who does not administer (D888).
func TestRestore_ThePickerBrowsesAnyFolderByAnAbsolutePathAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	backups := harness.directories.BackupDirectory()
	above := harness.restoreFolder(t, admin, filepath.Dir(backups))
	if above.State != "readable" || !slices.Contains(above.Folders, filepath.Base(backups)) {
		t.Errorf("the folder above the backups = %+v; want it listed, the backups folder in it", above)
	}
	if gone := harness.restoreFolder(t, admin, filepath.Join(backups, "gone")); gone.State != "missing" {
		t.Errorf("a folder not there = %+v; want missing", gone)
	}
	for _, path := range []string{"backups", backups + "/../persistent", backups + "/", backups + "//x"} {
		refused := harness.do(t, http.MethodGet, "/backups/folder?path="+url.QueryEscape(path), admin, nil)
		if refused.status != http.StatusUnprocessableEntity || !strings.Contains(refused.body, "query.path") {
			t.Errorf("GET /backups/folder of %q = %d %s; want 422 at query.path", path, refused.status, refused.body)
		}
	}
	partner := harness.signInPartner(t)
	for _, path := range []string{"/backups/places", "/backups/folder?path=" + url.QueryEscape(backups)} {
		wantError(t, harness.do(t, http.MethodGet, path, partner, nil), http.StatusForbidden, api.CodeForbidden)
	}
	wantError(t, harness.do(t, http.MethodPost, "/backups/restore/check", partner,
		map[string]string{"path": filepath.Join(backups, "x.tar.gz")}), http.StatusForbidden, api.CodeForbidden)
}

// A check is refused, before anything is opened, for a path not absolute and clean, a hidden file, and
// a name of no backup's ending; and it reads a backup outside the backups folder (D888).
func TestRestore_ACheckTakesAnAbsolutePathWithABackupsEnding(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	name := harness.backupToRestore(t, admin)
	backups := harness.directories.BackupDirectory()
	for _, path := range []string{name, backups + "/../backups/" + name, filepath.Join(backups, ".hidden.tar.gz")} {
		refused := harness.do(t, http.MethodPost, "/backups/restore/check", admin, map[string]string{"path": path})
		if refused.status != http.StatusUnprocessableEntity || !strings.Contains(refused.body, "body.path") {
			t.Errorf("a check of %q = %d %s; want 422 at body.path", path, refused.status, refused.body)
		}
	}
	elsewhere := filepath.Join(t.TempDir(), name)
	if err := os.Link(filepath.Join(backups, name), elsewhere); err != nil {
		t.Fatal(err)
	}
	renamed := elsewhere + ".txt"
	if err := os.Link(elsewhere, renamed); err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodPost, "/backups/restore/check", admin, map[string]string{"path": renamed}),
		http.StatusUnprocessableEntity, api.CodeNotABackup)
	check := harness.checkPathForRestore(t, admin, elsewhere)
	if check.Body.Path != elsewhere || check.Body.Name != name || check.Body.MadeAtMs <= 0 {
		t.Errorf("the check of a backup outside the backups = %+v; want its path, name and modified time", check.Body)
	}
}

// checkForRestore checks name, in the backups, for a restore, and is the check's facts.
func (harness testHarness) checkForRestore(t *testing.T, admin, name string) api.CheckRestoreOutput {
	t.Helper()
	return harness.checkPathForRestore(t, admin, filepath.Join(harness.directories.BackupDirectory(), name))
}

// checkPathForRestore checks the file at path for a restore, and is the check's facts.
func (harness testHarness) checkPathForRestore(t *testing.T, admin, path string) api.CheckRestoreOutput {
	t.Helper()
	checked := harness.do(t, http.MethodPost, "/backups/restore/check", admin, map[string]string{"path": path})
	var check api.CheckRestoreOutput
	if err := json.Unmarshal([]byte(checked.body), &check.Body); err != nil || checked.status != http.StatusOK {
		t.Fatalf("POST /backups/restore/check = %d %s", checked.status, checked.body)
	}
	return check
}
