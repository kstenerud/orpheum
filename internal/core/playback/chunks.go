// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/decide"
)

// ChunksOf is the playback a media token refers to as its film's chunks are served to it (D247
// §10): its file, whether its player decodes the film's own picture, the audio track it started
// with, the sound it plays now and where its player last said it was. The token is the holder's, as
// for its other bytes: a Watch Together viewer's for the film the session plays.
func (service *Service) ChunksOf(ctx context.Context, token string, holder Holder) (chunks.Playback, error) {
	idle, err := service.tokenIdleExpiry(ctx)
	if err != nil {
		return chunks.Playback{}, err
	}
	playback, found := service.tokens.use(token, holder, service.clock.Now(), idle)
	if !found {
		return chunks.Playback{}, ErrNoToken
	}
	return chunksPlaybackOf(playback), nil
}

// Keep says what a token's playback keeps, to its end, of the first master playlist of chunks it
// was offered: its film cut on time, its file having no index of its keyframes, though a
// read-through finds them meanwhile (D269 §3); and its sounds unlevelled, though the film's loudness
// is measured meanwhile.
func (service *Service) Keep(token string, holder Holder, kept chunks.Kept) {
	service.tokens.keep(token, holder, kept)
}

// chunksPlaybackOf is a playback as the chunks it is offered see it.
func chunksPlaybackOf(playback tokenPlayback) chunks.Playback {
	chunked := chunks.Playback{
		FileID: playback.fileID, PlaybackID: playback.playbackID, PositionMs: playback.positionMs,
		StartedAt: playback.startedAt,
		// A playback whose picture its decision re-encodes is one whose player cannot decode it, as
		// is one whose player gave the film's own picture up on an earlier playback (D266).
		IsSourcePictureDecodable: playback.decision.Profile != decide.H264 && !playback.isOwnPictureUnplayable,
		IsOnTime:                 playback.isOnTime,
		IsOnKeyframesAlone:       playback.isOnKeyframesAlone,
		IsSoundUnlevelled:        playback.isSoundUnlevelled,
		IsSoundUnmeasured:        playback.isSoundUnmeasured,
		OwnSoundTracks:           playback.ownSoundTracks,
		SoundRangeMode:           playback.soundRangeMode,
		// The sound its player plays now, which a track chosen as it plays changes in place: a stall's
		// offer starts it (chunks' playingSoundOf).
		PlayingSound:      playback.interest.sound,
		IsDialogueBoostOn: playback.isDialogueBoostOn,
	}
	if playback.startingAudio != nil {
		chunked.HasStartingAudio, chunked.StartingAudioTrackIndex = true, playback.startingAudio.AudioTrackIndex
	}
	return chunked
}

// fetchedKinds are the kinds of a playback's files its player has asked for, a bit for each of
// fetchedKindOf's.
type fetchedKinds uint8

// fetchedKindOf is the bit of fetchedKinds a file is: a picture's or a sound's, init or chunk.
func fetchedKindOf(file chunks.StoreFile) fetchedKinds {
	kind := fetchedKinds(1)
	if file.IsInit() {
		kind <<= 1
	}
	if file.IsSound() {
		kind <<= 2
	}
	return kind
}

// Fetched records a file of its film's chunks a token's playback asked for: what its player wants
// (wantFetched, D309, D355), its stream's rate, what the playback needs of the server's upload (D286
// §5), and of a sound, the sound it plays, which a jump's picture is made alongside (SoundOf). It
// says whether the file is the first of its kind the playback asked for, its picture's or its
// sound's init or chunk, which its start waits for: the core's log says those whatever their wait
// (the owner, 2026-12-06, "measure where the time goes").
func (service *Service) Fetched(token string, file chunks.StoreFile) (isFirstOfPlayback bool) {
	now := service.clock.Now()
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	known, found := service.tokens.playbackByToken[token]
	if !found {
		return false
	}
	kind := fetchedKindOf(file)
	isFirstOfPlayback = known.firstsFetched&kind == 0
	known.firstsFetched |= kind
	known.wantFetched(askedFileOf(file), now)
	need := streamNeed{kbps: file.AverageKbps(), at: now}
	if file.IsSound() {
		known.sound, known.hasSound, known.soundsNeed = file, true, need
	} else {
		known.picturesNeed, known.pictureStream = need, file.StreamName()
	}
	return isFirstOfPlayback
}

// KeepLadder keeps every picture a token's playback is offered, lowest first, along which the
// server may lower it (D286 §5).
func (service *Service) KeepLadder(token string, ladder []chunks.Rung) {
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	if known, found := service.tokens.playbackByToken[token]; found {
		known.ladder = ladder
	}
}

// CeilingOf is the highest rate, in kbit/s, the server lets a token's playback load, its quality's
// average with its sound's; zero for none (D286 §5). Its data cap is part of it, so a cap changed while
// it plays holds its player from its next chunk (D850 §4).
func (service *Service) CeilingOf(token string) int64 {
	now := service.clock.Now()
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	known, found := service.tokens.playbackByToken[token]
	if !found {
		return 0
	}
	ceiling := known.ceilingKbps
	isCPUCapped := known.cpuCeilingKbps > 0 && now.Before(known.cpuCeilingUntil)
	if isCPUCapped && (ceiling == 0 || known.cpuCeilingKbps < ceiling) {
		ceiling = known.cpuCeilingKbps
	}
	if known.dataCapKbps > 0 && (ceiling == 0 || known.dataCapKbps < ceiling) {
		ceiling = known.dataCapKbps
	}
	return ceiling
}

// SoundOf is the sound a token's playback plays, the last file of a sound its player asked for, and
// whether it asked for one: after a jump, hls.js asks for the sound only once the picture's first
// chunk has come, so the sound was made after the picture, not beside it, and a jump on an encoded
// quality waited 12.5 s, 5 of them for its sound (the owner's test, 2026-10-12).
func (service *Service) SoundOf(token string) (chunks.StoreFile, bool) {
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	known, found := service.tokens.playbackByToken[token]
	if !found || !known.hasSound {
		return chunks.StoreFile{}, false
	}
	return known.sound, true
}
