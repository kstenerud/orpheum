// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/jobs"
)

// An admin backs the server up from the admin interface into its backups directory and sees the
// backup listed; one with the key is refused while there is no key to put in it (D242 §5).
func TestBackups_AnAdminMakesOneAndSeesItListed(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	anonymous := harness.do(t, http.MethodPost, "/backups", "", map[string]bool{"includesKey": false})
	if anonymous.status != http.StatusUnauthorized {
		t.Errorf("a backup asked for signed out answered %d; want 401", anonymous.status)
	}
	admin := harness.createAdminAndSignIn(t)
	made := harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	if made.status != http.StatusAccepted {
		t.Fatalf("POST /backups = %d %s; want it queued", made.status, made.body)
	}
	queued := harness.do(t, http.MethodGet, "/jobs?limit=500", admin, nil)
	if !strings.Contains(queued.body, `"kind":"backup"`) {
		t.Errorf("the job view after a backup was asked for: %s; want the backup's job (D243 §11)", queued.body)
	}
	harness.runBackups(t)
	listed := harness.do(t, http.MethodGet, "/backups", admin, nil)
	var backups api.BackupsOutput
	if err := json.Unmarshal([]byte(listed.body), &backups.Body); err != nil || listed.status != http.StatusOK {
		t.Fatalf("GET /backups = %d %s", listed.status, listed.body)
	}
	if len(backups.Body.Backups) != 1 || !strings.HasPrefix(backups.Body.Backups[0].Name, "orpheum-backup-") ||
		!strings.HasSuffix(backups.Body.Backups[0].Name, "-by-admin.tar.gz") ||
		backups.Body.Backups[0].SizeBytes <= 0 || backups.Body.Directory == "" {
		t.Errorf("the backups listed = %+v; want the one its job made", backups.Body)
	}
	withKey := harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": true})
	if withKey.status != http.StatusConflict || !strings.Contains(withKey.body, "no secret.key") {
		t.Errorf("a backup with a key there is not = %d %s; want 409 saying so", withKey.status, withKey.body)
	}
}

// A POST carrying an Idempotency-Key is done once: its repeat, as a retry of the same click sends,
// is given the first one's answer and makes no second backup; the key used for another body is
// refused (D244 §4).
func TestIdempotencyKey_ARepeatIsGivenTheFirstAnswerAndDoesNothingAgain(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	click := http.Header{api.IdempotencyKeyHeader: []string{"click-1"}}
	first := harness.doWithHeader(t, http.MethodPost, "/backups", admin, click, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	harness.clock.Advance(time.Second) // a second backup would have a name of its own
	again := harness.doWithHeader(t, http.MethodPost, "/backups", admin, click, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	if first.status != http.StatusAccepted || again.status != first.status || again.body != first.body {
		t.Errorf("the repeat answered %d %s; want the first's, %d %s", again.status, again.body, first.status,
			first.body)
	}
	if count := harness.backupCount(t, admin); count != 1 {
		t.Errorf("a click and its repeat made %d backups; want one", count)
	}
	other := harness.doWithHeader(t, http.MethodPost, "/backups", admin, click, map[string]bool{"includesKey": true})
	if other.status != http.StatusConflict || !strings.Contains(other.body, "Idempotency-Key") {
		t.Errorf("the key used for another body answered %d %s; want 409", other.status, other.body)
	}
	harness.clock.Advance(api.IdempotentAnswerKept + time.Second)
	if later := harness.doWithHeader(t, http.MethodPost, "/backups", admin, click,
		map[string]bool{"includesKey": false}); later.status != http.StatusAccepted {
		t.Errorf("past the answer's keeping, the key answered %d %s; want a new backup asked for", later.status,
			later.body)
	}
	harness.runBackups(t)
	if count := harness.backupCount(t, admin); count != 2 {
		t.Errorf("past the answer's keeping, the key made %d backups in all; want a second", count)
	}
}

// A POST with an Idempotency-Key whose body is past the bound is refused as too large, never handed
// on cut short to its handler, as one with no key is (the debt audit of 2026-12-02, row 6).
func TestIdempotencyKey_ABodyPastTheBoundIsRefusedAsTooLarge(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	click := http.Header{api.IdempotencyKeyHeader: []string{"click-1"}}
	large := map[string]any{"includesKey": false, "padding": strings.Repeat("x", 1<<20)}
	if got := harness.doWithHeader(t, http.MethodPost, "/backups", admin, click, large); got.status !=
		http.StatusRequestEntityTooLarge || !strings.Contains(got.body, `"location":"body"`) {
		t.Errorf("a keyed POST past the bound answered %d %s; want 413 naming the body", got.status, got.body)
	}
	unkeyed := harness.do(t, http.MethodPost, "/backups", admin, large)
	if unkeyed.status != http.StatusRequestEntityTooLarge {
		t.Errorf("an unkeyed POST past the bound answered %d %s; want 413, as a keyed one", unkeyed.status,
			unkeyed.body)
	}
}

// GET /backups names the backup copies folder only when there is one, and, while the last copy into it
// failed, why; a copy written after clears it (D595 §8).
func TestBackups_SayTheCopiesFolderAndWhyTheLastCopyFailed(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	listed := harness.do(t, http.MethodGet, "/backups", admin, nil)
	if strings.Contains(listed.body, "copiesDirectory") || strings.Contains(listed.body, "lastCopyFailure") {
		t.Fatalf("GET /backups with no copies folder = %s; want neither field", listed.body)
	}
	folder := filepath.Join(t.TempDir(), "backups")
	copies, err := instancedir.OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	harness.backups.KeepCopiesIn(copies, nil, nil) // with no request in flight, as the server sets it
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	failed := harness.listBackups(t, admin)
	if failed.CopiesDirectory != copies.Directory() || !strings.Contains(failed.LastCopyFailure, "no such file") {
		t.Errorf("GET /backups after a copy into a missing folder = %+v; want the folder and why", failed)
	}
	if err = os.Mkdir(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	harness.clock.Advance(time.Hour)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	if written := harness.listBackups(t, admin); written.CopiesDirectory != copies.Directory() ||
		written.LastCopyFailure != "" {
		t.Errorf("GET /backups after a copy was written = %+v; want the folder and no failure", written)
	}
}

// Until an admin chooses the keys' password, GET /backups says no keys are copied; choosing one writes
// the keys' file into the copies folder at once and says they are, and one too short is refused
// (D861 §4).
func TestBackups_AnAdminChoosesTheKeysPasswordAndTheKeysAreCopied(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	folder := t.TempDir()
	copies, err := instancedir.OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	harness.backups.KeepCopiesIn(copies, nil, nil)
	if harness.listBackups(t, admin).IsKeysPasswordSet {
		t.Fatal("GET /backups says the keys are copied before anyone chose their password")
	}
	short := harness.do(t, http.MethodPut, "/backups/keys-password", admin, map[string]string{"password": "short"})
	if short.status != http.StatusBadRequest {
		t.Errorf("a keys' password too short = %d %s; want 400", short.status, short.body)
	}
	chosen := harness.do(t, http.MethodPut, "/backups/keys-password", admin,
		map[string]string{"password": "a long enough password"})
	if chosen.status != http.StatusNoContent {
		t.Fatalf("PUT /backups/keys-password = %d %s", chosen.status, chosen.body)
	}
	if !harness.listBackups(t, admin).IsKeysPasswordSet {
		t.Error("GET /backups does not say the keys are copied once their password is chosen")
	}
	if _, err = os.Stat(filepath.Join(folder, backup.KeysFileName)); err != nil {
		t.Errorf("choosing the keys' password wrote no keys' file: %v", err)
	}
}

// listBackups is GET /backups' answer.
func (harness testHarness) listBackups(t *testing.T, admin string) api.BackupsOutputBody {
	t.Helper()
	var backups api.BackupsOutput
	listed := harness.do(t, http.MethodGet, "/backups", admin, nil)
	if err := json.Unmarshal([]byte(listed.body), &backups.Body); err != nil || listed.status != http.StatusOK {
		t.Fatalf("GET /backups = %d %s", listed.status, listed.body)
	}
	return backups.Body
}

// runBackups runs the backup jobs that are due, as the server's runner would.
func (harness testHarness) runBackups(t *testing.T) {
	t.Helper()
	if err := harness.queue.NewRunner(jobs.KindBackup, harness.backups.HandleBackup).RunDue(t.Context()); err != nil {
		t.Fatal(err)
	}
}

// backupCount is how many backups GET /backups lists.
func (harness testHarness) backupCount(t *testing.T, admin string) int {
	t.Helper()
	return len(harness.listBackups(t, admin).Backups)
}

// GET /backups says when the newest backup the server made was made, as its name says, and not a
// copy kept before a restore or a migration, which the list holds too; nothing while there is none
// (the plan's question 4.2).
func TestBackups_SayWhenTheNewestBackupTheServerMadeWasMade(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	if none := harness.listBackups(t, admin); none.LastBackupAtMs != 0 {
		t.Errorf("GET /backups with no backup says the last at %d; want none", none.LastBackupAtMs)
	}
	madeAt := harness.clock.Now().Truncate(time.Second)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	listed := harness.listBackups(t, admin)
	kept := filepath.Join(listed.Directory, "pre-restore-20991231T000000Z.tar.gz")
	if err := os.WriteFile(kept, []byte("kept"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := harness.listBackups(t, admin); got.LastBackupAtMs != madeAt.UnixMilli() || len(got.Backups) != 2 {
		t.Errorf("GET /backups = %+v; want the last at %d, the backup's, and the copy kept listed too", got,
			madeAt.UnixMilli())
	}
}

// Updates and backups has a problem while the newest backup the server made is older than
// backupAgeWarningHours, since that backup, and none before it is or while there is none (D835 §3,
// the plan's question 4.1).
func TestNeedsAttention_UpdateSaysTheNewestBackupIsOld(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.clock.Advance(200 * time.Hour)
	if none := backupItem(t, harness, admin, "backupOld"); none != nil {
		t.Errorf("with no backup yet, Updates and backups says %+v; want no old backup", none)
	}
	madeAt := harness.clock.Now().Truncate(time.Second)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	harness.clock.Advance(168 * time.Hour)
	if young := backupItem(t, harness, admin, "backupOld"); young != nil {
		t.Errorf("a backup the default 168 hours old is said %+v; want it not yet old", young)
	}
	harness.clock.Advance(time.Hour)
	want := api.AttentionItemBody{Kind: "backupOld", IsProblem: true, ProblemBeganAtMs: madeAt.UnixMilli()}
	if old := backupItem(t, harness, admin, "backupOld"); old == nil || *old != want {
		t.Errorf("a backup 169 hours old is said %+v; want %+v", old, want)
	}
}

// Updates and backups has a problem while the last copy into the backup copies folder was not
// written, without its text, which may hold a path (K15); a copy written after clears it (D835 §4).
func TestNeedsAttention_UpdateSaysABackupsCopyFailedUntilOneIsWritten(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	folder := filepath.Join(t.TempDir(), "backups")
	copies, err := instancedir.OpenBackupCopies(folder)
	if err != nil {
		t.Fatal(err)
	}
	harness.backups.KeepCopiesIn(copies, nil, nil)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	want := api.AttentionItemBody{Kind: "backupCopyFailed", IsProblem: true}
	if failed := backupItem(t, harness, admin, "backupCopyFailed"); failed == nil || *failed != want {
		t.Errorf("after a copy into a missing folder, Updates and backups says %+v; want %+v", failed, want)
	}
	if err = os.Mkdir(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	harness.clock.Advance(time.Hour)
	harness.do(t, http.MethodPost, "/backups", admin, map[string]bool{"includesKey": false})
	harness.runBackups(t)
	if written := backupItem(t, harness, admin, "backupCopyFailed"); written != nil {
		t.Errorf("after a copy was written, Updates and backups says %+v; want nothing of copies", written)
	}
}

// backupItem is Updates and backups' item of kind, nil when it has none.
func backupItem(t *testing.T, harness testHarness, admin, kind string) *api.AttentionItemBody {
	t.Helper()
	page := attentionPages(t, harness, admin).Update
	if page == nil {
		return nil
	}
	for index := range page.Items {
		if page.Items[index].Kind == kind {
			return &page.Items[index]
		}
	}
	return nil
}
