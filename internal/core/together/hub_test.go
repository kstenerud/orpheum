// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"bytes"
	"cmp"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// inbox keeps the messages one device was sent.
type inbox struct {
	mutex    sync.Mutex
	messages []Outbound
}

func (box *inbox) send(message Outbound) {
	box.mutex.Lock()
	defer box.mutex.Unlock()
	box.messages = append(box.messages, message)
}

// last is the last message of a type the device was sent, or the zero one.
func (box *inbox) last(kind MessageType) Outbound {
	box.mutex.Lock()
	defer box.mutex.Unlock()
	for _, message := range slices.Backward(box.messages) {
		if message.Type == kind {
			return message
		}
	}
	return Outbound{}
}

// count is how many messages of a type the device was sent.
func (box *inbox) count(kind MessageType) int {
	box.mutex.Lock()
	defer box.mutex.Unlock()
	count := 0
	for _, message := range box.messages {
		if message.Type == kind {
			count++
		}
	}
	return count
}

// kinds are the types of the messages the device was sent, in the order sent.
func (box *inbox) kinds() []MessageType {
	box.mutex.Lock()
	defer box.mutex.Unlock()
	kinds := make([]MessageType, 0, len(box.messages))
	for _, message := range box.messages {
		kinds = append(kinds, message.Type)
	}
	return kinds
}

// lastIndex is where kind last is in kinds, or -1.
func lastIndex(kinds []MessageType, kind MessageType) int {
	for at, each := range slices.Backward(kinds) {
		if each == kind {
			return at
		}
	}
	return -1
}

// testTuning is how the tests' devices are welcomed to follow their group.
var testTuning = Tuning{
	LeaveDriftUpToMs: 500, NudgeMostPercent: 10, SeekDriftBeyondMs: 3000, CatchUpBufferPercent: 80,
}

// sessionStage is a hub with a session the owner hosts, nothing playing yet, and a clock.
type sessionStage struct {
	hub   *Hub
	clock *clocktest.Fake
	// logs is what the hub logged.
	logs   *bytes.Buffer
	opened Opened
	owner  Person
}

func newStage(t *testing.T) sessionStage {
	t.Helper()
	fakeClock := clocktest.NewFake(time.Date(2026, 10, 5, 20, 0, 0, 0, time.UTC))
	logs := &bytes.Buffer{}
	hub := NewHub(fakeClock, rand.Reader, func(_ context.Context, _, fileID int64) bool { return fileID != 13 },
		slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	// A method without a ctx to tell by that left something to tell (unlockNothingToTell) is a fault
	// whichever test drove it.
	t.Cleanup(func() {
		if strings.Contains(logs.String(), "togetherUntold") {
			t.Errorf("the hub let its lock go with something untold:\n%s", logs.String())
		}
	})
	owner := Person{UserID: 1, Name: "owner"}
	opened, err := hub.Open(t.Context(), owner)
	if err != nil {
		t.Fatal(err)
	}
	return sessionStage{hub: hub, clock: fakeClock, logs: logs, opened: opened, owner: owner}
}

// attach attaches a device with credential and role, and returns it and its inbox.
func (stage sessionStage) attach(t *testing.T, credential string, role DeviceRole) (Attachment, *inbox) {
	t.Helper()
	box := &inbox{}
	attachment, err := stage.hub.Attach(t.Context(),
		Inbound{Credential: credential, Role: role, CanSetRate: true},
		nil, testTuning, box.send)
	if err != nil {
		t.Fatal(err)
	}
	return attachment, box
}

// join admits the guest, "partner", by a link of their own.
func (stage sessionStage) join(t *testing.T) Joined {
	t.Helper()
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "my partner", OfferingEveryRight(Rights{}))
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "partner", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	return joined
}

// command sends the host's command from attachment.
func (stage sessionStage) command(t *testing.T, attachment Attachment, command CommandKind, fileID int64) {
	t.Helper()
	stage.hub.Handle(t.Context(), attachment, Inbound{Type: MessageCommand, Command: command, FileID: fileID})
}

// ready says attachment's player plays where the group is, or buffers there.
func (stage sessionStage) ready(t *testing.T, attachment Attachment, isBuffering bool) {
	t.Helper()
	stage.hub.Handle(t.Context(), attachment, Inbound{
		Type: MessageState, IsPlaying: !isBuffering, IsBuffering: isBuffering,
		PositionMs: stage.groupPositionMs(attachment.SessionID), FileID: stage.filmOn(attachment.SessionID),
	})
}

// groupPositionMs is where the session's group is now.
func (stage sessionStage) groupPositionMs(sessionID int64) int64 {
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	if held, found := stage.hub.sessions[sessionID]; found {
		return held.positionAt(stage.clock.Now()).Milliseconds()
	}
	return 0
}

// A pong says where the group is as the server answers, so a follower places the group by the pong
// whose round trip it measured shortest (D264).
// A message of a type the server does not know, from a page of another build, is refused and
// logged, as a server-only type is refused, so its sender is not left waiting on an answer that
// never comes (the code audit of 2026-11-21, finding 3).
func TestHub_AMessageOfAnUnknownTypeIsRefusedAndLogged(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	device, box := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.hub.Handle(t.Context(), device, Inbound{Type: "fromTheFuture"})
	if rejected := box.last(MessageError); rejected.ErrorCode() != codeInvalid {
		t.Errorf("an unknown type was answered %+v, want a refusal %q", rejected, codeInvalid)
	}
	refusal := `level=DEBUG msg="watch together: a message of an unknown type is refused"`
	if logged := stage.logs.String(); !strings.Contains(logged, refusal) ||
		!strings.Contains(logged, "logEvent=togetherMessageUnknown") ||
		!strings.Contains(logged, "type=fromTheFuture") {
		t.Errorf("the log does not say an unknown type was refused:\n%s", stage.logs)
	}
}

func TestHub_APongSaysWhereTheGroupIsAsItAnswers(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, box := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	stage.clock.Advance(12 * time.Second)
	stage.hub.Handle(t.Context(), host, Inbound{Type: MessagePing, TMono: 4321})
	pong := box.last(MessagePong)
	if pong.TMono != 4321 || pong.Group == nil || pong.Group.State != GroupPlaying ||
		pong.Group.PositionMs != 12_000 || pong.Seq != box.last(MessageGroup).Seq {
		t.Errorf("the pong is %+v (group %+v); want tMono 4321 and the group playing at 12 s, at its seq",
			pong, pong.Group)
	}
}

// Every change of the group is logged: what plays, the event and who caused it, and who leads it, so
// a report can be read from the log (D371). A group that would not play on staging could only be
// guessed at (2026-10-06).
func TestHub_LogsEachChangeOfTheGroupAndWhoLeadsIt(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, _ := stage.attach(t, guest.MembershipCredential, RoleVideo)
	stage.ready(t, guestDevice, true)
	stage.command(t, host, CommandChangeItem, 7)
	waiting := fmt.Sprintf("state=waiting event=changedItem byMemberId=%d fileId=7", host.MemberID)
	leads := fmt.Sprintf("leaderDeviceId=%d", host.DeviceID)
	for line := range strings.Lines(stage.logs.String()) {
		if strings.Contains(line, `msg="watch together: the group changed"`) && strings.Contains(line, waiting) &&
			strings.Contains(line, leads) {
			return
		}
	}
	t.Errorf("no log line says the group stands on film 7 for its leader, device %d:\n%s", host.DeviceID,
		stage.logs.String())
}

// Someone who joins while the film plays holds no one up while they choose their speakers and
// load, nor once ready, buffering: a follower's trouble is theirs to catch up on (D246 §6, D371 §2).
func TestHub_AJoiningViewerHoldsNoOneUp(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	if state := hostBox.last(MessageGroup).Group.State; state != GroupPlaying {
		t.Fatalf("film 7 put on with only the host, ready: %s, want Playing", state)
	}
	guest := stage.join(t)
	guestDevice, guestBox := stage.attach(t, guest.MembershipCredential, RoleVideo)
	stage.ready(t, guestDevice, true)
	if state := hostBox.last(MessageGroup).Group.State; state != GroupPlaying {
		t.Errorf("a viewer joining and loading: %s, want Playing on without them", state)
	}
	if welcome := guestBox.last(MessageWelcome); welcome.Group.FileID != 7 || welcome.Group.State != GroupPlaying {
		t.Errorf("the joining viewer's welcome = %+v; want film 7 playing, to start where it is", welcome.Group)
	}
	seq := hostBox.last(MessageGroup).Seq
	stage.ready(t, guestDevice, false)
	stage.ready(t, guestDevice, true)
	if hostBox.last(MessageGroup).Seq != seq {
		t.Errorf("the viewer, once ready, buffering: %+v, want the group playing on, unchanged (D371 §2)",
			hostBox.last(MessageGroup).Group)
	}
}

// A drop stops no one (D371 §2): a playing group plays on while a follower is gone, and the host's
// play, with a follower back and loading, stands for the leader alone.
func TestHub_ADroppedPlayerStopsNoOne(t *testing.T) {
	t.Parallel()
	stage := playing(t)
	host, hostBox, guestDevice := stage.host, stage.hostBox, stage.guestDevice
	seq := hostBox.last(MessageGroup).Seq
	stage.hub.Detach(t.Context(), guestDevice, GoneClosed)
	if hostBox.last(MessageGroup).Seq != seq || hostBox.last(MessageGroup).Group.State != GroupPlaying {
		t.Errorf("the guest's device dropped: %+v; want the group playing on, unchanged", hostBox.last(MessageGroup))
	}
	back, _ := stage.attach(t, stage.guest.MembershipCredential, RoleVideo)
	stage.ready(t, back, true)
	stage.command(t, host, CommandPause, 0)
	stage.command(t, host, CommandPlay, 0)
	stage.ready(t, host, false)
	if group := hostBox.last(MessageGroup).Group; group.State != GroupPlaying {
		t.Errorf("the host's play, its player playing, the guest loading: %+v; want Playing", group)
	}
}

// The roster lists the members in the order they joined, the host first, every time it is sent:
// kept by id in a map, its order was chance, and the names swapped on everyone's screen.
func TestHub_TheRosterListsTheMembersInTheOrderTheyJoined(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	_, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	var credentials []string
	for range 3 {
		credentials = append(credentials, stage.join(t).MembershipCredential)
	}
	for range 20 {
		attached, _ := stage.attach(t, credentials[2], RoleVideo)
		roster := hostBox.last(MessageRoster).Roster
		if len(roster) != 4 || !roster[0].IsHost ||
			!slices.IsSortedFunc(roster, func(one, other MemberView) int { return cmp.Compare(one.ID, other.ID) }) {
			t.Fatalf("the roster %+v; want the host and then each member in the order they joined", roster)
		}
		stage.hub.Detach(t.Context(), attached, GoneClosed)
	}
}

// A guest whose link gives them no rights controls nothing: their every command is refused (D246 §8,
// D271 §4).
func TestHub_OnlyTheHostControlsPlayback(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	guest := stage.join(t)
	guestDevice, guestBox := stage.attach(t, guest.MembershipCredential, RoleVideo)
	for _, command := range []CommandKind{CommandPlay, CommandPause, CommandSeek, CommandChangeItem, CommandStop} {
		stage.command(t, guestDevice, command, 9)
		if refused := guestBox.last(MessageError); refused.ErrorCode() != codeForbidden {
			t.Errorf("the viewer's %s = %+v; want it refused as forbidden", command, refused)
		}
	}
}

// A guest's link says what they may do to playback: a guest given play and pause alone pauses the
// group and is refused a seek; one given the position alone seeks and is refused a pause; neither
// changes what plays, stops it or changes its rate, which stay the host's (D271 §4). Each is told
// their rights as they attach, so their player offers only those.
func TestHub_AGuestDoesToPlaybackWhatTheirLinkAllows(t *testing.T) {
	t.Parallel()
	for _, rights := range []Rights{{CanPlayPause: true}, {CanSeek: true}, {CanNext: true}} {
		stage := newStage(t)
		host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
		stage.command(t, host, CommandChangeItem, 7)
		made, err := stage.hub.AddLink(t.Context(),
			stage.opened.SessionID, stage.owner.UserID, "Grandma", OfferingEveryRight(rights))
		if err != nil {
			t.Fatal(err)
		}
		joined, err := stage.hub.Join(t.Context(), made.Secret, "Gran", nil, Leaving{})
		if err != nil {
			t.Fatal(err)
		}
		guest, guestBox := stage.attach(t, joined.MembershipCredential, RoleVideo)
		if told := guestBox.last(MessageWelcome).Rights; told == nil || *told != rights {
			t.Errorf("the guest given %+v was welcomed with %+v", rights, told)
		}
		for command, isAllowed := range map[CommandKind]bool{
			CommandPause: rights.CanPlayPause, CommandPlay: rights.CanPlayPause, CommandSeek: rights.CanSeek,
			CommandNext: rights.CanNext, CommandPrevious: rights.CanNext,
			CommandChangeItem: false, CommandStop: false, CommandRate: false,
		} {
			before := len(guestBox.messages)
			stage.hub.Handle(t.Context(), guest, Inbound{
				Type: MessageCommand, Command: command, FileID: 9, PositionMs: 60_000, Rate: 1.1,
				BasedOnSeq: stage.hub.sessions[stage.opened.SessionID].group.seq,
			})
			isRefused := slices.ContainsFunc(guestBox.messages[before:], func(message Outbound) bool {
				return message.Type == MessageError && message.ErrorCode() == codeForbidden
			})
			if isRefused == isAllowed {
				t.Errorf("given %+v, the guest's %s was refused: %v; want refused: %v",
					rights, command, isRefused, !isAllowed)
			}
		}
	}
}

// A guest whose link gives canNext puts on the episode after or before the session's film, the one
// the host's ordering has there, at 0:00, wherever the host left it (the owner, 2026-12-04, amending
// D471 §2), whatever film the command names; one without it is refused and the film stays on; a
// next with none after it is not found; and one found from a film that has since changed is stale
// (D471 §2).
func TestHub_AGuestPutsOnTheNextOrPreviousEpisodeOnlyWithTheRight(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	stage.hub.MovesAlongBy(neighbourOneAlong(stage.owner.UserID))
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	guestOf := func(rights Rights) (Attachment, *inbox) { return stage.guestWith(t, rights) }
	refusal := refusalSince
	withheld, withheldBox := guestOf(Rights{CanPlayPause: true, CanSeek: true})
	stage.command(t, withheld, CommandNext, 0)
	if code := refusal(withheldBox, 0); code != codeForbidden || stage.filmOn(stage.opened.SessionID) != 7 {
		t.Errorf("a guest without canNext moved on: refused %q, film %d; want forbidden, 7", code,
			stage.filmOn(stage.opened.SessionID))
	}
	given, givenBox := guestOf(Rights{CanNext: true})
	stage.command(t, given, CommandNext, 99)
	if film := stage.filmOn(stage.opened.SessionID); film != 8 {
		t.Errorf("a guest's next, naming 99, put on %d; want 8, the host's next after 7", film)
	}
	stage.command(t, given, CommandPrevious, 0)
	if film, at := stage.filmOn(stage.opened.SessionID), stage.groupPositionMs(stage.opened.SessionID); film != 7 ||
		at != 0 {
		t.Errorf("a guest's previous put on %d at %d ms; want 7 at 0, its start", film, at)
	}
	stage.command(t, host, CommandChangeItem, 20)
	before := len(givenBox.messages)
	stage.command(t, given, CommandNext, 0)
	if code := refusal(givenBox, before); code != codeNotFound || stage.filmOn(stage.opened.SessionID) != 20 {
		t.Errorf("a next after the last: refused %q, film %d; want not found, 20", code,
			stage.filmOn(stage.opened.SessionID))
	}
	before = len(givenBox.messages)
	stage.hub.Handle(t.Context(), given, Inbound{Type: MessageCommand, Command: CommandNext, movedFrom: 7})
	if code := refusal(givenBox, before); code != codeNotFound {
		t.Errorf("a next found afresh refused %q; want not found: its film is the session's, found again", code)
	}
	before = len(givenBox.messages)
	session := stage.hub.sessions[stage.opened.SessionID]
	stage.hub.mutex.Lock()
	session.command(stage.clock.Now(), session.members[given.MemberID],
		session.members[given.MemberID].devices[given.DeviceID],
		Inbound{Type: MessageCommand, Command: CommandNext, FileID: 8, movedFrom: 7})
	stage.hub.mutex.Unlock()
	if code := refusal(givenBox, before); code != codeStale || stage.filmOn(stage.opened.SessionID) != 20 {
		t.Errorf("a next found from 7 while 20 is on: refused %q, film %d; want stale, 20", code,
			stage.filmOn(stage.opened.SessionID))
	}
}

// neighbourOneAlong is a host's ordering in which the film after each is the next id and the one
// before the last, with none after or before 20; another user has none.
func neighbourOneAlong(hostUserID int64) Neighbour {
	return func(_ context.Context, userID int64, from Played, isNext bool) (Played, bool) {
		// A neighbour of a file played as a title of its own plays as one too (episodeOfFilm20).
		along := func(fileID int64) Played {
			if from.ItemID == 0 {
				return Played{FileID: fileID}
			}
			return Played{FileID: fileID, ItemID: fileID + episodesAbove}
		}
		switch {
		case userID != hostUserID || (from.FileID == 20 && from.ItemID != episodeOfFilm20):
			return Played{}, false
		case isNext:
			return along(from.FileID + 1), true
		default:
			return along(from.FileID - 1), true
		}
	}
}

// episodesAbove is how far each file's episode's id is above the file's in neighbourOneAlong's
// ordering, and episodeOfFilm20 the episode film 20's file is filed as too: the film has nothing after
// it, the episode film 21's file as its episode (B0 question 20).
const (
	episodesAbove   = 2000
	episodeOfFilm20 = 20 + episodesAbove
)

// guestWith is a guest joined by a link giving rights, attached with its video.
func (stage sessionStage) guestWith(t *testing.T, rights Rights) (Attachment, *inbox) {
	t.Helper()
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "a cousin", OfferingEveryRight(rights))
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "Cousin", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	return stage.attach(t, joined.MembershipCredential, RoleVideo)
}

// refusalSince is the code of the first refusal box was sent after its first before messages, or "".
func refusalSince(box *inbox, before int) string {
	for _, message := range box.messages[before:] {
		if message.Type == MessageError {
			return message.ErrorCode()
		}
	}
	return ""
}

// keptRightsFake keeps each host's rights as the store does: each right an invite offered as it was
// given, one it did not offer as it was.
type keptRightsFake map[int64]Rights

func (kept keptRightsFake) read(_ context.Context, hostUserID int64) (Rights, error) {
	return kept[hostUserID], nil
}

func (kept keptRightsFake) keep(_ context.Context, hostUserID int64, offer Offer) error {
	rights := kept[hostUserID]
	if offer.Offered.CanPlayPause {
		rights.CanPlayPause = offer.Rights.CanPlayPause
	}
	if offer.Offered.CanSeek {
		rights.CanSeek = offer.Rights.CanSeek
	}
	if offer.Offered.CanNext {
		rights.CanNext = offer.Rights.CanNext
	}
	kept[hostUserID] = rights
	return nil
}

// A host's first link starts with no right, and each next with the rights their last gave, each one
// its invite offered; a right it did not offer stays as it was. They are kept for the host's account,
// so a later session, on a hub started again, starts with them too (D740 §3).
func TestHub_ALinkStartsWithTheRightsTheHostLastGaveAndNoneAtFirst(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	kept := keptRightsFake{}
	stage.hub.KeepsRightsBy(kept.read, kept.keep)
	nextRights := func(hub *Hub, sessionID int64) Rights {
		t.Helper()
		rights, err := hub.NextRights(t.Context(), sessionID, stage.owner.UserID)
		if err != nil {
			t.Fatal(err)
		}
		return rights
	}
	if got := nextRights(stage.hub, stage.opened.SessionID); got != (Rights{}) {
		t.Errorf("the first link starts with %+v; want none", got)
	}
	_, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a cousin",
		OfferingEveryRight(Rights{CanSeek: true, CanNext: true}))
	if err != nil {
		t.Fatal(err)
	}
	if got := nextRights(stage.hub, stage.opened.SessionID); got != (Rights{CanSeek: true, CanNext: true}) {
		t.Errorf("after a link given the position and the next episode, the next starts with %+v", got)
	}
	_, err = stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "an aunt",
		Offer{Rights: Rights{CanPlayPause: true}, Offered: Rights{CanPlayPause: true, CanSeek: true}})
	if err != nil {
		t.Fatal(err)
	}
	want := Rights{CanPlayPause: true, CanNext: true}
	if got := nextRights(stage.hub, stage.opened.SessionID); got != want {
		t.Errorf("after an invite that did not offer the next episode, the next starts with %+v; want %+v", got, want)
	}
	if err = stage.hub.End(t.Context(), stage.opened.SessionID, stage.owner.UserID); err != nil {
		t.Fatal(err)
	}
	restarted := NewHub(stage.clock, rand.Reader, func(context.Context, int64, int64) bool { return true },
		slog.New(slog.DiscardHandler))
	restarted.KeepsRightsBy(kept.read, kept.keep)
	later, err := restarted.Open(t.Context(), stage.owner)
	if err != nil {
		t.Fatal(err)
	}
	if got := nextRights(restarted, later.SessionID); got != want {
		t.Errorf("a later session's first link starts with %+v; want the last session's %+v", got, want)
	}
}

// A link whose rights could not be kept stands, and the failure is logged (D740 §3).
func TestHub_ALinkWhoseRightsCouldNotBeKeptStands(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	stage.hub.KeepsRightsBy(keptNoRights, func(context.Context, int64, Offer) error { return errors.New("disk full") })
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a cousin",
		OfferingEveryRight(Rights{CanSeek: true}))
	if err != nil || made.Secret == "" {
		t.Fatalf("a link whose rights could not be kept: %+v, %v; want it made", made, err)
	}
	if !strings.Contains(stage.logs.String(), "togetherRightsNotKept") {
		t.Errorf("the rights not kept were not logged:\n%s", stage.logs.String())
	}
}

// When the host stops, every screen goes black: nothing plays until the host puts something on
// (D246 §5).
func TestHub_TheHostStoppingLeavesNothingPlaying(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	_, guestBox := stage.attach(t, guest.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.command(t, host, CommandStop, 0)
	if group := guestBox.last(MessageGroup).Group; group.State != GroupIdle || group.FileID != 0 {
		t.Errorf("after the host stopped: %+v; want Idle, nothing on", group)
	}
	if viewer, isViewer := stage.hub.ViewerOf(guest.MembershipCredential); !isViewer || viewer.FileID != 0 {
		t.Errorf("the viewer after the stop = %+v (%v); want nothing to play", viewer, isViewer)
	}
}

// Of two seeks issued against the same group, the one that arrives second is the stale one and is
// refused; the first stands (cut-a §5.1).
func TestHub_ASeekAgainstAnotherSeekIsRefusedAsStale(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	hostPhone, phoneBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	seq := hostBox.last(MessageGroup).Seq
	stage.hub.Handle(t.Context(), host, Inbound{
		Type: MessageCommand, Command: CommandSeek, PositionMs: 60_000, BasedOnSeq: seq,
	})
	stage.hub.Handle(t.Context(), hostPhone, Inbound{
		Type: MessageCommand, Command: CommandSeek, PositionMs: 90_000, BasedOnSeq: seq,
	})
	if refused := phoneBox.last(MessageError); refused.ErrorCode() != codeStale {
		t.Errorf("the second seek = %+v; want it refused as stale", refused)
	}
	if group := phoneBox.last(MessageGroup).Group; group.PositionMs != 60_000 {
		t.Errorf("the group is at %d ms; want the first seek's 60000", group.PositionMs)
	}
}

// A play, pause, seek or rate made against the group before its film was put on was about the film
// before, and is refused as stale: a guest's pause at their own episode's end, crossing the host's
// Up next, paused the next episode for everyone at its start (the browser tier, 2026-11-27). The
// same command made against the new film is taken.
func TestHub_ACommandAboutTheFilmBeforeIsRefusedAsStale(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "Grandma",
		OfferingEveryRight(Rights{CanPlayPause: true, CanSeek: true}))
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "Gran", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	guest, guestBox := stage.attach(t, joined.MembershipCredential, RoleVideo)
	aboutTheFirst := hostBox.last(MessageGroup).Seq
	stage.command(t, host, CommandChangeItem, 9)
	stage.ready(t, host, false)
	if group := hostBox.last(MessageGroup).Group; group.State != GroupPlaying || group.FileID != 9 {
		t.Fatalf("the group = %+v; want film 9 playing", group)
	}
	for _, command := range []Inbound{
		{Type: MessageCommand, Command: CommandPause, BasedOnSeq: aboutTheFirst},
		{Type: MessageCommand, Command: CommandSeek, PositionMs: 60_000, BasedOnSeq: aboutTheFirst},
	} {
		groupsBefore := hostBox.count(MessageGroup)
		stage.hub.Handle(t.Context(), guest, command)
		if refused := guestBox.last(MessageError); refused.ErrorCode() != codeStale {
			t.Errorf("the guest's %s about film 7 = %+v; want it refused as stale", command.Command, refused)
		}
		if groups := hostBox.count(MessageGroup); groups != groupsBefore {
			t.Errorf("the guest's %s about film 7 changed the group %d times; want none",
				command.Command, groups-groupsBefore)
		}
	}
	stage.hub.Handle(t.Context(), guest, Inbound{
		Type: MessageCommand, Command: CommandPause, BasedOnSeq: hostBox.last(MessageGroup).Seq,
	})
	if group := hostBox.last(MessageGroup).Group; group.State != GroupPaused || group.FileID != 9 {
		t.Errorf("after the guest's pause about film 9, the group = %+v; want film 9 paused", group)
	}
}

// Each link admits the one person it was made for, once, keeping the host's note for the host
// alone, and a withdrawn link admits no one (D246 §3).
func TestHub_EachLinkAdmitsOnePersonOnce(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	_, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	_, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "", OfferingEveryRight(Rights{}))
	if !errors.Is(err, ErrNoNote) {
		t.Errorf("a link with no note = %v; want ErrNoNote", err)
	}
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "Grandma", OfferingEveryRight(Rights{}))
	if err != nil {
		t.Fatal(err)
	}
	guest, err := stage.hub.Join(t.Context(), made.Secret, "Gran", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Join(t.Context(), made.Secret, "stranger", nil, Leaving{}); !errors.Is(err, ErrNoSession) {
		t.Errorf("a second join by one link = %v; want ErrNoSession", err)
	}
	for _, member := range hostBox.last(MessageRoster).Roster {
		if member.ID == guest.MemberID && member.Name != "Gran" {
			t.Errorf("the roster names the guest %q; want the name they chose", member.Name)
		}
	}
	details, err := stage.hub.DetailsOf(stage.opened.SessionID, stage.owner.UserID)
	if err != nil || len(details.Links) != 1 || details.Links[0].UsedBy != guest.MemberID ||
		!slices.ContainsFunc(details.Members, func(each MemberDetail) bool { return each.HostNote == "Grandma" }) {
		t.Errorf("the host's view = %+v (%v); want the link used by Gran, noted Grandma", details, err)
	}
	unused, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "a cousin", OfferingEveryRight(Rights{}))
	if err != nil {
		t.Fatal(err)
	}
	if err = stage.hub.RemoveLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, unused.LinkID); err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Join(t.Context(), unused.Secret, "cousin", nil, Leaving{}); !errors.Is(err, ErrNoSession) {
		t.Errorf("a join by a withdrawn link = %v; want ErrNoSession", err)
	}
}

// A film put on for everyone starts where it is put on, however long the film before played since
// the group last stood still: a guest's next, the host's player half a minute into its film and gone
// from the lead with it, puts the next episode on from where the host is partway through it, not half
// a minute past that (D471 §2). The group kept the time it last stood still at, and a film put on
// while it played on moved on from there.
func TestHub_AFilmPutOnStartsWhereItIsPutOn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	stage.hub.MovesAlongBy(neighbourOneAlong(stage.owner.UserID))
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	stage.clock.Advance(30 * time.Second)
	given, _ := stage.guestWith(t, Rights{CanNext: true})
	stage.command(t, given, CommandNext, 0)
	if film, at := stage.filmOn(stage.opened.SessionID), stage.groupPositionMs(stage.opened.SessionID); film != 8 ||
		at != 0 {
		t.Errorf("a guest's next put on %d at %d ms; want 8 at 0, where it was put on", film, at)
	}
}
