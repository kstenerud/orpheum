// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"cmp"
	"fmt"
	"io"
	"slices"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
)

// tokenBytes is a media token's length before encoding: long enough that one cannot be guessed,
// though a token grants nothing on its own (D217 §2).
const tokenBytes = 24

// Holder is who holds a media token: the person, the session the playback was started under, and
// the libraries the person reaches now (D217 §2, D243 §4). A Watch Together viewer holds one too:
// no person, their membership as the session, the host's libraries, and only the film the session
// plays now (D246 §3).
type Holder struct {
	UserID     int64
	SessionKey string
	Reach      auth.Reach
	// OnlyFileID, when not 0, is the one file the holder may play: a viewer's, the session's film.
	OnlyFileID int64
	// Viewer is a second holder the same request also is: a browser signed in as its person that
	// also views a Watch Together session, its two cookies side by side.
	Viewer *Holder
	// HostUserID, for a Watch Together viewer, is the session's host: whose group its player plays
	// in, which shares the server's upload evenly at its start (D286 §5).
	HostUserID int64
	// RecordsForUserID, for a Watch Together viewer whose membership is a person's, is that person:
	// their reports keep the watching as that person's, as the person's own playback would (D191,
	// D243 §2). 0 for a guest by link alone, whose watching nothing keeps.
	RecordsForUserID int64
}

// recordedUserID is whose watching the holder's reports keep: its person, or the person a viewer's
// membership is; 0 for nobody's.
func (holder Holder) recordedUserID() int64 {
	return cmp.Or(holder.UserID, holder.RecordsForUserID)
}

// HolderOf is the holder a signed-in principal is.
func HolderOf(principal auth.Principal) Holder {
	return Holder{UserID: principal.UserID, SessionKey: principal.SessionKey, Reach: principal.Reach}
}

// tokenPlayback is what a media token refers to: whose playback of which file, in which library,
// under which session.
type tokenPlayback struct {
	userID     int64
	sessionKey string
	fileID     int64
	// libraryIDs are the libraries that cover the place it plays from, of those its person reached
	// (D363 §8): a holder who reaches none of them any more no longer holds the token, so a library
	// taken back stops its playbacks at their next request (D243 §4). Empty for a place no library
	// covers, which only a holder of every library plays.
	libraryIDs []int64
	// playbackID names the playback to the admin's now playing, which never sees the token; deviceID
	// is the device it plays on, startedAt when it started, decision how it plays, and positionMs
	// where its last report said it was.
	playbackID int64
	deviceID   int64
	startedAt  time.Time
	decision   decide.Decision
	positionMs int64
	// hasPlayed is whether a report has said it played: started, or watched a span. Until then its
	// position is where a player not yet loaded reads 0, never where the person is (hasPlayedBy).
	hasPlayed bool
	// stopMessage, once the admin stopped the playback, is what its player is told in the answer to
	// its next report, which ends it (D243 §9).
	stopMessage *string
	lastUsedAt  time.Time
	// lastReportAt is when its player's last report arrived, zero before one did: an idle playback
	// ends saying how long before it idled out, so a player frozen reads apart from one walked away.
	lastReportAt time.Time
	// lastReportSeq is the number of the last play report taken for this playback: the player
	// numbers its reports from 1, and one sent again is taken once.
	lastReportSeq int64
	// used is what the playback started with, which its file keeps once a report says it is started.
	used usedTracks
	// startingAudio is the audio track the playback started with, nil for a file with no sound: its
	// chunks' master playlist starts with that track's standard mix (D247 §10).
	startingAudio *AudioTrack
	// isDialogueBoostOn is whether its person played with the dialogue boost as it started: its player
	// starts on its starting track's boosted mix where its ladder has one, which its start makes
	// beside its picture (chunks.Playback.IsDialogueBoostOn; D624 §1).
	isDialogueBoostOn bool
	// isOnLadder is whether it started on its film's ladder, along which its player moves by itself
	// (D260): its stalls start nothing.
	isOnLadder bool
	// offer is the lower quality its first stall started, offered in every report's answer from then
	// on (D253 §1); nil before it stalled.
	offer *chunks.Offer
	// isOnTime is whether its film's chunks were first offered to it cut on time, its file having no
	// index of its keyframes: it keeps that grid to its end (D269 §3).
	isOnTime bool
	// isOnKeyframesAlone is whether its film's chunks were first offered to it cut on its keyframes
	// alone, its picture's bytes in each second not read yet: it keeps that grid to its end.
	isOnKeyframesAlone bool
	// isSoundUnlevelled is whether its film's sounds are offered to it unlevelled: its person plays
	// without levelling, or its film's loudness was not measured when they were first offered. It
	// keeps them so to its end.
	isSoundUnlevelled bool
	// isSoundUnmeasured is whether its film's sounds were first offered to it before its loudness was
	// measured: none is made as loud as its track's own sound, to its end (chunks.Playback).
	isSoundUnmeasured bool
	// isOwnPictureUnplayable is whether its player, on an earlier playback of the film, gave up the
	// film's own picture as one its device cannot play (D266): it is not offered
	// (own_picture_given_up).
	isOwnPictureUnplayable bool
	// dataCapKbps is its device's data cap on the network its start said, which its start on the
	// ladder keeps under (D493); 0 for none.
	dataCapKbps int64
	// ownSoundTracks are its film's audio tracks, by place, its device plays as they are: the top of
	// its ladder, the film's own picture, plays them copied (D368 §1).
	ownSoundTracks []int
	// soundRange is the range its device plays sound at, every sound it is offered made at it, to its
	// end (D336 §2, §5).
	soundRange nodeproto.SoundRange
	// sound is the last file of a sound its player asked for, and hasSound whether it asked for one:
	// the sound a jump's picture is made alongside (SoundOf).
	sound    chunks.StoreFile
	hasSound bool
	// picturesNeed and soundsNeed are the average rates of the picture and the sound its player last
	// asked for, and when; sentBytes, what the server sent it since the upload was last looked at
	// (D286 §5).
	picturesNeed, soundsNeed streamNeed
	sentBytes                int64
	// firstsFetched are the kinds of file its player has asked for at least once (fetchedKind): its
	// picture's and its sound's init and first chunk, which its start waits for (Fetched).
	firstsFetched fetchedKinds
	// hasDirectAnswered is a direct playback whose node has answered a read of its bytes with them
	// (FirstDirectAnswer).
	hasDirectAnswered bool
	// ladder is every picture it is offered, lowest first, pictureStream the one its player last
	// asked for, and ceilingKbps the highest rate the server lets it load, zero for none, since
	// loweredAt (D286 §5).
	ladder        []chunks.Rung
	pictureStream string
	ceilingKbps   int64
	loweredAt     time.Time
	// cpuCeilingKbps is the highest rate it may load while its node cannot make its quality as fast
	// as it plays, until cpuCeilingUntil (MoveOffStream, D286 §4); zero for none.
	cpuCeilingKbps  int64
	cpuCeilingUntil time.Time
	// measuredKbps is what it was sent over the last look at the upload: the need of a playback that
	// asks for no chunks, which the server cannot lower.
	measuredKbps int64
	// link is the link speed its player last reported: slow, with others, a sign the house's upload
	// is crowded (crowding).
	link linkReport
	// interest is what its player wants of its film's chunks now, which decides the runs that go on
	// (D309): said by its player, read off its requests, renewed by its reports.
	interest playerInterest
	// longTasks is what its player's notes on its link said of the chunks its page's long tasks
	// excused, which its ended line counts (sortLinkNotes).
	longTasks longTaskTally
	// frames is what its reports said of the frames it showed and dropped, which its ended line
	// counts (countFrames).
	frames frameTally
	// isFramesNotCountedSaid is whether a report of it that counted no frames was said
	// (framesNotCounted): once a playback, so its ended line's frameReports=0 is explained.
	isFramesNotCountedSaid bool
}

// usedTracks are the subtitle and audio tracks a playback started with; audio is nil for a file
// with no sound.
type usedTracks struct {
	subtitle preferences.Used
	audio    *preferences.Used
}

// tokens are the playbacks in progress, in memory: a restart ends them, and the client asks for
// a new one with POST /playback, as it would after the idle period.
type tokens struct {
	mutex           sync.Mutex
	playbackByToken map[string]*tokenPlayback // guarded by mutex
	// lastPlaybackID numbers the playbacks issued since the start; guarded by mutex.
	lastPlaybackID int64
	// onEnded is told of each playback forgotten, once the mutex is let go (unlock); nil tells no
	// one. forgotten are those forgotten under the mutex now; guarded by mutex.
	onEnded   func(ended)
	forgotten []ended
}

// forget forgets a token's playback, known, and keeps it to be told of as it ends (unlock): every
// path that forgets a token does so here, so each playback ends once. It is told when the playback
// idled out, idledOutAt, zero for one that did not. The mutex is held.
func (all *tokens) forget(token string, known *tokenPlayback, idledOutAt time.Time) {
	delete(all.playbackByToken, token)
	all.forgotten = append(all.forgotten, endedOf(known, idledOutAt))
}

// unlock lets the mutex go, and then tells onEnded of the playbacks forgotten under it.
func (all *tokens) unlock() {
	forgotten := all.forgotten
	all.forgotten = nil
	all.mutex.Unlock()
	if all.onEnded == nil {
		return
	}
	for _, playback := range forgotten {
		all.onEnded(playback)
	}
}

func newTokens() *tokens {
	return &tokens{playbackByToken: map[string]*tokenPlayback{}}
}

// nextPlaybackID takes the number of a playback about to start, so the chunks queued for it before
// its token is issued are logged by the number its other lines carry (the Pixel walk of
// 2026-12-01: its first runs said playbackId=0). A start that then fails leaves its number unused.
func (all *tokens) nextPlaybackID() int64 {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	all.lastPlaybackID++
	return all.lastPlaybackID
}

// issue makes a token for one playback, under the number it was given or else the next,
// forgetting those idle for longer than idle first, and returns the files that then have no
// playback left: what is kept in memory of their chunks can go.
func (all *tokens) issue(
	random io.Reader, playback tokenPlayback, now time.Time, idle time.Duration,
) (token string, unplayed []int64, err error) {
	token, err = randbytes.Base64URLSecret(random, tokenBytes)
	if err != nil {
		return "", nil, fmt.Errorf("make a media token: %w", err)
	}
	all.mutex.Lock()
	defer all.unlock()
	for key, known := range all.playbackByToken {
		if now.Sub(known.lastUsedAt) > idle {
			all.forget(key, known, known.lastUsedAt.Add(idle))
			unplayed = append(unplayed, known.fileID)
		}
	}
	playback.lastUsedAt, playback.startedAt = now, now
	if playback.playbackID == 0 {
		all.lastPlaybackID++
		playback.playbackID = all.lastPlaybackID
	}
	all.playbackByToken[token] = &playback
	for _, known := range all.playbackByToken {
		unplayed = slices.DeleteFunc(unplayed, func(fileID int64) bool { return fileID == known.fileID })
	}
	return token, slices.Compact(slices.Sorted(slices.Values(unplayed))), nil
}

// use is the playback a token refers to, when holder holds it and it has not been idle for longer
// than idle; using it keeps it alive.
func (all *tokens) use(token string, holder Holder, now time.Time, idle time.Duration) (tokenPlayback, bool) {
	all.mutex.Lock()
	defer all.unlock()
	known, found := all.playbackByToken[token]
	if !found {
		return tokenPlayback{}, false
	}
	if now.Sub(known.lastUsedAt) > idle {
		all.forget(token, known, known.lastUsedAt.Add(idle))
		return tokenPlayback{}, false
	}
	// A playback the admin stopped serves nothing more; its next report is told why.
	if !known.isHeldBy(holder) || known.stopMessage != nil {
		return tokenPlayback{}, false
	}
	known.lastUsedAt = now
	return *known, true
}

// keep marks a token's playback, when holder holds it, with what it keeps to its end of the master
// playlist it was offered; what it kept already it keeps.
func (all *tokens) keep(token string, holder Holder, kept chunks.Kept) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found && known.isHeldBy(holder) {
		known.isOnTime = known.isOnTime || kept.IsOnTime
		known.isOnKeyframesAlone = known.isOnKeyframesAlone || kept.IsOnKeyframesAlone
		known.isSoundUnlevelled = known.isSoundUnlevelled || kept.IsSoundUnlevelled
		known.isSoundUnmeasured = known.isSoundUnmeasured || kept.IsSoundUnmeasured
	}
}

// isHeldBy is whether holder, or the viewer it also is, holds the playback.
func (playback *tokenPlayback) isHeldBy(holder Holder) bool {
	return playback.isHeldByOne(holder) || (holder.Viewer != nil && playback.isHeldByOne(*holder.Viewer))
}

// isHeldByOne is whether one holder holds the playback: its person, under its session, reaching a
// library of its place now, and for a viewer, the film the session plays now.
func (playback *tokenPlayback) isHeldByOne(holder Holder) bool {
	return holder.SessionKey != "" && playback.userID == holder.UserID &&
		playback.sessionKey == holder.SessionKey && playback.isReachedBy(holder.Reach) &&
		(holder.OnlyFileID == 0 || holder.OnlyFileID == playback.fileID)
}

// isReachedBy is whether reach reaches a library that covers the place the playback plays from.
func (playback *tokenPlayback) isReachedBy(reach auth.Reach) bool {
	if reach.IsEveryLibrary() {
		return true
	}
	return slices.ContainsFunc(playback.libraryIDs, func(libraryID int64) bool { return reach.Reaches(&libraryID) })
}

// takeReport marks report seq of a token's playback taken, when holder holds it, and says whether
// it is new: a report numbered no higher than the last is a repeat. A
// report that could not be kept is given back with returnReport, so the player's retry is taken.
func (all *tokens) takeReport(
	token string, holder Holder, seq int64, now time.Time, idle time.Duration,
) (playback tokenPlayback, isNew, isFound bool) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	known, isFound := all.playbackByToken[token]
	if !isFound || now.Sub(known.lastUsedAt) > idle || !known.isHeldBy(holder) {
		return tokenPlayback{}, false, false
	}
	known.lastUsedAt, known.lastReportAt = now, now
	if seq <= known.lastReportSeq {
		return *known, false, true
	}
	before := *known // with the last report's number, for returnReport
	known.lastReportSeq = seq
	return before, true, true
}

// returnReport undoes takeReport for a report that could not be kept, unless a later one was
// taken since.
func (all *tokens) returnReport(token string, seq, previousSeq int64) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found && known.lastReportSeq == seq {
		known.lastReportSeq = previousSeq
	}
}

// NowPlaying is one playback heard from lately, as the admin's now playing shows it (cut-a §5).
type NowPlaying struct {
	PlaybackID int64
	UserID     int64
	DeviceID   int64
	FileID     int64
	StartedAt  time.Time
	LastHeard  time.Time
	PositionMs int64
	Decision   decide.Decision
	// HasPlayed is whether a report said it played: a film page's warm-up never has (D258 §1),
	// and is no one watching (D324 §2).
	HasPlayed bool
}

// nowPlaying are the playbacks used since heardSince, oldest first.
func (all *tokens) nowPlaying(heardSince time.Time) []NowPlaying {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	var playing []NowPlaying
	for _, known := range all.playbackByToken {
		if known.lastUsedAt.Before(heardSince) || known.stopMessage != nil {
			continue
		}
		playing = append(playing, NowPlaying{
			PlaybackID: known.playbackID, UserID: known.userID, DeviceID: known.deviceID, FileID: known.fileID,
			StartedAt: known.startedAt, LastHeard: known.lastUsedAt, PositionMs: known.positionMs,
			Decision: known.decision, HasPlayed: known.hasPlayed,
		})
	}
	slices.SortFunc(playing, func(first, second NowPlaying) int {
		return cmp.Compare(first.PlaybackID, second.PlaybackID)
	})
	return playing
}

// stop marks the playback named playbackID stopped, with message for its player; false when there
// is none.
func (all *tokens) stop(playbackID int64, message string) bool {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	for _, known := range all.playbackByToken {
		if known.playbackID == playbackID && known.stopMessage == nil {
			known.stopMessage = &message
			return true
		}
	}
	return false
}

// end forgets a token, whose playback was stopped and whose player was told.
func (all *tokens) end(token string) {
	all.mutex.Lock()
	defer all.unlock()
	if known, found := all.playbackByToken[token]; found {
		all.forget(token, known, time.Time{})
	}
}

// identityOf is the playback a token refers to, as its log lines name it; zero for none.
func (all *tokens) identityOf(token string) Identity {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found {
		return known.identity()
	}
	return Identity{}
}

// Identity is a playback as its log lines name it: playbackId, the number the admin's now playing
// knows it by and never its token, and the file it plays, fileId.
type Identity struct {
	PlaybackID int64
	FileID     int64
}

// identity is the playback as its log lines name it.
func (playback *tokenPlayback) identity() Identity {
	return Identity{PlaybackID: playback.playbackID, FileID: playback.fileID}
}

// offerOf is the lower quality a token's first stall started, and whether there is one.
func (all *tokens) offerOf(token string) (chunks.Offer, bool) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found && known.offer != nil {
		return *known.offer, true
	}
	return chunks.Offer{}, false
}

// keepOffer keeps the lower quality a token's first stall started.
func (all *tokens) keepOffer(token string, offer chunks.Offer) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found {
		known.offer = &offer
	}
}

// keepPosition keeps where a report said a token's playback is.
func (all *tokens) keepPosition(token string, positionMs int64, hasPlayed bool) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found {
		known.positionMs = positionMs
		known.hasPlayed = known.hasPlayed || hasPlayed
	}
}
