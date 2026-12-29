// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
)

// A request's order holds its restoreId and the opened keys sealed by this server's key, never as they
// are; the start carries it out, installing them, and GET /health tells it waiting, then its outcome
// for an hour; done, the order holds no keys (web-restore.md §4, file-picker.md §9.3).
func TestAsk_TheStartCarriesOutARequestsOrderWithItsSealedKeys(t *testing.T) {
	t.Parallel()
	target, plan := backupAndTarget(t)
	chosen, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	plan.keys = map[string][]byte{secrets.KeyFileName: chosen.EncodeKeyFile()}
	if err = Ask(t.Context(), target, plan, "restore-1", rand.Reader); err != nil {
		t.Fatal(err)
	}
	written := orderText(t, target)
	if !strings.Contains(written, `"sealedKeys"`) ||
		strings.Contains(written, base64.StdEncoding.EncodeToString(chosen.EncodeKeyFile())) {
		t.Errorf("the order holds the keys as they are, or none: %s", written)
	}
	checkStatus(t, target, testTime, "restore-1", StatusWaitingForAStart)
	if err = Ask(t.Context(), target, plan, "restore-2", rand.Reader); !errors.Is(err, ErrRestoreWaits) {
		t.Errorf("a second order while one waits: %v, want ErrRestoreWaits", err)
	}
	result, wasThere, err := ResumeRestore(t.Context(), target, testTime, restoreOptions())
	if err != nil || !wasThere || result.Outcome != OutcomeRestored {
		t.Fatalf("the start: %+v, %v, %v", result, wasThere, err)
	}
	isRestored(t, target, true)
	if installed := readPersistent(t, target, secrets.KeyFileName); installed != string(chosen.EncodeKeyFile()) {
		t.Error("the start did not install the keys the order held")
	}
	if written = orderText(t, target); strings.Contains(written, `"sealedKeys"`) {
		t.Errorf("the done order still holds keys: %s", written)
	}
	checkStatus(t, target, testTime.Add(statusShownFor), "restore-1", StatusRestored)
	checkStatus(t, target, testTime.Add(statusShownFor+time.Minute), "", "")
}

// An order whose keys the server's key no longer opens, as when it changed since, ends not restored,
// never a restore without the keys a person chose.
func TestAsk_KeysTheServersKeyNoLongerOpensEndNotRestored(t *testing.T) {
	t.Parallel()
	target, plan := backupAndTarget(t)
	plan.keys = map[string][]byte{secrets.KeyFileName: []byte("the chosen key")}
	if err := Ask(t.Context(), target, plan, "restore-1", rand.Reader); err != nil {
		t.Fatal(err)
	}
	another, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if err = target.WritePersistentFile(secrets.KeyFileName, another.EncodeKeyFile()); err != nil {
		t.Fatal(err)
	}
	result, _, err := ResumeRestore(t.Context(), target, testTime, restoreOptions())
	if err != nil || result.Outcome != OutcomeNotRestored || !strings.Contains(result.Reason, "keys") {
		t.Errorf("the start with another key: %+v, %v; want not restored, saying why", result, err)
	}
	isRestored(t, target, false)
	checkStatus(t, target, testTime, "restore-1", StatusNotRestored)
}

// A command line's order, which has no id, is not told on GET /health.
func TestRestoreStatus_TellsNothingOfTheCommandLinesOrder(t *testing.T) {
	t.Parallel()
	target, plan := backupAndTarget(t)
	orderAt(t, target, plan, stateAsked)
	checkStatus(t, target, testTime, "", "")
}

// orderText is the order in the restore directory as it is written.
func orderText(t *testing.T, target *instancedir.Directories) string {
	t.Helper()
	contents, err := target.ReadRestoreOrder()
	if err != nil {
		t.Fatal(err)
	}
	return string(contents)
}

// checkStatus checks what GET /health would tell of target's order at now.
func checkStatus(t *testing.T, target *instancedir.Directories, now time.Time, wantID, wantStatus string) {
	t.Helper()
	id, status, err := RestoreStatus(target, now)
	if err != nil || id != wantID || status != wantStatus {
		t.Errorf("at %v GET /health tells %q %q (%v); want %q %q", now, id, status, err, wantID, wantStatus)
	}
}
