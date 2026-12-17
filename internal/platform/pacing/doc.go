// SPDX-License-Identifier: AGPL-3.0-or-later

// Package pacing is how the server's media connections send. Their listeners ask for BBR, which does
// not read random loss as congestion (D263 §3; ListenConfig). And a response's sender can pace its
// connection and mark its packets lower than best effort: while a person's voice is live, the
// film's download gives way to it, a few chunks at a steady rate instead of bursts that fill the
// link's queue (D262 §2). The server keeps each
// connection in its requests' context (ConnContext); a handler paces the request's connection
// (Pace) or sets it back (Unpace). A connection whose sends the server paces itself, a WebRTC one,
// is kept as a Paceable (WithPaceable), and paced by it.
//
// # Invariants
//
//   - A paced connection sends at most the rate asked, in bytes a second, and its packets carry
//     DSCP LE, the lowest effort; set back, it is unpaced and best effort again. Enforced by
//     TestPace_PacesTheConnectionAndMarksItLowerEffortAndUnpaceSetsItBack.
//
//   - A listener from ListenConfig sends with BBR where the kernel has it, its accepted connections
//     too, and with the kernel's default otherwise, saying why. Enforced by
//     TestListenConfig_AcceptsConnectionsThatSendWithBBRWhereTheKernelHasIt.
//
//   - A request kept with a Paceable, a connection that paces its own sends (a WebRTC one), is paced
//     by it, and set back by it (D736). Enforced by TestPace_PacesAKeptPaceableAndUnpaceSetsItBack.
//
//   - A request whose connection was not kept, or is not a TCP socket, is left as it is, never an
//     error to its handler. Enforced by TestPace_LeavesARequestWithNoKeptConnectionAlone.
//
//   - This package imports nothing from the module. Enforced by the depguard rule
//     platform-is-a-leaf.
//
// # Read before changing
//
//   - D262 §2: the film gives way to voice. D263 §3: BBR for media. D736: over WebRTC too.
//
// # Where to change
//
//   - pacing.go: keeping a connection, and pacing it. listen.go: BBR. socket_linux.go: the socket
//     options;
//     socket_other.go: nothing, where the kernel has no pacing.
package pacing
