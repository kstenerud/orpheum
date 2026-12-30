// SPDX-License-Identifier: AGPL-3.0-or-later

// Package guard keeps a stray panic from bringing the program down (the owner, 2026-12-11: "nothing
// can bring the server down except for a fundamental problem that makes continuing impossible"). It
// guards at two layers. At a work edge, a unit of work (a job, a sweep, one library's pass, a
// request, a socket's message, a callback) runs under Call or Run (a library's callback under
// Callback or CallbackOf), so a panic in it fails that unit
// alone, as an error would, and the caller goes on to the next. At a goroutine's top, every goroutine
// is started by Go, Group, Loop or AfterFunc, so a panic no edge caught still ends only its own
// goroutine: one-shot work is logged and ends; a loop the program needs runs again after a growing
// wait. An HTTP server's requests are guarded by HTTPServer. It is public, so that the public
// discovery packages and Connect start their goroutines the one way the module does.
//
// Every panic recovered is counted (Recovered) and logged at error with the work's name, the value
// and the stack: by Run under panicRecovered, by Handler under requestPanicked, or, for Call's
// answer, by its caller where it logs that unit's errors, with LogFields.
//
// What no recover can catch, and what covers it instead, is in
// docs/contributors/design/research/panic-inventory-2026-12-11.md.
//
// # Invariants
//
//   - A panic in Call becomes a *PanicError holding its value and stack, and is counted.
//     TestCall_AnswersAPanicAsAPanicErrorWithItsValueAndStackAndCountsIt.
//   - Run logs a panic with the work's name, the value and the stack, and its caller goes on.
//     TestRun_LogsAPanicWithItsNameValueAndStackAndTheCallerGoesOn.
//   - A goroutine Go started that panics is logged and counted, and ends alone.
//     TestGo_AGoroutineThatPanicsIsLoggedAndCountedAndEndsAlone,
//     TestGroup_WaitsForItsGuardedGoroutinesAPanicEndingOnlyItsOwn; so is AfterFunc's and
//     AfterContext's work: TestAfterFunc_AWorkThatPanicsWhenItsTimeComesIsLogged,
//     TestAfterContext_AWorkThatPanicsOnceTheContextEndsIsLogged. GoCall hands a panic to the
//     work's waiter as its failure, for a package with no logger:
//     TestGoCall_HandsAPanicToItsWaiterAsItsFailure.
//   - A callback a library calls on its own goroutine, wrapped by Callback or CallbackOf, that
//     panics is logged and counted, and the library's next call is served:
//     TestCallback_ALibrarysCallbackThatPanicsIsLoggedAndItsCallerGoesOn.
//   - A loop that panics runs again, called afresh, after waits doubling from a second to a minute,
//     which a run of a minute without a panic starts over; it ends with its context.
//     TestLoop_APanickingLoopRunsAgainAfterGrowingWaitsEachTimeAfresh,
//     TestLoop_EndsWhenItsContextEndsWhileItWaits.
//   - A request that panics is logged with its path as the server's LoggedPath says it, so a
//     credential in a path stays out (D891 §3), answered by the server's answer, and the next is
//     served; net/http's own abort is let through.
//     TestHandler_ARequestThatPanicsIsAnsweredAndTheNextIsServed,
//     TestHandler_APanickingRequestsPathIsSaidAsTheServerSaysIt,
//     TestHandler_LetsNetHTTPsOwnAbortThrough.
//   - No goroutine of the program's starts anywhere else: no go statement, and no bare function
//     given to a pion callback, outside this package, tests and test support (D678).
//     TestArch_NoBareGoStatement, which TestArch_NoBareGoStatement_SeesAStartAndPassesAGuardedOne
//     shows sees a start; forbidigo's [guard] entries refuse time.AfterFunc, context.AfterFunc
//     and sync.WaitGroup.Go.
//   - It imports nothing from the module. The depguard rule pkg-is-a-leaf and
//     TestArch_PublicPackagesImportNothingInternal.
//
// # Read before changing
//
//   - D678: a stray panic never ends the server; what a guard does at each kind of start.
//   - D233 §6: a job's handler that panics fails as the tool's failure.
//   - D675 §8: the API's one error shape, which the core's server answers a panicked request in.
//
// # Where to change
//
//   - guard.go: Call, Run and the count. start.go: the goroutine starts. http.go: the servers.
package guard
