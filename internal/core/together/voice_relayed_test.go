// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// relayedAccount is a voiceRelayed note's account of a call whose attempt without the relay was given
// up at 3 s and whose attempt through it connected.
func relayedAccount() *VoiceRelayAccount {
	return &VoiceRelayAccount{
		Asked: "late", Relay: "udp", Outcome: "connected",
		WithoutRelay: &VoiceAttempt{
			Ms: 3000, IceState: "ice checking, gathering complete; servers stun 2, turn 0, turns 0",
			OwnCandidates: "1 host mDNS udp", PartnerCandidates: "1 srflx IPv4 udp",
			CandidatePairs: "1 in-progress host→srflx udp",
		},
		WithRelay: VoiceAttempt{
			Ms: 840, IceState: "ice connected, gathering complete; servers stun 2, turn 1, turns 0",
			OwnCandidates: "1 relay IPv4 udp", PartnerCandidates: "1 relay IPv4 udp",
			CandidatePairs: "1 succeeded relay→relay udp",
		},
		CarriedBy: "relay→relay udp", Browser: "chrome", NetworkType: "wifi", EffectiveType: "4g",
	}
}

// A voice call that asked the relay is logged on one line at info: why it asked, its outcome, the pair
// that carried it, the browser and network, and each attempt's reading after its own prefix (D727 §5).
func TestHub_LogsAVoiceCallThatAskedTheRelay(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	device, _ := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.hub.Handle(t.Context(), device, Inbound{Type: MessageNote, Note: &PlayerNote{
		Kind: NoteVoiceRelayed, PartnerDeviceID: 4, RelayAccount: relayedAccount(),
	}})
	line := testutil.LineWith(t, stage.logs.String(), "voiceCallRelayed")
	for _, want := range []string{
		"level=INFO", "partnerDeviceId=4", "asked=late", "relay=udp", "outcome=connected",
		`carriedBy="relay→relay udp"`, "browser=chrome", "networkType=wifi", "effectiveType=4g",
		"withoutRelayMs=3000", `withoutRelayCandidatePairs="1 in-progress host→srflx udp"`,
		"withRelayMs=840", `withRelayOwnCandidates="1 relay IPv4 udp"`,
	} {
		if !strings.Contains(line, want) {
			t.Errorf("the relayed call's line does not say %s:\n%s", want, line)
		}
	}
}

// A voiceRelayed note with an unknown word, an over-long reading, a negative time, an attempt without
// the relay where it says none was made, or none where it says one was, is refused (D727 §5).
func TestHub_RefusesAVoiceRelayedNoteOutOfItsVocabulary(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	device, box := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	changes := map[string]func(*PlayerNote){
		"no account":         func(note *PlayerNote) { note.RelayAccount = nil },
		"no partner":         func(note *PlayerNote) { note.PartnerDeviceID = 0 },
		"a why":              func(note *PlayerNote) { note.Why = "failed" },
		"an unknown asked":   func(note *PlayerNote) { note.RelayAccount.Asked = "early" },
		"an unknown relay":   func(note *PlayerNote) { note.RelayAccount.Relay = "tls" },
		"an unknown outcome": func(note *PlayerNote) { note.RelayAccount.Outcome = "closed" },
		"an address carried": func(note *PlayerNote) { note.RelayAccount.CarriedBy = "relay→192.0.2.1 udp" },
		"an unknown browser": func(note *PlayerNote) { note.RelayAccount.Browser = "edge" },
		"an unknown network": func(note *PlayerNote) { note.RelayAccount.NetworkType = "satellite" },
		"an unknown speed":   func(note *PlayerNote) { note.RelayAccount.EffectiveType = "5g" },
		"a negative time":    func(note *PlayerNote) { note.RelayAccount.WithRelay.Ms = -1 },
		"an over-long reading": func(note *PlayerNote) {
			note.RelayAccount.WithRelay.CandidatePairs = strings.Repeat("x", diagnosisTextMost+1)
		},
		"an over-long reading without": func(note *PlayerNote) {
			note.RelayAccount.WithoutRelay.IceState = strings.Repeat("x", diagnosisTextMost+1)
		},
		"late without an attempt": func(note *PlayerNote) { note.RelayAccount.WithoutRelay = nil },
		"remembered with an attempt": func(note *PlayerNote) {
			note.RelayAccount.Asked = "remembered"
		},
	}
	for name, change := range changes {
		note := &PlayerNote{Kind: NoteVoiceRelayed, PartnerDeviceID: 4, RelayAccount: relayedAccount()}
		change(note)
		refusals := box.count(MessageError)
		stage.hub.Handle(t.Context(), device, Inbound{Type: MessageNote, Note: note})
		if rejected := box.last(MessageError); box.count(MessageError) != refusals+1 ||
			rejected.ErrorCode() != codeInvalid {
			t.Errorf("a note with %s answered %+v; want rejected as invalid", name, rejected)
		}
	}
	if strings.Contains(stage.logs.String(), "voiceCallRelayed") {
		t.Errorf("a refused note was logged:\n%s", stage.logs.String())
	}
}

// A note the server remembered for a partner, made through the relay at once, carries no attempt
// without it and is logged (D727 §2, §5).
func TestHub_LogsARememberedRelayedCallWithoutAnAttemptWithoutIt(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	device, _ := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	account := relayedAccount()
	account.Asked, account.WithoutRelay, account.Outcome, account.CarriedBy = "remembered", nil, "failed", "none"
	stage.hub.Handle(t.Context(), device, Inbound{Type: MessageNote, Note: &PlayerNote{
		Kind: NoteVoiceRelayed, PartnerDeviceID: 4, RelayAccount: account,
	}})
	line := testutil.LineWith(t, stage.logs.String(), "voiceCallRelayed")
	if !strings.Contains(line, "asked=remembered") || !strings.Contains(line, "carriedBy=none") ||
		strings.Contains(line, "withoutRelayMs") {
		t.Errorf("the remembered call's line is not its account:\n%s", line)
	}
}

// A device's word that its voice sends is in everyone's roster, logged, and sent again only as it
// changes: the others judge by it whether they hear it (D867 §12).
func TestHub_TheRosterSaysWhoseVoiceSends(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	_, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, _ := stage.attach(t, guest.MembershipCredential, RolePanel)
	guestSends := func() bool {
		for _, each := range hostBox.last(MessageRoster).Roster {
			if each.ID == guest.MemberID && len(each.Devices) == 1 {
				return each.Devices[0].IsSendingVoice
			}
		}
		t.Fatal("the host's roster has no guest with one device")
		return false
	}
	if guestSends() {
		t.Error("a device that has said nothing of its voice sends; want not")
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageVoiceSending, IsSendingVoice: true})
	if !guestSends() {
		t.Error("a device that said its voice sends does not send in the host's roster")
	}
	if !strings.Contains(stage.logs.String(), "isSending=true") {
		t.Error("a device's voice starting to send was not logged")
	}
	rosters := hostBox.count(MessageRoster)
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageVoiceSending, IsSendingVoice: true})
	if hostBox.count(MessageRoster) != rosters {
		t.Error("a device saying again that its voice sends sent the roster again; want nothing new")
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageVoiceSending})
	if guestSends() {
		t.Error("a device that said its voice stopped sending still sends")
	}
}
