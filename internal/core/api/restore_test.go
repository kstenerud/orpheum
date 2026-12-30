// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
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
		map[string]string{"place": "backups", "name": "notes.txt"}), http.StatusUnprocessableEntity, api.CodeNotABackup)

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

// backupToRestore lists the places a restore may take a backup from, wants the backups alone, holding
// the admin's one backup, and puts a file that is not a backup beside it; it is the backup's name.
func (harness testHarness) backupToRestore(t *testing.T, admin string) string {
	t.Helper()
	listed := harness.do(t, http.MethodGet, "/backups/files", admin, nil)
	var files api.RestoreFilesOutput
	if err := json.Unmarshal([]byte(listed.body), &files.Body); err != nil || listed.status != http.StatusOK {
		t.Fatalf("GET /backups/files = %d %s", listed.status, listed.body)
	}
	if len(files.Body.Places) != 1 || files.Body.Places[0].Place != backup.PlaceBackups ||
		len(files.Body.Places[0].Files) != 1 || files.Body.Places[0].Files[0].Kind != backup.KindByAdmin {
		t.Fatalf("the places listed = %+v; want the backups, holding the admin's backup", files.Body)
	}
	if err := os.WriteFile(filepath.Join(files.Body.Places[0].Directory, "notes.txt"), []byte("no"),
		0o600); err != nil {
		t.Fatal(err)
	}
	return files.Body.Places[0].Files[0].Name
}

// checkForRestore checks name, in the backups, for a restore, and is the check's facts.
func (harness testHarness) checkForRestore(t *testing.T, admin, name string) api.CheckRestoreOutput {
	t.Helper()
	checked := harness.do(t, http.MethodPost, "/backups/restore/check", admin,
		map[string]string{"place": "backups", "name": name})
	var check api.CheckRestoreOutput
	if err := json.Unmarshal([]byte(checked.body), &check.Body); err != nil || checked.status != http.StatusOK {
		t.Fatalf("POST /backups/restore/check = %d %s", checked.status, checked.body)
	}
	return check
}
