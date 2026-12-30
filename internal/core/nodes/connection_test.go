// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"maps"
	"net/http"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// silentAfter is nodeSilentAfterSeconds' starting value, which the tests' settings keep.
const silentAfter = 30 * time.Second

func TestNodeConnection_IsConnectedWhileItPollsOrWasHeardLatelyAndSilentOtherwise(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, 200*time.Millisecond)
	ctx := t.Context()
	if connection, _ := harness.service.NodeConnection(ctx, 1); connection != AwaitingHello {
		t.Errorf("a node that has not said hello is %s, want %s", connection, AwaitingHello)
	}
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	heardAt := harness.clock.Now()
	if connection, lastHeard := harness.service.NodeConnection(ctx, reply.NodeID); connection != Connected ||
		!lastHeard.Equal(heardAt) {
		t.Errorf("just after its hello: %s, last heard %v; want connected, heard then", connection, lastHeard)
	}
	harness.clock.Advance(silentAfter)
	if connection, lastHeard := harness.service.NodeConnection(ctx, reply.NodeID); connection != Silent ||
		!lastHeard.Equal(heardAt) || harness.service.IsConnected(ctx, reply.NodeID) {
		t.Errorf("silent for nodeSilentAfterSeconds: %s, last heard %v; want silent, heard at its hello",
			connection, lastHeard)
	}
	if _, found := harness.service.ConnectedNodeID(ctx); found {
		t.Error("a silent node was offered as the connected one")
	}
	polled := make(chan struct{})
	go func() {
		defer close(polled)
		harness.poll(t, reply.NodeID, 0) // held for the fixture's poll hold
	}()
	// The poll is a real request: wait for it to open, as the clock the service reads stands still.
	deadline := time.Now().Add(5 * time.Second) //nolint:forbidigo // a real request, not the fake clock
	for !harness.service.IsConnected(ctx, reply.NodeID) {
		if time.Now().After(deadline) { //nolint:forbidigo // as above
			t.Fatal("the long-poll never opened")
		}
		time.Sleep(time.Millisecond)
	}
	harness.clock.Advance(silentAfter)
	if !harness.service.IsConnected(ctx, reply.NodeID) {
		t.Error("a node with a long-poll open is not connected")
	}
	testutil.Receive(t, polled, "the long-poll to end")
	harness.clock.Advance(silentAfter)
	if harness.service.IsConnected(ctx, reply.NodeID) {
		t.Error("the node is still connected nodeSilentAfterSeconds after its poll ended")
	}
}

// A node judged silent is said once, at warn, with how long it has not been heard; once heard
// again, the log says so, with how long it was silent (the logging audit of 2026-12-01, A5).
func TestNodeConnection_TheLogSaysOnceThatANodeWentSilentAndOnceThatItAnswersAgain(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	log := &testutil.Log{}
	harness.service.logger = slog.New(slog.NewTextHandler(log, nil))
	ctx := t.Context()
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	harness.clock.Advance(silentAfter + time.Second)
	harness.service.IsConnected(ctx, reply.NodeID)
	harness.service.IsConnected(ctx, reply.NodeID)
	wentSilent := testutil.LinesWith(log.String(), "nodeWentSilent")
	want := "nodeId=" + strconv.FormatInt(reply.NodeID, 10)
	if len(wentSilent) != 1 || !strings.Contains(wentSilent[0], "level=WARN") ||
		!strings.Contains(wentSilent[0], want) || !strings.Contains(wentSilent[0], "silentForMs=31000") {
		t.Errorf("a node judged silent twice was said %d times; want once, at warn, with %s and silentForMs=31000:\n%s",
			len(wentSilent), want, log)
	}
	harness.clock.Advance(4 * time.Second)
	harness.postStatus(t, reply.NodeID, nodeproto.Status{})
	harness.service.IsConnected(ctx, reply.NodeID)
	answers := testutil.LinesWith(log.String(), "nodeAnswersAgain")
	if len(answers) != 1 || !strings.Contains(answers[0], want) || !strings.Contains(answers[0], "silentForMs=35000") {
		t.Errorf("a node heard again was said %d times; want once, with %s and silentForMs=35000:\n%s",
			len(answers), want, log)
	}
}

// Work parked on a node judged silent awaits a signal. A node heard again with no hello (its status,
// a poll) gives none, so it brings the work back itself, as a hello does; before, the work waited
// for a hello that would not come while the node stayed connected (race B of
// core-node-handoff-2026-12-08).
func TestNodeConnection_ANodeHeardAgainWithNoHelloBringsBackTheWorkParkedOnItWhileSilent(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	queue := jobqueue.New[string](&jobqueuetest.Memory[string]{}, harness.clock,
		jobqueue.Config{Logger: slog.New(slog.DiscardHandler)})
	harness.service.destinations = queue
	ctx := t.Context()
	node := harness.hello(t, nodeproto.Hello{Name: "local"}).NodeID
	harness.clock.Advance(silentAfter + time.Second)
	look := queue.Look()
	parking, isParked := jobqueue.ParkingOf(harness.service.ParkUnlessConnected(ctx, node))
	if !isParked {
		t.Fatalf("a handler found the silent node %d connected; want its work parked on it", node)
	}
	queue.ParkAfter(ctx, parking, look)
	queue.ParkAfter(ctx, jobs.Parking{Destination: jobs.DestinationAnyNode, Reason: "no node", AwaitsSignal: true},
		queue.Look())
	harness.clock.Advance(4 * time.Second)
	harness.postStatus(t, node, nodeproto.Status{})
	for _, destination := range []jobs.Destination{jobs.NodeDestination(node), jobs.DestinationAnyNode} {
		if state, isParked := queue.DestinationState(destination); isParked {
			t.Errorf("node %d is heard again and %q is still parked (%+v); want its work brought back",
				node, destination, state)
		}
	}
}

// The sweep's safety net: work left parked on a node that is connected, which no signal answered,
// is brought back by the next sweep and said once, at warn; work parked on a silent node is not
// (core-node-handoff-2026-12-08, Option C step 3).
func TestUnparkParkedWhileConnected_TheNextSweepBringsBackWorkParkedOnAConnectedNodeAndSaysSoOnce(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	log := &testutil.Log{}
	harness.service.logger = slog.New(slog.NewTextHandler(log, nil))
	queue := jobqueue.New[string](&jobqueuetest.Memory[string]{}, harness.clock,
		jobqueue.Config{Logger: slog.New(slog.DiscardHandler)})
	harness.service.destinations = queue
	ctx := t.Context()
	silent := harness.hello(t, nodeproto.Hello{Name: "silent"}).NodeID
	harness.clock.Advance(silentAfter + time.Second)
	connected := harness.hello(t, nodeproto.Hello{Name: "connected"}).NodeID
	for _, node := range []int64{silent, connected} {
		queue.Park(ctx, jobs.Parking{
			Destination: jobs.NodeDestination(node), Reason: "not connected", AwaitsSignal: true,
			Since: harness.clock.Now(),
		})
	}
	harness.clock.Advance(5 * time.Second)
	sweep := func() int { return harness.service.UnparkParkedWhileConnected(ctx, queue.ParkedDestinations()) }
	if unparked := sweep(); unparked != 1 {
		t.Errorf("the sweep brought back %d destinations; want 1, the connected node's", unparked)
	}
	if state, isParked := queue.DestinationState(jobs.NodeDestination(connected)); isParked {
		t.Errorf("work parked on connected node %d is still parked after a sweep: %+v", connected, state)
	}
	if _, isParked := queue.DestinationState(jobs.NodeDestination(silent)); !isParked {
		t.Errorf("work parked on silent node %d was brought back; want it parked until the node is heard", silent)
	}
	sweep()
	said := testutil.LinesWith(log.String(), "parkedWhileConnected")
	want := []string{
		"level=WARN", "nodeId=" + strconv.FormatInt(connected, 10),
		"destination=" + string(jobs.NodeDestination(connected)), "parkedForMs=5000",
	}
	if len(said) != 1 || !containsAll(said[0], want) {
		t.Errorf("work parked on a connected node was said %d times over two sweeps; want once, with %q:\n%s",
			len(said), want, log)
	}
}

// containsAll is whether line holds every one of parts.
func containsAll(line string, parts []string) bool {
	for _, part := range parts {
		if !strings.Contains(line, part) {
			return false
		}
	}
	return true
}

// The minute's record of self use judges every node, one that has sent no status too, so its
// silence is said with nobody looking at a page (the logging audit of 2026-12-01, A5).
func TestSelfUses_SaysTheSilenceOfANodeThatSentNoStatus(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	log := &testutil.Log{}
	harness.service.logger = slog.New(slog.NewTextHandler(log, nil))
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	harness.clock.Advance(silentAfter + time.Second)
	harness.service.SelfUses(t.Context())
	wentSilent := testutil.LinesWith(log.String(), "nodeWentSilent")
	if want := "nodeId=" + strconv.FormatInt(reply.NodeID, 10); len(wentSilent) != 1 ||
		!strings.Contains(wentSilent[0], want) {
		t.Errorf("the minute's record said a silent node %d times; want once, with %s:\n%s", len(wentSilent), want, log)
	}
}

func TestSend_ACommandToANodeNotConnectedParksItsJobAndSendsNothing(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	ctx := t.Context()
	scan := nodeproto.Command{JobID: 3, Work: nodeproto.Work{
		Type: nodeproto.CommandList, List: &nodeproto.List{RootPath: "/media", Path: "."},
	}}
	err := harness.service.Send(ctx, 7, scan)
	parking, isParked := jobqueue.ParkingOf(err)
	if !isParked || parking.Destination != jobs.NodeDestination(7) || !parking.AwaitsSignal ||
		parking.Reason != "not connected" || !errors.Is(err, ErrNodeSilent) {
		t.Errorf("a command to a node that never said hello: %v (%+v); want its job parked on it until its hello",
			err, parking)
	}
	settingstest.Set(t, harness.settings, settings.ShouldScanOnNodeHello, "false")
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	heardAt := harness.clock.Now()
	if err := harness.service.Send(ctx, reply.NodeID, scan); err != nil {
		t.Fatalf("a command to a connected node: %v", err)
	}
	if commands, status := harness.poll(t, reply.NodeID, 0); status != http.StatusOK || len(commands.Commands) != 1 {
		t.Fatalf("the connected node was sent %+v (%d), want the one command", commands, status)
	}
	harness.clock.Advance(silentAfter + time.Second)
	parking, isParked = jobqueue.ParkingOf(harness.service.Send(ctx, reply.NodeID, scan))
	if !isParked || parking.Destination != jobs.NodeDestination(reply.NodeID) || !parking.Since.Equal(heardAt) {
		t.Errorf("a command to a silent node parks %+v (%v); want it parked since the node was last heard",
			parking, isParked)
	}
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 1); len(commands.Commands) != 0 {
		t.Errorf("a silent node was queued %+v; a parked job sends nothing", commands.Commands)
	}
}

func TestUnanswered_ParksOnANodeThatWentAwayAndIsTheJobsOwnFailureOtherwise(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	ctx := t.Context()
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	quiet := errors.New("node said nothing about job 3 for 5m0s")
	if err := harness.service.Unanswered(ctx, reply.NodeID, quiet); !errors.Is(err, quiet) {
		t.Errorf("a connected node that said nothing of a job: %v, want the job's own failure", err)
	}
	if _, isParked := jobqueue.ParkingOf(harness.service.Unanswered(ctx, reply.NodeID, quiet)); isParked {
		t.Error("a connected node's silence about one job parked the node")
	}
	harness.clock.Advance(silentAfter)
	parking, isParked := jobqueue.ParkingOf(harness.service.Unanswered(ctx, reply.NodeID, quiet))
	if !isParked || parking.Destination != jobs.NodeDestination(reply.NodeID) {
		t.Errorf("a node gone silent: parks %+v (%v), want the job parked on the node", parking, isParked)
	}
}

// A hello brings back the work parked on the node and on any node (D231 §6: a node's hello is its
// probe), and the work waiting for room on its slots and devices, of which it may say more than
// before (D240 §5).
func TestHello_BringsBackTheWorkParkedOnTheNodeAndOnAnyNode(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local", Devices: nodeproto.Devices{{Key: "zfs:tank"}}})
	node := reply.NodeID
	want := []jobs.Destination{
		jobs.NodeDestination(node), jobs.DestinationAnyNode,
		jobs.SlotDestination(node, "encode"), jobs.SlotDestination(node, "remux"),
		jobs.SlotDestination(node, "extract"), jobs.SlotDestination(node, "readThrough"),
		jobs.SlotDestination(node, "artwork"), jobs.SlotDestination(node, "trickplay"),
		jobs.ReaderDestination(node, "zfs:tank"),
	}
	if unparked := harness.destinations.all(); !slices.Equal(unparked, want) {
		t.Errorf("a hello unparked %q, want %q", unparked, want)
	}
}

// A device the node's last hello named and its next does not is gone: the work parked on its
// readers is brought back to go elsewhere, where it waited for good (the queue audit, 2026-11-23).
func TestHello_BringsBackTheWorkParkedOnADeviceTheNodeNoLongerNames(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	first := harness.hello(t, nodeproto.Hello{
		Name: "local", Devices: nodeproto.Devices{{Key: "zfs:tank"}, {Key: "usb:spare"}},
	})
	gone := jobs.ReaderDestination(first.NodeID, "usb:spare")
	unparkedBefore := len(harness.destinations.all())
	harness.hello(t, nodeproto.Hello{Name: "local", Devices: nodeproto.Devices{{Key: "zfs:tank"}}})
	if unparked := harness.destinations.all()[unparkedBefore:]; !slices.Contains(unparked, gone) {
		t.Errorf("a hello no longer naming a device unparked %q; want %q among them", unparked, gone)
	}
}

func TestStatus_ShowingRoomBringsBackTheRunsParkedOnThePreparedDirectory(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	sayStatus := func(diskUsedPercent int, availableMiB int64) {
		t.Helper()
		usage := nodeproto.PreparedUsage{
			DiskUsedPercent: diskUsedPercent, DiskUsedLimitPercent: 90,
			DiskAvailableBytes: availableMiB << 20, DiskMinFreeBytes: 100 << 20,
		}
		harness.postStatus(t, reply.NodeID, nodeproto.Status{PreparedUsage: &usage})
	}
	prepared := jobs.PreparedDirectoryDestination(reply.NodeID)
	sayStatus(95, 500)
	if slices.Contains(harness.destinations.all(), prepared) {
		t.Error("a status past the disk's limit unparked the prepared directory")
	}
	sayStatus(80, 50)
	if slices.Contains(harness.destinations.all(), prepared) {
		t.Error("a status below the disk's floor of free space unparked the prepared directory")
	}
	sayStatus(80, 500)
	if !slices.Contains(harness.destinations.all(), prepared) {
		t.Error("a status with room did not unpark the prepared directory (D231 §5)")
	}
}

func TestRemoveNode_ARetiredNodeIsToldToSayHelloAgainAndItsNameEnrolsANewNode(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, 0)
	ctx := t.Context()
	retired := harness.hello(t, nodeproto.Hello{Name: "local"}).NodeID
	if err := harness.service.RemoveNode(ctx, retired); err != nil {
		t.Fatal(err)
	}
	if connection, _ := harness.service.NodeConnection(ctx, retired); connection != AwaitingHello ||
		harness.service.IsConnected(ctx, retired) {
		t.Errorf("a retired node is %s, want %s and not connected", connection, AwaitingHello)
	}
	if _, status := harness.poll(t, retired, 0); status != http.StatusConflict {
		t.Errorf("a retired node's poll answered %d, want %d: say hello first", status, http.StatusConflict)
	}
	if enrolled := harness.hello(t, nodeproto.Hello{Name: "local"}).NodeID; enrolled == retired {
		t.Errorf("its name said hello again as node %d, the retired one; want a new node", enrolled)
	}
}

// A node retired while its long-poll waits is answered at once, told to say hello first, as its next
// request would be: neither held for the poll's hold nor read as a node the core still knows, which
// failed the poll with a panic (the queue audit, 2026-11-23).
func TestRemoveNode_ALongPollWaitingForTheRetiredNodeIsToldAtOnceToSayHelloFirst(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Hour)
	settingstest.Set(t, harness.settings, settings.ShouldScanOnNodeHello, "false")
	retired := harness.hello(t, nodeproto.Hello{Name: "local"}).NodeID
	answered := harness.pollCommands(t, retired)
	if err := harness.service.RemoveNode(t.Context(), retired); err != nil {
		t.Fatal(err)
	}
	if status := testutil.Receive(t, answered, "the waiting long-poll's answer"); status != http.StatusConflict {
		t.Errorf("the long-poll of a node retired as it waited answered %d, want %d: say hello first", status,
			http.StatusConflict)
	}
}

// pollCommands holds a long-poll for a node's commands open, as the node does, and returns the
// channel its answer's status arrives on (0 when the poll failed), once the core holds it.
func (harness *fixture) pollCommands(t *testing.T, nodeID int64) <-chan int {
	t.Helper()
	answered := make(chan int, 1)
	go func() {
		url := harness.server.URL + nodeproto.PathCommands + "?" + nodeproto.QueryAfterCommandSeq + "=0"
		request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, url, http.NoBody)
		if err != nil {
			answered <- 0
			return
		}
		request.Header.Set(NodeIDHeader, strconv.FormatInt(nodeID, 10))
		// On a connection of its own: one reused would be tried again, unseen, once the handler failed.
		client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
		response, err := client.Do(request)
		if err != nil {
			answered <- 0 // the poll failed: the core's handler panicked
			return
		}
		_ = response.Body.Close() //nolint:errcheck // read-only
		answered <- response.StatusCode
	}()
	for !harness.isPolling(nodeID) {
		runtime.Gosched()
	}
	return answered
}

// isPolling is whether a node holds a long-poll for its commands open.
func (harness *fixture) isPolling(nodeID int64) bool {
	harness.service.mutex.Lock()
	defer harness.service.mutex.Unlock()
	node, isKnown := harness.service.nodesHeardSinceStart[nodeID]
	return isKnown && node.openPollCount > 0
}

// A node that says hello in another version of the node protocol is refused, shown as needing
// updating, and its work waits for it with that reason; its hello in this core's version brings it
// back (D233 §9, S89).
func TestHello_ANodeOnAnotherProtocolIsRefusedAndItsWorkWaitsUntilItIsUpdated(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	ctx := t.Context()
	settingstest.Set(t, harness.settings, settings.ShouldScanOnNodeHello, "false")
	connected := harness.hello(t, nodeproto.Hello{Name: "local"})
	older := nodeproto.Hello{Name: "local", ProtocolVersion: nodeproto.ProtocolVersion + 1}
	encoded, err := json.Marshal(older)
	if err != nil {
		t.Fatal(err)
	}
	refused := harness.post(t, nodeproto.PathHello, 0, bytes.NewReader(encoded))
	if refused.status != http.StatusConflict || !bytes.Contains(refused.body, []byte("update it")) {
		t.Fatalf("a hello in another protocol answered %d %q, want 409 saying to update the node",
			refused.status, refused.body)
	}
	if connection, _ := harness.service.NodeConnection(ctx, connected.NodeID); connection != NeedsUpdate {
		t.Errorf("the refused node is %s, want %s", connection, NeedsUpdate)
	}
	scan := nodeproto.Command{JobID: 3, Work: nodeproto.Work{
		Type: nodeproto.CommandList, List: &nodeproto.List{RootPath: "/media", Path: "."},
	}}
	parking, isParked := jobqueue.ParkingOf(harness.service.Send(ctx, connected.NodeID, scan))
	if !isParked || parking.Destination != jobs.NodeDestination(connected.NodeID) ||
		parking.Reason != jobs.ReasonNeedsUpdate || !parking.AwaitsSignal {
		t.Errorf("work for it parks %+v (%v), want it waiting on the node, which needs updating", parking, isParked)
	}
	harness.hello(t, nodeproto.Hello{Name: "local"})
	if connection, _ := harness.service.NodeConnection(ctx, connected.NodeID); connection != Connected {
		t.Errorf("after a hello in this core's protocol the node is %s, want connected", connection)
	}
}

// A node's status is reconciled with what it was given (D234 §6), judging none of the attempts whose
// command it had not taken when it made the status: those are on their way.
func TestStatus_IsReconciledWithWhatTheNodeWasGivenButForCommandsOnTheirWay(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	sink := &recordingResultSink{}
	harness.service.SetResultSink(sink)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	for _, token := range []string{"taken", "on its way"} {
		harness.service.Enqueue(reply.NodeID, nodeproto.Command{
			JobID: 7, AttemptToken: token, Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks},
		})
	}
	held := []nodeproto.HeldAttempt{{JobID: 7, AttemptToken: "taken", State: nodeproto.HeldRunning}}
	harness.postStatus(t, reply.NodeID, nodeproto.Status{Held: held, TakenCommandSeq: 1})
	if len(sink.reconciled) != 1 || len(sink.reconciled[0].held) != 1 ||
		sink.reconciled[0].held[0].AttemptToken != "taken" ||
		!sink.reconciled[0].onTheirWay["on its way"] || sink.reconciled[0].onTheirWay["taken"] {
		t.Errorf("reconciled %+v; want what the node holds, with only the command it had not taken on its way",
			sink.reconciled)
	}
}

// An attempt given to a node whose command is not queued yet, its job's assignment still being
// recorded, is judged by no status, which cannot have taken it: its lease, from when it was given, is
// its one bound, as for any attempt its node does not list. One never queued is lost, the node
// still connected, only once the lease lapses (the M2 acceptance under check-pr's load lost a scan
// to a status so, 2026-10-08; B3 of node-work-design-2026-12-07).
func TestStatus_JudgesNoAttemptWhoseCommandIsNotQueuedYetUntilItsLeaseLapses(t *testing.T) {
	t.Parallel()
	harness := startCore(t, newFixture(t, time.Millisecond), storetest.OpenCache(t))
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	run := nodeproto.Command{
		Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks, MakeChunks: &nodeproto.MakeChunks{}},
	}
	// Assigned, and not handed over: the job's assignment is being recorded, its command not queued.
	if assigned := harness.exchanges.Assign(t.Context(), reply.NodeID, jobs.Job{ID: 7, Kind: jobs.KindMakeChunks},
		run); !jobqueue.IsAssigned(assigned) {
		t.Fatalf("Assign answered %v, want job 7 assigned", assigned)
	}
	tick := make(chan time.Time)
	go harness.exchanges.Watch(t.Context(), tick)
	lease := leaseFor(silentAfter)
	for range 2 {
		harness.postStatus(t, reply.NodeID, nodeproto.Status{})
		harness.clock.Advance(lease/2 - time.Second)
		tick <- time.Time{}
	}
	tick <- time.Time{} // the last tick's settling is done once this one is taken
	select {
	case answer := <-harness.resolved:
		t.Fatalf("job 7, its command not queued, was resolved with %v within its lease", answer)
	default:
	}
	harness.postStatus(t, reply.NodeID, nodeproto.Status{})
	harness.clock.Advance(2 * time.Second)
	tick <- time.Time{}
	if answer := testutil.Receive(t, harness.resolved, "job 7's answer"); !errors.Is(answer, ErrWorkLost) {
		t.Errorf("job 7, never queued, its lease lapsed, its node connected, was resolved with %v; want it lost",
			answer)
	}
}

// The lease on an attempt is three of its node's status intervals, whatever nodeSilentAfterSeconds
// is, so a status lost or late lapses none (cut-a §4): thirty seconds at its starting value.
func TestLeaseFor_IsThreeOfTheNodesStatusIntervals(t *testing.T) {
	t.Parallel()
	for _, after := range []time.Duration{silentAfter, 100 * time.Second, 24 * time.Hour} {
		if lease, want := leaseFor(after), 3*time.Duration(StatusEveryFor(after))*time.Second; lease != want {
			t.Errorf("silent after %s: a lease of %s; want three status intervals, %s", after, lease, want)
		}
	}
	if lease := leaseFor(silentAfter); lease != 30*time.Second {
		t.Errorf("a lease of %s at nodeSilentAfterSeconds' starting value; want 30s", lease)
	}
}

// A lease is never under thirty seconds, however soon a node is shown silent (the owner,
// 2026-12-07): three status intervals of the smallest setting would be three seconds, less than the
// ten a node takes to end work it was told to stop.
func TestLeaseFor_IsNeverUnderItsFloor(t *testing.T) {
	t.Parallel()
	for _, after := range []time.Duration{3 * time.Second, 10 * time.Second, 29 * time.Second} {
		if lease := leaseFor(after); lease != 30*time.Second {
			t.Errorf("silent after %s: a lease of %s; want the floor, 30s", after, lease)
		}
	}
	if lease := leaseFor(33 * time.Second); lease != 33*time.Second {
		t.Errorf("silent after 33s: a lease of %s; want three status intervals, 33s, over the floor", lease)
	}
}

// An attempt's commands the node has not taken are withdrawn when its job ends, its work and its
// cancel, and never sent (S27); withdrawing says whether the work was still queued.
func TestWithdraw_TakesAnEndedAttemptsCommandsOutBeforeTheNodeTakesThem(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	work := func(token string) nodeproto.Command {
		return nodeproto.Command{JobID: 7, AttemptToken: token, Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks}}
	}
	harness.service.Enqueue(reply.NodeID, work("ended"))
	harness.service.Enqueue(reply.NodeID, work("kept"))
	if !harness.service.Withdraw(reply.NodeID, "ended") {
		t.Error("withdrawing an attempt whose work was queued said it was not")
	}
	if harness.service.Withdraw(reply.NodeID, "never sent") {
		t.Error("withdrawing an attempt with nothing queued said its work was")
	}
	commands, _ := harness.pollThroughHold(t, reply.NodeID, 0)
	if len(commands.Commands) != 1 || commands.Commands[0].AttemptToken != "kept" {
		t.Errorf("the node took %+v, want only the attempt that did not end", commands.Commands)
	}
}

// Work an answer carried to the node, which it has not acknowledged yet, and a change of its
// priority are not work never sent: withdrawing the attempt says the node may hold it, so the node
// is told to stop it, not left holding work no job wants (staging, 2026-10-16).
func TestWithdraw_WorkCarriedToTheNodeIsNotWithdrawnAsNeverSent(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	harness.service.Enqueue(reply.NodeID, nodeproto.Command{
		JobID: 7, AttemptToken: "carried", Work: nodeproto.Work{Type: nodeproto.CommandReadThrough},
	})
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); len(commands.Commands) != 1 {
		t.Fatalf("the node took %+v, want the work", commands.Commands)
	}
	harness.service.Enqueue(reply.NodeID, ReprioritizeCommand(7, "carried", 5))
	if harness.service.Withdraw(reply.NodeID, "carried") {
		t.Error("withdrawing work an answer carried to the node said it was never sent")
	}
}

// The reply to a hello gives each of its devices the reader limit its kind's setting says, and a
// kind the core does not know the unknown kind's (D240 §5; D750: spinning and unknown start at 2).
func TestHello_RepliesWithEachDevicesReaderLimitByItsKind(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	settingstest.Set(t, harness.settings, settings.ReaderLimitSSD, "6")
	reply := harness.hello(t, nodeproto.Hello{Name: "local", Devices: []nodeproto.Device{
		{Key: "zfs:tank", Kind: nodeproto.DeviceSpinning},
		{Key: "disk:sda", Kind: nodeproto.DeviceSSD},
		{Key: "network:nas:/films", Kind: nodeproto.DeviceNetwork},
		{Key: "unknown:0:30", Kind: "tape"},
	}})
	want := map[string]int{"zfs:tank": 2, "disk:sda": 6, "network:nas:/films": 2, "unknown:0:30": 2}
	if !maps.Equal(reply.DeviceReaderLimits, want) {
		t.Errorf("the reply's reader limits are %v, want %v", reply.DeviceReaderLimits, want)
	}
}

// Each answer to a poll for commands carries the reader limits as the settings say then, so a change
// reaches the node without a new hello (D240 §5).
func TestCommands_EachAnswerCarriesTheReaderLimitsTheSettingsSayNow(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local", Devices: []nodeproto.Device{
		{Key: "zfs:tank", Kind: nodeproto.DeviceSpinning},
	}})
	settingstest.Set(t, harness.settings, settings.ReaderLimitSpinningDisk, "2")
	commands, status := harness.pollThroughHold(t, reply.NodeID, 0)
	if status != http.StatusOK || commands.DeviceReaderLimits["zfs:tank"] != 2 {
		t.Errorf("the poll answered %d with limits %v; want zfs:tank's raised to 2", status,
			commands.DeviceReaderLimits)
	}
}

// The reply to a hello and each answer to a poll say how often the node posts its status: three
// times within nodeSilentAfterSeconds as it is then, so the node's cadence follows the setting it
// is judged silent by (cut-a §4; the constants sweep, 2026-10-21).
func TestHelloAndCommands_SayTheStatusCadenceTheSilenceSettingGives(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	settingstest.Set(t, harness.settings, settings.NodeSilentAfterSeconds, "60")
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	if reply.Tuning.StatusEverySeconds != 20 {
		t.Errorf("the hello's reply says every %d s; want 20, a third of the 60 s silence",
			reply.Tuning.StatusEverySeconds)
	}
	settingstest.Set(t, harness.settings, settings.NodeSilentAfterSeconds, "9")
	if commands, status := harness.pollThroughHold(t, reply.NodeID, 0); status != http.StatusOK ||
		commands.Tuning.StatusEverySeconds != 3 {
		t.Errorf("the poll answered %d saying every %d s; want 3, a third of the 9 s silence now", status,
			commands.Tuning.StatusEverySeconds)
	}
}

// The tuning says how often a running read-through tells the core how far it is, as
// its setting says then (D234 §5; the constants sweep, 2026-10-21).
func TestHelloAndCommands_SayHowOftenAReadThroughsProgressIsSaid(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	if every := reply.Tuning.ProgressEverySeconds; every != nodeproto.StartingProgressEverySeconds {
		t.Errorf("the hello's reply says progress every %d s; want the setting's starting %d", every,
			nodeproto.StartingProgressEverySeconds)
	}
	settingstest.Set(t, harness.settings, settings.NodeProgressEverySeconds, "7")
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); commands.Tuning.ProgressEverySeconds != 7 {
		t.Errorf("the poll says progress every %d s; want the 7 set", commands.Tuning.ProgressEverySeconds)
	}
}

// D891 §2: a poll's answer leaves out a configuration the node holds, named by its generation, and
// sends it whole again once it changes, or to a node that names another or none.
func TestCommands_LeaveOutAConfigurationTheNodeHolds(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	first, _ := harness.pollThroughHold(t, reply.NodeID, 0)
	if first.ConfigGeneration == "" || first.Tuning.ProgressEverySeconds == 0 {
		t.Fatalf("the first answer: %+v; want the configuration whole, with its generation", first)
	}
	held, _ := harness.pollThroughHoldHolding(t, reply.NodeID, 0, first.ConfigGeneration)
	if held.ConfigGeneration != first.ConfigGeneration || held.Tuning != (nodeproto.Tuning{}) ||
		held.Folders != nil || held.WatchFolders != nil || held.DeviceReaderLimits != nil {
		t.Errorf("an answer to a node holding the configuration: %+v; want it left out, its generation named",
			held)
	}
	other, _ := harness.pollThroughHoldHolding(t, reply.NodeID, 0, "another")
	if other.ConfigGeneration != first.ConfigGeneration || other.Tuning != first.Tuning {
		t.Errorf("an answer to a node holding another: %+v; want the configuration whole", other)
	}
	settingstest.Set(t, harness.settings, settings.NodeProgressEverySeconds, "7")
	changed, _ := harness.pollThroughHoldHolding(t, reply.NodeID, 0, first.ConfigGeneration)
	if changed.ConfigGeneration == first.ConfigGeneration || changed.Tuning.ProgressEverySeconds != 7 {
		t.Errorf("changed, the answer: %+v; want the configuration whole, under a new generation", changed)
	}
}

// The reply to a hello and each answer to a poll name the log level the logLevel setting holds then,
// so each node's log follows the one setting the core's does (D525 §1).
func TestHelloAndCommands_NameTheLogLevelTheSettingHolds(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	if level := reply.Tuning.LogLevel; level != settings.LogLevelFromFile {
		t.Errorf("the hello's reply names log level %q; want the setting's starting %q", level,
			settings.LogLevelFromFile)
	}
	settingstest.Set(t, harness.settings, settings.LogLevel, `"debug"`)
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); commands.Tuning.LogLevel != "debug" {
		t.Errorf("the poll names log level %q; want the debug set", commands.Tuning.LogLevel)
	}
}

// A node posts its status at its own starting cadence until a core says one, so that cadence is the
// one the silence setting's starting value gives (the constants sweep, 2026-10-21).
func TestStatusEveryFor_ANodesCadenceBeforeACoreSaysIsTheSilenceSettingsStart(t *testing.T) {
	t.Parallel()
	if every := StatusEveryFor(settings.StartingDuration(settings.NodeSilentAfterSeconds)); every !=
		nodeproto.StartingStatusEverySeconds {
		t.Errorf("a node posts every %d s before a core says; nodeSilentAfterSeconds' start gives %d s",
			nodeproto.StartingStatusEverySeconds, every)
	}
}

// Each answer to a poll carries how strongly each chunk store is kept as the players stand then; with
// nothing to say them, or when they cannot be read, none, which leaves the node its last (D309 §8).
func TestCommands_EachAnswerCarriesHowStronglyEachChunkStoreIsKept(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); commands.StoreTiers != nil {
		t.Errorf("with nothing to say them, the tiers are %v; want none", commands.StoreTiers)
	}
	said := map[string]nodeproto.KeepTier{"1/chunks-q400k360p/g": nodeproto.KeepInUse}
	harness.service.SetStoreTiers(func(context.Context) (map[string]nodeproto.KeepTier, error) { return said, nil })
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); !maps.Equal(commands.StoreTiers, said) {
		t.Errorf("the tiers = %v; want %v", commands.StoreTiers, said)
	}
	harness.service.SetStoreTiers(func(context.Context) (map[string]nodeproto.KeepTier, error) {
		return nil, errors.New("the settings cannot be read")
	})
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); commands.StoreTiers != nil {
		t.Errorf("when the tiers cannot be read, they are %v; want none", commands.StoreTiers)
	}
}

// What a node's machine can do is its config's, said in its hello: the core knows each node's slots
// as its last hello said, which it holds the node's work to (D240 §5), and how fast each reads.
func TestHello_TellsTheCoreEachNodesSlotsAndHowFastItReads(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	local := harness.hello(t, nodeproto.Hello{Name: "local", Capacity: nodeproto.Capacity{
		EncodeSlotCount: 1, RemuxSlotCount: 2, SlowestReadBytesPerSecond: 20 << 20,
	}})
	attic := harness.hello(t, nodeproto.Hello{Name: "attic", Capacity: nodeproto.Capacity{
		EncodeSlotCount: 2, RemuxSlotCount: 4, SlowestReadBytesPerSecond: 5 << 20,
	}})
	harness.hello(t, nodeproto.Hello{Name: "local", Capacity: nodeproto.Capacity{
		EncodeSlotCount: 1, RemuxSlotCount: 3, SlowestReadBytesPerSecond: 40 << 20,
	}})
	for _, node := range []struct {
		id               int64
		encodes, remuxes int
	}{{local.NodeID, 1, 3}, {attic.NodeID, 2, 4}} {
		resources, isConnected, err := harness.service.Resources(t.Context(), node.id)
		if err != nil || !isConnected || resources.Capacity.EncodeSlotCount != node.encodes ||
			resources.Capacity.RemuxSlotCount != node.remuxes {
			t.Errorf("node %d's resources are %+v (%v, %v), want %d encodes and %d remuxes, as its last hello said",
				node.id, resources, isConnected, err, node.encodes, node.remuxes)
		}
	}
	if rate := harness.service.SlowestReadBytesPerSecond(local.NodeID); rate != 40<<20 {
		t.Errorf("local reads at %d bytes a second, want its last hello's 40 MiB", rate)
	}
	if rate := harness.service.SlowestReadBytesPerSecond(99); rate != 0 {
		t.Errorf("a node that has not said hello reads at %d, want 0: not known", rate)
	}
}

// Whether a node encodes in software is its last hello's chosen encoder: x264, or none named, is the
// CPU; VAAPI and NVENC are a GPU (D324 §5).
func TestHello_TellsTheCoreWhetherEachNodeEncodesInSoftware(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	for _, node := range []struct {
		name, chosen string
		isSoftware   bool
	}{{"cpu", "x264", true}, {"unsaid", "", true}, {"vaapi", "h264_vaapi", false}, {"nvenc", "h264_nvenc", false}} {
		reply := harness.hello(t, nodeproto.Hello{
			Name: node.name, Hardware: nodeproto.Hardware{ChosenEncoder: node.chosen},
		})
		resources, isConnected, err := harness.service.Resources(t.Context(), reply.NodeID)
		if err != nil || !isConnected || resources.EncodesInSoftware != node.isSoftware {
			t.Errorf("node %s, choosing %q, encodes in software: %t (%v, %v); want %t", node.name, node.chosen,
				resources.EncodesInSoftware, isConnected, err, node.isSoftware)
		}
	}
}

// A device's reader limit an admin set wins over its kind's setting, in the hello's reply, each poll's
// answer and the device's state; cleared, the device takes its kind's again; a node no live node is
// named is refused (D240 §5).
func TestSetReaderLimit_ADevicesSetLimitWinsOverItsKindsUntilCleared(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	devices := []nodeproto.Device{
		{Key: "disk:sdc", Kind: nodeproto.DeviceUnknown}, {Key: "zfs:tank", Kind: nodeproto.DeviceSpinning},
	}
	reply := harness.hello(t, nodeproto.Hello{Name: "local", Devices: devices})
	four := 4
	if err := harness.service.SetReaderLimit(t.Context(), "local", "disk:sdc", &four); err != nil {
		t.Fatal(err)
	}
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); commands.DeviceReaderLimits["disk:sdc"] != 4 ||
		commands.DeviceReaderLimits["zfs:tank"] != 2 {
		t.Errorf("the poll's limits are %v, want sdc's set 4 and tank's kind's 2", commands.DeviceReaderLimits)
	}
	states, err := harness.service.DeviceStates(t.Context(), reply.NodeID)
	if err != nil || len(states) != 2 || states[0].ReaderLimit != 4 || !states[0].IsReaderLimitSet ||
		states[1].ReaderLimit != 2 || states[1].IsReaderLimitSet {
		t.Errorf("the device states are %+v (%v), want sdc at its set 4 and tank at its kind's 2", states, err)
	}
	if err := harness.service.SetReaderLimit(t.Context(), "local", "disk:sdc", nil); err != nil {
		t.Fatal(err)
	}
	again := harness.hello(t, nodeproto.Hello{Name: "local", Devices: devices})
	if again.DeviceReaderLimits["disk:sdc"] != 2 {
		t.Errorf("once cleared, sdc's limit is %d, want its kind's 2", again.DeviceReaderLimits["disk:sdc"])
	}
	if err := harness.service.SetReaderLimit(t.Context(), "attic", "disk:sdc", &four); !errors.Is(err, ErrNoNode) {
		t.Errorf("setting a limit on attic, no node, answered %v; want ErrNoNode", err)
	}
}
