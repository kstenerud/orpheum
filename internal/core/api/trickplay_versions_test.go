// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/assembly"
	"github.com/kstenerud/orpheum/internal/core/auth/authtest"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/core/trickplay"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/build"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// shippedTrickplayVersion is the version every file's scrub-bar pictures are wanted at by the
// raises this build ships, none of which concerns some files alone.
var shippedTrickplayVersion = trickplay.StoredVersionOf(raises.Set{}, raises.Facts{})

// film1PayloadHash and film2PayloadHash are the bytes of shelveFilms' films 1 and 2.
var (
	film1PayloadHash = []byte{0x0a, 0x0b}
	film2PayloadHash = []byte{0x0c, 0x0d}
)

// recipeRaisedForMatroska are the shipped raises with the scrub pictures' recipe raised for the files
// in Matroska alone: film 2, not film 1.
func recipeRaisedForMatroska(t *testing.T) raises.Set {
	t.Helper()
	raised, err := raises.Set{}.Raised(raises.TrickplayRecipe, raises.Raise{
		Version: raises.Set{}.Newest(raises.TrickplayRecipe) + 1, Why: "a test's better recipe for Matroska",
		Concerns: []raises.Concern{{Facts: map[string][]string{"format.formatNames": {"matroska"}}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	return raised
}

// keepPicturesMade keeps payloadHash's pictures as made at version, its run done and sheet 0 of
// image webp, its image in the cache directory, as an earlier start kept them: no index file.
func (harness testHarness) keepPicturesMade(t *testing.T, payloadHash []byte, version int64, webp string) {
	t.Helper()
	harness.keepTrickplayEnd(t, payloadHash, version, "")
	err := harness.cache.Write(t.Context(), func(queries *cachegen.Queries) error {
		return queries.UpsertTrickplaySheet(t.Context(), cachegen.UpsertTrickplaySheetParams{
			PayloadHash: payloadHash, Version: version, SheetIndex: 0, SheetSha256Hex: shaOf(webp),
			SizeBytes: int64(len(webp)), PictureHeight: 180, MadeAt: 1,
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := harness.directories.WriteTrickplaySheet(shaOf(webp), []byte(webp)); err != nil {
		t.Fatal(err)
	}
}

// servedSheets are the images of the sheets served of fileID's scrub-bar pictures, none while none
// is.
func servedSheets(t *testing.T, service *trickplay.Service, fileID int64) []string {
	t.Helper()
	pictures, err := service.PicturesOf(t.Context(), fileID)
	if errors.Is(err, trickplay.ErrNoPictures) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	images := make([]string, 0, len(pictures.Sheets))
	for _, sheet := range pictures.Sheets {
		images = append(images, sheet.Sha256Hex)
	}
	return images
}

// hasTrickplayIndex says whether the cache directory holds the index of payloadHash's pictures at
// version.
func (harness testHarness) hasTrickplayIndex(t *testing.T, payloadHash []byte, version int64) bool {
	t.Helper()
	_, err := harness.directories.ReadTrickplayIndex(instancedir.TrickplayIndexName{
		PayloadHashHex: hex.EncodeToString(payloadHash), Version: version,
	})
	if err != nil && !errors.Is(err, instancedir.ErrNotFound) {
		t.Fatal(err)
	}
	return err == nil
}

// A raise that concerns some files wants only theirs made again: the sweep finds the files it
// concerns among those whose pictures are made, and the others' stay wanted at the version they were
// made at (D649 §1).
func TestTrickplay_ARaiseRemakesOnlyThePicturesOfTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	harness := newHarnessRaising(t, recipeRaisedForMatroska(t))
	harness.shelveFilmsForTrickplay(t)
	harness.keepPicturesMade(t, film1PayloadHash, shippedTrickplayVersion, "RIFF film 1")
	harness.keepPicturesMade(t, film2PayloadHash, shippedTrickplayVersion, "RIFF film 2")
	if ids := harness.filesForTrickplay(t); !slices.Equal(ids, []int64{2}) {
		t.Errorf("after a raise for Matroska, the sweep finds %v; want film 2 alone", ids)
	}
	for fileID, want := range map[int64]bool{1: false, 2: true} {
		version, err := harness.trickplay.VersionWantedOf(t.Context(), fileID)
		if err != nil {
			t.Fatal(err)
		}
		if isRaised := version > shippedTrickplayVersion; isRaised != want {
			t.Errorf("film %d is wanted at version %d; want raised past %d: %t", fileID, version,
				shippedTrickplayVersion, want)
		}
	}
}

// A file whose pictures a raise wants made again serves the older version's while the new are made,
// a sheet of the new run already kept included, and the new ones once their run is done (D649 §3).
func TestTrickplay_TheOldPicturesAreServedUntilTheNewAreMade(t *testing.T) {
	t.Parallel()
	harness := newHarnessRaising(t, recipeRaisedForMatroska(t))
	harness.createAdminAndSignIn(t)
	harness.shelveFilmsForTrickplay(t)
	harness.keepPicturesMade(t, film2PayloadHash, shippedTrickplayVersion, "RIFF old")
	command, finished := harness.startTrickplay(t, 90, false)
	if err := harness.postSheet(t, command, 90, 0, "RIFF new"); err != nil {
		t.Fatal(err)
	}
	if served := servedSheets(t, harness.trickplay, 2); !slices.Equal(served, []string{shaOf("RIFF old")}) {
		t.Errorf("while the new pictures are made, film 2 serves %v; want the old sheet", served)
	}
	harness.deliver(t, 90, nodeproto.Result{Trickplay: &nodeproto.TrickplayResult{}})
	if err := testutil.Receive(t, finished, "the trickplay to end"); err != nil {
		t.Fatalf("the new pictures' run ended %v; want done", err)
	}
	if served := servedSheets(t, harness.trickplay, 2); !slices.Equal(served, []string{shaOf("RIFF new")}) {
		t.Errorf("once the new pictures are made, film 2 serves %v; want the new sheet", served)
	}
}

// A new version's run done removes the older versions of the bytes: their rows, their index file and
// the images no other row names (D649 §3).
func TestTrickplay_APicturesNewVersionDoneRemovesTheOldsSheets(t *testing.T) {
	t.Parallel()
	harness := newHarnessRaising(t, recipeRaisedForMatroska(t))
	harness.createAdminAndSignIn(t)
	harness.shelveFilmsForTrickplay(t)
	harness.keepPicturesMade(t, film2PayloadHash, shippedTrickplayVersion, "RIFF old")
	if _, err := harness.trickplay.ForgetTheRemoved(t.Context()); err != nil {
		t.Fatal(err)
	}
	if !harness.hasTrickplayIndex(t, film2PayloadHash, shippedTrickplayVersion) {
		t.Fatal("the old version kept has no index file to be removed")
	}
	command, finished := harness.startTrickplay(t, 90, false)
	if err := harness.postSheet(t, command, 90, 0, "RIFF new"); err != nil {
		t.Fatal(err)
	}
	harness.deliver(t, 90, nodeproto.Result{Trickplay: &nodeproto.TrickplayResult{}})
	if err := testutil.Receive(t, finished, "the trickplay to end"); err != nil {
		t.Fatalf("the new pictures' run ended %v; want done", err)
	}
	isRunKept := harness.isTrickplayKept(t, film2PayloadHash, shippedTrickplayVersion)
	isIndexKept := harness.hasTrickplayIndex(t, film2PayloadHash, shippedTrickplayVersion)
	isImageKept := harness.hasTrickplayImage(t, shaOf("RIFF old"))
	if isRunKept || isIndexKept || isImageKept {
		t.Errorf("after the new version is done, the old run kept %t, its index %t, its image %t; want none",
			isRunKept, isIndexKept, isImageKept)
	}
	if !harness.hasTrickplayImage(t, shaOf("RIFF new")) {
		t.Error("the new version's image was removed with the old")
	}
}

// The removed files' sweep removes the older versions that a newer one done supersedes, as a start
// that kept them before they were removed at done left them (D649 §3).
func TestTrickplay_TheSweepRemovesTheVersionsANewerDoneSupersedes(t *testing.T) {
	t.Parallel()
	harness := newHarnessRaising(t, recipeRaisedForMatroska(t))
	harness.shelveFilmsForTrickplay(t)
	newer := shippedTrickplayVersion + 1
	harness.keepPicturesMade(t, film2PayloadHash, shippedTrickplayVersion, "RIFF old")
	harness.keepPicturesMade(t, film2PayloadHash, newer, "RIFF new")
	if _, err := harness.trickplay.ForgetTheRemoved(t.Context()); err != nil {
		t.Fatal(err)
	}
	if harness.isTrickplayKept(t, film2PayloadHash, shippedTrickplayVersion) ||
		harness.hasTrickplayImage(t, shaOf("RIFF old")) {
		t.Error("the sweep kept a version a newer done one supersedes")
	}
	if !harness.isTrickplayKept(t, film2PayloadHash, newer) || !harness.hasTrickplayImage(t, shaOf("RIFF new")) {
		t.Error("the sweep removed the newest version done")
	}
}

// The sweep asks for the pictures of the files played most lately first, then the newest found
// (D649 §4).
func TestTrickplay_TheSweepQueuesTheLatestWatchedFirst(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	harness.shelveFilmsForTrickplay(t)
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO play_position (user_id, file_id, position_ms, report_seq, updated_at_ms)
			VALUES ((SELECT min(id) FROM user), 2, 600000, 1, 1)`)
	if ids := harness.filesForTrickplay(t); !slices.Equal(ids, []int64{2, 1}) {
		t.Errorf("with film 2 played, the sweep finds %v; want film 2 first", ids)
	}
}

// A cache.db thrown out, or whose pictures part was, keeps the pictures made from their index files
// at the next start, before the removed files' sweep removes every image no row names: the sheets
// are served as they were and their images stay (D649 §5).
func TestTrickplay_ACacheWhosePicturesPartWasDiscardedKeepsItsSheetsFromTheirIndex(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	harness.shelveFilmsForTrickplay(t)
	command, finished := harness.startTrickplay(t, 90, false)
	harness.postSheetsZeroTwiceAndOne(t, command)
	harness.deliver(t, 90, nodeproto.Result{Trickplay: &nodeproto.TrickplayResult{}})
	if err := testutil.Receive(t, finished, "the trickplay to end"); err != nil {
		t.Fatalf("a made trickplay ended %v; want done", err)
	}
	again := harness.startAgain(t, storetest.OpenCache(t), raises.Set{}, slog.New(slog.DiscardHandler))
	if _, err := again.ForgetTheRemoved(t.Context()); err != nil {
		t.Fatal(err)
	}
	want := []string{shaOf("RIFF sheet 0"), shaOf("RIFF sheet 1")}
	if served := servedSheets(t, again, 2); !slices.Equal(served, want) {
		t.Errorf("after a start with an empty cache.db, film 2 serves %v; want %v", served, want)
	}
	for _, image := range want {
		if !harness.hasTrickplayImage(t, image) {
			t.Errorf("image %s was removed as named by no row", image)
		}
	}
	if ids, err := again.FilesToMake(t.Context()); err != nil || !slices.Equal(ids, []int64{1}) {
		t.Errorf("after the start, the sweep finds %v, %v; want film 1 alone", ids, err)
	}
}

// startAgain starts a second core on the harness's database and directories with cache, wanting
// each file's work by wanted and logging to logger, as the server's next start, and returns its scrub
// pictures. A new cache is a start after cache.db was thrown out.
func (harness testHarness) startAgain(
	t *testing.T, cache *store.Cache, wanted raises.Set, logger *slog.Logger,
) *trickplay.Service {
	t.Helper()
	key, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	nodes := &fakeNodes{}
	core, err := assembly.Build(t.Context(), assembly.Parts{
		Database: harness.database, Cache: cache, Directories: harness.directories,
		Settings: settingstest.Seeded(t, harness.database), SecretKey: key, KeySalt: []byte("a core's own 16b"),
		SetupCodes: &authtest.SetupCodes{}, Clock: harness.clock, Random: rand.Reader,
		Jitter: jobqueuetest.Unjittered(), Logger: logger, Raises: wanted,
		Build: build.Provenance{Version: "test"}, StartID: "a-second-start", Nodes: nodes,
		NodeBytes: harness.nodeBytes, ScanRequests: nodes, FileReads: &fakeFileReads{}, Subtitler: &fakeSubtitler{},
		ReadOwnUse: readOwnUse(),
	})
	if err != nil {
		t.Fatal(err)
	}
	return core.Trickplay
}

// A start logs how many files' pictures a raise leaves owed: those made at a version older than the
// one wanted of them, on the line of the kind raised, with the version and why of the raise in force;
// a raise of the recipe leaves no file owing the trickplay version (D649 §6).
func TestTrickplay_AStartLogsHowManyFilesARaiseLeavesOwingTheirPictures(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.shelveFilmsForTrickplay(t)
	harness.keepPicturesMade(t, film1PayloadHash, shippedTrickplayVersion, "RIFF film 1")
	harness.keepPicturesMade(t, film2PayloadHash, shippedTrickplayVersion, "RIFF film 2")
	logs := &testutil.Log{}
	raised := recipeRaisedForMatroska(t)
	harness.startAgain(t, harness.cache, raised, slog.New(slog.NewJSONHandler(logs, nil)))
	owed := slices.DeleteFunc(testutil.LinesWith(logs.String(), "raisesOwed"), func(line string) bool {
		return !strings.Contains(line, `"work":"trickplay`)
	})
	if len(owed) != 1 || !strings.Contains(owed[0], `"work":"trickplayRecipe"`) ||
		!strings.Contains(owed[0], `"files":1`) {
		t.Fatalf("a start after a raise for film 2 logged %q; want the scrub pictures' recipe owed by 1 file", owed)
	}
	for _, want := range []string{
		`"version":` + strconv.Itoa(raised.Newest(raises.TrickplayRecipe)),
		`"why":"a test's better recipe for Matroska"`,
	} {
		if !strings.Contains(owed[0], want) {
			t.Errorf("logged %s; want %s in it, the raise in force", owed[0], want)
		}
	}
}

// Pictures kept before their index files were written get one at the removed files' sweep, so a
// cache.db thrown out later keeps them too (D649 §5).
func TestTrickplay_PicturesMadeBeforeTheIndexGetOne(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	harness.shelveFilmsForTrickplay(t)
	harness.keepPicturesMade(t, film2PayloadHash, shippedTrickplayVersion, "RIFF kept")
	if harness.hasTrickplayIndex(t, film2PayloadHash, shippedTrickplayVersion) {
		t.Fatal("pictures kept by rows alone already have an index file")
	}
	if _, err := harness.trickplay.ForgetTheRemoved(t.Context()); err != nil {
		t.Fatal(err)
	}
	if !harness.hasTrickplayIndex(t, film2PayloadHash, shippedTrickplayVersion) {
		t.Error("the sweep wrote no index file for pictures kept before the index")
	}
	if !harness.hasTrickplayImage(t, shaOf("RIFF kept")) {
		t.Error("the sweep removed the image of pictures it indexed")
	}
}
