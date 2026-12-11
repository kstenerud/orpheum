// SPDX-License-Identifier: AGPL-3.0-or-later

package jobqueue

import (
	"context"
	"errors"
	"fmt"
	"runtime/debug"
	"time"
)

// A handler answers with an error, or nil when the job is done. These wrap the error to say what
// the queue does next; any other error is the job's own failure, retried with back-off until the
// attempt limit. Only an error wrapped this way costs no attempt. The queue reads the first it
// finds of Assign, Park, Bump, Snooze, Permanent, ToolFailed and WorkLost, in that order.

// Park answers that the job's destination is down, a failure that says nothing of the job's own
// item (D231 §5): the job returns to the queue at no cost of an attempt, kept with that
// destination, and no job kept with it is claimed until its probe is due or it is unparked
// (D231 §6).
func Park(parking Parking, err error) error { return &parked{parking: parking, err: err} }

type parked struct {
	parking Parking
	err     error
}

func (failure *parked) Error() string { return failure.err.Error() }
func (failure *parked) Unwrap() error { return failure.err }

// ParkingOf is the destination an answer parks its job on, if it does.
func ParkingOf(answer error) (Parking, bool) {
	failure, isParked := errors.AsType[*parked](answer)
	if !isParked {
		return Parking{}, false
	}
	return failure.parking, true
}

// Assign answers that the job's work was given to another machine, a node, which says later how it
// ended (D234 §7): the job is assigned, its runner goes on with other jobs, and nothing waits for
// it. Runner.Resolve takes the node's outcome, as a handler's answer; past until, the job's time
// has run out, and that is its own failure.
func Assign(until time.Time) error { return &assigned{until: until} }

// AssignTo is Assign, naming who holds the work, recorded with the job's assignment in one write, and
// what to do once it is: hand the work over, so the machine's word, however soon it comes, finds the
// job assigned (HandOver). An assignment that is not written hands nothing over, and leaves no holder
// (node-work-design-2026-12-07, phase 2).
func AssignTo(until time.Time, holder Holder, then func(ctx context.Context)) error {
	return &assigned{until: until, holder: &holder, then: then}
}

// HandOver does what an AssignTo answer does once its job is recorded assigned; any other answer does
// nothing. The runner calls it, and so does a test that runs a handler by itself.
func HandOver(ctx context.Context, answer error) {
	if handOff, isAssigned := errors.AsType[*assigned](answer); isAssigned && handOff.then != nil {
		handOff.then(ctx)
	}
}

// IsAssigned is whether a handler's answer is Assign: its job given to another machine.
func IsAssigned(answer error) bool {
	var handOff *assigned
	return errors.As(answer, &handOff)
}

// HolderOf is who holds the work an AssignTo answer gives, and whether it names one: what the runner
// writes with the job's assignment, and what a test standing in for the runner writes.
func HolderOf(answer error) (Holder, bool) {
	var handOff *assigned
	if !errors.As(answer, &handOff) || handOff.holder == nil {
		return Holder{}, false
	}
	return *handOff.holder, true
}

type assigned struct {
	until  time.Time
	holder *Holder
	then   func(ctx context.Context)
}

func (handOff *assigned) Error() string {
	return "assigned to another machine until " + handOff.until.UTC().Format(time.RFC3339)
}

// Snooze answers that the job should wait until a time at no cost of an attempt, while the
// runner goes on with other jobs. A repeat request does not bring it forward.
func Snooze(err error, until time.Time) error { return &snoozed{err: err, until: until} }

type snoozed struct {
	err   error
	until time.Time
}

// SnoozedUntil is the time an answer has its job wait until, if it is a Snooze.
func SnoozedUntil(answer error) (time.Time, bool) {
	snooze, isSnoozed := errors.AsType[*snoozed](answer)
	if !isSnoozed {
		return time.Time{}, false
	}
	return snooze.until, true
}

func (snooze *snoozed) Error() string { return snooze.err.Error() }
func (snooze *snoozed) Unwrap() error { return snooze.err }

// Bump answers that work of a higher priority took the job's place: what it did is thrown away, and
// it goes back to the head of its priority's queue, claimed before every job of its priority that
// has waited, at no cost of an attempt (D255 §2).
func Bump(err error) error { return &bumped{err: err} }

type bumped struct{ err error }

func (bump *bumped) Error() string { return bump.err.Error() }
func (bump *bumped) Unwrap() error { return bump.err }

// headOfTheQueue is when a bumped job is due: before any other job's time, so of its priority's it
// is claimed first, as a claim takes the earliest time after the highest priority.
func headOfTheQueue() time.Time { return time.UnixMilli(0) }

// ToolFailed answers that the tool the job used failed in a way that says nothing of its target
// (a stall; a panic is answered so by the runner itself). It costs no attempt, and the job is
// tried again after the first retry delay, jittered, told that its last attempt's tool failed
// (Job.PreviousAttemptToolFailed). A second in a row is the job's own failure (D233 §6): a
// handler that answers ToolFailed decides that itself, from PreviousAttemptToolFailed, since it
// knows what its tool's failure says; a panic after a tool failure fails the job.
func ToolFailed(err error) error { return &toolError{err: err} }

// toolError is a tool's failure; isPanic marks one the runner made of a handler's panic.
type toolError struct {
	err     error
	isPanic bool
}

func (failure *toolError) Error() string { return failure.err.Error() }
func (failure *toolError) Unwrap() error { return failure.err }

// WorkLost answers that the machine the job's work was given to no longer holds it: it started again,
// or lost it otherwise. That says nothing of the job's target, nor of its tool on it, so it costs no
// attempt and is no tool's failure (D640, amending D248 §1): the job is tried again after the first
// retry delay doubled for each loss in a row before it, jittered, its last failure the loss. Its
// losses in a row are counted on its row (Row.LossesInARow), and the LossesInARowGivenUp-th in a row
// gives it up, as the job's own failure alone: never its item's, and told to the queue's
// UnknownFailures and its OnLossesGivenUp hook.
func WorkLost(err error) error { return &workLostError{err: err} }

type workLostError struct{ err error }

func (loss *workLostError) Error() string { return loss.err.Error() }
func (loss *workLostError) Unwrap() error { return loss.err }

// IsWorkLost is whether err answers, anywhere in its chain, that the job's work was lost (WorkLost).
func IsWorkLost(err error) bool {
	_, isLost := errors.AsType[*workLostError](err) //nolint:errcheck // AsType's second value is a bool
	return isLost
}

// LossesInARowGivenUp is how many times in a row the machine a job's work was given to may lose it
// before the job is given up (D640): a restart or two, an update, a power cut, lose work as surely as
// a job that brings its machine down every time, and five tells them apart.
const LossesInARowGivenUp = 5

// Permanent answers that no retry can fix the job: it fails now.
func Permanent(err error) error { return &permanent{err: err} }

type permanent struct{ err error }

// IsPermanent is whether err answers, anywhere in its chain, that no retry can fix the job.
func IsPermanent(err error) bool {
	_, isPermanent := errors.AsType[*permanent](err) //nolint:errcheck // AsType's second value is a bool
	return isPermanent
}

func (failure *permanent) Error() string { return failure.err.Error() }
func (failure *permanent) Unwrap() error { return failure.err }

// PanicError is what a panic Guard recovered becomes: a handler's is the tool's failure, a sweep's
// is its failure to derive. It holds the value it panicked with and the stack it panicked on.
type PanicError struct {
	Value any
	Stack []byte
}

func (failure *PanicError) Error() string {
	return fmt.Sprintf("the handler panicked: %v", failure.Value)
}

// LogFields are a log line's fields, those given and then the panic's value and stack: every
// recovered panic is logged with both, under these keys.
func (failure *PanicError) LogFields(fields ...any) []any {
	return append(fields, "panicValue", fmt.Sprint(failure.Value), "stack", string(failure.Stack))
}

// Guard calls call and answers what it answers, a panic in it recovered and answered as a
// *PanicError with its value and stack: so one job's handler, one sweep or one library's pass after
// a scan cannot bring the program down (D233 §6). The caller logs it, with LogFields.
func Guard(call func() error) (err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			err = &PanicError{Value: recovered, Stack: debug.Stack()}
		}
	}()
	return call()
}

// panicOf is the panic Guard answered err for, if it did.
func panicOf(err error) (*PanicError, bool) {
	panicked, isPanic := err.(*PanicError) //nolint:errorlint // Guard's own answer, never wrapped
	return panicked, isPanic
}

// ErrOverdue is an assigned job whose machine did not say how it ended by its time: the job's own
// failure, retried after its back-off.
var ErrOverdue = errors.New("its machine did not say how it ended")
