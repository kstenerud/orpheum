// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// startedRun is a watched run of a hanging fake FFmpeg going on, on its own goroutine.
type startedRun struct {
	fake  testutil.FakeFFmpeg
	ended chan error
}

// startHangingRun starts run on ctx, of a fake that hangs once it has reported, and returns once it
// has.
func startHangingRun(ctx context.Context, t *testing.T, run WatchedRun) startedRun {
	t.Helper()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{Progress: hangingProgress, Hang: testutil.HangUntilQuit})
	runner, _ := watchedRunner(t, fake, clocktest.NewFake(time.Date(2026, 12, 17, 12, 0, 0, 0, time.UTC)))
	reported := make(chan struct{}, 1)
	run.Arguments, run.Watch = []string{"-i", "x"}, testWatch
	run.Watch.OnProgress = func(Progress) {
		select {
		case reported <- struct{}{}:
		default:
		}
	}
	started := startedRun{fake: fake, ended: make(chan error, 1)}
	go func() {
		_, err := runner.RunWatched(ctx, run)
		started.ended <- err
	}()
	testutil.Receive(t, reported, "the run's report")
	return started
}

// policyAndNice are the scheduling policy and the nice of a process's /proc stat: fields 41 and
// 19, counted after the name, which may hold spaces.
func policyAndNice(t *testing.T, pid int) (policy, nice string) {
	t.Helper()
	stat, err := os.ReadFile(fmt.Sprintf("/proc/%d/stat", pid))
	if err != nil {
		t.Fatal(err)
	}
	fields := strings.Fields(string(stat[bytes.LastIndexByte(stat, ')')+1:])) // the first is field 3
	const niceField = 19
	return policyOfStat(t, stat), fields[niceField-3]
}

// D741 §1: a played film's trickplay run gets the processor as playback's work does, below the
// film's chunks and above the background's idle work. Already running idle when its film is played,
// it is stopped, as an unprivileged process cannot leave the idle class, for its maker to start it
// again; a run that does not ask is idle whatever drives it.
func TestRunWatched_AnIdleRunAPlayDrivesStartsBelowPlaybackAndOneStartedIdleIsStoppedWhenPlayed(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	for _, check := range []struct {
		what                 string
		leavesIdleWhenPlayed bool
		wantPolicy, wantNice string
	}{
		{"a run that leaves the idle class when played", true, policyNormal, "5"},
		{"a run that does not", false, policyIdle, "0"},
	} {
		played := &Playing{}
		played.Set(true)
		run := startHangingRun(WithPlaying(ctx, played), t,
			WatchedRun{IsIdle: true, LeavesIdleWhenPlayed: check.leavesIdleWhenPlayed})
		if policy, nice := policyAndNice(t, run.fake.HungPID(t)); policy != check.wantPolicy || nice != check.wantNice {
			t.Errorf("%s, played, has policy %s at nice %s; want %s at %s",
				check.what, policy, nice, check.wantPolicy, check.wantNice)
		}
	}

	notYet := &Playing{}
	run := startHangingRun(WithPlaying(ctx, notYet), t, WatchedRun{IsIdle: true, LeavesIdleWhenPlayed: true})
	if policy := schedulingPolicy(t, run.fake.HungPID(t)); policy != policyIdle {
		t.Errorf("a run not yet played has policy %s; want idle, %s", policy, policyIdle)
	}
	notYet.Set(true)
	if err := testutil.Receive(t, run.ended, "the idle run's end once played"); !errors.Is(err, ErrPlayed) {
		t.Errorf("the idle run, played, ended %v; want ErrPlayed", err)
	}
}
