// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/chunks/qualities"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// The share of a link's measured speed a quality may take is linkShareForQualityPercent: the rest
// is the sound's, a peak's and the link's own variation (D247 §6; slow-links.md §2, players' 0.7). The
// web client's player chooses by the same share, read from the client settings.

// linkSharePercent is linkShareForQualityPercent.
func (service *Service) linkSharePercent(ctx context.Context) (int64, error) {
	percent, err := service.settings.Int(ctx, settings.LinkShareForQualityPercent)
	if err != nil {
		return 0, fmt.Errorf("read %s: %w", settings.LinkShareForQualityPercent, err)
	}
	return percent, nil
}

// IsWithinShare is whether a quality of kbps fits within sharePercent of a link of linkKbps.
func IsWithinShare(kbps, linkKbps, sharePercent int64) bool {
	return kbps*100 <= linkKbps*sharePercent
}

// Offer is the quality a stalled playback is offered (D247 §2, §6): the one to start at, by its
// master playlist's BANDWIDTH, which is how a player names it among the playlist's pictures.
type Offer struct {
	Quality qualities.Quality
	// StartBitRateKbps is the quality's BANDWIDTH in the master playlist, its capped peak and the
	// sound's, rounded up to whole kbit/s so the quality it names is within it.
	StartBitRateKbps int64
	// IsBelowTheLowest is whether even the lowest quality is beyond the link as measured: a player
	// that stalls on it has no quality left to go to (D247 §8).
	IsBelowTheLowest bool
	// SoundCarriedGainDB is the levelling gain the sound's chunks carry (D226 §4), so the
	// player, which levels after its volume, does not level it again.
	SoundCarriedGainDB float64
	// FilmPictureKbps is the film's own picture's average rate, as the quality was chosen by: what a
	// player weighs its link against once the quality is ready (D253 §2); 0 when not known.
	FilmPictureKbps int64
	// StreamName is the quality's stream, and AverageKbps its average rate with its sound's, rounded
	// up, as its master playlist says: what the playback needs of the server's upload (D286 §5).
	StreamName  string
	AverageKbps int64
	// IsHeldByUpload is whether the start took a lower quality than its link carries, to keep within
	// what is left of the server's upload (StartAtMostKbps), and UploadCeilingKbps the average with its
	// sound's of the highest quality within it, which its player is held under, zero where not held:
	// AverageKbps but where its node's speed held the start lower still (StartBound).
	IsHeldByUpload    bool
	UploadCeilingKbps int64
	// StartBound is what bounded the start on a ladder, and ExpectedSpeedPercent how fast its node is
	// expected to make the quality, in percent of real time, by its speed trials: 0 for the film's own
	// picture copied, a node whose trials measured nothing, or a start not on a ladder's own
	// (start-quality-by-node-speed.md §2); ExpectedSpeedFrom whether it came from the trials or the
	// node's fair runs of the film's kind and the quality (§3), empty with no speed.
	StartBound StartBound
	// StartsAtMs is where in the film the start's first chunk starts, chosen in the window its player
	// asked for (chunkStartingNear): a playback resumes there, on the chunk's keyframe, as a device
	// decodes every frame from it to a later point before it shows one (D626, D628); 0 for a stall's.
	StartsAtMs           int64
	ExpectedSpeedPercent int
	ExpectedSpeedFrom    SpeedFrom
	// SoundStreamName is the stream of the sound playing (playingSoundOf), empty for a film with
	// none, and FromMs where in the film both are made from: what the playback wants until its player
	// says (D309 §1).
	SoundStreamName string
	FromMs          int64
	// LinkSharePercent is the share of a measured link the quality was chosen within,
	// linkShareForQualityPercent, which the player chooses its own qualities by (D247 §6).
	LinkSharePercent int64
	// IsOnTime is whether the film was cut on time for it, which its playback keeps to its end (D269
	// §3): its file has no index, or its keyframes could not be had in time or at all (D344 §2).
	IsOnTime bool
	// IsOnKeyframesAlone is whether the film was cut on its keyframes alone for it, its picture's
	// bytes in each second not read yet, which its playback keeps to its end (OnKeyframesSized).
	IsOnKeyframesAlone bool
	// Rungs are the pictures the film offers the playback, by stream name, highest first, and
	// LowestBecause why the last is its lowest: what its start's line says of its ladder (D761 §5).
	Rungs         []string
	LowestBecause LowestBecause
}

// ErrNoQualityOffered is a film that offers no quality below its own picture: nothing lower to go to.
var ErrNoQualityOffered = errors.New("the film offers no quality below its own")

// ErrTooSlowToEncode is a film that offers no picture its player plays, as its node encodes even the
// lowest quality slower than playback, and its player cannot play the film's own picture copied
// (D457).
var ErrTooSlowToEncode = errors.New("the film's node encodes too slowly for playback")

// Stalled answers a playback's stall at positionMs, on a link measured at linkKbps, zero when not
// measured (D247 §2, §6, §7): it chooses the quality, the highest within linkShareForQuality of the
// link, or the lowest when none is or the link is not measured; one below it whose chunks another
// player's stall is already making there is taken instead. It starts the quality's run and the
// playback's starting sound's from the stall's chunk, so they are on their way before the player
// moves to them, and returns the offer. A film with no grid yet is ErrNoGrid, and is read through.
func (service *Service) Stalled(ctx context.Context, playback Playback, positionMs, linkKbps int64) (Offer, error) {
	lowering, err := service.lowerQualities(ctx, playback)
	if err != nil {
		return Offer{}, err
	}
	return service.startLower(ctx, playback, lowering, positionMs, linkKbps)
}

// lowering is a film a playback plays, cut, what it offers the playback, and its qualities below
// its own picture, highest first, as the master playlist lists them.
type lowering struct {
	film    cutFilm
	offered offer
	lower   []Stream
}

// lowerQualities is how a playback's film can be lowered; a film with no quality below its own
// picture is ErrNoQualityOffered.
func (service *Service) lowerQualities(ctx context.Context, playback Playback) (lowering, error) {
	film, err := service.cutForPlay(ctx, playback)
	if err != nil {
		return lowering{}, err
	}
	offered, err := service.offerOf(ctx, film, playback)
	if err != nil {
		return lowering{}, err
	}
	var lower []Stream
	for _, picture := range offered.pictures {
		if picture.Kind == nodeproto.StreamQuality {
			lower = append(lower, picture)
		}
	}
	if len(lower) == 0 {
		return lowering{}, ErrNoQualityOffered
	}
	return lowering{film: film, offered: offered, lower: lower}, nil
}

// startLower chooses, of the lower qualities, the one for a link of linkKbps, starts its run and the
// starting sound's from the chunk at positionMs, and returns the offer (Stalled).
func (service *Service) startLower(
	ctx context.Context, playback Playback, lowering lowering, positionMs, linkKbps int64,
) (Offer, error) {
	film, lower := lowering.film, lowering.lower
	chunk := film.grid.chunkAt(positionMs)
	sharePercent, err := service.linkSharePercent(ctx)
	if err != nil {
		return Offer{}, err
	}
	chosen, isBelowTheLowest := chooseQuality(lower, linkKbps, sharePercent)
	below := chosen + 1
	if below < len(lower) && service.runs.isCovered(film.storeDir(lower[below]), chunk) {
		chosen++ // another's, already on its way, and near enough (D247 §7)
	}
	return service.startAt(ctx, playback, lowering.film, lowering.offered,
		chosenPicture{
			stream: lower[chosen], isBelowTheLowest: isBelowTheLowest, chunk: chunk, sharePercent: sharePercent,
		})
}

// chosenPicture is the picture of a film a playback starts at, whether even the lowest is beyond its
// link, and the chunk it starts from.
type chosenPicture struct {
	stream           Stream
	isBelowTheLowest bool
	chunk            int
	// isHeldByUpload is whether it is lower than the link chose, to keep within the upload left.
	isHeldByUpload bool
	// sharePercent is the share of the link it was chosen within, which the player chooses by too.
	sharePercent int64
	// uploadCeiling is the highest picture within the playback's StartAtMostKbps, stream or higher;
	// bound what held the start where it is, and expectedSpeedPercent how fast its node is expected
	// to make it, 0 when not judged, and expectedSpeedFrom where that came from: the start on a
	// ladder's alone (StartOnLadder).
	uploadCeiling        Stream
	bound                StartBound
	expectedSpeedPercent int
	expectedSpeedFrom    SpeedFrom
}

// skipUnmadeMostMs is the longest stretch of chunks given up on a start steps over, from the first's
// start to the last's end: the cap its player steps over no more than (web/packages/player's
// skipsAtMostMs; the owner, 2026-12-07: "Stop skipping at 120s"). Both are pinned to
// testdata/skip-unmade.json, so one changed alone fails a test.
const skipUnmadeMostMs = 120_000

// startAt starts the runs of the chosen picture of the film's and the playback's starting sound from
// its chunk, and returns the offer of the picture. A chunk of the picture given up on (givenUp) is
// stepped over, as its player steps over it once playing (web/packages/player's skip-unmade.ts): the
// runs start, and the playback is wanted from (FromMs), the first chunk from there not given up on
// (notGivenUpFrom), so the player, refused the chunks before it, plays on from one being made. Before,
// a picture encoded whose chunk 0 was given up refused every new start of its film, a 500 (staging,
// 2026-11-16; the owner, 2026-11-18: "skip it"). With every chunk from there given up, or more
// than skipUnmadeMostMs of them, the start is refused as its player would be, ErrCannotBeMade. A
// chunk given up on past the one it starts at, the first its run would make, those between made, is
// no refusal of the start (isGivenUpAhead): its player plays what is made and steps over that one when
// refused it. A resume 20 s before one was refused, and the film could not be played on from there
// (file 14660 on production, 2026-12-31).
func (service *Service) startAt(
	ctx context.Context, playback Playback, film cutFilm, offered offer, chosen chosenPicture,
) (Offer, error) {
	picture := chosen.stream
	chunk := service.runs.notGivenUpFrom(film.storeDir(picture), chosen.chunk)
	if film.grid.StartsMs[chunk]-film.grid.StartsMs[chosen.chunk] > skipUnmadeMostMs {
		chunk = chosen.chunk // given up on, so ensure refuses it
	}
	// A stall asks for its quality again, a new try, though a run of it was evicted (D250 §6).
	service.runs.unevict(film.storeDir(picture))
	if err := service.ensure(ctx, ensuring{
		playbackID: playback.PlaybackID, fileID: playback.FileID, kind: film.kind, stream: picture, wanted: chunk,
	}); err != nil && !service.runs.isGivenUpAhead(err, film.storeDir(picture), chunk) {
		return Offer{}, err
	}
	soundKbps := film.soundKbpsWith(offered, playback, picture)
	offer := Offer{
		Quality:              film.qualityOf(picture),
		StartBitRateKbps:     (film.variantOf(picture, soundKbps).bandwidthBps + 999) / 1000,
		IsBelowTheLowest:     chosen.isBelowTheLowest,
		FilmPictureKbps:      max(0, film.pictureAverageBps()/1000),
		StreamName:           picture.Name(),
		AverageKbps:          film.averageWithSoundKbps(picture, soundKbps),
		IsHeldByUpload:       chosen.isHeldByUpload,
		StartBound:           chosen.bound,
		ExpectedSpeedPercent: chosen.expectedSpeedPercent,
		ExpectedSpeedFrom:    chosen.expectedSpeedFrom,
		FromMs:               film.grid.StartsMs[chunk],
		LinkSharePercent:     chosen.sharePercent,
		IsOnTime:             film.kind == OnTime,
		IsOnKeyframesAlone:   film.kind == OnKeyframes,
		LowestBecause:        offered.lowestBecause,
	}
	for _, rung := range offered.pictures {
		offer.Rungs = append(offer.Rungs, rung.Name())
	}
	if chosen.isHeldByUpload {
		ceiling := chosen.uploadCeiling
		offer.UploadCeilingKbps = film.averageWithSoundKbps(ceiling, film.soundKbpsWith(offered, playback, ceiling))
	}
	if playback.HasStartingAudio {
		sound := offered.playingSoundOf(playback, picture)
		offer.SoundStreamName = sound.Name()
		service.runs.unevict(film.storeDir(sound))
		if err := service.ensure(ctx, ensuring{
			playbackID: playback.PlaybackID, fileID: playback.FileID, kind: film.kind, stream: sound, wanted: chunk,
		}); err != nil && !service.runs.isGivenUpAhead(err, film.storeDir(sound), chunk) {
			return Offer{}, err
		}
		levels, err := service.loudness.Levels(ctx, film.file.PayloadHash)
		if err != nil {
			return Offer{}, err
		}
		// A track the top plays copied is at its own level at every quality, which the player's gain
		// levels as it levels the track played as it is (D368 §1, D226 §4): its sound carries nothing
		// of the levelling (soundLevelOf).
		offer.SoundCarriedGainDB = soundLevelOf(levels, film.probe, sound).CarriedGainDB
	}
	return offer, nil
}

// qualityOf is a picture's rate and height: a quality's own, or the film's picture's, copied.
func (film cutFilm) qualityOf(picture Stream) qualities.Quality {
	if picture.Kind == nodeproto.StreamQuality {
		return picture.Quality
	}
	return qualities.Quality{Kbps: int(max(0, film.pictureAverageBps()/1000)), Height: film.picture.Video.Height}
}

// chooseQuality is the place among lower, highest first, of the highest quality within sharePercent
// of linkKbps, or of the lowest when none is, which is then below the lowest, or when the link is not
// measured.
func chooseQuality(lower []Stream, linkKbps, sharePercent int64) (int, bool) {
	lowest := len(lower) - 1
	if linkKbps <= 0 {
		return lowest, false
	}
	for index, quality := range lower {
		if IsWithinShare(int64(quality.Quality.Kbps), linkKbps, sharePercent) {
			return index, false
		}
	}
	return lowest, true
}
