// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"context"
	"errors"
	"maps"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
	"github.com/kstenerud/orpheum/internal/core/settings"
)

// aSecurityRelease is a release record by which a core at v0.1.0 lacks a security fix.
func aSecurityRelease() *release.Record {
	return &release.Record{
		RootVersion: 1, Sequence: 1, Issued: trusttest.Issued(), Expires: trusttest.Issued().Add(30 * 24 * time.Hour),
		Latest: "v0.2.1", Pulls: []string{"registry.example/orpheum"},
		Images: map[string]string{
			"v0.1.0": "sha256:" + strings.Repeat("a", 64), "v0.2.0": "sha256:" + strings.Repeat("b", 64),
			"v0.2.1": "sha256:" + strings.Repeat("d", 64),
		},
		Pending: map[string]release.Fix{"v0.1.0": {FixedIn: "v0.2.0", Summary: "a sign-in could be guessed"}},
	}
}

// releaseAsked is how many times the core read the release record.
func (built *world) releaseAsked() []int {
	built.fake.mutex.Lock()
	defer built.fake.mutex.Unlock()
	return make([]int, built.fake.releaseFetches)
}

// setRelease has the fake discovery serve record, signed by the publisher's key; nil serves none.
func (built *world) setRelease(record *release.Record) {
	built.fake.mutex.Lock()
	defer built.fake.mutex.Unlock()
	built.fake.release = record
}

// setReleaseFailing has the fake discovery fail to serve its record, or serve it again.
func (built *world) setReleaseFailing(isFailing bool) {
	built.fake.mutex.Lock()
	defer built.fake.mutex.Unlock()
	built.fake.failing["GET "+release.RecordPath] = isFailing
}

// connected is a world whose core is enrolled with its discovery.
func connected(t *testing.T) *world {
	t.Helper()
	built := newWorld(t)
	if _, err := built.service.Connect(t.Context(), built.issuer, built.fake.chain.ID()); err != nil {
		t.Fatal(err)
	}
	return built
}

// A record no key of the publisher's root signed is never believed, a discovery's key's no more than
// a stranger's (D393 §2): the core knows nothing from it, says so, and reads again an hour on.
func TestRelease_ARecordNoRootKeySignedIsNotBelieved(t *testing.T) {
	t.Parallel()
	built := connected(t)
	for _, signer := range []trusttest.Key{trusttest.HardwareKey(t, "x"), built.fake.e1} {
		built.fake.mutex.Lock()
		built.fake.release, built.fake.recordSigner = aSecurityRelease(), &signer
		built.fake.mutex.Unlock()
		built.clock.Advance(releaseRetryAfter)
		built.service.step(t.Context())
		if known := built.service.Release(); known.Security != nil || known.Latest != "" || known.Problem == "" {
			t.Errorf("from a record %s signed the core knows %+v; want nothing, and the problem said",
				signer.Label, known)
		}
	}
	built.fake.mutex.Lock()
	built.fake.recordSigner = nil
	built.fake.mutex.Unlock()
	built.clock.Advance(releaseRetryAfter)
	built.service.step(t.Context())
	if known := built.service.Release(); known.Security == nil || known.Location != "registry.example/orpheum" {
		t.Errorf("from the publisher's own record an hour on the core knows %+v; want the fix and where to pull", known)
	}
}

// A core reads the record at its start and then hourly (D462 §8), pending as claimed, and keeps what it says for
// its admins; a later record with nothing pending clears it.
func TestRelease_ACoreAsksAtItsStartAndHourlyAboutItsOwnVersion(t *testing.T) {
	t.Parallel()
	built := connected(t)
	ctx := t.Context()
	built.setRelease(aSecurityRelease())
	built.service.step(ctx)
	known := built.service.Release()
	if asked := built.releaseAsked(); len(asked) != 1 {
		t.Fatalf("read the record %d times; want once, at its start", len(asked))
	}
	if known.Version != "v0.1.0" || known.Latest != "v0.2.1" || known.Security == nil ||
		known.Security.FixedIn != "v0.2.0" || !known.CheckedAt.Equal(built.clock.Now()) {
		t.Errorf("knows %+v; want the latest, the fix it lacks and when it was told", known)
	}
	built.service.step(ctx)
	built.clock.Advance(releaseCheckEvery - time.Minute)
	built.service.step(ctx)
	if asked := built.releaseAsked(); len(asked) != 1 {
		t.Errorf("read %d times within the hour; want once", len(asked))
	}
	plain := aSecurityRelease()
	plain.Sequence, plain.Latest = 2, "v0.1.0"
	plain.Images = map[string]string{"v0.1.0": "sha256:" + strings.Repeat("a", 64)}
	plain.Pending = nil
	built.setRelease(plain)
	built.clock.Advance(time.Minute)
	built.service.step(ctx)
	if asked, known := built.releaseAsked(), built.service.Release(); len(asked) != 2 || known.Security != nil ||
		known.Latest != "" {
		t.Errorf("an hour on, read %d times and knows %+v; want read again and nothing pending", len(asked), known)
	}
}

// A core with no discovery reads the record from its publisher's own places at its start and hourly
// (D462 §8): a beta install that never enrolled once read it only at an admin's Check now.
func TestRelease_ACoreWithNoDiscoveryReadsTheRecordAtItsStart(t *testing.T) {
	t.Parallel()
	built := newWorld(t)
	built.publisherLocations = []string{built.issuer}
	built.service = built.restart(t)
	built.setRelease(aSecurityRelease())
	ctx := t.Context()
	built.service.step(ctx)
	if asked, known := built.releaseAsked(), built.service.Release(); len(asked) != 1 ||
		known.Latest != "v0.2.1" || !known.CheckedAt.Equal(built.clock.Now()) {
		t.Fatalf("unenrolled, at its start: read %d times and knows %+v; want read once and the latest known",
			len(asked), known)
	}
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	if asked := built.releaseAsked(); len(asked) != 2 {
		t.Errorf("unenrolled, an hour on: read %d times; want twice", len(asked))
	}
}

// switches is a settings reader whose shouldCheckForUpdates is isOn, or which fails with err.
type switches struct {
	isOn bool
	err  error
}

func (read *switches) Bool(context.Context, settings.Key) (bool, error) {
	return read.isOn, read.err
}

// The hourly check runs only while shouldCheckForUpdates is on, read at each look (D861 §6): off, or
// unreadable, the core fetches no record and asks its discovery nothing; turned on, the next look
// checks; an admin's Check now still checks.
func TestRelease_TheHourlyCheckRunsOnlyWhileShouldCheckForUpdatesIsOn(t *testing.T) {
	t.Parallel()
	built := connected(t)
	ctx := t.Context()
	read := &switches{isOn: false}
	built.service.parts.Switches = read
	built.setRelease(aSecurityRelease())
	compatAsks := func() int {
		built.fake.mutex.Lock()
		defer built.fake.mutex.Unlock()
		return len(built.fake.compatAsks)
	}
	asksBefore := compatAsks()
	built.service.step(ctx)
	read.isOn, read.err = true, errors.New("the database is gone")
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	if asked, known := built.releaseAsked(), built.service.Release(); len(asked) != 0 ||
		compatAsks() != asksBefore || known.Latest != "" {
		t.Fatalf("off, then unreadable: read the record %d times, asked what the discovery speaks %d times, "+
			"knows %+v; want nothing fetched or sent", len(asked), compatAsks()-asksBefore, known)
	}
	read.err = nil
	built.service.step(ctx)
	if asked, known := built.releaseAsked(), built.service.Release(); len(asked) != 1 || known.Latest != "v0.2.1" {
		t.Fatalf("turned on: read %d times and knows %+v; want read at the next look", len(asked), known)
	}
	read.isOn = false
	built.clock.Advance(time.Minute)
	if _, err := built.service.CheckReleaseNow(ctx); err != nil || len(built.releaseAsked()) != 2 {
		t.Errorf("off, an admin's Check now: %v, read %d times; want it read", err, len(built.releaseAsked()))
	}
}

// An admin's Check now reads the record at once, at most once a minute, and the hourly check counts
// on from it (D462 §8).
func TestRelease_AnAdminChecksNowAtMostOnceAMinute(t *testing.T) {
	t.Parallel()
	built := connected(t)
	ctx := t.Context()
	built.service.step(ctx)
	before := len(built.releaseAsked())
	built.setRelease(aSecurityRelease())
	built.clock.Advance(time.Minute)
	known, err := built.service.CheckReleaseNow(ctx)
	if err != nil || len(built.releaseAsked()) != before+1 || known.Latest != "v0.2.1" {
		t.Fatalf("Check now read %d times, knows %+v (%v); want read again and the latest known",
			len(built.releaseAsked()), known, err)
	}
	built.clock.Advance(ReleaseCheckNowEvery - time.Second)
	if _, err = built.service.CheckReleaseNow(ctx); !errors.Is(err, ErrCheckedJustNow) ||
		len(built.releaseAsked()) != before+1 {
		t.Errorf("Check now again within the minute = %v, read %d times; want refused, unread",
			err, len(built.releaseAsked()))
	}
	built.clock.Advance(time.Second)
	if _, err = built.service.CheckReleaseNow(ctx); err != nil || len(built.releaseAsked()) != before+2 {
		t.Errorf("Check now a minute on = %v, read %d times; want read", err, len(built.releaseAsked()))
	}
	built.clock.Advance(releaseCheckEvery - time.Minute)
	built.service.step(ctx)
	if asked := built.releaseAsked(); len(asked) != before+2 {
		t.Errorf("under an hour after Check now, the loop read %d times; want none more", len(asked))
	}
}

// A development build has no version to ask about: it reads nothing, and knows nothing.
func TestRelease_ADevelopmentBuildAsksNothing(t *testing.T) {
	t.Parallel()
	built := newWorld(t)
	built.version = "dev"
	built.service = built.restart(t)
	built.setRelease(aSecurityRelease())
	ctx := t.Context()
	if _, err := built.service.Connect(ctx, built.issuer, built.fake.chain.ID()); err != nil {
		t.Fatal(err)
	}
	built.service.step(ctx)
	if asked, known := built.releaseAsked(), built.service.Release(); len(asked) != 0 || known.IsRelease() ||
		known.Security != nil {
		t.Errorf("a development build read %v and knows %+v; want nothing", asked, known)
	}
}

// A discovery that serves no record knows nothing, which is no failure of the core's standing but
// is said on the Update page (an admin cannot otherwise tell it from a reading never made); a failed
// reading is no problem for the core's standing, keeps what was known, and is read again an hour on.
func TestRelease_ADiscoveryWithoutTheCallKnowsNothingAndAFailureAsksAgainInAnHour(t *testing.T) {
	t.Parallel()
	built := connected(t)
	ctx := t.Context()
	built.service.step(ctx)
	if known := built.service.Release(); known.Latest != "" || built.service.Status().Problem != "" ||
		!strings.Contains(known.Problem, "no release record is served at "+built.issuer) {
		t.Fatalf("no record: knows %+v, problem %q; want nothing known, no problem for the discovery and "+
			"the reading's said for the Update page", known, built.service.Status().Problem)
	}
	built.setRelease(aSecurityRelease())
	built.clock.Advance(releaseRetryAfter)
	built.service.step(ctx)
	built.setReleaseFailing(true)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	if known := built.service.Release(); known.Security == nil || built.service.Status().Problem != "" {
		t.Errorf("after a failed reading: knows %+v, problem %q; want what was known kept and no problem",
			known, built.service.Status().Problem)
	}
	built.setReleaseFailing(false)
	built.clock.Advance(releaseRetryAfter)
	built.service.step(ctx)
	if asked := built.releaseAsked(); len(asked) != 2 {
		t.Errorf("read %d times; want once a day, and again an hour after the failure", len(asked))
	}
}

// A record naming another digest for a version the core has seen signed is refused and said: a
// released version's digest never changes (the audit's F11).
func TestRelease_ARecordChangingAReleasedDigestIsRefusedAndSaid(t *testing.T) {
	t.Parallel()
	built := connected(t)
	built.setRelease(aSecurityRelease())
	built.service.step(t.Context())
	changed := aSecurityRelease()
	changed.Sequence = 2
	changed.Images["v0.2.1"] = "sha256:" + strings.Repeat("e", 64)
	built.setRelease(changed)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(t.Context())
	if known := built.service.Release(); known.Digest != "sha256:"+strings.Repeat("d", 64) ||
		!strings.Contains(known.Problem, "another image for v0.2.1") {
		t.Errorf("after a changed digest the core knows %+v; want the first kept and the change said", known)
	}
}

// An automatic install waits until the core has known the latest for 24 hours on its own clock, from
// first sight, and the hold starts again for a newer latest; the admin's banner is not held (the
// audit's F4; D393 §8).
func TestRelease_AnAutomaticInstallWaitsADayFromFirstSight(t *testing.T) {
	t.Parallel()
	built := connected(t)
	built.setRelease(aSecurityRelease())
	built.service.step(t.Context())
	known := built.service.Release()
	if known.Security == nil || known.MayInstallAutomatically(built.clock.Now()) {
		t.Fatalf("at first sight: %+v; want it shown and not installed", known)
	}
	built.clock.Advance(AutomaticInstallHold - time.Minute)
	if built.service.Release().MayInstallAutomatically(built.clock.Now()) {
		t.Error("installed before the day was out")
	}
	built.clock.Advance(time.Minute)
	if !built.service.Release().MayInstallAutomatically(built.clock.Now()) {
		t.Error("not installed after a day")
	}
	newer := aSecurityRelease()
	newer.Sequence, newer.Latest = 2, "v0.2.2"
	newer.Images["v0.2.2"] = "sha256:" + strings.Repeat("f", 64)
	built.setRelease(newer)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(t.Context())
	latest := built.service.Release()
	if latest.Latest != "v0.2.2" || latest.MayInstallAutomatically(built.clock.Now()) {
		t.Errorf("a newer latest: %+v; want its own day's hold", latest)
	}
}

// A release build holding no publisher root reads no record, and says so (D393 §2).
func TestRelease_ABuildWithNoPublisherRootChecksNothingAndSaysSo(t *testing.T) {
	t.Parallel()
	built := newWorld(t)
	built.noPublisher = true
	built.service = built.restart(t)
	built.setRelease(aSecurityRelease())
	if _, err := built.service.Connect(t.Context(), built.issuer, built.fake.chain.ID()); err != nil {
		t.Fatal(err)
	}
	built.service.step(t.Context())
	if known := built.service.Release(); known.Latest != "" || !strings.Contains(known.Problem, "no publisher root") ||
		len(built.releaseAsked()) != 0 {
		t.Errorf("with no publisher root: %+v; want nothing read, and said", known)
	}
}

// publisherAtTwo is a connected world whose core has read the record under the publisher's key list 1,
// the key list then raised to 2 by a second everyday key added under the recovery key, as the owner's
// `discovery-sign add` does.
func publisherAtTwo(t *testing.T) *world {
	t.Helper()
	built := newWorld(t)
	recovery := trusttest.HardwareKey(t, "pr2")
	built.fake.publisher = trusttest.NewChain(t, trust.ChainPublisher, []trusttest.Key{built.fake.publisherKey},
		[]trusttest.Key{recovery})
	built.service = built.restart(t)
	if _, err := built.service.Connect(t.Context(), built.issuer, built.fake.chain.ID()); err != nil {
		t.Fatal(err)
	}
	built.setRelease(aSecurityRelease())
	built.service.step(t.Context())
	if known := built.service.Release(); known.Latest != "v0.2.1" || known.Problem != "" {
		t.Fatalf("under key list 1 the core knows %+v; want the latest and no problem", known)
	}
	statement, root := built.fake.publisher.Next(t, 2,
		trusttest.Change{AddEveryday: []trusttest.Key{trusttest.HardwareKey(t, "p2")}}, recovery)
	built.fake.mutex.Lock()
	built.fake.publisher.Take(statement, root)
	built.fake.mutex.Unlock()
	return built
}

// A new key list lifts the floor to its version (D393; "a new root lifts the floor"): a record still
// under the older list is not taken even with a higher sequence, and one under the new list is.
func TestRelease_ANewKeyListLiftsTheFloorAboveARecordUnderTheOldOne(t *testing.T) {
	t.Parallel()
	built := publisherAtTwo(t)
	older := aSecurityRelease()
	older.Sequence, older.Latest = 2, "v0.3.0"
	older.Images["v0.3.0"] = "sha256:" + strings.Repeat("e", 64)
	built.setRelease(older)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(t.Context())
	if known := built.service.Release(); known.Latest != "v0.2.1" {
		t.Errorf("a record under key list 1, the list at 2: the latest is %q; want it passed over", known.Latest)
	}
	newer := *older
	newer.RootVersion, newer.Sequence = 2, 1
	built.setRelease(&newer)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(t.Context())
	if known := built.service.Release(); known.Latest != "v0.3.0" {
		t.Errorf("a record under key list 2: the core's latest is %q; want v0.3.0", known.Latest)
	}
}

// A core that follows the publisher's key list to a new version passes over a record still signed
// under the older one, which it never offers; it says so in the release problem the Update page and
// the attention page show, and says no more once a record under the new list is served (the plan's
// "A record signed under an older key list", item 5).
func TestRelease_ARecordUnderAnOlderKeyListIsPassedOverAndSaid(t *testing.T) {
	t.Parallel()
	built := publisherAtTwo(t)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(t.Context())
	known := built.service.Release()
	if !strings.Contains(known.Problem, "signed under key list 1, older than the 2 held") {
		t.Errorf("with the key list at 2 and the record under 1, the problem is %q; want it said", known.Problem)
	}
	again := aSecurityRelease()
	again.RootVersion = 2
	built.setRelease(again)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(t.Context())
	if known = built.service.Release(); known.Problem != "" || known.Latest != "v0.2.1" {
		t.Errorf("with a record under key list 2 the core knows %+v; want no problem", known)
	}
}

// setCompat has the fake discovery answer "are we compatible?" as statement says, nil as one before
// D586, which lacks the route, or fail to answer it (isFailing); it is the questions asked so far.
func (built *world) setCompat(statement *compat.Statement, isFailing bool) []compat.Question {
	built.fake.mutex.Lock()
	defer built.fake.mutex.Unlock()
	built.fake.compat, built.fake.failing["GET "+compat.Path] = statement, isFailing
	return slices.Clone(built.fake.compatAsks)
}

// With the release check the core asks its discovery "are we compatible?" as a core of its own
// release speaking its discovery's protocol, and keeps the release the discovery runs and what it
// speaks in its Status (D586 §6). A discovery before D586 answers not-found, which is unknown; one
// that cannot answer keeps what it last said.
func TestRelease_AsksItsDiscoveryWhatItSpeaks(t *testing.T) {
	t.Parallel()
	built := connected(t)
	ctx := t.Context()
	built.setRelease(aSecurityRelease())
	built.service.step(ctx)
	if status := built.service.Status(); status.DiscoverySpeaks != nil || status.DiscoveryRelease != "" {
		t.Errorf("from a discovery without the route the core keeps %v, %q; want unknown",
			status.DiscoverySpeaks, status.DiscoveryRelease)
	}
	speaks := compat.Speaks{"discovery-core": compat.RangeOf(1, 2)}
	built.setCompat(&compat.Statement{Role: compat.RoleDiscovery, Release: "v0.9.1", Speaks: speaks}, false)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	status := built.service.Status()
	if status.DiscoveryRelease != "v0.9.1" || !maps.Equal(status.DiscoverySpeaks, speaks) {
		t.Errorf("the core keeps %v, %q; want what the discovery said", status.DiscoverySpeaks, status.DiscoveryRelease)
	}
	// What Status hands out is the reader's own: one changing it changes nothing the service holds.
	status.DiscoverySpeaks["discovery-core"] = compat.RangeOf(7, 9)
	said := compat.Speaks{"discovery-core": compat.RangeOf(1, 2)}
	if status = built.service.Status(); !maps.Equal(status.DiscoverySpeaks, said) {
		t.Errorf("after a reader changed its copy the core keeps %v; want what it was told", status.DiscoverySpeaks)
	}
	major := discoveryproto.ProtocolMajor
	asked := built.setCompat(nil, true)
	if len(asked) != 2 || asked[1].AnswerVersion != compat.Version || asked[1].Role != compat.RoleCore ||
		asked[1].Release != "v0.1.0" || asked[1].Speaks["discovery-core"] != compat.RangeOf(major, major) ||
		len(asked[1].Speaks) != 2 {
		t.Errorf("the core asked %+v; want at each check, in the newest version, as a core of its release "+
			"speaking its protocol and a grease boundary", asked)
	}
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	if status = built.service.Status(); !maps.Equal(status.DiscoverySpeaks, speaks) {
		t.Errorf("when the discovery fails to answer the core keeps %v; want what it last said", status.DiscoverySpeaks)
	}
	built.setCompat(nil, false)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	if status = built.service.Status(); status.DiscoverySpeaks != nil {
		t.Errorf("from a discovery that no longer has the route the core keeps %v; want unknown",
			status.DiscoverySpeaks)
	}
}

// needingDiscoveryCore2 is aSecurityRelease with its latest needing major 2 of the discovery's
// protocol, and its security fix in a release before it that needs nothing.
func needingDiscoveryCore2() *release.Record {
	record := aSecurityRelease()
	record.Needs = map[string]release.Needs{"v0.2.1": {"discovery-core": "2"}}
	return record
}

// A release whose needs the discovery does not speak is held back: no release is offered and the
// one held back is said with what it needs, so that an admin updates the discovery first; once the
// discovery speaks it, the release is offered. A discovery whose speech is unknown, as every one
// before D586 is, holds nothing back (D586 §4).
func TestRelease_HoldsBackAReleaseItsDiscoveryCannotServe(t *testing.T) {
	t.Parallel()
	built := connected(t)
	ctx := t.Context()
	built.setRelease(needingDiscoveryCore2())
	built.service.step(ctx)
	if known := built.service.Release(); known.Latest != "v0.2.1" || known.HeldBack != nil {
		t.Errorf("with the discovery's speech unknown the core knows %+v; want v0.2.1 offered", known)
	}
	built.setCompat(&compat.Statement{
		Role: compat.RoleDiscovery, Release: "v0.9.0", Speaks: compat.Speaks{"discovery-core": compat.RangeOf(1, 1)},
	}, false)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	known := built.service.Release()
	if known.Latest != "" || known.Digest != "" || known.Location != "" || !known.LatestSince.IsZero() ||
		known.HeldBack == nil || known.HeldBack.Version != "v0.2.1" ||
		!maps.Equal(known.HeldBack.Needs, release.Needs{"discovery-core": "2"}) {
		t.Errorf("with a discovery speaking discovery-core 1 the core knows %+v; want nothing offered and v0.2.1 "+
			"held back, needing discovery-core=2", known)
	}
	if known.MayInstallAutomatically(built.clock.Now().Add(AutomaticInstallHold)) {
		t.Error("a held-back release may be installed automatically; want never")
	}
	built.setCompat(&compat.Statement{
		Role: compat.RoleDiscovery, Release: "v0.9.1", Speaks: compat.Speaks{"discovery-core": compat.RangeOf(1, 2)},
	}, false)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	if known = built.service.Release(); known.Latest != "v0.2.1" || known.HeldBack != nil ||
		!known.LatestSince.Equal(built.clock.Now()) {
		t.Errorf("once the discovery speaks discovery-core 2 the core knows %+v; want v0.2.1 offered from now", known)
	}
}

// The core reads its discovery's answer in every version it knows: a discovery of v0.8.44 answers
// version 1 to a question asking version 2, as it knows no other (D785 §1). One that answers what
// the core cannot read, a newer version or no discovery's answer, holds every release back and is
// the release check's problem, which Overview shows, until it is read again (D785 §5).
func TestRelease_ReadsEveryVersionOfItsDiscoverysAnswerAndHoldsBackOnOneItCannot(t *testing.T) {
	t.Parallel()
	built := connected(t)
	ctx := t.Context()
	built.setRelease(aSecurityRelease())
	setBody := func(body string) {
		built.fake.mutex.Lock()
		defer built.fake.mutex.Unlock()
		built.fake.compatBody = []byte(body)
	}
	setBody(`{"compat":1,"role":"discovery","release":"v0.8.44","speaks":{"discovery-core":[1,1]},` +
		`"verdict":"ok","words":"w","recover":""}`)
	built.service.step(ctx)
	if status, known := built.service.Status(), built.service.Release(); status.DiscoveryRelease != "v0.8.44" ||
		status.DiscoverySpeaks["discovery-core"] != compat.RangeOf(1, 1) || known.Latest != "v0.2.1" ||
		known.Problem != "" {
		t.Errorf("from a discovery answering version 1 the core keeps %+v and knows %+v; want it read", status, known)
	}
	for _, body := range []string{
		`{"answerVersion":3,"role":"discovery","speaks":{"discovery-core":[1,1]}}`,
		`{"answerVersion":2,"role":"core","release":"v0.9.0","speaks":{},"verdict":"ok","verdictMessage":"",` +
			`"recoveryUrl":""}`,
		`<!doctype html><title>a page</title>`,
	} {
		setBody(body)
		built.clock.Advance(releaseCheckEvery)
		built.service.step(ctx)
		known := built.service.Release()
		if known.Latest != "" || known.HeldBack == nil || known.HeldBack.Version != "v0.2.1" ||
			!strings.Contains(known.Problem, "no release is offered") || built.service.Status().DiscoverySpeaks != nil {
			t.Errorf("from a discovery answering %s the core knows %+v; want v0.2.1 held back and the problem said",
				body, known)
		}
	}
	setBody(`{"answerVersion":2,"role":"discovery","release":"v0.9.1","speaks":{"discovery-core":[1,1]},` +
		`"verdict":"ok","verdictMessage":"","recoveryUrl":"","grease":0}`)
	built.clock.Advance(releaseCheckEvery)
	built.service.step(ctx)
	if known := built.service.Release(); known.Latest != "v0.2.1" || known.HeldBack != nil || known.Problem != "" {
		t.Errorf("once the discovery's answer is read again the core knows %+v; want v0.2.1 offered", known)
	}
}

// A pending security fix is held back the same way: the core still says it lacks the fix, but offers
// no release while the latest is held back, since every route to install follows the latest.
func TestRelease_HoldsBackASecurityFixLikeAnyRelease(t *testing.T) {
	t.Parallel()
	built := connected(t)
	built.setCompat(&compat.Statement{
		Role: compat.RoleDiscovery, Release: "v0.9.0", Speaks: compat.Speaks{"discovery-core": compat.RangeOf(1, 1)},
	}, false)
	built.setRelease(needingDiscoveryCore2())
	built.service.step(t.Context())
	known := built.service.Release()
	if known.Security == nil || known.Security.FixedIn != "v0.2.0" || known.Latest != "" || known.HeldBack == nil ||
		known.HeldBack.Version != "v0.2.1" {
		t.Errorf("a core lacking a fix, its latest held back, knows %+v; want the fix said and v0.2.1 held back", known)
	}
}
