// SPDX-License-Identifier: AGPL-3.0-or-later

package release_test

import (
	"errors"
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
)

const why = "casting stops after a minute"

// withdrawn is aRecord once v0.3.3, its latest, is withdrawn with advice.
func withdrawn(t *testing.T, advice release.Advice) release.Record {
	t.Helper()
	record, err := aRecord("op1-x").Withdrawing("v0.3.3", why, advice, trusttest.Issued())
	if err != nil {
		t.Fatal(err)
	}
	return record
}

// A withdrawal is the next record (D852 §1): the latest moves back to the newest release not
// withdrawn, the withdrawn release's image stays so its digest never changes, and a core below it is
// no longer offered it; undoing it makes it the latest again.
func TestWithdrawing_MovesTheLatestBackAndKeepsTheImage(t *testing.T) {
	t.Parallel()
	record := withdrawn(t, release.Advice{Kind: release.AdviceWait})
	if record.Latest != "v0.3.2" || record.Images["v0.3.3"] != digestA || record.Sequence != 5 ||
		!record.IsWithdrawn("v0.3.3") {
		t.Errorf("withdrawn: latest %s, image %q, sequence %d; want v0.3.2, the image kept, 5",
			record.Latest, record.Images["v0.3.3"], record.Sequence)
	}
	if told := record.For("v0.3.1"); told.Latest != "v0.3.2" {
		t.Errorf("a core below it is told the latest %q; want v0.3.2", told.Latest)
	}
	restored, err := record.Restoring("v0.3.3", trusttest.Issued())
	if err != nil || restored.Latest != "v0.3.3" || restored.IsWithdrawn("v0.3.3") || restored.Sequence != 6 {
		t.Errorf("restored: %+v, %v; want v0.3.3 the latest again", restored, err)
	}
	if _, err := restored.Restoring("v0.3.3", trusttest.Issued()); !errors.Is(err, release.ErrNotWithdrawn) {
		t.Errorf("restoring one not withdrawn: %v; want ErrNotWithdrawn", err)
	}
}

// A core on a withdrawn release is told when, why and what the owner advises, and, advised back, the
// older release's digest, schema and where to pull it; a core on another release is told nothing of it.
func TestFor_TellsACoreOnAWithdrawnReleaseWhatTheOwnerAdvises(t *testing.T) {
	t.Parallel()
	record, err := aRecord("op1-x").Schema("v0.3.2", 96)
	if err != nil {
		t.Fatal(err)
	}
	back := release.Advice{Kind: release.AdviceBack, Back: "v0.3.2", Words: "the TV app is fine on v0.3.2"}
	if record, err = record.Withdrawing("v0.3.3", why, back, trusttest.Issued()); err != nil {
		t.Fatal(err)
	}
	want := &release.Withdrawn{
		Withdrawal: release.Withdrawal{At: trusttest.Issued().UTC().Truncate(time.Second), Why: why, Advice: back},
		BackDigest: digestB, BackSchema: 96, Location: "registry.example/orpheum",
	}
	if told := record.For("v0.3.3"); !reflect.DeepEqual(told.Withdrawn, want) || told.Latest != "" {
		t.Errorf("For(v0.3.3) = %+v; want %+v and no newer latest", told, want)
	}
	if told := record.For("v0.3.2"); told.Withdrawn != nil {
		t.Errorf("For(v0.3.2) told %+v; want nothing withdrawn", told.Withdrawn)
	}
}

// The advice is the owner's at every withdrawal, never a default (D852 §3): none is refused, and so is
// one the record cannot follow, an update with nothing newer, a going back to a release not older or
// withdrawn, words too long; the why is one line.
func TestWithdrawing_RefusesAWithdrawalWithNoAdviceOrOneItCannotFollow(t *testing.T) {
	t.Parallel()
	long := strings.Repeat("w", 281)
	for name, each := range map[string]struct {
		tag, why string
		advice   release.Advice
		want     error
	}{
		"no advice":          {"v0.3.3", why, release.Advice{}, release.ErrNoAdvice},
		"own with no words":  {"v0.3.3", why, release.Advice{Kind: release.AdviceOwn}, release.ErrNoAdvice},
		"an unknown kind":    {"v0.3.3", why, release.Advice{Kind: "later"}, release.ErrNotAnAdvice},
		"update, none newer": {"v0.3.3", why, release.Advice{Kind: release.AdviceUpdate}, release.ErrNoNewerRelease},
		"back to a newer": {
			"v0.3.2", why,
			release.Advice{Kind: release.AdviceBack, Back: "v0.3.3"},
			release.ErrNotAnOlderGood,
		},
		"back to none named": {
			"v0.3.3", why,
			release.Advice{Kind: release.AdviceBack, Back: "v0.2.0"},
			release.ErrNotAnOlderGood,
		},
		"no why":         {"v0.3.3", "", release.Advice{Kind: release.AdviceWait}, release.ErrWhyTooLong},
		"a why too long": {"v0.3.3", long, release.Advice{Kind: release.AdviceWait}, release.ErrWhyTooLong},
		"words too long": {"v0.3.3", why, release.Advice{Kind: release.AdviceWait, Words: long}, release.ErrWhyTooLong},
		"a release named none": {
			"v0.9.0", why,
			release.Advice{Kind: release.AdviceWait},
			release.ErrNotARelease,
		},
	} {
		if _, err := aRecord("op1-x").Withdrawing(each.tag, each.why, each.advice, trusttest.Issued()); !errors.Is(
			err, each.want) {
			t.Errorf("%s: %v; want %v", name, err, each.want)
		}
	}
	update := release.Advice{Kind: release.AdviceUpdate}
	if record, err := aRecord("op1-x").Withdrawing("v0.3.2", why, update, trusttest.Issued()); err != nil ||
		record.Latest != "v0.3.3" {
		t.Errorf("an older release advised to update: %v; want it taken, the latest kept", err)
	}
}

// Going back is refused to a release itself withdrawn, and the last release not withdrawn is never
// withdrawn.
func TestWithdrawing_NeverLeavesNoReleaseAndNeverAdvisesAWithdrawnOne(t *testing.T) {
	t.Parallel()
	record := withdrawn(t, release.Advice{Kind: release.AdviceWait})
	if _, err := record.Withdrawing("v0.3.2", why, release.Advice{Kind: release.AdviceBack, Back: "v0.3.1"},
		trusttest.Issued()); err != nil {
		t.Fatal(err)
	}
	back := release.Advice{Kind: release.AdviceBack, Back: "v0.3.2"}
	again, err := record.Withdrawing("v0.3.2", why, release.Advice{Kind: release.AdviceStop}, trusttest.Issued())
	if err != nil {
		t.Fatal(err)
	}
	_, err = again.Withdrawing("v0.3.3", why, back, trusttest.Issued())
	if !errors.Is(err, release.ErrNotAnOlderGood) {
		t.Errorf("back to a withdrawn release: %v; want ErrNotAnOlderGood", err)
	}
	single := release.Record{ID: "op1-x", Latest: "v0.1.0", Images: map[string]string{"v0.1.0": digestA}}
	if _, err := single.Withdrawing("v0.1.0", why, release.Advice{Kind: release.AdviceWait},
		trusttest.Issued()); !errors.Is(err, release.ErrOnlyRelease) {
		t.Errorf("withdrawing the only release: %v; want ErrOnlyRelease", err)
	}
}

// A withdrawn version is never released again, nor one older than it; releasing a newer one advises
// every withdrawn release before it to update (D852 §4), the words for the wait dropped.
func TestReleased_AdvisesTheWithdrawnToUpdateAndNeverReleasesThemAgain(t *testing.T) {
	t.Parallel()
	record := withdrawn(t, release.Advice{Kind: release.AdviceWait, Words: "a fix within the week"})
	for _, tag := range []string{"v0.3.3", "v0.3.2"} {
		if _, err := record.Released(tag, digestA, "", nil, trusttest.Issued()); err == nil {
			t.Errorf("releasing %s again was taken; want it refused", tag)
		}
	}
	next, err := record.Released("v0.3.4", digestC, "", nil, trusttest.Issued())
	if err != nil {
		t.Fatal(err)
	}
	if advice := next.Withdrawn["v0.3.3"].Advice; advice != (release.Advice{Kind: release.AdviceUpdate}) ||
		next.Latest != "v0.3.4" {
		t.Errorf("after v0.3.4: advice %+v, latest %s; want an update to v0.3.4", advice, next.Latest)
	}
	if told := next.For("v0.3.3"); told.Latest != "v0.3.4" || told.Withdrawn == nil {
		t.Errorf("a core on the withdrawn release is told %+v; want v0.3.4 and its withdrawal", told)
	}
}

// The withdrawal lines are plain lines, the format staying 1, so a core that predates them skips them
// and still takes the record, its latest moved back; they read back as written, and a line a core
// cannot read is dropped, never the record refused.
func TestWithdrawn_IsWrittenAsPlainLinesThatAnOlderCoreSkips(t *testing.T) {
	t.Parallel()
	record, err := aRecord("op1-x").Schema("v0.3.2", 96)
	if err != nil {
		t.Fatal(err)
	}
	back := release.Advice{Kind: release.AdviceBack, Back: "v0.3.2", Words: "then wait for v0.3.4"}
	if record, err = record.Withdrawing("v0.3.3", why, back, trusttest.Issued()); err != nil {
		t.Fatal(err)
	}
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range []string{
		"\nwithdrawn v0.3.3 ", " " + why + "\n", "\nadvice v0.3.3 back v0.3.2 then wait for v0.3.4\n",
		"\nschema v0.3.2 96\n",
	} {
		if !strings.Contains(string(payload), line) {
			t.Errorf("the payload %q; want %q", payload, line)
		}
	}
	read, err := release.Parse(payload)
	if err != nil || !reflect.DeepEqual(read, record) {
		t.Errorf("read back %+v, %v; want %+v", read, err, record)
	}
	readsAsAnOlderCore(t, payload, "v0.3.2")
	garbled := strings.Replace(string(payload), "advice v0.3.3 back v0.3.2", "advice v0.3.3 back nowhere", 1)
	garbled = strings.Replace(garbled, "schema v0.3.2 96", "schema v0.3.2 many", 1)
	if read, err = release.Parse([]byte(garbled)); err != nil || read.Withdrawn["v0.3.3"].Why != why ||
		read.Withdrawn["v0.3.3"].Advice.Kind != "" || read.Schemas != nil {
		t.Errorf("a garbled advice and schema: %+v, %v; want them dropped, the withdrawal kept", read, err)
	}
}

// Withdrawals keep the record under the signed format's cap: every release but the newest withdrawn,
// each with the longest why and words, and a schema each, the record of the longest releases is still
// under half the cap, and a release dropped takes its withdrawal with it.
func TestWithdrawing_TheRecordStaysUnderTheCap(t *testing.T) {
	t.Parallel()
	longest := strings.Repeat("w", 280)
	record := longestReleases(t, aRecord("op1-x"), longest, 3*release.KeptReleases)
	tags := slices.Sorted(maps.Keys(record.Images))
	newest := record.Latest
	var err error
	for _, tag := range tags {
		if record, err = record.Schema(tag, 1000); err != nil {
			t.Fatal(err)
		}
		if tag == newest {
			continue
		}
		advice := release.Advice{Kind: release.AdviceUpdate, Words: longest}
		if record, err = record.Withdrawing(tag, longest, advice, trusttest.Issued()); err != nil {
			t.Fatal(err)
		}
	}
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	if len(payload) > trust.MaxPayloadBytes/2 {
		t.Errorf("the record is %d bytes; want at most half the cap, %d", len(payload), trust.MaxPayloadBytes/2)
	}
	if record, err = record.Released("v9.0.0", digestC, "", nil, trusttest.Issued()); err != nil {
		t.Fatal(err)
	}
	if len(record.Withdrawn) != release.KeptReleases-2 || len(record.Schemas) != release.KeptReleases-1 {
		t.Errorf("%d withdrawn, %d schemas after a release; want the dropped release's gone", len(record.Withdrawn),
			len(record.Schemas))
	}
}
