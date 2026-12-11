// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// ProtocolVersion is the one version of everything a client speaks to the core: the API, Watch
// Together and the live connection (D675 §1), a whole number raised by any change to what goes over
// that wire, a key added as much as one removed (D675 §2; TestProtocol_TheWireChangesOnlyWithTheVersion
// holds it to testdata/protocol-surface.json). It is said in D586's message (compat.go) and in each
// socket's hello, and in no header (D675 §4). It began at 5, one above the highest of the numbers it folds in:
// Watch Together's 4 and the API's major, 1.
const ProtocolVersion = 7

// OldestProtocolVersion is the oldest version the core speaks: a hello of a version from it to
// ProtocolVersion is heard, and of any other refused (D675 §3). Speaking an older version than the
// newest starts from D85's additive rule; until one is spoken, the range is the one version.
const OldestProtocolVersion = ProtocolVersion

// PrefixMajor is the major version Prefix names, /api/v1, and the one the core gives its discovery at
// enrolment, so that it serves a client that speaks it. D675 leaves the prefix and that wire as they
// are, so the number stands beside ProtocolVersion, unchanged.
// TestCompat_TheCoreSpeaksTheAPIItsPrefixNames.
const PrefixMajor = 1

// protocolBoundary is the boundary D586's message names the protocol by, in its speaks (D675 §4).
const protocolBoundary = "protocol"

// coreName is the core's name as it says it beside its release (D675 §6).
const coreName = "orpheum-core"

// protocolVersions is the range of the protocol's versions the core speaks (D675 §3).
func protocolVersions() together.Versions {
	return together.Versions{From: OldestProtocolVersion, To: ProtocolVersion}
}

// speaksProtocol is whether the core hears a hello that says version v.
func speaksProtocol(v int) bool {
	return v >= OldestProtocolVersion && v <= ProtocolVersion
}

// togetherWelcomed is a Watch Together welcome with the core's answer to the hello in it (D675 §3,
// §6): the versions it speaks, its name and its release. Any other message is returned as it is.
func togetherWelcomed(message together.Outbound, release string) together.Outbound {
	if message.Type == together.MessageWelcome {
		versions := protocolVersions()
		message.ProtocolVersions, message.Name, message.Release = &versions, coreName, release
	}
	return message
}

// liveWelcome is the live connection's answer to its hello (D675 §4, amending D673 §1): the
// versions the core speaks, its name and its release.
func liveWelcome(release string) live.Outbound {
	versions := protocolVersions()
	return live.Outbound{Type: live.MessageWelcome, ProtocolVersions: &versions, Name: coreName, Release: release}
}

// versionMismatchMessage is the text of the error a hello of a version the core does not speak is
// ended with, for the device's log.
const versionMismatchMessage = "the hello says a version of the protocol the core does not speak"

// nameKey and releaseKey are the log's keys for what a peer claims to be (D675 §6).
const (
	nameKey    = "name"
	releaseKey = "release"
)

// laterVersionKey is the key a message after the hello may not say: the version, said once.
const laterVersionKey = "protocolVersion"
