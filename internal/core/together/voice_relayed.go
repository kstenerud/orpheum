// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/chars"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// eventVoiceCallRelayed is the line of a voice call that asked the relay (D727 §5).
const eventVoiceCallRelayed = "voiceCallRelayed"

// The words a relayed call's account shares among its fields, and with other notes.
const (
	wordNone   = "none"
	wordOther  = "other"
	wordFailed = "failed"
	wordUDP    = "udp"
	// What a field the browser does not say reads.
	wordUnknown = "unknown"
)

// VoiceRelayAccount is a voiceRelayed note's account of a voice call that asked the relay, sent once
// its attempt through the relay connected or failed (D727 §5): why it asked, what each attempt read
// of itself, which pair carried it, and the browser and network it ran on. Kinds, states and counts
// alone, each word one of a closed set, so no address, port, mDNS name or host reaches the log.
type VoiceRelayAccount struct {
	// Asked is why the call asked the relay: "late", its attempt without it not connected in time;
	// "remembered", the page having needed it for this partner before.
	Asked string `json:"asked"`
	// Relay is the rung it asked: "udp", the relay's UDP address alone; "every", its every address.
	Relay string `json:"relay"`
	// Outcome is "connected" or "failed".
	Outcome string `json:"outcome"`
	// WithoutRelay is the attempt without the relay as it was given up, "late"'s alone.
	WithoutRelay *VoiceAttempt `json:"withoutRelay,omitempty"`
	// WithRelay is the attempt with the relay as it connected or failed.
	WithRelay VoiceAttempt `json:"withRelay"`
	// CarriedBy is the pair that carried the call, own→partner by candidate type, with its protocol
	// ("relay→host udp"), or "none".
	CarriedBy string `json:"carriedBy"`
	// Browser is the browser's family: "chrome", "firefox", "safari" or "other".
	Browser string `json:"browser"`
	// NetworkType and EffectiveType are what the browser says of its network (navigator.connection),
	// "unknown" where it says nothing.
	NetworkType   string `json:"networkType"`
	EffectiveType string `json:"effectiveType"`
}

// VoiceAttempt is what one attempt of a call read of itself, as a failed call's note has it
// (PlayerNote's IceState and its like), and how long it had, in ms.
type VoiceAttempt struct {
	Ms                int64  `json:"ms"`
	IceState          string `json:"iceState"`
	OwnCandidates     string `json:"ownCandidates"`
	PartnerCandidates string `json:"partnerCandidates"`
	CandidatePairs    string `json:"candidatePairs"`
}

// isKnownRelayed is whether a voiceRelayed note is one the server logs: a partner, an account each
// of whose words is known, and nothing of another kind's.
func (note PlayerNote) isKnownRelayed() bool {
	account := note.RelayAccount
	if account == nil || note.PartnerDeviceID <= 0 || note.Why != "" || note.Track != "" {
		return false
	}
	return slices.Contains([]string{"late", "remembered"}, account.Asked) &&
		(account.Asked == "late") == (account.WithoutRelay != nil) &&
		slices.Contains([]string{wordUDP, "every"}, account.Relay) &&
		slices.Contains([]string{"connected", wordFailed}, account.Outcome) &&
		(account.WithoutRelay == nil || account.WithoutRelay.isKnown()) && account.WithRelay.isKnown() &&
		isCarryingPair(account.CarriedBy) &&
		slices.Contains([]string{"chrome", "firefox", "safari", wordOther}, account.Browser) &&
		slices.Contains([]string{
			"bluetooth", "cellular", "ethernet", "mixed", wordNone, wordOther, wordUnknown, "wifi", "wimax",
		}, account.NetworkType) &&
		slices.Contains([]string{"slow-2g", "2g", "3g", "4g", wordUnknown}, account.EffectiveType)
}

// isKnown is whether an attempt's reading is one the server logs: no negative time, and each text no
// longer than diagnosisTextMost.
func (attempt VoiceAttempt) isKnown() bool {
	return attempt.Ms >= 0 && !slices.ContainsFunc(attempt.texts(), func(text string) bool {
		return !chars.AtMost(text, diagnosisTextMost)
	})
}

func (attempt VoiceAttempt) texts() []string {
	return []string{attempt.IceState, attempt.OwnCandidates, attempt.PartnerCandidates, attempt.CandidatePairs}
}

// isCarryingPair is whether text names a pair by its ends' candidate types and its protocol, as the
// web client's diagnosis does ("relay→host udp", "other" for a word it did not know), or is "none".
func isCarryingPair(text string) bool {
	if text == wordNone {
		return true
	}
	types := []string{"host", "srflx", "prflx", "relay", wordOther}
	ends, protocol, found := strings.Cut(text, " ")
	own, partner, isPair := strings.Cut(ends, "→")
	return found && isPair && slices.Contains(types, own) && slices.Contains(types, partner) &&
		slices.Contains([]string{wordUDP, "tcp", wordOther}, protocol)
}

// logCall logs, at info, a voice call's step, with what it read of itself where it failed, or the
// account of one that asked the relay.
func (current *session) logCall(ctx context.Context, who *member, from *device, note *PlayerNote) {
	if note.Kind == NoteVoiceRelayed {
		current.logRelayed(ctx, who, from, note)
		return
	}
	attributes := append(current.deviceAttributes(who, from), slogx.EventKey, eventVoiceCallStep,
		"partnerDeviceId", note.PartnerDeviceID, "step", note.Why)
	current.logger.InfoContext(ctx, "watch together: a voice call took a step",
		append(attributes, callDiagnosisAttributes(note)...)...)
}

// logRelayed logs, at info, one line for a voice call that asked the relay: its account, each
// attempt's reading after its own prefix.
func (current *session) logRelayed(ctx context.Context, who *member, from *device, note *PlayerNote) {
	account := note.RelayAccount
	attributes := append(current.deviceAttributes(who, from), slogx.EventKey, eventVoiceCallRelayed,
		"partnerDeviceId", note.PartnerDeviceID, "asked", account.Asked, "relay", account.Relay,
		"outcome", account.Outcome, "carriedBy", account.CarriedBy, "browser", account.Browser,
		"networkType", account.NetworkType, "effectiveType", account.EffectiveType)
	if account.WithoutRelay != nil {
		attributes = append(attributes, account.WithoutRelay.attributes("withoutRelay")...)
	}
	attributes = append(attributes, account.WithRelay.attributes("withRelay")...)
	current.logger.InfoContext(ctx, "watch together: a voice call asked the relay", attributes...)
}

// attributes are the attempt's fields, each key after prefix: "withRelayMs", "withRelayIceState".
func (attempt VoiceAttempt) attributes(prefix string) []any {
	return []any{
		prefix + "Ms", attempt.Ms, prefix + "IceState", attempt.IceState,
		prefix + "OwnCandidates", attempt.OwnCandidates, prefix + "PartnerCandidates", attempt.PartnerCandidates,
		prefix + "CandidatePairs", attempt.CandidatePairs,
	}
}
