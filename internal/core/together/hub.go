// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
)

// secretBytes is a link's or a membership credential's length before encoding: 256 random bits,
// which no one guesses.
const secretBytes = 32

// The codes a refused command or join is told (cut-a §5.2).
const (
	codeForbidden = "forbidden"
	codeStale     = "stale"
	codeInvalid   = "invalidRequest"
	codeNotFound  = "notFound"
	// A message with a key no message of the protocol has (UnknownKeyRefusal, D670).
	codeUnknownKey = "unknownKey"
)

var (
	// ErrNoSession is a session, link or credential that is not, or no longer, a live one.
	ErrNoSession = errors.New("no such Watch Together session, or the link was withdrawn")
	// ErrLinkSpent is a link of a live session's that admits no one now (LinkSpent): ErrNoSession to
	// every caller that asks only that, and no wrong secret (D780 §1).
	ErrLinkSpent = fmt.Errorf("the link admits no one now: %w", ErrNoSession)
	// ErrNotHost is something only the host may do.
	ErrNotHost = errors.New("only the session's host may do that")
	// ErrNoMember is a member the session does not hold.
	ErrNoMember = errors.New("no such member")
	// ErrNoLink is a link the session does not hold.
	ErrNoLink = errors.New("no such link")
	// ErrBeingCastTo is a device being cast to asking to cast itself: it ends that cast first (D520 §1).
	ErrBeingCastTo = errors.New("a device being cast to ends that cast before it casts")
	// ErrPlaceElsewhere is a join by a link whose place someone joined by it has, on another device,
	// whose holder has not said to move it here (LinkMovesPlace; D867 §5).
	ErrPlaceElsewhere = errors.New("this link's place is on another device; move it here to join")
	// ErrNoName is a join to a new place without the name the others see it by (D246 §3).
	ErrNoName = errors.New("a join needs the name the others see")
	// ErrNoNote is a link without the host's note of who it is for, which it must have (D246 §3).
	ErrNoNote = errors.New("a link needs a note of who it is for")
)

// Person is a signed-in person a member is, or nobody.
type Person struct {
	UserID int64
	Name   string
}

// Sender takes the messages for one device: its WebSocket's writer, which must never block.
type Sender func(message Outbound)

// MayPlay is whether a person may play a file now: the libraries their role reaches (D243 §4).
type MayPlay func(ctx context.Context, userID, fileID int64) bool

// KeyframeAtOrBefore is where the last keyframe of a file's picture at or before positionMs is, the
// start of the chunk holding it, and whether the file is cut so it is known (D285 §1).
type KeyframeAtOrBefore func(ctx context.Context, fileID, positionMs int64) (int64, bool)

// Neighbour is the film after from (isNext) or before it in the ordering userID watches its series
// in, as the title it plays as; false where none plays there or none can be read now (D407 §2, D471
// §2). It names no position: a next or a previous puts it on at 0:00 (the owner, 2026-12-04).
type Neighbour func(ctx context.Context, userID int64, from Played, isNext bool) (neighbour Played, found bool)

// Played is a file as the title it plays as: one file filed both as a film and as an episode plays
// as the one the host opened it from, whose Up next and end are the group's (B0 question 20).
// ItemID 0 is the title the file is filed as first.
type Played struct {
	FileID int64
	ItemID int64
	// named is what FileID is called, as the hub found it for a film put on (NamesFilmsBy).
	named FilmName
}

// FilmName is what a film put on is called, for a member who cannot read its title: a guest by link
// alone, whose bar names it and shows its poster (D762). Each is "" or 0 where it is unknown.
type FilmName struct {
	Name         string
	PosterSha256 string
	// StillSha256 is the 16:9 picture shown in the poster's place where there is no poster.
	StillSha256 string
	DurationMs  int64
	// ShowName, SeasonNumber and EpisodeNumber are an episode's second line; Year and Genres (the
	// first two) a film's (D787 §9).
	ShowName      string
	SeasonNumber  int64
	EpisodeNumber int64
	Year          int64
	// Genres is a fixed array so that a Played stays comparable; "" marks a place not filled.
	Genres [2]string
}

// NamesFilm is what the film on is called, in the libraries of userID, the host; the zero FilmName
// where it cannot be read now.
type NamesFilm func(ctx context.Context, userID int64, on Played) FilmName

// Hub holds the live sessions, in memory: they end with the process (D119).
type Hub struct {
	clock   clock.Clock
	random  io.Reader
	mayPlay MayPlay
	// keyframeAtOrBefore snaps a long seek back to a keyframe (SnapSeeksBy); unset, snapToNoKeyframe.
	keyframeAtOrBefore KeyframeAtOrBefore
	// neighbour finds the film a next or a previous puts on (MovesAlongBy); unset, findNoNeighbour.
	neighbour Neighbour
	// namesFilm finds what a film put on is called (NamesFilmsBy); unset, nameNoFilm.
	namesFilm NamesFilm
	// listsTracks finds a castee's playback's tracks (ListsTracksBy); unset, listNoTracks.
	listsTracks ListsTracks
	// logger hears every change of each session's group (the owner, 2026-10-06).
	logger *slog.Logger
	// onLinksChanged is told when a link or a locator is made (OnLinksChanged); unset,
	// tellNoLinksChanged.
	onLinksChanged func()
	// onCastMoved is told each cast that moved home as its caster's part ended, after
	// the hub's lock is let go (OnCastMoved); unset, tellNoCastMoved.
	onCastMoved func(ctx context.Context, moved EndedCast)
	// onCastMovedAlong is told each cast moved along with its session's film (castsMoveAlong), after
	// the hub's lock is let go (OnCastMovedAlong); unset, tellNoCastMovedAlong.
	onCastMovedAlong func(moved EndedCast)
	// onPartChanged is told each signed-in person whose part in a Watch Together session changed,
	// after the hub's lock is let go (OnPartChanged); unset, tellNoPartChanged.
	onPartChanged func(userID int64)
	// onPlayingChanged is told each signed-in person for whom what a device of theirs plays changed,
	// after the hub's lock is let go (OnPlayingChanged, D872 §1); unset, tellNoPlayingChanged.
	onPlayingChanged func(userID int64)

	mutex    sync.Mutex
	sessions map[int64]*session // guarded by mutex
	// casts are the casts in the hub, by id (cast.go, D555 §2); guarded by mutex.
	casts map[int64]*casting
	// own are the registered devices' own sessions, a session id by device id (own.go, D771 §8);
	// guarded by mutex.
	own map[int64]int64
	// endedCasts are the credentials of the casts that ended within endedCastKept, the oldest
	// first, each with why (cast.go); guarded by mutex.
	endedCasts []endedCast
	// movedToTell are the casts moved home since the lock was taken (moveCastHome),
	// which onCastMoved is told as it is let go; guarded by mutex.
	movedToTell []EndedCast
	// castsEndedToTell are the casts ended since the lock was taken (endCast), which castEnded is
	// told as it is let go (unlockTelling); guarded by mutex.
	castsEndedToTell []events.CastEnded
	// castEnded is told each cast that ends, however it ends, after the hub's lock is let go
	// (TellsCastsEndedTo, D621); nil, until it is set, tells no one (events.Topic.Publish).
	castEnded *events.Topic[events.CastEnded]
	// partsEnded are the people whose part ended with a session since the lock was taken
	// (endSession), which onPartChanged is told as it is let go (partsChanged); guarded by mutex.
	partsEnded []int64
	// toldPlaying is, by person, what their devices play as onPlayingChanged was last told it
	// (playingChanged); guarded by mutex.
	toldPlaying map[int64][]devicePlays
	// lastID is the last id given a session, link, member, device or cast; guarded by mutex. It
	// starts at the microsecond the hub was made (NewHub), so a hub made after the core started again
	// gives no id the one before gave, to a page that still holds it (the owner's walk, 2026-12-27:
	// a television that had received cast 16 took the next cast 16 for the one it had let go).
	lastID int64
}

// NewHub returns an empty hub, which asks mayPlay whether a host may play what they put on, and
// logs each group's changes to logger.
func NewHub(clockSource clock.Clock, random io.Reader, mayPlay MayPlay, logger *slog.Logger) *Hub {
	return &Hub{
		clock: clockSource, random: random, mayPlay: mayPlay, logger: logger, sessions: map[int64]*session{},
		casts: map[int64]*casting{}, own: map[int64]int64{},
		keyframeAtOrBefore: snapToNoKeyframe, neighbour: findNoNeighbour, namesFilm: nameNoFilm,
		listsTracks:    listNoTracks,
		onLinksChanged: tellNoLinksChanged,
		onCastMoved:    tellNoCastMoved, onCastMovedAlong: tellNoCastMovedAlong,
		onPartChanged: tellNoPartChanged, onPlayingChanged: tellNoPlayingChanged, lastID: clockSource.Now().UnixMicro(),
	}
}

// session is one Watch Together session (D122): what plays is state on it, the host's to change.
type session struct {
	id         int64
	hostUserID int64
	// ownDevice is the registered device whose own session this is (own.go, D771 §1), 0 for none.
	ownDevice int64
	// isOpen is whether a device's own session is opened to others, Watch Together's (own_open.go,
	// D841 §1): a party while it is.
	isOpen bool
	// taken is the film its host's device last took over into it from another device (D875 §6).
	taken filmTaken
	group group
	// leaderID is the device that leads the session, the screen that is the film (D371 §1): the
	// host's device that plays, the newest attached or the one that put the film on, else the player
	// present longest (D372 §1; leader.go); 0 while none.
	leaderID int64
	// leadsBecause is why leaderID leads, as its leaderChanged line says it: the why, and a leader
	// gone's goneBecause after a colon ("leaderGone:hidden"); the roster carries it for a debug view.
	leadsBecause string
	// driftLeftAlone is how far off the group a follower is left alone (togetherDriftLeftAloneMs,
	// D250 §1), as the last device to attach brought it: within it, a host's device that came back
	// plays in step and takes the lead back (D372 §3).
	driftLeftAlone time.Duration
	// receiverDriftLeftAlone is how far off the group a player on a wireless receiver is left alone
	// (togetherReceiverDriftLeftAloneMs, D522 §2), as the last device to attach brought it: the most
	// a page's own leavesDriftUpToMs is taken for (inStep, D911 §2).
	receiverDriftLeftAlone time.Duration
	// snapSeeksBeyond is how far a seek must jump to be snapped to a keyframe: a jump along the
	// timeline is imprecise, and no one notices it land a little early, but a short skip, 5 to 15 s by
	// a key or a button, snapped back to where it started would never move on (D285 §1). The
	// setting's, as the last device to attach brought it.
	snapSeeksBeyond time.Duration
	links           map[int64]*link
	// endedLinks are the hashes of the secrets of its links ended unused or withdrawn (endLink): still
	// its own, admitting no one, so their holders are not taken for guessers (D780 §1).
	endedLinks map[[sha256.Size]byte]struct{}
	members    map[int64]*member
	// admitted is how many places in its join order it has given, to members and to links for new
	// people, those since gone or ended unused among them: the next's (nextJoinOrder, D742 §2).
	admitted int
	// lastRoster is the roster every device was last told (sendRoster).
	lastRoster []MemberView
	// logger is the hub's: each change of the group is logged with the session's id.
	logger *slog.Logger
	// lastActiveAt is when a member last did something in it, or it last played (EndStale, D346).
	lastActiveAt time.Time
	// toldParts are its signed-in people's parts, by member, as onPartChanged was last told them
	// (partsChanged).
	toldParts map[int64]part
	// leaderReports are its leader's recent reports of where it plays, by which the group is placed
	// (placeByLeader, D587).
	leaderReports leaderReports
}

// isParty is whether the session is one people take part in, Watch Together's: its places, parts,
// memberships and host's management are found. A device's own is none, reached by its device and the
// casts sent from it (own.go, cast.go), until it is opened to others (own_open.go).
func (current *session) isParty() bool {
	return current.ownDevice == 0 || current.isOpen
}

// group is the group's state: Position is where it was at At, moving at Rate while it plays.
type group struct {
	seq      int64
	state    GroupState
	position time.Duration
	at       time.Time
	rate     float64
	fileID   int64
	// itemID is the title fileID plays as, the one the host opened it from (Played); 0 for the one
	// it is filed as first.
	itemID int64
	// named is what fileID is called, for a guest who cannot read its title (D762).
	named    FilmName
	event    EventKind
	byMember int64
	// seekedFrom is where the last event, a seek, jumped from.
	seekedFrom time.Duration
	lastSeek   int64 // the seq of the last seek, for a stale one's conflict
	// putOnSeq is the seq of the change that put the film on: a play, pause, seek or rate made
	// against an earlier seq was made about the film before it, and is stale.
	putOnSeq int64
	// changedAt is when the change numbered seq was announced: a player's note that it followed that
	// change says how long after it the player moved (NoteGroupFollowed).
	changedAt time.Time
	// isHeldPlaying is whether a Watch Together group held for want of a player, Paused where its
	// last contender went, was playing then, and so plays on as one comes back (D375 §1, §2): the
	// hold is no person's pause. Only a Paused group has it; a person's pause, play, film put on or
	// stop ends it.
	isHeldPlaying bool
	// stoppedFileID and stoppedPosition are the film the last stop took off and where it stood then,
	// for a cast ended after it to hand its sender the film back there, not at 0 (D752 §13); 0 for no
	// stop with a film on.
	stoppedFileID   int64
	stoppedPosition time.Duration
}

// member is a person in the session, with their devices (D120).
type member struct {
	id   int64
	name string
	// joinOrder is their place in the order the session's people joined it, from 0 for the host,
	// given once by admit, the one their link took as it was made (D742 §2), and kept while they are
	// in, whoever leaves (D740 §2).
	joinOrder int
	isHost    bool
	// hostNote is the host's note of who the member is, from their link; only the host sees it.
	hostNote string
	// placeID is the place their link gave, which a new link for them gives again.
	placeID int64
	// rights are what a guest may do to playback: none as they join, whatever the host gave before,
	// and what the host gives them since (GiveRights; R24, D752 §7). The host may do anything.
	rights Rights
	person *Person
	// fromDevices are the person's devices that take part here other than the session's own: the one a
	// signed-in guest joined from, or took the part to, and each the host admitted by Host here into
	// their own session opened (D842 §1). Each one's own session is suspended while it is here
	// (own_suspended.go, D842 §2).
	fromDevices []int64
	// deviceName is the name of the device they joined on, as its hello said it, one line of at most
	// deviceNameMost characters; empty until a device that names itself attaches. Every device tells
	// two people of one name apart by it (D742 §3).
	deviceName string
	// credentials are the credentials its devices say hello with, the newest last: one per
	// device that had the membership, so having it back on one cuts off no other (D267 §3).
	credentials []credential
	// takenFrom are the credentials of devices the place moved away from, the newest last, each of
	// which may take it back, by that same credential (TakeBack, D870, D871 §3).
	takenFrom []credential
	devices   map[int64]*device
	// lostAt is when the last device of their own went without their leaving, zero while one is
	// attached or none ever was (notePresence, D867 §1).
	lostAt time.Time
}

// device is one connected client of a member.
type device struct {
	id int64
	// credentialHash is the hash of the membership credential it said hello with, by which a guest's
	// sending device's next cast replaced cuts its receiver off (D520 §1).
	credentialHash [sha256.Size]byte
	// signedInDevice is the person's device it said hello signed in as (SignedIn.DeviceID), or 0
	// for a device that said hello signed in to nothing, as a guest's by link alone.
	signedInDevice int64
	role           DeviceRole
	canSetRate     bool
	buffering      bool
	suspended      SuspendReason
	rttMs          int64
	lastPing       pingHeard // notePing
	// leavesDriftUpTo is how far off its group its page last said it leaves its player uncorrected
	// (Inbound.LeavesDriftUpToMs, D911 §1); 0 where its last state said none.
	leavesDriftUpTo time.Duration
	// hasBeenReady is whether it has once said it is ready to play: until then the roster shows it
	// loading.
	hasBeenReady bool
	// cannotKeepUp is what the device last said of a link too slow for its lowest quality (D247 §8).
	cannotKeepUp *CannotKeepUp
	// playing is whether its player last said it plays, and playerChangedAt when it last said it
	// began or stopped playing or buffering; zero until its first state.
	playing         bool
	playerChangedAt time.Time
	// standing is what its page last said it waits on.
	standing Standing
	// isLinkPoor is its own last word that its link is poor (takeLink); false until it says.
	isLinkPoor bool
	// isSendingVoice is its own last word that its voice sends (takeVoiceSending); false until it says.
	isSendingVoice bool
	// casting is the cast its browser last said it makes (takeCasting); nil for none, and until it says.
	casting *Casting
	// cast is the cast whose credential it said hello with, its castee's or its remote's, found as it
	// says anything (heardFrom); nil for any other device. saysCastState is whether it has said what
	// state that cast is in, as only its castee does, which its roster entry then shows (D555 §4).
	cast          *casting
	saysCastState bool
	// playback is how its player last said it plays the film, in a playback message: delivered as it
	// is or converted, at which quality, on what link (D371 §4); nil until it says. It is kept, since
	// a device says it only as it changes (D905 §4).
	playback *Playback
	// listed is the tracks of the playback its playback names, as the playbacks keep them (findTracks):
	// sent its session once the session's film is theirs (takeTracks); nil for none.
	listed *FoundTracks
	// tracks are the tracks of the playback it, a castee, last named, as its session was sent them
	// (takeTracks, D905 §1); nil until then, and for any other device.
	tracks *PlaybackTracks
	// runSince is the start of its current run, its place in line for the lead: when the core first
	// heard it playing or ready with the session's film since its last run ended, by the core's clock
	// at microsecond resolution; zero while it has none (D377 §2; takeRun).
	runSince time.Time
	// isPageHidden is its page's word that its browser hid it, its film paused (a locked phone): it
	// cannot lead while it is (D372 §5).
	isPageHidden bool
	// stalledSince is when its state first said it buffers while its Watch Together group played,
	// which the group does not wait for (D373 §1); zero while it plays on, and once the group stops
	// playing, its loading then the start's (takeStall).
	stalledSince time.Time
	// isSwitchingSound is whether its stall began, and has stayed, its player's refill after a seek
	// it made to switch its sound (Inbound.IsSwitchingSound), which is given soundSwitchGrace (D906).
	isSwitchingSound bool
	// playerFileID is the film its player has loaded, as its latest state said, or as it put it on
	// itself; 0 while it has none: not yet loaded, its player gone, or its film handed to a cast's
	// receiver. Only a device whose player has the session's film contends for the lead (D374 §1).
	playerFileID int64
	// hasContended is whether it has contended for the lead since it attached: its first time is its
	// arriving as a player, when the newest of the host's takes the lead (arrived, D371 §3).
	hasContended bool
	// catchingUpSince is when it, the leader, played again after a stall its group played on through
	// within the grace: until its state is in step with the group it catches up as a follower would,
	// and its states do not place the group, so no one sees a stretch twice (D374); zero otherwise.
	catchingUpSince time.Time
	// place is where its latest state put its player, and whether that is a position of its own, to
	// present should it be chosen to lead a group no one leads (D377 §4; placeByNewLeader).
	place devicePlace
	send  Sender
}

// takeState keeps what a device says of itself: a state report's buffering and round trip, the first
// that is not buffering making it one that has been ready; a suspension, or its end; its playback,
// said in a playback message alone (D905 §4), with the tracks the playbacks list for it.
func (each *device) takeState(message Inbound) {
	switch message.Type {
	case MessageState:
		each.buffering = message.IsBuffering
		each.playerFileID = message.FileID
		if !message.IsBuffering && message.FileID != 0 {
			each.hasBeenReady = true
		}
		if message.RTTMs > 0 {
			each.rttMs = message.RTTMs
		}
		each.cannotKeepUp = message.CannotKeepUp
		each.leavesDriftUpTo = time.Duration(message.LeavesDriftUpToMs) * time.Millisecond
	case MessageSuspend:
		each.suspended = message.Reason
	case MessageResume:
		each.suspended = ""
	case MessagePlayback:
		if message.Playback != nil && message.Playback.isKnown() {
			each.playback, each.listed = message.Playback, message.listed
		}
	case MessageHello, MessagePing, MessageCommand, MessageRTC, MessageNote, MessageStanding, MessageSound,
		MessagePicture, MessageCastState, MessageLink, MessageVoiceSending, MessageCasting, MessageRole, MessageWelcome,
		MessagePong, MessageGroup, MessageRoster, MessageError, MessageEnded, MessageHostMoved,
		MessageFilmTaken, MessageTracks:
	}
}

// Opened is the host's session: its id, and a membership credential the host's devices say hello
// with.
type Opened struct {
	SessionID            int64
	MembershipCredential string
}

// Open starts a session hosted by host from their device deviceID: that device's own session opened
// to others, what it plays playing on (own_open.go, D841 §1); for a page with no registered device,
// 0, a session of its own, nothing playing. A person is in one session at most (D372 §8, D842 §1):
// starting one closes their own session open on another device, which plays on alone, ends a session
// they host, its devices told the host ended it, and takes them out of one they joined, its devices
// told they left (the owner: starting a new session "signals an intent to end the old one"). A page
// reloaded has its session back by Mine. A signed-in guest whose part is on another of their devices
// is refused with ErrSeatElsewhere (seat.go, D867 §14).
func (hub *Hub) Open(ctx context.Context, host Person, deviceID int64) (Opened, error) {
	credential, err := randbytes.Base64URLSecret(hub.random, secretBytes)
	if err != nil {
		return Opened{}, fmt.Errorf("make a membership credential: %w", err)
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	if hub.isSeatedElsewhere(&host, deviceID) {
		return Opened{}, ErrSeatElsewhere
	}
	for _, held := range hub.placesOf(&host, "", 0) {
		hub.leavePlace(ctx, held)
	}
	if deviceID != 0 {
		return hub.openOwn(ctx, host, deviceID, credential), nil
	}
	hub.lastID++
	opened := &session{
		id: hub.lastID, hostUserID: host.UserID, links: map[int64]*link{}, members: map[int64]*member{},
		group: group{state: GroupIdle, rate: 1, at: hub.clock.Now()}, logger: hub.logger,
		snapSeeksBeyond: StartingSnapSeeksBeyond, lastActiveAt: hub.clock.Now(),
	}
	hub.lastID++
	hostPerson := host
	opened.admit(&member{
		id: hub.lastID, name: host.Name, isHost: true, person: &hostPerson, devices: map[int64]*device{},
	}, opened.nextJoinOrder()).addCredential(madeCredential{credential: credential})
	hub.sessions[opened.id] = opened
	return Opened{SessionID: opened.id, MembershipCredential: credential}, nil
}

// LinkMade is a new link: its id, its secret, which goes after # in the address (D243 §3), the link
// itself (`<origin>/t#<secret>`, D776 §1).
type LinkMade struct {
	LinkID int64
	Secret string
	Link   string
	// JoinOrder is the place in the session's join order whoever joins by it takes (D742 §2).
	JoinOrder int
}

// LinkView is a link as its host sees it.
type LinkView struct {
	ID       int64
	HostNote string
	// Secret is the link's secret, and Link the link itself, for the host to pass on again (D267 §5;
	// D776 §1).
	Secret string
	Link   string
	// UsedBy is the member whose place it is, once someone joined by it, or 0 while it waits.
	UsedBy int64
	// JoinOrder is the place in the session's join order whoever joins by it takes, kept for them from
	// the link's making, so their invited chip has their colour (D742 §2).
	JoinOrder int
	// MadeAt is when it was made (D740).
	MadeAt time.Time
}

// Joined is a membership: its session, and the credential its devices say hello with, which is
// also what its player plays by (D246 §3).
type Joined struct {
	SessionID            int64
	MemberID             int64
	MembershipCredential string
	// Locator is what the membership's device finds the core by through a discovery (OfferKey).
	Locator string
	// CastsMoved are the casts alone of the person who joined, signed in, that the join took into
	// their part (D555 §7), each castee to be handed it again; none for any other.
	CastsMoved []int64
	// CastsEnded are the casts of a place moved here by its link, ended as it moved (moveHere).
	CastsEnded []EndedCast
	// CastsFollowed are the casts of a part moved here that followed it, each to an Orpheum receiver
	// of the account it moved to (D867 §7), sent from the asking device now.
	CastsFollowed []int64
	// CastAgain is the cast a device a move of the place here cut off said its browser made, which
	// this device is offered to make again (D871 §8); nil for none, and for a place not moved.
	CastAgain *Casting
}

// Eject removes a member: each of their devices is told the session ended for them, and their
// credential admits nothing more (D119). Only the host ejects, and never themselves.
func (hub *Hub) Eject(ctx context.Context, sessionID, hostUserID, memberID int64) error {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hosted, err := hub.hostedSession(sessionID, hostUserID)
	if err != nil {
		return err
	}
	ejected, found := hosted.members[memberID]
	if !found || ejected.isHost {
		return ErrNoMember
	}
	hub.castsLeave(hosted, ejected, "ejected")
	hosted.remove(hub.clock.Now(), ejected, "ejected")
	return nil
}

// GiveRights sets what a guest may do to playback, at the host's asking: the Can control switch
// gives or takes every right at once, and the rights stay separate here (R24, D752 §7). Every device
// is told by the roster, which carries each guest's rights, so the guest's controls show or go at
// once; the hub refuses their commands from then on by them (may).
func (hub *Hub) GiveRights(ctx context.Context, sessionID, hostUserID, memberID int64, rights Rights) error {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hosted, err := hub.hostedSession(sessionID, hostUserID)
	if err != nil {
		return err
	}
	given, found := hosted.members[memberID]
	if !found || given.isHost {
		return ErrNoMember
	}
	given.rights = rights
	hosted.touch(hub.clock.Now())
	hosted.sendRosterIfChanged()
	return nil
}

// Leave takes a member out of the session at their own asking (D246 §5); the host ends it instead.
func (hub *Hub) Leave(ctx context.Context, credential string) error {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	left, leaving := hub.memberByCredential(credential)
	if leaving == nil {
		return ErrNoSession
	}
	if leaving.isHost {
		return ErrNotHost
	}
	hub.castsLeave(left, leaving, "left")
	left.remove(hub.clock.Now(), leaving, "left")
	return nil
}

// End ends the session: every device is told, and every credential and link admits nothing more.
func (hub *Hub) End(ctx context.Context, sessionID, hostUserID int64) error {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hosted, err := hub.hostedSession(sessionID, hostUserID)
	if err != nil {
		return err
	}
	hub.hostEnds(ctx, hosted)
	return nil
}

// hostEnds is the host's end of the session: an own session opened to others closes (own_close.go),
// any other ends. The caller holds the mutex.
func (hub *Hub) hostEnds(ctx context.Context, hosted *session) {
	if hosted.ownDevice != 0 {
		hub.closeOwn(ctx, hosted)
		return
	}
	hub.endSession(hosted, "hostEnded")
}

// OnCastMoved has moved called with each cast that moved home, to its sender device's own session, as its caster's part
// in a Watch Together session ended, the session ended or the caster gone from it (D555 §7): its
// castee is to be handed its new part, or the cast ended where its caster has no right to the film
// without the session. Called before the hub is used; moved is called once the hub's lock is let go,
// before any session's end is told, so it may call the hub, by the context it is given, that of the
// call that moved it.
func (hub *Hub) OnCastMoved(moved func(context.Context, EndedCast)) {
	hub.onCastMoved = moved
}

// TellsCastsEndedTo has castEnded told each cast that ends, however it ends (D621 step 2, D555 §2):
// its remote's Stop, its castee silent or never answering, its caster's seat moved, the session it
// was a part in ending, and every other route, each by the one end a cast has (endCast). Called
// before the hub is used. It is published once the hub's lock is let go, by the context of the call
// that ended the cast: a listener may call the hub with the context it is given, and a cast that call
// ends is told after the one under way, not within it (D621 §6).
func (hub *Hub) TellsCastsEndedTo(castEnded *events.Topic[events.CastEnded]) {
	hub.castEnded = castEnded
}

// OnCastMovedAlong has moved called with each cast in a Watch Together session that moved along
// with the film it put on: a guest's cast at any film put on, its host's playing device at another
// member's next or previous, which is for everyone (D471 §2): the cast hands its castee that film
// now, named by its ids alone, from where the session put it on (castsMoveAlong). Its castee is to
// be handed it again and its remote told, as for the cast's own next, the film named by its caster's
// rights. Called before the hub is used; moved is called once the hub's lock is let go, so it may
// call the hub.
func (hub *Hub) OnCastMovedAlong(moved func(EndedCast)) {
	hub.onCastMovedAlong = moved
}

// endSession ends the Watch Together session ended: each of its devices is told why, every
// credential and link admits nothing more, and the parts that ended with it are told as the lock is
// let go (unlockTelling). The one way a Watch Together session ends; the caller holds the mutex.
func (hub *Hub) endSession(ended *session, reason string) {
	hub.castsLeave(ended, nil, CastSessionEnded)
	ended.broadcast(Outbound{Type: MessageEnded, Reason: reason})
	delete(hub.sessions, ended.id)
	hub.forgetOwn(ended)
	hub.partsEnded = append(hub.partsEnded, ended.partsGone()...)
}

// Attachment is a device attached to its member: what it is, and how it leaves.
type Attachment struct {
	SessionID int64
	MemberID  int64
	DeviceID  int64
	// Person is the member's person, when any of their devices said hello signed in (D243 §2).
	Person *Person
}

// Attach attaches the device that said hello to the member its credential names, with its role, its
// messages going to send, and welcomes it: the session, its member, the group, the roster and how to follow the group,
// tuning. A device of a person signed in makes the membership theirs (D243 §2), and is known as
// that person's device (SignedInDevicesWith). A credential that names no member is ErrNoSession, a
// *CastEndedError saying why where a cast's just ended.
func (hub *Hub) Attach(
	ctx context.Context, hello Inbound, signedIn *SignedIn, tuning Tuning, send Sender,
) (Attachment, error) {
	credential, role, canSetRate := hello.Credential, hello.Role, hello.CanSetRate
	if !role.isKnown() {
		return Attachment{}, fmt.Errorf("role %q: want video, panel or both", role)
	}
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	attached, attachedMember := hub.memberByCredential(credential)
	if attachedMember == nil {
		return Attachment{}, hub.noSessionFor(credential)
	}
	signedInDevice := attachedMember.takeSignedIn(signedIn)
	if tuning.SnapSeeksBeyondMs > 0 {
		attached.snapSeeksBeyond = time.Duration(tuning.SnapSeeksBeyondMs) * time.Millisecond
	}
	if tuning.LeaveDriftUpToMs > 0 {
		attached.driftLeftAlone = time.Duration(tuning.LeaveDriftUpToMs) * time.Millisecond
	}
	if tuning.ReceiverLeaveDriftUpToMs > 0 {
		attached.receiverDriftLeftAlone = time.Duration(tuning.ReceiverLeaveDriftUpToMs) * time.Millisecond
	}
	hub.lastID++
	now := hub.clock.Now()
	attachedDevice := &device{
		id: hub.lastID, credentialHash: sha256.Sum256([]byte(credential)), signedInDevice: signedInDevice,
		role: role, canSetRate: canSetRate, send: send,
	}
	attachedMember.devices[hub.lastID] = attachedDevice
	attachedMember.nameDevice(hello.DeviceName)
	hub.heardFrom(attachedMember, attachedDevice, now)
	attachedMember.notePresence(attachedDevice, now)
	send(Outbound{
		Type: MessageWelcome, Seq: attached.group.seq, SessionID: attached.id,
		MemberID: attachedMember.id, DeviceID: hub.lastID, IsHost: attachedMember.isHost,
		Rights: new(attachedMember.rightsHeld()), Group: attached.groupView(now), Roster: attached.roster(),
		IsOpen: attached.isParty(), Tuning: &tuning,
	})
	attached.sendRoster()
	attached.sendTracksTo(attachedDevice)
	return Attachment{
		SessionID: attached.id, MemberID: attachedMember.id, DeviceID: hub.lastID, Person: attachedMember.person,
	}, nil
}

// Detach removes a device whose connection ended, because it closed or went silent. The group never
// stops for it (D371 §2): its member stays, and it catches up once it is back, its run ended (D377 §2).
// The leader leaving hands the lead on at once (leaderGone, D372 §5). A guest receiver's connection
// shut cleanly ends the cast it played at once (GoneShut, endShutCast, D826 §1).
func (hub *Hub) Detach(ctx context.Context, attachment Attachment, because GoneBecause) {
	hub.mutex.Lock()
	defer hub.unlockTelling(ctx)
	hub.forgetMoved(attachment)
	detached, found := hub.sessions[attachment.SessionID]
	if !found {
		return
	}
	left, found := detached.members[attachment.MemberID]
	if !found {
		return
	}
	gone, found := left.devices[attachment.DeviceID]
	if !found {
		return
	}
	delete(left.devices, attachment.DeviceID)
	left.notePresence(gone, hub.clock.Now())
	detached.endRun(left, gone, string(because))
	if gone.id == detached.leaderID {
		detached.leaderGone(hub.clock.Now(), left.isHost, because)
	}
	detached.sendRoster()
	if because == GoneShut {
		hub.endShutCast(detached, left, gone)
	}
}

// memberByCredential is the session and member a membership credential names, or nils.
func (hub *Hub) memberByCredential(credential string) (*session, *member) {
	hash := sha256.Sum256([]byte(credential))
	for _, each := range hub.sessions {
		for _, candidate := range each.members {
			if candidate.admits(hash) {
				return each, candidate
			}
		}
	}
	return nil, nil
}

// MemberOf is the session and member a membership credential names, host or viewer, while the
// membership lasts: whose relay credentials a device asks for (D243 §8).
func (hub *Hub) MemberOf(credential string) (sessionID, memberID int64, isMember bool) {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	held, holder := hub.memberByCredential(credential)
	if holder == nil {
		return 0, 0, false
	}
	return held.id, holder.id, true
}

// IsMember is whether memberID is a member of the live session sessionID: what a voice relay's
// credentials are good for, which end with the membership (D243 §8).
func (hub *Hub) IsMember(sessionID, memberID int64) bool {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	if live, found := hub.sessions[sessionID]; found {
		_, isMember := live.members[memberID]
		return isMember
	}
	return false
}

// playedOf is the file a session plays, as the title it plays as; FileID 0 for none.
func (hub *Hub) playedOf(sessionID int64) Played {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	if playing, found := hub.sessions[sessionID]; found {
		return Played{FileID: playing.group.fileID, ItemID: playing.group.itemID}
	}
	return Played{}
}

// hostOf is the user who hosts a session, or 0.
func (hub *Hub) hostOf(sessionID int64) int64 {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	if hosted, found := hub.sessions[sessionID]; found {
		return hosted.hostUserID
	}
	return 0
}

// hostedSession is the session hostUserID hosts by sessionID.
func (hub *Hub) hostedSession(sessionID, hostUserID int64) (*session, error) {
	hosted, found := hub.sessions[sessionID]
	if !found || !hosted.isParty() {
		return nil, ErrNoSession
	}
	if hosted.hostUserID != hostUserID {
		return nil, ErrNotHost
	}
	return hosted, nil
}
