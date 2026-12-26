// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// answeringRunner answers every ffprobe run with output, but a run refuse says is refused, and counts
// the runs.
type answeringRunner struct {
	output []byte
	refuse func(arguments []string) bool
	mutex  sync.Mutex
	runs   int
}

func (runner *answeringRunner) RunOnFilm(
	_ context.Context, _ execx.Tool, _ execx.Film, arguments []string, _ int,
) ([]byte, error) {
	runner.mutex.Lock()
	defer runner.mutex.Unlock()
	runner.runs++
	if runner.refuse != nil && runner.refuse(arguments) {
		return nil, errors.New("the run failed")
	}
	return slices.Clone(runner.output), nil
}

// proberAnswering is a prober each of whose runs runner answers.
func proberAnswering(runner filmRunner) *Prober {
	return &Prober{runs: runner, timeout: time.Minute}
}

// D868 §2: what ffprobe wrote of a file is kept, and the probe read again from it is the probe read
// from the file, every run of it answered from what was kept and none of the file read.
func TestReparse_ReadsTheProbeAgainFromItsKeptOutputAlone(t *testing.T) {
	t.Parallel()
	runner := &answeringRunner{output: ffprobeOutputOfFields(t, "progressive", []sampledFrame{{0, 0}, {1, 1}})}
	prober := proberAnswering(runner)
	probed, kept, err := prober.ProbeKeepingOutput(t.Context(), execx.Film{Path: "/media/film.mkv"})
	if err != nil {
		t.Fatal(err)
	}
	runsOfTheFile := runner.runs
	if runsOfTheFile < 3 {
		t.Fatalf("the probe made %d runs; the test wants its tails and samplings too", runsOfTheFile)
	}
	reparsed, isWhole, err := prober.Reparse(t.Context(), kept)
	if err != nil || !isWhole {
		t.Fatalf("Reparse = whole %v, %v; want the probe again", isWhole, err)
	}
	if runner.runs != runsOfTheFile {
		t.Errorf("reading the kept output again ran ffprobe %d more times", runner.runs-runsOfTheFile)
	}
	if !reflect.DeepEqual(reparsed, probed) {
		t.Errorf("the probe read again is\n%+v\nwant the file's\n%+v", reparsed, probed)
	}
}

// D868 §2: a run the kept output lacks, a run of ffprobe that failed when it was kept or one the
// probe asks now and did not then, is not made up: the kept output cannot give the probe, and the
// file is read.
func TestReparse_AKeptOutputLackingARunCannotGiveTheProbe(t *testing.T) {
	t.Parallel()
	output := ffprobeOutputOfFields(t, "progressive", nil)
	failing := &answeringRunner{output: output, refuse: func(arguments []string) bool {
		return slices.Contains(arguments, "frame=interlaced_frame,top_field_first")
	}}
	_, kept, err := proberAnswering(failing).ProbeKeepingOutput(t.Context(), execx.Film{Path: "/media/film.mkv"})
	if err != nil {
		t.Fatal(err)
	}
	if _, isWhole, err := proberAnswering(failing).Reparse(t.Context(), kept); err != nil || isWhole {
		t.Errorf("Reparse of output lacking the failed sampling = whole %v, %v; want not whole", isWhole, err)
	}
}

// D868 §2: a disc's title is read from the disc's own records as well as ffprobe's output, so its
// kept output is never read again in place of the disc.
func TestReparse_ADiscTitlesKeptOutputIsNotReadAgain(t *testing.T) {
	t.Parallel()
	runner := &answeringRunner{output: ffprobeOutputOfFields(t, "progressive", nil)}
	recording := &recordingRunner{inner: runner, header: keptHeader{IsDisc: true}}
	if _, err := recording.RunOnFilm(t.Context(), execx.FFprobe, execx.Film{Path: "/media/disc"},
		arguments(execx.Film{Path: "/media/disc"}), maxOutputBytes); err != nil {
		t.Fatal(err)
	}
	kept, err := recording.kept()
	if err != nil {
		t.Fatal(err)
	}
	if _, isWhole, err := proberAnswering(runner).Reparse(t.Context(), kept); err != nil || isWhole {
		t.Errorf("Reparse of a disc title's output = whole %v, %v; want not whole", isWhole, err)
	}
}

// D868 §2: kept output that is not a probe's is an error, never a probe.
func TestReparse_OutputThatIsNotKeptOutputIsAnError(t *testing.T) {
	t.Parallel()
	for _, output := range [][]byte{nil, []byte("not compressed")} {
		if _, isWhole, err := proberAnswering(&answeringRunner{}).Reparse(t.Context(), output); err == nil || isWhole {
			t.Errorf("Reparse(%q) = whole %v, %v; want an error", output, isWhole, err)
		}
	}
}

// D868 §2, D534 §1: a sound whose long first packet the first packets cannot judge is listed alone by
// a run of its own, and that run is kept with the others: the probe read again from the kept output
// is the file's, and ffprobe runs no more.
func TestReparse_ASoundListedAloneIsReadAgainFromItsKeptRun(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{
		Stdout: string(ffprobeOutputOfSound(t, soundPackets(1407883, 3))),
	})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	prober := NewProber(runner, time.Minute)
	probed, kept, err := prober.ProbeKeepingOutput(t.Context(), execx.Film{Path: "/media/film.mp4"})
	if err != nil {
		t.Fatal(err)
	}
	calls := fake.Calls(t)
	checkListedAlone(t, slices.DeleteFunc(slices.Clone(calls), isFieldSampling))
	reparsed, isWhole, err := prober.Reparse(t.Context(), kept)
	if err != nil || !isWhole {
		t.Fatalf("Reparse = whole %v, %v; want the probe again", isWhole, err)
	}
	if again := fake.Calls(t); len(again) != len(calls) {
		t.Errorf("reading the kept output again ran ffprobe %d more times: %+v", len(again)-len(calls),
			again[len(calls):])
	}
	if !reflect.DeepEqual(reparsed, probed) {
		t.Errorf("the probe read again is\n%+v\nwant the file's\n%+v", reparsed, probed)
	}
}
