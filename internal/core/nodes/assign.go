// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Attempt is one sending of a job's work to a node: what its node's word on it is resolved by.
type Attempt struct {
	Token  string
	JobID  int64
	Kind   jobs.Kind
	NodeID int64
	// NodeStartID is the start of the node it was given to, as its hello named it (D238 §3).
	NodeStartID string
	// Work is the work as sent, without the bytes it carried.
	Work   nodeproto.Work
	SentAt time.Time
	// RunningSince is when its node first said it runs, past any wait for a slot there; zero before.
	RunningSince time.Time
	// Priority is its job's, as given and as told since (Reprioritize), and after a restart as its
	// job's row says (Load): the one priority, kept nowhere else (D1 of node-work-design-2026-12-07).
	Priority int64
	// IsPlayDriven is whether its node was told a play drives it, as given and as told since: a
	// play's own work, and its film's trickplay run, whose priority there stays background's (D580).
	IsPlayDriven bool
}

// Resolver takes an assigned job's outcome as a handler's answer: jobs.Runner.
type Resolver interface {
	ResolveBy(ctx context.Context, id int64, decide func(job jobs.Job) error) (bool, error)
}

// Assignee is how one kind of job given to a node is resolved: its runner, which takes the outcome
// as a handler's answer, and the answers its handler would give (D234 §7).
type Assignee struct {
	Runner Resolver
	// Answer is the job's answer to the node's word on how its work ended, recorded by then.
	Answer func(ctx context.Context, job jobs.Job, attempt Attempt, result nodeproto.Result) error
	// Unanswered is the job's answer when its node said nothing in time, or lost the work by
	// starting again: err says which.
	Unanswered func(ctx context.Context, job jobs.Job, attempt Attempt, err error) error
	// Progress, when set, takes the node's word on where the work is; an error ends the job with it,
	// and the node is told to stop.
	Progress func(ctx context.Context, attempt Attempt, progress nodeproto.Progress) error
	// Cancelled, when set, is told of a job cancelled while its node held its work.
	Cancelled func(ctx context.Context, attempt Attempt) error
	// Overdue, when set, is told of an attempt the queue ended without its node's word: its job's
	// time ran out, or its assignment could not be written. The job is failed or given again, so
	// what the kind keeps of the attempt is to be let go. It may be told of one attempt more than
	// once.
	Overdue func(ctx context.Context, attempt Attempt)
}

// heldAttempt is an attempt a node holds, and when the core last heard of it.
type heldAttempt struct {
	Attempt
	lastHeard time.Time
	// isUnlisted is whether its node gave a status that does not list it since the core last heard of
	// it: the node's word that it does not hold it (lapses).
	isUnlisted bool
	// lastWord is where its node last said it is: waiting, running or paused; empty before it said.
	lastWord nodeproto.ProgressState
	// yieldsTo is the token of the attempt that took its room, empty for none: its node pauses it
	// while it holds that one, and it counts for no room in the core's window (D582 §3). Kept in
	// memory alone: a restarted core counts it again, and its node goes on yielding.
	yieldsTo string
}

// Handle names how one kind of job given to a node is resolved. Set each before the channel serves.
func (all *Exchanges) Handle(kind jobs.Kind, assignee Assignee) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	all.assignees[kind] = assignee
}

// Assign gives a job's work to a node, which says later how it ended, and is the handler's answer:
// the job is assigned until then, or until assignedJobLimitHours have passed (D234 §7). The work
// is named to the node by an attempt token, kept as the job's holder in cache.db by the queue in the
// write that records the job assigned (jobs.AssignTo), and sent once it is, so the node's word resolves
// the job however soon it comes, and after a restart; an assignment not written forgets the attempt
// (Overdue, Cancelled), so no attempt outlives its job's record (D2 of node-work-design-2026-12-07).
// A node that is not connected parks the job, and nothing is sent.
func (all *Exchanges) Assign(ctx context.Context, nodeID int64, job jobs.Job, command nodeproto.Command) error {
	limit, err := all.settings.Duration(ctx, settings.AssignedJobLimitHours)
	if err != nil {
		return fmt.Errorf("read assignedJobLimitHours: %w", err)
	}
	if notReady := all.sender.ParkUnlessConnected(ctx, nodeID); notReady != nil {
		return notReady
	}
	priority := priorityOnNode(command.Work, job.Priority)
	// A played film's trickplay run displaces the background ones on its node (D573).
	isPlayedTrickplay := command.MakeTrickplay != nil && job.Priority >= jobs.PriorityPlayNow
	token, err := all.newToken()
	if err != nil {
		return err
	}
	if full := all.parkIfWindowFull(ctx, nodeID, token, command.Work, priority, isPlayedTrickplay); full != nil {
		all.giveBackRoom(token) // the room one check took, where the next found none
		return full
	}
	command.JobID, command.AttemptToken, command.Priority = job.ID, token, priority
	// Play-driven work pauses background work on its device (D240 §6): a play's own, and its film's
	// trickplay run, told a background priority all the same (D580).
	command.IsPlayDriven = priority >= jobs.PriorityPlayNow || isPlayedTrickplay
	now := all.clock.Now()
	attempt := Attempt{
		Token: token, JobID: job.ID, Kind: job.Kind, NodeID: nodeID, NodeStartID: all.sender.StartOf(nodeID),
		Work: command.WithoutBytes(), SentAt: now, Priority: priority, IsPlayDriven: command.IsPlayDriven,
	}
	holder, err := holderOf(attempt)
	if err != nil {
		all.giveBackRoom(token)
		return err
	}
	// Sealed for this node and attempt alone: its results are recorded only by work the core gave it, as
	// the attempt they name (ErrUnsealedWork).
	if command.WorkSeal, err = all.sealOf(nodeID, command); err != nil {
		all.giveBackRoom(token)
		return err
	}
	// Kept before its command is queued, its lease runs from now: a status before the node takes the
	// command judges nothing of it, and its job's assignment is recorded well within one.
	all.keep(attempt)
	// A cancel that came as the attempt was kept looked for it before it was: its job's runner hands
	// nothing over, so the attempt, never sent, is forgotten here (D540).
	if cause := context.Cause(ctx); errors.Is(cause, jobs.ErrCancelled) {
		all.forgetAttempt(context.WithoutCancel(ctx), token)
		return fmt.Errorf("%w: %w", ctx.Err(), cause)
	}
	if isPlayedTrickplay {
		all.displaceForPlayedTrickplay(nodeID, token)
	}
	command.TakesRoomOf = all.roomTakenBy(token)
	return jobs.AssignTo(now.Add(limit), holder, func(context.Context) { all.sender.Enqueue(nodeID, command) })
}

// holderOf is who holds an attempt's work, as the queue keeps it with its job's assignment.
func holderOf(attempt Attempt) (jobqueue.Holder, error) {
	workJSON, err := json.Marshal(attempt.Work)
	if err != nil {
		return jobqueue.Holder{}, fmt.Errorf("encode job %d's work: %w", attempt.JobID, err)
	}
	return jobqueue.Holder{
		AttemptToken: attempt.Token, NodeID: attempt.NodeID, NodeStartID: attempt.NodeStartID,
		WorkJSON: string(workJSON), SentAt: attempt.SentAt,
	}, nil
}

// parkIfWindowFull parks work a node has no room for in the core's window (D240 §5): as many jobs of the
// work's slot as the node runs at once, and as many reading its device as may read it, each with
// nodeJobsBeyondFreeSlots more, so the next starts without waiting for the core. Where the slot or
// device is full, work of a higher tier than some held there takes the room of the lowest of them
// instead (D255 §2), for the attempt of the taker's token: that one is paused on its node, not
// stopped, and counts for no room here until the taker ends (D582 §3). Play-driven work is never
// held back for its slot or its device's readers: the node pauses
// the background work reading it, and one person's watching never waits for another's (D240 §6).
// Background work that reads whole files waits too while a scan is on its quick pass of its disk
// (D255 §3), and slow work leaves a disk's last reader to faster work that came for it lately (§4).
// A played film's trickplay run is a part of its playback (D580): it waits for no slot, reader or scan
// here, takes no room for itself, and on its node pauses the background work reading its disk;
// only a hold to measure a played run alone keeps it back (D572). It is nil while there is room, and
// for a node whose resources are not known.
func (all *Exchanges) parkIfWindowFull(
	ctx context.Context, nodeID int64, taker string, work nodeproto.Work, priority int64, isPlayedTrickplay bool,
) error {
	if priority >= jobs.PriorityPlayNow {
		return nil
	}
	resources, isConnected, err := all.rooms.Resources(ctx, nodeID)
	if err != nil || !isConnected {
		return err
	}
	extra, err := all.settings.Int(ctx, settings.NodeJobsBeyondFreeSlots)
	if err != nil {
		return fmt.Errorf("read nodeJobsBeyondFreeSlots: %w", err)
	}
	slot, device := work.Slot(), resources.deviceOf(work)
	// what is the work there is no room for: a slot's, or what reads the disk, since work with no
	// slot (an examining) waits for a reader too, and "more  work" named nothing (staging, 2026-11-29).
	full := func(destination jobs.Destination, what string) error {
		parking := jobs.Parking{Destination: destination, Reason: "busy", AwaitsSignal: true, IsBackPressure: true}
		return jobs.Park(parking, fmt.Errorf("node %d has no room for more %s: %w", nodeID, what, errWindowFull))
	}
	if parked := all.parkBesidePlaying(nodeID, resources, work); parked != nil {
		return parked
	}
	if isPlayedTrickplay {
		return nil // a part of the playback: its node pauses the background work on its disk for it (D580)
	}
	incoming := tierOf(work, priority, isPlayedTrickplay)
	all.noteFasterWork(nodeID, device, incoming)
	if inSlot, _ := all.heldOn(nodeID, resources, slot, ""); slot != "" &&
		inSlot >= resources.limits().SlotCount(slot)+int(extra) {
		inThisSlot := func(held Attempt) bool { return held.Work.Slot() == slot }
		if !all.takeRoomFor(nodeID, taker, incoming, inThisSlot) {
			return full(jobs.SlotDestination(nodeID, string(slot)), string(slot)+" work")
		}
	}
	_, onDevice := all.heldOn(nodeID, resources, "", device)
	readers := resources.limits().ReaderCount(device) + int(extra)
	readsDevice := func(held Attempt) bool { return resources.deviceOf(held.Work) == device }
	switch {
	case device == "":
	case onDevice >= readers:
		if !all.takeRoomFor(nodeID, taker, incoming, readsDevice) {
			return full(jobs.ReaderDestination(nodeID, device), "work reading the disk")
		}
	case onDevice >= resources.limits().ReaderCount(device):
		all.takeRoomOfAnIdleReader(nodeID, taker, incoming, readsDevice)
	}
	if parked := all.parkForFasterWork(nodeID, device, incoming, onDevice, readers); parked != nil {
		return parked
	}
	return all.parkBehindQuickPass(ctx, nodeID, resources, work, priority, device)
}

// heldOn counts the attempts a node holds in slot, and reading device; none for "". One that yields
// its room to another holds none (D582 §3).
func (all *Exchanges) heldOn(
	nodeID int64, resources Resources, slot nodeproto.Slot, device string,
) (inSlot, onDevice int) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	for _, held := range all.attempts {
		if held.NodeID != nodeID || held.yieldsTo != "" {
			continue
		}
		if slot != "" && held.Work.Slot() == slot {
			inSlot++
		}
		if device != "" && resources.deviceOf(held.Work) == device {
			onDevice++
		}
	}
	return inSlot, onDevice
}

// errWindowFull is work a node has no room for in the core's window.
var errWindowFull = errors.New("its window is full")

// unparkRoomFor brings back the work waiting for room a node's attempt held: its slot's, and its
// device's while the node is connected (D240 §5).
func (all *Exchanges) unparkRoomFor(ctx context.Context, attempt Attempt) {
	if slot := attempt.Work.Slot(); slot != "" {
		all.rooms.Unpark(ctx, jobs.SlotDestination(attempt.NodeID, string(slot)))
	}
	if resources, isConnected, err := all.rooms.Resources(ctx, attempt.NodeID); err == nil && isConnected {
		if device := resources.deviceOf(attempt.Work); device != "" {
			all.rooms.Unpark(ctx, jobs.ReaderDestination(attempt.NodeID, device))
		}
	}
}

// keep holds an attempt in memory until its job is resolved, cancelled or overdue. The record of it
// in cache.db is the queue's, written with its job's assignment (jobs.AssignTo), so the two cannot
// disagree; one never written is forgotten here as its assignment fails (Overdue, Cancelled).
func (all *Exchanges) keep(attempt Attempt) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	all.attempts[attempt.Token] = &heldAttempt{Attempt: attempt, lastHeard: attempt.SentAt}
}

// Reprioritize tells the node holding a job's attempt its new priority (D234 §3): past its "wanted
// until", play-driven work falls to background priority on the node too, and pauses nothing more.
// A trickplay run raised to a played film's while its node holds it displaces the background
// trickplay there, as one given to the node already raised does (D573): a film played while its
// pictures wait behind another's is not left waiting for that one to end.
func (all *Exchanges) Reprioritize(_ context.Context, jobID, priority int64) {
	all.mutex.Lock()
	var held []Attempt
	for _, attempt := range all.attempts {
		if attempt.JobID == jobID {
			attempt.Priority = priorityOnNode(attempt.Work, priority)
			attempt.IsPlayDriven = priority >= jobs.PriorityPlayNow // as ReprioritizeCommand tells, and below
			held = append(held, attempt.Attempt)
		}
	}
	all.mutex.Unlock()
	for _, attempt := range held {
		isPlayedTrickplay := attempt.Work.MakeTrickplay != nil && priority >= jobs.PriorityPlayNow
		command := ReprioritizeCommand(attempt.JobID, attempt.Token, attempt.Priority)
		command.IsPlayDriven = command.IsPlayDriven || isPlayedTrickplay // a part of the playback (D580)
		if isPlayedTrickplay {
			all.displaceForPlayedTrickplay(attempt.NodeID, attempt.Token)
			command.TakesRoomOf = all.roomTakenBy(attempt.Token)
		}
		all.sender.Enqueue(attempt.NodeID, command)
	}
}

// ReportedProgressOf is where the node that holds a job's attempt last said it is, waiting for a slot or a
// reader, running, or paused for play-driven work (D240 §6), and whether a node holds one and said.
func (all *Exchanges) ReportedProgressOf(jobID int64) (nodeproto.ProgressState, bool) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	for _, held := range all.attempts {
		if held.JobID == jobID && held.lastWord != "" {
			return held.lastWord, true
		}
	}
	return "", false
}

// forgetAttempt drops an attempt, resolved or given up. Its holder in cache.db goes with its job's
// assignment, which the queue ends (job_au).
func (all *Exchanges) forgetAttempt(ctx context.Context, token string) {
	all.mutex.Lock()
	held, isHeld := all.attempts[token]
	delete(all.attempts, token)
	all.mutex.Unlock()
	all.giveBackRoom(token)
	if isHeld {
		all.unparkRoomFor(ctx, held.Attempt)
	}
}

// Load takes back the attempts cache.db kept through a restart, the holders of its assigned jobs:
// each, heard of now, is resolved by its node's word, or by its silence (D234 §7, S82), or, given to a
// start of its node that its next hello does not name, as interrupted (Interrupt, D238 §3). Each is
// at its job's priority as its row says, so a played run comes back a play's, not the background's
// (D1 of node-work-design-2026-12-07). One whose work no longer reads as this core's (a field whose
// type an upgrade changed) is not taken back, with a warning, and the core starts: its job, assigned
// until assignedJobLimitHours after it was given, is failed as overdue by its kind's runner at that
// time, as one whose node never answered is, and its holder goes with its assignment (the queue
// audit, 2026-11-23).
func (all *Exchanges) Load(ctx context.Context) error {
	rows, err := all.cache.Read().ListJobHolders(ctx)
	if err != nil {
		return fmt.Errorf("list who holds the assigned jobs: %w", err)
	}
	now := all.clock.Now()
	all.mutex.Lock()
	defer all.mutex.Unlock()
	for _, row := range rows {
		var work nodeproto.Work
		if err := strictjson.Unmarshal([]byte(row.WorkJSON), &work); err != nil {
			all.logger.WarnContext(ctx, "forgot an attempt given to a node whose work this core cannot read; "+
				"its job fails when its time runs out",
				slogx.EventKey, "attemptUnreadableForgotten", "jobKind", row.JobKind, "jobId", row.JobID,
				"nodeId", row.NodeID, "attemptToken", row.AttemptToken, "err", err)
			continue
		}
		all.attempts[row.AttemptToken] = &heldAttempt{
			Attempt: Attempt{
				Token: row.AttemptToken, JobID: row.JobID, Kind: jobs.Kind(row.JobKind), NodeID: row.NodeID,
				NodeStartID: row.NodeStartID, Work: work, SentAt: time.UnixMilli(row.SentAt),
				Priority: priorityOnNode(work, row.JobPriority), IsPlayDriven: row.JobPriority >= jobs.PriorityPlayNow,
			},
			lastHeard: now,
		}
	}
	return nil
}

// resolvable is an attempt a node holds, and how its kind is resolved.
type resolvable struct {
	Attempt
	assignee Assignee
}

// attemptOf is the attempt a token names, from a node, and whether it names one. An attempt whose
// kind no assignee resolves yet, before the server's runners start, is ErrNotResolvedYet.
func (all *Exchanges) attemptOf(nodeID int64, token string) (resolvable, bool, error) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	held, found := all.attempts[token]
	if !found || held.NodeID != nodeID {
		return resolvable{}, false, nil
	}
	assignee, isHandled := all.assignees[held.Kind]
	if !isHandled {
		return resolvable{}, true, fmt.Errorf("%s job %d: %w", held.Kind, held.JobID, ErrNotResolvedYet)
	}
	return resolvable{Attempt: held.Attempt, assignee: assignee}, true, nil
}

// ErrNotResolvedYet is a node's word on an attempt the core cannot resolve yet: its runners have not
// started. It leaves the result unacknowledged, for the node to send again.
var ErrNotResolvedYet = errors.New("the core does not resolve this kind of job yet")

// resolve settles an attempt's job with the answer decide gives it, and forgets the attempt. A job no
// longer assigned, cancelled or past its time, takes nothing. The attempt is let go for one lease:
// the node's status and its result travel apart, so a status read before the work ended can arrive
// after its result, still listing it (production, 2026-12-31: a broken invariant on a finished run).
func (all *Exchanges) resolve(
	ctx context.Context, attempt Attempt, assignee Assignee, decide func(job jobs.Job) error,
) error {
	_, err := assignee.Runner.ResolveBy(ctx, attempt.JobID, decide)
	all.mutex.Lock()
	all.letGo[attempt.Token] = all.clock.Now()
	all.mutex.Unlock()
	all.forgetAttempt(ctx, attempt.Token)
	return err
}

// resolveResult settles an attempt's job with its node's word on how the work ended.
func (all *Exchanges) resolveResult(
	ctx context.Context, attempt Attempt, assignee Assignee, result nodeproto.Result,
) error {
	return all.resolve(ctx, attempt, assignee, func(job jobs.Job) error {
		if result.Refusal != "" {
			// The node took no part of the command: it needs an update (D233 §9).
			return jobs.ParkOnNodeNeedingUpdate(attempt.NodeID,
				fmt.Errorf("it refused %s job %d: %s", attempt.Kind, attempt.JobID, result.Refusal))
		}
		if result.Crashed != "" {
			// Our own code failed, not the file: an attempt like any other's failure, tried again,
			// and never kept as the file's (the owner, 2026-10-05).
			return fmt.Errorf("node %d's own code failed running %s job %d: %s", attempt.NodeID, attempt.Kind,
				attempt.JobID, result.Crashed)
		}
		if isAnswered, answer := all.parkOnStalledDisk(ctx, job, attempt, result); isAnswered {
			return answer
		}
		return assignee.Answer(ctx, job, attempt, result)
	})
}

// takeProgress hears a node's word on where an attempt is: the attempt is heard of, and its kind's
// progress taken; one its kind refuses ends the job, and the node is told to stop. A post the node
// gave up as its kind was being taken refuses nothing: the node cuts its post off as it ends the run,
// as it does at once when the core has cancelled the job, and the error is the cut's, not the kind's
// word; the attempt is settled by its result or its silence, as any other is.
func (all *Exchanges) takeProgress(ctx context.Context, nodeID int64, progress nodeproto.Progress) bool {
	held, isHeld, err := all.attemptOf(nodeID, progress.AttemptToken)
	if !isHeld || err != nil {
		return isHeld // an attempt not resolved yet is heard of when its result comes
	}
	attempt, assignee := held.Attempt, held.assignee
	all.mutex.Lock()
	if held, isHeld := all.attempts[attempt.Token]; isHeld {
		held.lastHeard, held.isUnlisted = all.clock.Now(), false
		held.hear(progress.State, held.lastHeard)
	}
	all.mutex.Unlock()
	all.keepFraction(ctx, attempt, progress)
	if assignee.Progress == nil {
		return true
	}
	if refused := assignee.Progress(ctx, attempt, progress); refused != nil {
		if ctx.Err() != nil {
			all.logger.DebugContext(ctx, "a job's progress was cut off by its node",
				slogx.EventKey, "jobProgressCutOff", "jobId", attempt.JobID, "err", refused)
			return true
		}
		all.stop(ctx, attempt)
		if err := all.resolve(ctx, attempt, assignee, func(jobs.Job) error { return refused }); err != nil {
			all.logger.WarnContext(ctx, "could not end a job its progress ended",
				slogx.EventKey, "jobEndOnProgressFailed", "jobId", attempt.JobID, "err", err)
		}
	}
	return true
}

// keepFraction keeps how far a running attempt is, as its node measured it, as its job's progress,
// where the jobs API reads it for every kind (node-work-design-2026-12-07 §3.6). A fraction the node
// says out of range is held to it; one not kept is logged, as the next progress keeps it again, and
// one its node cut off, as its run ended, is not a failure to warn of.
func (all *Exchanges) keepFraction(ctx context.Context, attempt Attempt, progress nodeproto.Progress) {
	if progress.Fraction == nil || all.progress == nil || progress.State != nodeproto.ProgressRunning {
		return
	}
	fraction := min(max(*progress.Fraction, 0), 1)
	if err := all.progress.SetProgress(ctx, attempt.JobID, fraction); err != nil {
		if ctx.Err() != nil {
			all.logger.DebugContext(ctx, "a job's progress was cut off by its node before it was kept",
				slogx.EventKey, "jobProgressKeepCutOff", "jobId", attempt.JobID, "err", err)
			return
		}
		all.logger.WarnContext(ctx, "could not keep a job's progress",
			slogx.EventKey, "jobProgressKeepFailed", "jobId", attempt.JobID, "err", err)
	}
}

// stop tells an attempt's node to stop its work, or, when the node has not taken it yet, withdraws
// it, so it is never sent (S27).
func (all *Exchanges) stop(_ context.Context, attempt Attempt) {
	if all.sender.Withdraw(attempt.NodeID, attempt.Token) {
		return
	}
	all.mutex.Lock()
	all.letGo[attempt.Token] = all.clock.Now()
	all.mutex.Unlock()
	all.sender.Enqueue(attempt.NodeID, CancelCommand(attempt.JobID, attempt.Token))
}

// unanswered settles each attempt match picks with its kind's answer to err, telling its node to stop
// when tellNode says so.
func (all *Exchanges) unanswered(
	ctx context.Context, match func(attempt heldAttempt) bool, err func(attempt Attempt) error, tellNode bool,
) {
	all.mutex.Lock()
	var picked []heldAttempt
	for _, held := range all.attempts {
		if match(*held) {
			picked = append(picked, *held)
		}
	}
	all.mutex.Unlock()
	for _, held := range picked {
		attempt := held.Attempt
		assignee, isHandled := all.assigneeOf(attempt.Kind)
		if !isHandled {
			continue
		}
		if tellNode {
			all.stop(ctx, attempt)
		}
		why := err(attempt)
		resolveErr := all.resolve(ctx, attempt, assignee, func(job jobs.Job) error {
			return assignee.Unanswered(ctx, job, attempt, why)
		})
		if resolveErr != nil {
			all.logger.WarnContext(ctx, "could not end a job its node did not answer",
				slogx.EventKey, "jobEndUnansweredFailed", "jobId", attempt.JobID,
				"err", resolveErr)
		}
	}
}

func (all *Exchanges) assigneeOf(kind jobs.Kind) (Assignee, bool) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	assignee, found := all.assignees[kind]
	return assignee, found
}

// Watch settles, at each tick until ctx ends, every attempt whose lease lapsed, the core not having
// heard of it for one lease (leaseFor): its node went away, which parks the job, or the node, still
// connected, gave a status since that does not list it, which is lost (ErrWorkLost, D248), a broken
// invariant (D234 §6). A node lists each attempt it holds at every status tick, so only work it does
// not hold, or a node gone, lets one lapse; how long that takes is one lease, whatever the path (B3),
// but for a node that says nothing more and is not yet away, which is waited for (lapses). It starts once
// every kind's assignee is named (Handle), so at each tick it forgets the attempts whose kind none
// resolves (forgetUnresolvable).
func (all *Exchanges) Watch(ctx context.Context, tick <-chan time.Time) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick:
			all.forgetUnresolvable(ctx)
			now := all.clock.Now()
			lease := all.lease(ctx)
			away := all.nodesAway(ctx)
			all.unanswered(ctx, func(held heldAttempt) bool { return lapses(held, away[held.NodeID], now, lease) },
				func(attempt Attempt) error { return all.lapsed(ctx, attempt, lease) }, true)
		}
	}
}

// forgetUnresolvable forgets, with a warning, each attempt whose kind no assignee resolves, and tells
// its node to stop: a kind this core no longer runs, its attempts kept in cache.db through an upgrade.
// Kept, none would ever be resolved, and each would fill its node's window for good (heldOn; the queue
// audit, 2026-11-23). Its job, if its kind still has a runner, fails when its time runs out.
func (all *Exchanges) forgetUnresolvable(ctx context.Context) {
	all.mutex.Lock()
	var picked []Attempt
	for _, held := range all.attempts {
		if _, isHandled := all.assignees[held.Kind]; !isHandled {
			picked = append(picked, held.Attempt)
		}
	}
	all.mutex.Unlock()
	for _, attempt := range picked {
		all.logger.WarnContext(ctx, "forgot an attempt given to a node whose kind of job this core does not resolve",
			slogx.EventKey, "attemptUnresolvedForgotten",
			"jobKind", attempt.Kind, "jobId", attempt.JobID, "nodeId", attempt.NodeID, "attemptToken", attempt.Token)
		all.stop(ctx, attempt)
		all.forgetAttempt(ctx, attempt.Token)
	}
}

// attemptsOfJob are the attempts at a job's work its nodes hold.
func (all *Exchanges) attemptsOfJob(jobID int64) []Attempt {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	var held []Attempt
	for _, each := range all.attempts {
		if each.JobID == jobID {
			held = append(held, each.Attempt)
		}
	}
	return held
}

// Overdue tells the node holding the work of a job whose time ran out (assignedJobLimitHours), or
// whose assignment could not be written, to stop it, tells its kind (Assignee.Overdue), and forgets
// the attempt: the queue has ended it, failed or to be tried again, and a word from the node on it
// after is a word on work no job waits for (G4, D244 §6). Its kind told, what it keeps of the
// attempt is let go, and asked for again (the queue audit, 2026-11-23). The queue's overdue hook
// (jobs.Queue.OnOverdue).
func (all *Exchanges) Overdue(ctx context.Context, jobID int64) {
	for _, attempt := range all.attemptsOfJob(jobID) {
		all.stop(ctx, attempt)
		if assignee, isHandled := all.assigneeOf(attempt.Kind); isHandled && assignee.Overdue != nil {
			assignee.Overdue(ctx, attempt)
		}
		all.forgetAttempt(ctx, attempt.Token)
	}
}

// Cancelled tells the node holding a cancelled job's work to stop it, and its kind that it was
// cancelled (S91): the queue's cancel hook (jobs.Queue.OnCancel).
func (all *Exchanges) Cancelled(ctx context.Context, jobID int64) {
	for _, attempt := range all.attemptsOfJob(jobID) {
		all.stop(ctx, attempt)
		assignee, isHandled := all.assigneeOf(attempt.Kind)
		var err error
		if isHandled && assignee.Cancelled != nil {
			err = assignee.Cancelled(ctx, attempt)
		}
		all.forgetAttempt(ctx, attempt.Token)
		if err != nil {
			all.logger.WarnContext(ctx, "could not end a cancelled job's work",
				slogx.EventKey, "cancelledWorkEndFailed", "jobId", jobID, "err", err)
		}
	}
}

// RunningSinceOf is when the node holding a job's attempt first said it runs, and false when none
// holds one that runs: how long the work has run, for how long it will take (D324 §6).
func (all *Exchanges) RunningSinceOf(jobID int64) (time.Time, bool) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	for _, held := range all.attempts {
		if held.JobID == jobID && !held.RunningSince.IsZero() {
			return held.RunningSince, true
		}
	}
	return time.Time{}, false
}

// hear keeps where its node says an attempt is, at now, and when it first said it runs.
func (held *heldAttempt) hear(word nodeproto.ProgressState, now time.Time) {
	held.lastWord = word
	if word == nodeproto.ProgressRunning && held.RunningSince.IsZero() {
		held.RunningSince = now
	}
}
