// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// withdrawnOwn is a record by which the core's own v0.1.0 is withdrawn, the owner advising going back
// to v0.0.9, whose database schema is 90.
func withdrawnOwn(t *testing.T) *release.Record {
	t.Helper()
	record := aSecurityRelease()
	record.Latest, record.Pending = "v0.1.0", nil
	record.Images = map[string]string{
		"v0.0.9": "sha256:" + strings.Repeat("9", 64), "v0.1.0": "sha256:" + strings.Repeat("a", 64),
	}
	withSchema, err := record.Schema("v0.0.9", 90)
	if err != nil {
		t.Fatal(err)
	}
	advice := release.Advice{Kind: release.AdviceBack, Back: "v0.0.9", Words: "the watched marks are safe"}
	withdrawn, err := withSchema.Withdrawing("v0.1.0", "a scan loses watched marks", advice, trusttest.Issued())
	if err != nil {
		t.Fatal(err)
	}
	return &withdrawn
}

// A core on a release the owner withdrew knows it, with the owner's advice, the release to go back to
// and its database schema, and logs it for the owner; its admins are shown it. An undone withdrawal
// is known no more, and logged (D852).
func TestRelease_ACoreOnAWithdrawnReleaseKnowsTheOwnersAdvice(t *testing.T) {
	t.Parallel()
	built := connected(t)
	logged := &testutil.Log{}
	built.service.parts.Logger = slog.New(slog.NewTextHandler(logged, nil))
	record := withdrawnOwn(t)
	built.setRelease(record)
	built.service.step(t.Context())
	known := built.service.Release()
	if known.Withdrawn == nil || known.Withdrawn.Advice.Back != "v0.0.9" ||
		known.Withdrawn.Advice.Words != "the watched marks are safe" || known.Withdrawn.BackSchema != 90 ||
		known.Withdrawn.BackDigest != record.Images["v0.0.9"] || known.Withdrawn.Why != "a scan loses watched marks" {
		t.Fatalf("knows %+v; want v0.1.0 withdrawn, going back to v0.0.9 of schema 90", known.Withdrawn)
	}
	if !strings.Contains(logged.String(), "logEvent=releaseWithdrawn") {
		t.Errorf("logged %q; want the withdrawal logged for the owner", logged.String())
	}
	known.Withdrawn.Why = "changed by a caller"
	if built.service.Release().Withdrawn.Why == known.Withdrawn.Why {
		t.Error("a caller's change to what Release returned reached the core's own")
	}
	restored, err := record.Restoring("v0.1.0", trusttest.Issued())
	if err != nil {
		t.Fatal(err)
	}
	built.setRelease(&restored)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(t.Context())
	if known := built.service.Release(); known.Withdrawn != nil {
		t.Errorf("after the withdrawal was undone knows %+v; want it no more", known.Withdrawn)
	}
	if !strings.Contains(logged.String(), "logEvent=releaseWithdrawalUndone") {
		t.Errorf("logged %q; want the undoing logged", logged.String())
	}
}
