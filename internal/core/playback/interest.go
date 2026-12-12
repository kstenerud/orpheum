// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// Disposition is where a playback's player stands with its film (D309 §7): playing it, paused,
// gone from its page, or gone to another film.
type Disposition string

// The dispositions.
const (
	// Playing is a player playing, or about to: the zero value, as it starts.
	Playing Disposition = ""
	// Paused is a player paused: likely to play again. Its runs finish chunkKeptAheadSeconds ahead.
	Paused Disposition = "paused"
	// Left is a player that left its page, playing nothing else: maybe back. Its runs finish as a
	// paused player's do.
	Left Disposition = "left"
	// Replaced is a player that went on to play another film: not back. Its runs stop at once.
	Replaced Disposition = "replaced"
)

// playerInterest is what a playback's player wants of its film's chunks (D309 §1): one picture and
// its sound, by stream and by store, each from its own position (D355), and where it stands.
type playerInterest struct {
	picture, sound       string
	pictureDir, soundDir string
	// picturePositionMs and soundPositionMs are where the picture and the sound are wanted from: each
	// moved by its own stream's asks, both by the player's word, a seek's picture and the start.
	// hls.js loads the picture up to its buffer ahead of a late sound, and one position, moved by
	// both, jumped back and forth between them.
	picturePositionMs, soundPositionMs int64
	disposition                        Disposition
	// foreseen is the picture its player said it will step down to, and from where (D532 §1).
	foreseen foreseenPicture
	// left is the picture its player last moved off, kept wanted for a while (D532 §2).
	left leftPicture
	// seekFilledTo is the picture's chunk its player last asked for as part of a seek, and whether
	// there is one: the chunk after it, asked for so too, is the same seek's (D665).
	seekFilledTo   int
	isFillingASeek bool
	// awaiting are the chunks its player waits for now, a request for each held (Awaits): one behind
	// where its stream is wanted from is wanted beside it while the wait lasts (awaitedBehind).
	awaiting []awaitedChunk
}

// awaitedChunk is a chunk of a stream its player waits for: where it starts in the film.
type awaitedChunk struct {
	stream  string
	startMs int64
}

// foreseenPicture is a picture a player said it will step down to, from fromMs (D532 §1): wanted as
// its picture is, until it asks for it or says its wants again without it.
type foreseenPicture struct {
	stream string
	fromMs int64
}

// leftPicture is a picture a player moved off, and its store: wanted from where the player's picture
// is until until, while it plays, so a player stepping back to it within leftPictureKeptFor finds its
// chunks made (D532 §2).
type leftPicture struct {
	stream, dir string
	until       time.Time
}

// leftPictureKeptFor is how long a picture a player moved off stays wanted (D532 §2): a film whose
// own picture fits a Fire TV's buffer in some stretches and not in others stepped between it and
// 720p every few minutes, and 720p's run, stopped at each step up, was not made at the next step
// down, so the player stalled (film 200 on staging, 2026-11-21).
const leftPictureKeptFor = 5 * time.Minute

// Interest is what a player says it wants of its film's chunks (SayInterest): a picture's and a
// sound's streams, by the names its master playlist gives them, either empty to keep the one it
// wants; where it plays from; whether it is paused; and the picture it will step down to and from
// where, if it foresees one (D532 §1), empty for none.
type Interest struct {
	PictureStream, SoundStream string
	PositionMs                 int64
	IsPaused                   bool
	StepDownPictureStream      string
	StepDownFromMs             int64
}

// SayInterest takes a player's word on what it wants of its film's chunks, which replaces what it
// wanted (D309 §1): said as it starts, switches quality, seeks, pauses and plays again, and as it
// foresees a step down (D532 §1). The film's runs no player wants then stop, and the run of the
// picture it will step down to starts. A token not the holder's, or gone, is ErrNoToken.
func (service *Service) SayInterest(ctx context.Context, token string, holder Holder, said Interest) error {
	idle, err := service.tokenIdleExpiry(ctx)
	if err != nil {
		return err
	}
	now := service.clock.Now()
	playback, found := service.tokens.use(token, holder, now, idle)
	if !found {
		return ErrNoToken
	}
	service.tokens.mutex.Lock()
	if known, isKnown := service.tokens.playbackByToken[token]; isKnown {
		known.interest.take(said, now)
	}
	service.tokens.mutex.Unlock()
	if err := service.stopUnwanted(ctx, playback.fileID); err != nil {
		return err
	}
	if said.StepDownPictureStream == "" || service.chunks == nil {
		return nil
	}
	return service.chunks.Foresee(ctx, chunksPlaybackOf(playback), said.StepDownPictureStream, said.StepDownFromMs)
}

// take replaces what a player wanted with what it said: a stream it names that is not the one it
// wanted is wanted from a store not yet known, until it asks for a file of it. Its word, said as it
// starts, seeks, pauses and plays again, moves both its streams to where it plays (D355 §2), and
// says the picture it will step down to, or none (D532 §1).
func (interest *playerInterest) take(said Interest, now time.Time) {
	interest.foreseen = foreseenPicture{stream: said.StepDownPictureStream, fromMs: said.StepDownFromMs}
	if said.PictureStream != "" && said.PictureStream != interest.picture {
		interest.movePicture(said.PictureStream, now)
		interest.pictureDir = ""
	}
	if said.SoundStream != "" && said.SoundStream != interest.sound {
		interest.sound, interest.soundDir = said.SoundStream, ""
	}
	interest.moveBoth(said.PositionMs)
	interest.disposition = Playing
	if said.IsPaused {
		interest.disposition = Paused
	}
}

// movePicture makes stream its picture at now: the one it moves off stays wanted for
// leftPictureKeptFor (D532 §2), and a picture it said it would step down to, once it has, is wanted
// as its picture (§1).
func (interest *playerInterest) movePicture(stream string, now time.Time) {
	if stream == interest.picture {
		return
	}
	if interest.picture != "" {
		interest.left = leftPicture{
			stream: interest.picture, dir: interest.pictureDir, until: now.Add(leftPictureKeptFor),
		}
	}
	interest.picture = stream
	if interest.foreseen.stream == stream {
		interest.foreseen = foreseenPicture{}
	}
}

// besidePicture is what the player wants of its film's pictures beside its picture at now: the one
// it said it will step down to, from where it will (D532 §1), and, while it plays, the one it moved
// off within leftPictureKeptFor, from where its picture is (§2).
func (interest *playerInterest) besidePicture(now time.Time) []chunks.Interest {
	var beside []chunks.Interest
	if foreseen := interest.foreseen; foreseen.stream != "" && foreseen.stream != interest.picture {
		beside = append(beside, chunks.Interest{
			StreamName: foreseen.stream, PositionMs: foreseen.fromMs, IsStopped: interest.disposition != Playing,
		})
	}
	if interest.isLeftWanted(now) {
		beside = append(beside, chunks.Interest{
			StreamName: interest.left.stream, PositionMs: interest.picturePositionMs,
		})
	}
	return beside
}

// isLeftWanted is whether the picture the player moved off is still wanted at now (D532 §2): it
// plays, on another picture, within leftPictureKeptFor of moving.
func (interest *playerInterest) isLeftWanted(now time.Time) bool {
	left := interest.left
	return left.stream != "" && left.stream != interest.picture && interest.disposition == Playing &&
		now.Before(left.until)
}

// moveBoth moves the picture's and the sound's positions together to positionMs (D355 §2).
func (interest *playerInterest) moveBoth(positionMs int64) {
	interest.picturePositionMs, interest.soundPositionMs = positionMs, positionMs
}

// stopUnwanted stops the film's runs no player wants, where the playbacks have chunks.
func (service *Service) stopUnwanted(ctx context.Context, fileID int64) error {
	if service.chunks == nil {
		return nil
	}
	return service.chunks.StopUnwanted(ctx, fileID)
}

// InterestsIn is every interest the playbacks of fileID hold now (chunks.Interests): each one's
// picture and sound, each from its own position (D355), stopped once its player paused or left,
// the picture it will step down to and the one it just moved off (besidePicture, D532), and the
// lower quality and sound a stall made ready for it (D247 §2); none once its player went to
// another film, or fell silent while playing for chunkInterestLapsesAfterSeconds (D309 §3).
func (service *Service) InterestsIn(fileID int64) []chunks.Interest {
	now := service.clock.Now()
	lapsesAfter := service.timingNow().interestLapsesAfter
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	var interests []chunks.Interest
	for _, playback := range service.tokens.playbackByToken {
		interest := playback.interest
		if !playback.wantsChunksOf(fileID, now, lapsesAfter) {
			continue
		}
		isStopped := interest.disposition != Playing
		for _, wanted := range []struct {
			stream     string
			positionMs int64
		}{{interest.picture, interest.picturePositionMs}, {interest.sound, interest.soundPositionMs}} {
			if wanted.stream != "" {
				interests = append(interests, chunks.Interest{
					StreamName: wanted.stream, PositionMs: wanted.positionMs, IsStopped: isStopped,
				})
			}
		}
		interests = append(interests, interest.besidePicture(now)...)
		interests = append(interests, interest.awaitedBehind()...)
		if offer := playback.offer; offer != nil && interest.disposition != Left {
			for _, stream := range []string{offer.StreamName, offer.SoundStreamName} {
				if stream != "" {
					interests = append(interests, chunks.Interest{StreamName: stream, PositionMs: offer.FromMs})
				}
			}
		}
	}
	return interests
}

// Awaits records that a token's player waits for a chunk of its film, file, its GET or its HEAD held
// (internal/core/api): until the returned end is called, the chunk is wanted, where it is behind where
// its stream is wanted from (awaitedBehind). An init, or a token not known, records nothing. A chunk a
// playing player asks for just behind its place is made (the owner, 2026-12-12): hls.js, resumed on
// chunk 189's start, asked for the sound's chunk 188, whose own sound begins a moment before the
// sound in 189 does; the player's word of where it plays, said with the same seek, and its asks for
// chunks ahead moved the sound's interest past 188, and its wait for 188, a HEAD, moved nothing, so
// no run of 188 was planned and the film started after 31 s (file 18554 on staging, 2026-12-12).
func (service *Service) Awaits(token string, file chunks.StoreFile) (end func()) {
	return service.awaits(token, askedFileOf(file))
}

// awaits is Awaits of asked.
func (service *Service) awaits(token string, asked askedFile) (end func()) {
	if !asked.isChunk {
		return func() {}
	}
	awaited := awaitedChunk{stream: asked.stream, startMs: asked.startMs}
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	known, found := service.tokens.playbackByToken[token]
	if !found {
		return func() {}
	}
	known.interest.awaiting = append(known.interest.awaiting, awaited)
	return func() {
		service.tokens.mutex.Lock()
		defer service.tokens.mutex.Unlock()
		known.interest.stopAwaiting(awaited)
	}
}

// stopAwaiting forgets one wait for awaited.
func (interest *playerInterest) stopAwaiting(awaited awaitedChunk) {
	for index, each := range interest.awaiting {
		if each == awaited {
			interest.awaiting = append(interest.awaiting[:index], interest.awaiting[index+1:]...)
			return
		}
	}
}

// awaitedBehind is what the player wants of the chunks it waits for that are behind where their
// stream, its picture or its sound, is wanted from: each from its start, stopped as its player is. A
// chunk at or ahead of that place is wanted, or not, by the stream's own interest, as before.
func (interest *playerInterest) awaitedBehind() []chunks.Interest {
	var behind []chunks.Interest
	for _, awaited := range interest.awaiting {
		positionMs, isWanted := interest.positionOf(awaited.stream)
		if isWanted && awaited.startMs < positionMs {
			behind = append(behind, chunks.Interest{
				StreamName: awaited.stream, PositionMs: awaited.startMs, IsStopped: interest.disposition != Playing,
			})
		}
	}
	return behind
}

// positionOf is where stream is wanted from, and whether it is the player's picture or sound.
func (interest *playerInterest) positionOf(stream string) (int64, bool) {
	switch stream {
	case "":
		return 0, false
	case interest.picture:
		return interest.picturePositionMs, true
	case interest.sound:
		return interest.soundPositionMs, true
	}
	return 0, false
}

// askedFile is a file of its film's chunks a player asked for, as its playback's interest reads it
// (wantFetched): its stream's name and store, where its chunk starts, and whether it is a sound's,
// a chunk rather than an init, and asked for loading where a seek took the player
// (chunks.StoreFile.AsSought).
type askedFile struct {
	stream, dir string
	// chunk is the chunk's number in its stream, and startMs where it starts in the film.
	chunk                      int
	startMs                    int64
	isSound, isChunk, isSought bool
}

// askedFileOf is file as its playback's interest reads it.
func askedFileOf(file chunks.StoreFile) askedFile {
	startMs, isChunk := file.StartMs()
	return askedFile{
		stream: file.StreamName(), dir: file.StoreDir(), chunk: file.WantedChunk(), startMs: startMs,
		isSound: file.IsSound(), isChunk: isChunk, isSought: file.IsSought(),
	}
}

// wantFetched reads a playback's interest off a file of its film's chunks its player asked for (D309
// §1): its picture or its sound is the file's stream, and the file's chunk, unless its player said it
// is paused, is where that stream, and only that one, is now wanted from (D355 §1); a picture's chunk
// asked for where a seek took the player moves its sound there too, as a seek moves both (§2): hls.js
// asks for the seek's sound only once the picture's first chunk has come, and the sound's run is made
// alongside the picture from there (chunks.Service.WantAlongside). The picture's next chunk, asked for
// before the player could play at the seek's place, is that seek's still, and moves the picture alone
// (followsItsSeek, D665). A chunk asked for where a seek took
// a paused player moves it as it would a playing one, and it stays paused: hls.js, sought onto a
// chunk's very start, steps back to the chunk before when what it loaded starts a moment after, and a
// Watch Together group waiting on the jump, its players paused on that start, wanted nothing behind
// it, planned no run for the chunk every player asked for, and never played (staging, 2026-10-30).
// Its buffer filled after the seek is not sought (the player's markSeeks), and moves nothing ahead,
// as before; a chunk behind its place moves that stream back to it (moveBackTo, D632). An init says
// nothing of where the player is: its run is made from where the playback last
// reported, the film's start for a guest that has reported nothing (the owner's VQ38 run,
// 2026-10-12). A player that asks after it left, as a player page that takes over its film page's
// token does, plays again. A picture it moves to at now leaves the one it moved off wanted a while
// (movePicture, D532 §2). Locked by its caller.
func (playback *tokenPlayback) wantFetched(asked askedFile, now time.Time) {
	interest := &playback.interest
	if asked.isSound {
		interest.sound, interest.soundDir = asked.stream, asked.dir
	} else {
		interest.movePicture(asked.stream, now)
		interest.pictureDir = asked.dir
	}
	if interest.disposition == Paused && (!asked.isChunk || !asked.isSought) {
		interest.moveBackTo(asked)
		return
	}
	if interest.disposition != Paused {
		interest.disposition = Playing
	}
	isSameSeek := interest.followsItsSeek(asked)
	switch {
	case !asked.isChunk:
	case asked.isSound:
		interest.soundPositionMs = asked.startMs
	case asked.isSought && !isSameSeek:
		interest.moveBoth(asked.startMs)
	default:
		interest.picturePositionMs = asked.startMs
	}
}

// followsItsSeek is whether asked is the picture's chunk after the one its player last asked for as
// part of a seek, itself asked for so (D665): the seek's picture loading on while its sound is not
// there yet, which says nothing new of where the sound is wanted. It notes asked's chunk for the next
// ask, and forgets the seek at a picture's chunk asked for as no part of one. A player marks every ask
// as sought until it can play (markSeeks), and where a seek's picture was made already and its sound
// was not, each chunk of picture it loaded meanwhile moved the sound on with it, until the run making
// the seek's own chunk of sound was stopped as one its player had jumped away from, and nothing made
// that chunk (file 18553 on staging, 2026-12-10).
func (interest *playerInterest) followsItsSeek(asked askedFile) bool {
	if !asked.isChunk || asked.isSound {
		return false
	}
	follows := asked.isSought && interest.isFillingASeek && asked.chunk == interest.seekFilledTo+1
	interest.seekFilledTo, interest.isFillingASeek = asked.chunk, asked.isSought
	return follows
}

// moveBackTo moves a paused player's stream back to a chunk of it asked for behind where the stream
// is wanted from, and nothing for an ask at or ahead of it, or one that is no chunk (D632, amending
// D387 §1): a paused player reads ahead to fill its buffer, which moves nothing (D355 §2), but a chunk
// it asks for behind its place is one it cannot play without. A resume puts hls.js on a chunk's very
// start (D626) and it steps back to the chunk before; a cast receiver that said it paused there planned no
// run for that chunk, and its television sat black (file 1235 on production, 2026-12-07).
func (interest *playerInterest) moveBackTo(asked askedFile) {
	switch {
	case !asked.isChunk:
	case asked.isSound:
		interest.soundPositionMs = min(interest.soundPositionMs, asked.startMs)
	default:
		interest.picturePositionMs = min(interest.picturePositionMs, asked.startMs)
	}
}

// keepStart keeps how a playback starts, onLadder nil for one not on its film's ladder: whether it is
// on it, what it wants, the picture and sound it starts on from where they are made (D309 §1, D260),
// and what it needs of the server's upload (keepStartsNeed).
func (service *Service) keepStart(playback *tokenPlayback, onLadder *chunks.Offer) {
	playback.isOnLadder = onLadder != nil
	if onLadder != nil {
		playback.isOnTime = onLadder.IsOnTime
		playback.isOnKeyframesAlone = onLadder.IsOnKeyframesAlone
		playback.interest = playerInterest{
			picture: onLadder.StreamName, sound: onLadder.SoundStreamName,
			picturePositionMs: onLadder.FromMs, soundPositionMs: onLadder.FromMs,
		}
	}
	service.keepStartsNeed(playback, onLadder)
}

// goneToAnother marks every playback of player's other than fileID's gone to it, and stops their
// films' runs no one else wants (D309 §7): a player that starts a film is not coming back to them.
func (service *Service) goneToAnother(ctx context.Context, player string, fileID int64) error {
	var stopped error
	for _, replaced := range service.tokens.replaceOthers(player, fileID) {
		stopped = errors.Join(stopped, service.stopUnwanted(ctx, replaced))
	}
	return stopped
}

// isWatching is whether the playback's player is playing, heard within lapsesAfter, or paused: one
// whose quality a node cannot keep up with is moved, as its next request will be (D309 §6).
func (playback *tokenPlayback) isWatching(now time.Time, lapsesAfter time.Duration) bool {
	disposition := playback.interest.disposition
	return disposition == Paused || (disposition == Playing && now.Sub(playback.lastUsedAt) <= lapsesAfter)
}

// leave marks a token's player gone, Left or Replaced (D309 §7).
func (all *tokens) leave(token string, gone Disposition) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found {
		known.interest.disposition = gone
	}
}

// replaceOthers marks every playback of player's other than fileID's gone to another film: it plays
// that one now, and is not coming back to them (D309 §7). It returns their films.
func (all *tokens) replaceOthers(player string, fileID int64) []int64 {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	var replaced []int64
	for _, known := range all.playbackByToken {
		isOthers := playerOf(known.deviceID, known.sessionKey) == player && known.fileID != fileID
		if isOthers && known.interest.disposition != Replaced {
			known.interest.disposition = Replaced
			replaced = append(replaced, known.fileID)
		}
	}
	return replaced
}

// StoreTiers is how strongly each chunk store a player asked for is kept, by its directory: the
// highest tier any playback gives it (D309 §8), read from the playbacks, which are the list of who
// wants what. A store none gives one is the first a node removes when it needs room.
func (service *Service) StoreTiers(ctx context.Context) (map[string]nodeproto.KeepTier, error) {
	keeping, err := service.keepingTimes(ctx)
	if err != nil {
		return nil, err
	}
	now := service.clock.Now()
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	tiers := map[string]nodeproto.KeepTier{}
	for _, playback := range service.tokens.playbackByToken {
		tier := keeping.tierOf(playback.interest.disposition, now.Sub(playback.lastUsedAt))
		if tier == nodeproto.KeepUnlikely {
			continue
		}
		dirs := []string{playback.interest.pictureDir, playback.interest.soundDir}
		if playback.interest.isLeftWanted(now) {
			// Kept as its picture's, so a step back finds what was made (D532 §2).
			dirs = append(dirs, playback.interest.left.dir)
		}
		for _, dir := range dirs {
			if dir != "" && tier.IsAbove(tiers[dir]) {
				tiers[dir] = tier
			}
		}
	}
	return tiers, nil
}

// keeping is how long a silent player's stores stay at each tier (D309 §8): likely, paused or silent,
// for likelyFor; maybe to maybeFor; and maybe for leftFor once it left its page.
type keeping struct {
	likelyFor, leftFor, maybeFor time.Duration
	// lapsesAfter is how long a playing player's interest lasts with it silent (playbackTiming).
	lapsesAfter time.Duration
}

// keepingTimes are the settings' keeping.
func (service *Service) keepingTimes(ctx context.Context) (keeping, error) {
	var times [3]time.Duration
	for index, key := range []settings.Key{
		settings.ChunkKeptLikelySeconds, settings.ChunkKeptLeftSeconds, settings.ChunkKeptMaybeSeconds,
	} {
		var err error
		if times[index], err = service.settings.Duration(ctx, key); err != nil {
			return keeping{}, fmt.Errorf("read %s: %w", key, err)
		}
	}
	return keeping{
		likelyFor: times[0], leftFor: times[1], maybeFor: times[2],
		lapsesAfter: service.timingNow().interestLapsesAfter,
	}, nil
}

// tierOf is the tier a player's stores are kept at, by where it stands and how long since it was
// last heard (D309 §8): in use while playing and heard within interestLapsesAfter; likely, paused or
// silent, for likelyFor; maybe, after, to maybeFor, and for leftFor once it left its page; unlikely
// once it went to another film, and after all of them.
func (times keeping) tierOf(disposition Disposition, silentFor time.Duration) nodeproto.KeepTier {
	switch {
	case disposition == Replaced:
		return nodeproto.KeepUnlikely
	case disposition == Left:
		if silentFor < times.leftFor {
			return nodeproto.KeepMaybe
		}
		return nodeproto.KeepUnlikely
	case disposition == Playing && silentFor <= times.lapsesAfter:
		return nodeproto.KeepInUse
	case silentFor < times.likelyFor:
		return nodeproto.KeepLikely
	case silentFor < times.maybeFor:
		return nodeproto.KeepMaybe
	}
	return nodeproto.KeepUnlikely
}

// wantsChunksOf is whether the playback wants any of fileID's chunks at now: not gone to another
// film, nor silent while playing for lapsesAfter (D309 §3), nor playing the file as it is, having
// asked for none of its chunks, whose sound said, a track switched to in place, is the one a stall's
// offer starts (chunks' playingSoundOf).
func (playback *tokenPlayback) wantsChunksOf(fileID int64, now time.Time, lapsesAfter time.Duration) bool {
	disposition := playback.interest.disposition
	isLapsed := disposition == Playing && now.Sub(playback.lastUsedAt) > lapsesAfter
	return playback.fileID == fileID && disposition != Replaced && !isLapsed && !playback.playsTheFileAsItIs()
}

// playsTheFileAsItIs is whether the playback plays its file as it is: not on its film's ladder, offered
// no lower quality, and its player has asked for none of its chunks.
func (playback *tokenPlayback) playsTheFileAsItIs() bool {
	return !playback.isOnLadder && playback.offer == nil && playback.interest.pictureDir == "" &&
		playback.interest.soundDir == ""
}
