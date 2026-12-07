// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/clientnet"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// EventKind is a change of play state (D165): what happened, not a heartbeat.
type EventKind string

// The kinds of change, as play_event's CHECK names them.
const (
	EventStarted   EventKind = "started"
	EventPaused    EventKind = "paused"
	EventSeeked    EventKind = "seeked"
	EventCompleted EventKind = "completed"
	EventAbandoned EventKind = "abandoned"
)

// Report is what a player tells the server about one playback (cut-a §5, D165): where it is,
// what changed since its last report, and the spans of watching those changes closed. Every time
// in it is the device's monotonic clock, in milliseconds, which the server anchors to its own
// when the report arrives.
type Report struct {
	// ReportSeq numbers the playback's reports from 1; one sent again is taken once.
	ReportSeq int64
	// SentMonoMs is the device's monotonic clock when it sent the report.
	SentMonoMs int64
	// PositionMs is where the playback is in the file, sampled at PositionReadMonoMs.
	PositionMs         int64
	PositionReadMonoMs int64
	Events             []Event
	Spans              []Span
	// Stalls are where the player stalled since its last report (D247 §2): a statement about its
	// link, not about what was watched, so they are not kept in the play log.
	Stalls []Stall
	// LinkKbps is the link's speed as the player measured it, zero when it has not (D247 §1).
	LinkKbps int64
	// LinkLogSpread is the spread of the natural logs of the samples LinkKbps rests on, which its
	// next playback on the network starts its estimate by (bandwidth-sampling-2026-10-29.md P2);
	// zero where the player says none.
	LinkLogSpread float64
	// Steadiness is the steadiness level a chunked player stands at (D352 §3), kept beside the speed
	// for its next playback on the network (D352 Q2); nil from a player that has none.
	Steadiness *int
	// ClientAddress is the address the report came from, whose network the speed is kept by (D257).
	ClientAddress string
	// IsOwnPictureUnplayable is whether the player gave up the film's own picture as one its device
	// cannot play (D266), which its later playbacks of the film are then not offered.
	IsOwnPictureUnplayable bool
	// LinkNotes are a chunked player's notes on its link since its last report, which the answer
	// sorts for the log (Answer.LinkNotes).
	LinkNotes []string
	// Frames are the frames the player showed and dropped since its last report, which the
	// playback's ended line counts; nil from a player whose browser counts none.
	Frames *FramesShown
}

// Stall is one stall of a player: a wait for data, while it played, where it was.
type Stall struct {
	PositionMs int64
}

// Answer is what a report is answered with: the admin's stop, and a lower quality to move to.
type Answer struct {
	// StopMessage is the admin's message when they stopped the playback, which then ends (D243 §9).
	StopMessage *string
	// LowerQuality is the lower quality the playback's first stall started, in every answer from
	// then on (D253 §1); nil before it stalled, or for a film that offers none.
	LowerQuality *chunks.Offer
	// LowerQualitySteadiness is the steadiness level the player starts LowerQuality at: the one it
	// last reported on its network (D352 Q2).
	LowerQualitySteadiness int
	// IsLowerQualityReady is whether LowerQuality is made from where the player is, ready to move
	// to: the player then decides whether it still needs it (D253 §2).
	IsLowerQualityReady bool
	// IsRepeat is whether the report was one taken already, sent again: it changed nothing, and
	// what it says was logged the first time.
	IsRepeat bool
	// Playback is the playback reported on, as its log lines name it.
	Playback Identity
	// LinkNotes are the report's notes on its link, sorted for the log; none for a report sent again.
	LinkNotes LinkNotes
	// FramesNotCounted is how the report counted no frames, the first of its playback's to; none
	// otherwise, and for a report sent again.
	FramesNotCounted FramesNotCounted
}

// Chunks starts a playback on its film's ladder (D260), offers a stalled playback not on one a lower
// quality, starts making it, and says when it is ready: chunks.Service.
type Chunks interface {
	Stalled(ctx context.Context, playback chunks.Playback, positionMs, linkKbps int64) (chunks.Offer, error)
	StartOnLadder(ctx context.Context, playback chunks.Playback, positionMs, linkKbps int64) (chunks.Offer, error)
	IsReadyAt(ctx context.Context, playback chunks.Playback, offer chunks.Offer, positionMs int64) (bool, error)
	// Foresee starts the run of the picture a player says it will step down to, from where it will
	// (D532 §1).
	Foresee(ctx context.Context, playback chunks.Playback, streamName string, positionMs int64) error
	// InterestsBy is where the runs learn who wants them: this service's playbacks (D309).
	InterestsBy(interests chunks.Interests)
	ChunksLetGo
}

// ChunksLetGo is the part of Chunks that lets a film's chunks go as its players do.
type ChunksLetGo interface {
	ReleaseWanted(ctx context.Context, fileID int64) error
	// StopUnwanted stops the film's runs no player wants (D309 §2).
	StopUnwanted(ctx context.Context, fileID int64) error
	// ForgetFile forgets what is kept in memory of the film's chunks, once no playback of it is left
	// (the audit of 2026-10-25, C5).
	ForgetFile(fileID int64)
}

// Event is one change of play state, at a position in the file.
type Event struct {
	Kind           EventKind
	PositionMs     int64
	HappenedMonoMs int64
}

// Span is a run of watching that a change closed: from one position to another, between two
// moments. An unattended span played after nobody answered "still watching?" (D188).
type Span struct {
	FromPositionMs int64
	ToPositionMs   int64
	StartedMonoMs  int64
	EndedMonoMs    int64
	IsUnattended   bool
}

// ErrBadReport is a report that cannot be true: a time after the report was sent, a position
// before the start.
var ErrBadReport = errors.New("the report cannot be true")

// serverTimeMs turns a device's monotonic reading into the server's time: the report was sent at
// sentMonoMs by the device's clock and arrived now by the server's (D165), so a reading is that
// far before now.
func serverTimeMs(nowMs, sentMonoMs, monoMs int64) (int64, error) {
	if monoMs > sentMonoMs || monoMs < 0 {
		return 0, fmt.Errorf("%w: a moment at %d ms is after the report was sent at %d ms",
			ErrBadReport, monoMs, sentMonoMs)
	}
	return nowMs - (sentMonoMs - monoMs), nil
}

// Report takes a player's report on the playback a media token refers to, from the device the
// session was signed in on (deviceID 0 for none). The events and spans are appended to the log;
// the position moves only when the watching it describes is later than the watching that set
// the stored one, so two devices reporting out of order never rewind it (D217 §7). A report sent
// again changes nothing. A playback the admin stopped is told so in the answer, its message
// returned, and ends: its token is forgotten once its report is kept (D243 §9). A Watch Together
// viewer's report keeps their watching as their person's when their membership is one's, and
// nothing for a guest by link alone (D191, D243 §2). Its first stall starts a lower quality, and
// every answer from then on offers it, saying whether it is ready (D253 §1).
func (service *Service) Report(
	ctx context.Context, token string, holder Holder, deviceID int64, report Report,
) (Answer, error) {
	idle, err := service.tokenIdleExpiry(ctx)
	if err != nil {
		return Answer{}, err
	}
	now := service.clock.Now()
	playback, isNew, found := service.tokens.takeReport(token, holder, report.ReportSeq, now, idle)
	if !found {
		return Answer{}, ErrNoToken
	}
	playback.hasPlayed = hasPlayedBy(playback, report)
	if isNew {
		keepErr := service.keepReported(ctx, playback, holder.recordedUserID(), deviceID, now, report)
		if keepErr != nil {
			service.tokens.returnReport(token, report.ReportSeq, playback.lastReportSeq)
			return Answer{}, keepErr
		}
		service.tokens.keepPosition(token, report.PositionMs, playback.hasPlayed)
	}
	answer := Answer{StopMessage: playback.stopMessage, IsRepeat: !isNew, Playback: playback.identity()}
	if isNew {
		answer.LinkNotes = service.tokens.sortLinkNotes(token, report.LinkNotes)
		service.tokens.countFrames(token, report.Frames)
		answer.FramesNotCounted = service.tokens.framesNotCounted(
			token, report.Frames, report.PositionMs > playback.positionMs)
	}
	if playback.stopMessage != nil {
		service.tokens.end(token)
		return answer, nil
	}
	if !isNew {
		return answer, nil
	}
	// The speed it measured on real video, and the steadiness level it stands at, are the ones its
	// next playback on this network starts by (D257 §1, D352 Q2).
	link := speedKey{
		player: playerOf(playback.deviceID, playback.sessionKey), network: clientnet.Of(report.ClientAddress),
	}
	timing := service.timingNow()
	freshFor := timing.speedFreshFor
	if rememberErr := service.rememberReported(ctx, link, report, now, freshFor); rememberErr != nil {
		return Answer{}, rememberErr
	}
	service.keepLink(token, report.LinkKbps, now)
	offer, isOffered, err := service.offerFor(ctx, token, playback, report)
	if err != nil || !isOffered {
		return answer, err
	}
	answer.LowerQuality = &offer
	answer.LowerQualitySteadiness, err = service.speeds.steadiness(ctx, link, now, freshFor,
		timing.steadinessRelaxesEvery)
	if err != nil {
		return Answer{}, err
	}
	answer.IsLowerQualityReady, err = service.chunks.IsReadyAt(
		ctx, chunksPlaybackOf(playback), offer, report.PositionMs)
	if err != nil {
		return Answer{}, fmt.Errorf("see whether a lower quality is ready: %w", err)
	}
	return answer, nil
}

// rememberReported keeps what a report says of its player's link on its network at now: its speed
// with its samples' spread, and its steadiness level where it says one (D257 §1, D352 Q2).
func (service *Service) rememberReported(
	ctx context.Context, link speedKey, report Report, now time.Time, freshFor time.Duration,
) error {
	speed := measuredSpeed{kbps: report.LinkKbps, logSpread: report.LinkLogSpread, at: now}
	if err := service.speeds.remember(ctx, link, speed, freshFor); err != nil {
		return err
	}
	if report.Steadiness == nil {
		return nil
	}
	return service.speeds.rememberSteadiness(ctx, link, *report.Steadiness, now, freshFor)
}

// offerFor is the lower quality a playback is offered, and whether there is one (D253 §1): the one
// its first stall started, or, at a report with its first stall, one started now where the player
// stalled, on the link it measured. A film that cannot offer one, with no grid yet or nothing lower,
// is offered none, and is asked again at its next stall.
func (service *Service) offerFor(
	ctx context.Context, token string, playback tokenPlayback, report Report,
) (offer chunks.Offer, isOffered bool, err error) {
	// A playback on its ladder moves along it by itself (D260 §1): a stall offers it nothing.
	if service.chunks == nil || playback.isOnLadder {
		return chunks.Offer{}, false, nil
	}
	if started, isStarted := service.tokens.offerOf(token); isStarted {
		return started, true, nil
	}
	if len(report.Stalls) == 0 {
		return chunks.Offer{}, false, nil
	}
	offer, err = service.chunks.Stalled(ctx, chunksPlaybackOf(playback), report.Stalls[0].PositionMs, report.LinkKbps)
	if errors.Is(err, chunks.ErrNoGrid) || errors.Is(err, chunks.ErrCannotBeCut) ||
		errors.Is(err, chunks.ErrNoQualityOffered) {
		return chunks.Offer{}, false, nil
	}
	if err != nil {
		return chunks.Offer{}, false, err
	}
	service.tokens.keepOffer(token, offer)
	return offer, true, nil
}

// nowPlayingHeardWithin is how lately a playback must have been heard from, by a report or a byte
// request, to be playing now: three of the player's ten-second reports (D243 §9), so one lost
// report does not drop it from the list. Tied to the player's interval, not an opinion.
const nowPlayingHeardWithin = 30 * time.Second

// NowPlaying is every playback heard from lately, oldest first (cut-a §5).
func (service *Service) NowPlaying() []NowPlaying {
	return service.tokens.nowPlaying(service.clock.Now().Add(-nowPlayingHeardWithin))
}

// Stop stops a playback now playing, with a message its player shows: told in the answer to its
// next report, within a report interval (D243 §9). ErrNoToken when there is none.
func (service *Service) Stop(playbackID int64, message string) error {
	if !service.tokens.stop(playbackID, message) {
		return ErrNoToken
	}
	return nil
}

// hasPlayedBy is whether playback has played, with report: an earlier report said so, or this one
// says it started or watched a span. A player that never played reports where its video, not yet
// loaded, reads 0, and that position moved the person's own: a host whose session's film never
// loaded found their place in Conan gone (the owner, 2026-10-08).
func hasPlayedBy(playback tokenPlayback, report Report) bool {
	if playback.hasPlayed || len(report.Spans) > 0 {
		return true
	}
	for _, event := range report.Events {
		if event.Kind == EventStarted {
			return true
		}
	}
	return false
}

// keepReported keeps what a new report says: the own picture it gave up, by its device (D493), kept
// first, so a report whose keeping fails has kept nothing and may be sent again; then, but for a
// report that is nobody's, as a Watch Together guest's by link alone, whose membership no device
// joined signed in (D191 §2, D243 §2), the report.
func (service *Service) keepReported(
	ctx context.Context, playback tokenPlayback, userID, deviceID int64, now time.Time, report Report,
) error {
	if report.IsOwnPictureUnplayable {
		if err := service.keepOwnPictureGivenUp(ctx, playback.deviceID, playback.fileID); err != nil {
			return err
		}
	}
	if userID == 0 {
		return nil
	}
	return service.keepReport(ctx, playback, userID, deviceID, now.UnixMilli(), report)
}

// keepReport writes a new report: its events and spans to the log, and the position through the
// guard, once the playback has played, this report included (hasPlayed); and, played to its finish,
// its titles watched (D370 §1).
func (service *Service) keepReport(
	ctx context.Context, playback tokenPlayback, userID, deviceID, nowMs int64, report Report,
) error {
	watchedAt, err := serverTimeMs(nowMs, report.SentMonoMs, report.PositionReadMonoMs)
	if err != nil {
		return err
	}
	if report.PositionMs < 0 {
		return fmt.Errorf("%w: a position before the start", ErrBadReport)
	}
	log := playLog{userID: userID, fileID: playback.fileID, nowMs: nowMs, sentMonoMs: report.SentMonoMs}
	if deviceID != 0 {
		log.deviceID = &deviceID
	}
	return service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		for _, event := range report.Events {
			if err := log.appendEvent(ctx, queries, event); err != nil {
				return err
			}
		}
		for _, span := range report.Spans {
			if err := log.appendSpan(ctx, queries, span); err != nil {
				return err
			}
		}
		if !playback.hasPlayed {
			return nil // where a player not yet loaded stands is not where its person is
		}
		err := queries.MovePlayPosition(ctx, sqlcgen.MovePlayPositionParams{
			UserID: userID, FileID: playback.fileID, PositionMs: report.PositionMs, ReportSeq: report.ReportSeq,
			DeviceID: log.deviceID, UpdatedAt: nowMs, PositionReadAt: watchedAt,
		})
		if err != nil {
			return err
		}
		if err := service.keepWatchedByPlay(ctx, queries, userID, watchedAt, playback, report); err != nil {
			return err
		}
		// A reported playback has started its file, which plays again with what it used (D230 §2).
		return service.preferences.KeepUsed(ctx, queries, userID, playback.fileID, playback.used.subtitle,
			playback.used.audio)
	})
}

// playLog appends one report's events and spans, at the server's time of each.
type playLog struct {
	userID, fileID    int64
	deviceID          *int64
	nowMs, sentMonoMs int64
}

func (log playLog) appendEvent(ctx context.Context, queries *sqlcgen.Queries, event Event) error {
	happenedAt, err := serverTimeMs(log.nowMs, log.sentMonoMs, event.HappenedMonoMs)
	if err != nil {
		return err
	}
	mono := event.HappenedMonoMs
	err = queries.InsertPlayEvent(ctx, sqlcgen.InsertPlayEventParams{
		UserID: log.userID, FileID: log.fileID, DeviceID: log.deviceID, Kind: string(event.Kind),
		PositionMs: event.PositionMs, HappenedAt: happenedAt, HappenedMonoMs: &mono,
	})
	if err != nil {
		return fmt.Errorf("log a %s event: %w", event.Kind, err)
	}
	return nil
}

func (log playLog) appendSpan(ctx context.Context, queries *sqlcgen.Queries, span Span) error {
	started, err := serverTimeMs(log.nowMs, log.sentMonoMs, span.StartedMonoMs)
	if err != nil {
		return err
	}
	ended, err := serverTimeMs(log.nowMs, log.sentMonoMs, span.EndedMonoMs)
	if err != nil {
		return err
	}
	if ended < started {
		return fmt.Errorf("%w: a span that ends before it starts", ErrBadReport)
	}
	var unattended int64
	if span.IsUnattended {
		unattended = 1
	}
	err = queries.InsertPlaySpan(ctx, sqlcgen.InsertPlaySpanParams{
		UserID: log.userID, FileID: log.fileID, DeviceID: log.deviceID, FromPositionMs: span.FromPositionMs,
		ToPositionMs: span.ToPositionMs, StartedAt: started, EndedAt: ended, IsUnattended: unattended,
	})
	if err != nil {
		return fmt.Errorf("log a span: %w", err)
	}
	return nil
}
