// SPDX-License-Identifier: AGPL-3.0-or-later

package guard

import (
	"context"
	"fmt"
	"log/slog"
	"runtime/debug"
	"sync/atomic"
)

// eventKey is slogx.EventKey's value: a public package imports nothing of the module's, so it names
// its lines' events under the same key by its literal.
const eventKey = "logEvent"

// recovered counts the panics this package recovered in the process: one count for the whole
// program, as the panics it counts are the program's, read by Recovered.
//
//nolint:gochecknoglobals // the process's own count; every guard adds to it, wherever it was started
var recovered atomic.Int64

// Recovered is how many panics a guard has recovered since the process started.
func Recovered() int64 { return recovered.Load() }

// PanicError is what a recovered panic becomes: the work's failure, with the value it panicked with
// and the stack it panicked on.
type PanicError struct {
	Value any
	Stack []byte
}

func (failure *PanicError) Error() string {
	return fmt.Sprintf("panicked: %v", failure.Value)
}

// LogFields are a log line's fields, those given and then the panic's value and stack: every
// recovered panic is logged with both, under these keys.
func (failure *PanicError) LogFields(fields ...any) []any {
	return append(fields, "panicValue", fmt.Sprint(failure.Value), "stack", string(failure.Stack))
}

// Call calls call and answers what it answers, a panic in it recovered, counted and answered as a
// *PanicError with its value and stack: so one unit of work (a job's handler, a sweep, one library's
// pass) fails as an error would, and the caller logs it where it logs that unit's errors, with
// LogFields.
func Call(call func() error) (err error) {
	defer func() {
		if value := recover(); value != nil {
			recovered.Add(1)
			err = &PanicError{Value: value, Stack: debug.Stack()}
		}
	}()
	return call()
}

// PanicOf is the panic Call answered err for, if it did. Call's answer is never wrapped, so it is
// err itself.
func PanicOf(err error) (*PanicError, bool) {
	panicked, isPanic := err.(*PanicError) //nolint:errorlint // Call's own answer, never wrapped
	return panicked, isPanic
}

// Run runs work, a unit of work with no answer of its own (a callback, a message's handling, a
// goroutine's whole work), on the calling goroutine; a panic in it is recovered, counted and logged
// at error under panicRecovered with the work's name, the value and the stack, and Run says it
// panicked. The work fails alone: the caller goes on to the next.
func Run(ctx context.Context, logger *slog.Logger, name string, work func()) (panicked bool) {
	err := Call(func() error { work(); return nil })
	failure, isPanic := PanicOf(err)
	if isPanic {
		logger.ErrorContext(ctx, "a panic was recovered; the work it ended failed alone",
			failure.LogFields(eventKey, "panicRecovered", "work", name)...)
	}
	return isPanic
}

// Callback is fn guarded as Run, for a library to call on a goroutine of its own (pion's event
// handlers among them): a panic in it is logged and counted, and the library's goroutine goes on.
func Callback(ctx context.Context, logger *slog.Logger, name string, fn func()) func() {
	return func() { Run(ctx, logger, name, fn) }
}

// CallbackOf is Callback for a callback handed one value.
func CallbackOf[T any](ctx context.Context, logger *slog.Logger, name string, fn func(T)) func(T) {
	return func(value T) { Run(ctx, logger, name, func() { fn(value) }) }
}
