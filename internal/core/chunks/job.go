// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// ErrGridChanged is a run asked for on a store the film no longer has: its file changed, the
// segment length did, or the facts of its probe the stream is made from (StoreKey), and its chunks
// are another store's.
var ErrGridChanged = errors.New("the film is no longer cut on the grid the run was asked for")

// storedRun is a make_chunks job's run: its store, as the chunk_store row the job targets names it,
// and its chunks.
type storedRun struct {
	fileID   int64
	stream   Stream
	storeKey string
	runArgs
}

// dir is the run's store's directory.
func (run storedRun) dir() string { return StoreDir(run.fileID, run.stream, run.storeKey) }

// runOf is the run a make_chunks job makes, failing for good for a job whose store or arguments
// name none.
func (service *Service) runOf(ctx context.Context, job jobs.Job) (storedRun, error) {
	var run storedRun
	if err := strictjson.Unmarshal([]byte(job.ArgsJSON), &run.runArgs); err != nil {
		return run, jobs.MarkPermanent(fmt.Errorf("job %d's arguments: %w", job.ID, err))
	}
	row, err := store.OrNotFound(service.cache.Read().GetChunkStore(ctx, job.ChunkStoreID))
	if errors.Is(err, store.ErrNotFound) {
		return run, jobs.MarkPermanent(fmt.Errorf("no chunk store %d", job.ChunkStoreID))
	}
	if err != nil {
		return run, fmt.Errorf("read chunk store %d: %w", job.ChunkStoreID, err)
	}
	stream, isStream := StreamNamed(row.Stream)
	if !isStream {
		return run, jobs.MarkPermanent(fmt.Errorf("chunk store %d names no stream: %q", row.ID, row.Stream))
	}
	run.fileID, run.stream, run.storeKey = row.SourceFile, stream, row.StoreKey
	return run, nil
}

// HandleMakeChunks runs one make_chunks job (jobs.KindMakeChunks): the node that holds the film
// makes the run of chunks of the store the job targets that its arguments name, and says later how
// it ended (Assignee). A run on a grid the film no longer has, of a stream it cannot have, or of a
// file gone, ends for good.
func (service *Service) HandleMakeChunks(ctx context.Context, job jobs.Job) error {
	run, err := service.runOf(ctx, job)
	if err != nil {
		return err
	}
	film, isCut, err := service.cutForRun(ctx, run)
	switch {
	case errors.Is(err, library.ErrNoFile), errors.Is(err, ErrCannotBeCut):
		return jobs.MarkPermanent(err)
	case err != nil:
		return err
	case !isCut || film.storeKey(run.stream) != run.storeKey:
		return jobs.MarkPermanent(fmt.Errorf("file %d, store %s: %w", run.fileID, run.storeKey, ErrGridChanged))
	case run.FirstChunk < 0 || run.LastChunk < run.FirstChunk || run.LastChunk > film.grid.lastChunk():
		return jobs.MarkPermanent(fmt.Errorf("file %d has no chunks %d to %d", run.fileID, run.FirstChunk,
			run.LastChunk))
	}
	queries := service.database.Read()
	// At the first place on its store's node that can be read now: a copy beside it when the first's
	// disk does not answer (D363 §8).
	located, err := library.PlaceOnNodeToRead(ctx, queries, service.nodes, service.absences, film.file,
		film.file.NodeID)
	if err != nil {
		return jobs.MarkPermanent(err)
	}
	if parked := library.ParkIfUnavailable(ctx, queries, service.nodes, job, located); parked != nil {
		return parked
	}
	source, err := library.BytesFileOf(ctx, queries, located)
	if err != nil {
		return jobs.MarkPermanent(err)
	}
	command, err := service.makeChunks(ctx, film, run)
	if err != nil {
		return err
	}
	command.Video = source
	command.PlaybackID = service.runs.playbackOf(command.StoreDir, run.FirstChunk)
	service.holdBackToMeasure(ctx, job, film, run)
	service.runs.knowStoreID(command.StoreDir, job.ChunkStoreID)
	service.runs.given(command.StoreDir, run.FirstChunk, run.LastChunk, job.ID, film.file.NodeID,
		service.clock.Now())
	assigned := service.exchanges.Assign(ctx, film.file.NodeID, job, nodeproto.Command{
		Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks, MakeChunks: &command},
	})
	// A job cancelled while it was being given, before its attempt was kept, has no attempt for its
	// cancel to forget, and its node is never sent it: the run given is forgotten here. Kept, it
	// stood as on its way with nothing making it, and every ask for its chunks was told to ask again
	// (staging, 2026-11-23: a second seek cut the first's run just as it was given).
	// One not given, its node away or full, waits in the queue again.
	switch {
	case errors.Is(context.Cause(ctx), jobs.ErrCancelled):
		service.runs.forget(command.StoreDir, run.FirstChunk)
	case !jobs.IsAssigned(assigned):
		service.runs.requeued(command.StoreDir, run.FirstChunk)
	}
	return assigned
}

// cutForRun is the run's film as it is cut on the grid the run was asked on: on its keyframes sized,
// on them alone, or, when neither is the run's grid or its keyframes cannot cut it, on time (D269 §3,
// D344 §2); reporting false when the film has none.
func (service *Service) cutForRun(ctx context.Context, run storedRun) (cutFilm, bool, error) {
	film, isCut, err := service.cut(ctx, run.fileID, OnKeyframesSized)
	hasUncutPicture := errors.Is(err, ErrCannotBeCut) && film.picture.Codec != ""
	if (err != nil && !hasUncutPicture) || (isCut && film.storeKey(run.stream) == run.storeKey) {
		return film, isCut, err
	}
	if isCut && film.kind == OnKeyframesSized {
		alone, isAlone, aloneErr := service.cut(ctx, run.fileID, OnKeyframes)
		if aloneErr == nil && isAlone && alone.storeKey(run.stream) == run.storeKey {
			return alone, true, nil
		}
	}
	timed, isTimed, timeErr := service.cut(ctx, run.fileID, OnTime)
	if timeErr == nil && isTimed && timed.storeKey(run.stream) == run.storeKey {
		return timed, true, nil
	}
	if hasUncutPicture {
		return film, false, err
	}
	return film, isCut, nil
}

// makeChunks is the node's command for a run, but its source: the film's main picture, never a
// cover; the stream's recipe; its store; and the grid's bounds from the run's first chunk's start to
// its last's end. A sound past the film's first chunk starts a chunk early, which the node drops
// with its encoder's priming (slow-links.md §10). A picture, copied or encoded, whose probe says its
// B-frames carry no display times, is re-timed (nodeproto.ProbeVideo.NeedsRetiming), and a quality of
// a picture coded as interlaced fields is deinterlaced (nodeproto.ProbeVideo.IsInterlaced, D645).
func (service *Service) makeChunks(ctx context.Context, film cutFilm, run storedRun) (nodeproto.MakeChunks, error) {
	stream, args := run.stream, run.runArgs
	command := nodeproto.MakeChunks{
		VideoStreamIndex: film.picture.StreamIndex, VideoCodec: film.picture.Codec,
		Stream:     nodeproto.ChunkStream{Kind: stream.Kind},
		StoreDir:   run.dir(),
		FirstChunk: args.FirstChunk,
	}
	for n := args.FirstChunk; n <= args.LastChunk; n++ {
		command.BoundsMs = append(command.BoundsMs, film.grid.StartsMs[n])
	}
	command.BoundsMs = append(command.BoundsMs, film.grid.endMs(args.LastChunk))
	switch stream.Kind {
	case nodeproto.StreamQuality:
		command.Stream.BitRateKbps, command.Stream.Height = stream.Quality.Kbps, stream.Quality.Height
		command.NeedsPictureRetiming = film.picture.Video.NeedsRetiming
		command.IsPictureInterlaced = film.picture.Video.IsInterlaced()
	case nodeproto.StreamSound:
		track, err := service.levelledTrack(ctx, film, stream)
		if err != nil {
			return command, err
		}
		command.Stream.Sound, command.Stream.IsBoosted = &track, stream.IsBoosted
		command.Stream.SoundKbps, command.Stream.SoundRangeMode = stream.SoundKbps, stream.SoundRangeMode
		if args.FirstChunk > 0 {
			command.LeadInMs, command.IsLedIn = film.grid.StartsMs[args.FirstChunk-1], true
		}
		command.IsSoundInterleaved = isSoundInterleaved(film.probe, track.AudioTrackIndex)
		command.SoundFirstPacketStretchMs = firstPacketStretchMs(film.probe, track.AudioTrackIndex)
	case nodeproto.StreamSoundCopied:
		track, err := copiedTrack(film, stream)
		if err != nil {
			return command, err
		}
		command.Stream.Sound = &track
		if args.FirstChunk > 0 {
			command.LeadInMs, command.IsLedIn = film.grid.StartsMs[args.FirstChunk-1], true
		}
	case nodeproto.StreamPicture:
		command.NeedsPictureRetiming = film.picture.Video.NeedsRetiming
		// Read from the chunk before, dropped, so FFmpeg times the pictures of an open GOP shown before
		// the run's first keyframe as the film does (nodeproto.MakeChunks.LeadInMs).
		if args.FirstChunk > 0 {
			command.LeadInMs, command.IsLedIn = film.grid.StartsMs[args.FirstChunk-1], true
		}
	}
	return command, nil
}

// firstPacketStretchMs is how much longer a film's audio track's first packet, by its place among
// them, lasts than a frame, as its probe says (nodeproto.ProbeAudio.FirstPacketStretchMs), which the
// sound made of it reads past (D534 §1); zero for a track the probe has none of.
func firstPacketStretchMs(probe nodeproto.Probe, audioTrackIndex int) int64 {
	tracks := decide.AudioStreams(probe)
	if audioTrackIndex < 0 || audioTrackIndex >= len(tracks) {
		return 0
	}
	return tracks[audioTrackIndex].Audio.FirstPacketStretchMs
}

// isSoundInterleaved is whether a film's audio track, by its place among them, is interleaved in
// super-blocks, which FFmpeg loses the one of that a seek lands in (idiosyncrasies.md): a RealMedia
// film's cook, ATRAC3, SIPR or RealAudio 28.8, by the demuxer's names (libavformat/rmdec.c: genr,
// Int4 and sipr). RealAudio 14.4 is not interleaved.
func isSoundInterleaved(probe nodeproto.Probe, audioTrackIndex int) bool {
	tracks := decide.AudioStreams(probe)
	if !slices.Contains(probe.Format.FormatNames, "rm") || audioTrackIndex < 0 || audioTrackIndex >= len(tracks) {
		return false
	}
	switch tracks[audioTrackIndex].Codec {
	case "cook", "atrac3", "sipr", "ra_288":
		return true
	}
	return false
}

// copiedTrack is a sound copied's audio track, as its chunks are copied of it: its place, language
// and channels, carrying no gain, which a copy cannot. A track the film does not have ends the job for
// good.
func copiedTrack(film cutFilm, stream Stream) (nodeproto.SoundTrack, error) {
	for _, track := range SoundTracksOf(film.probe) {
		if track.AudioTrackIndex == stream.AudioTrackIndex {
			return track, nil
		}
	}
	return nodeproto.SoundTrack{}, jobs.MarkPermanent(fmt.Errorf("file %d has no sound %s", film.file.ID,
		stream.Name()))
}

// levelledTrack is a sound stream's audio track as its chunks are made of it, with the levelling gain
// they carry (D226 §4), or, made as loud as the track's own sound, the gain that brings its mix there
// (D368 §1). A track the film does not have, or a boosted mix of a track with no centre to raise,
// ends the job for good.
func (service *Service) levelledTrack(
	ctx context.Context, film cutFilm, stream Stream,
) (nodeproto.SoundTrack, error) {
	tracks := SoundTracksOf(film.probe)
	if !stream.IsUnlevelled {
		levels, err := service.loudness.Levels(ctx, film.file.PayloadHash)
		if err != nil {
			return nodeproto.SoundTrack{}, err
		}
		decide.LevelSounds(tracks, levels, film.probe)
		if stream.IsAtOwnLevel {
			for index := range tracks {
				tracks[index].CarriedGainDB = decide.OwnLevelGainDB(levels, film.probe, tracks[index].AudioTrackIndex)
			}
		}
	}
	if hasSound(SoundsOf(tracks), stream) {
		for _, track := range tracks {
			if track.AudioTrackIndex == stream.AudioTrackIndex {
				return track, nil
			}
		}
	}
	return nodeproto.SoundTrack{}, jobs.MarkPermanent(fmt.Errorf("file %d has no sound %s", film.file.ID,
		stream.Name()))
}

// RecordMakeChunksFailure forgets a run whose job failed for good, whatever ended it, so a player
// asking for its chunks queues another: the chunks are made on request, and a run lost is asked
// for again by the next (D231 §4).
func (service *Service) RecordMakeChunksFailure(ctx context.Context, job jobs.Job, _ string) error {
	// A job whose store or arguments name no run has no run to forget.
	if run, err := service.runOf(ctx, job); err == nil {
		service.runs.forget(run.dir(), run.FirstChunk)
	}
	return nil
}

// Assignee is how a run given to a node is resolved: by its node's word on how it ended, by its
// silence or restart, by its progress, chunk by chunk, and by a cancel.
func (service *Service) Assignee(runner nodes.Resolver) nodes.Assignee {
	return nodes.Assignee{
		Runner: runner,
		Answer: func(ctx context.Context, job jobs.Job, attempt nodes.Attempt, result nodeproto.Result) error {
			command := attempt.Work.MakeChunks
			if command == nil {
				return jobs.MarkPermanent(fmt.Errorf("%s job %d's attempt names no run", attempt.Kind, attempt.JobID))
			}
			if result.MakeChunks == nil {
				return fmt.Errorf("node %d answered the run of %s with something other than a run's report",
					attempt.NodeID, command.StoreDir)
			}
			service.endMeasuring(ctx, attempt.NodeID, *command)
			service.measuring.takeWindow(attempt.Token) // its report carries its figures
			return service.requeuedUnlessDone(*command,
				service.takeEnd(ctx, job, attempt.NodeID, *command, *result.MakeChunks))
		},
		Unanswered: func(ctx context.Context, job jobs.Job, attempt nodes.Attempt, err error) error {
			outcome := nodes.UnansweredOutcome(job, err, func(string) error {
				service.forgetRun(attempt)
				return nil
			})
			if command := attempt.Work.MakeChunks; command != nil {
				service.endMeasuring(ctx, attempt.NodeID, *command)
				service.measuring.takeWindow(attempt.Token)
				return service.requeuedUnlessDone(*command, outcome)
			}
			return outcome
		},
		Progress: service.takeProgress,
		Cancelled: func(ctx context.Context, attempt nodes.Attempt) error {
			service.forgetRun(attempt)
			if command := attempt.Work.MakeChunks; command != nil {
				service.endMeasuring(ctx, attempt.NodeID, *command)
				// A run cancelled after its window keeps its reading, its end never reported (D573).
				if window, isNoted := service.measuring.takeWindow(attempt.Token); isNoted {
					service.keepRunSpeed(ctx, attempt.NodeID, *command, window)
				}
			}
			return nil
		},
		// A run whose job the queue ended without its node's word, its time run out or its
		// assignment not written, waits in the queue again: left standing as on its node, an ask
		// for its chunks never asked for it again (the queue audit, 2026-11-23). Told twice, it is
		// the same. Its hold to measure ends and its speed window is forgotten, as at every other end:
		// kept, each overdue run's window stayed in memory until the core stopped.
		Overdue: func(ctx context.Context, attempt nodes.Attempt) {
			if command := attempt.Work.MakeChunks; command != nil {
				service.runs.requeued(command.StoreDir, command.FirstChunk)
				service.endMeasuring(ctx, attempt.NodeID, *command)
				service.measuring.takeWindow(attempt.Token)
			}
		},
	}
}

// requeuedUnlessDone is a run's outcome, its run waiting in the queue again (runTracker.requeued)
// when its job did not end done: tried again, parked, or failed for good, which forgets it after
// (RecordMakeChunksFailure). Left as given, the run stood as on a node while its job waited out its
// retry, and an ask for its chunks never woke it (the queue audit, 2026-11-23).
func (service *Service) requeuedUnlessDone(command nodeproto.MakeChunks, outcome error) error {
	if outcome != nil {
		service.runs.requeued(command.StoreDir, command.FirstChunk)
	}
	return outcome
}

// forgetRun forgets the run an attempt was, which will make nothing more. Its job, if a cancel cut
// it, is held as cancelled by its row: a progress already past its attempt may still come
// (takeProgress).
func (service *Service) forgetRun(attempt nodes.Attempt) {
	if command := attempt.Work.MakeChunks; command != nil {
		service.runs.forget(command.StoreDir, command.FirstChunk)
	}
}

// takeProgress takes the node's word on the last chunk a run has made: the run tracker learns its
// chunks made, and a core started again learns the run. How far the run is, its node measures and
// the exchanges keep (nodeproto.MakeChunks.FractionMadeThrough). The progress of a run whose job was
// cancelled says only its chunks made: one already past its attempt as the cancel came would take
// the run as on its way again, and its chunks with it, which no run then makes (staging, 2026-10-18;
// the queue audit, 2026-11-23). The cancel is read from the job's row.
func (service *Service) takeProgress(ctx context.Context, attempt nodes.Attempt, progress nodeproto.Progress) error {
	command := attempt.Work.MakeChunks
	if command == nil || progress.ChunksMadeThrough == nil || len(command.BoundsMs) < 2 {
		return nil
	}
	last := command.FirstChunk + len(command.BoundsMs) - 2
	madeThrough := min(*progress.ChunksMadeThrough, last)
	now := service.clock.Now()
	service.knowStoreOf(ctx, command.StoreDir)
	isCancelled, err := service.queue.IsCancelled(ctx, attempt.JobID)
	if err != nil {
		return fmt.Errorf("read whether job %d was cancelled: %w", attempt.JobID, err)
	}
	if isCancelled {
		service.runs.madeThrough(command.StoreDir, command.FirstChunk, madeThrough)
		return nil
	}
	service.runs.begin(command.StoreDir, command.FirstChunk, last, attempt.JobID, attempt.NodeID, now)
	service.runs.madeThrough(command.StoreDir, command.FirstChunk, madeThrough)
	if madeThrough >= command.FirstChunk {
		madeEndMs := command.BoundsMs[madeThrough-command.FirstChunk+1]
		service.runs.sample(command.StoreDir, command.FirstChunk, now, madeEndMs)
		if progress.SpeedWindow != nil {
			service.measuring.noteWindow(attempt.Token, *progress.SpeedWindow)
		}
		if isWindowMade(*command, madeEndMs) {
			service.endMeasuring(ctx, attempt.NodeID, *command)
		}
	}
	// Each step of a run looks again at who wants its film's runs: an interest lapses unsaid (D309 §3),
	// and whether its node keeps them faster than playback. What either fails at is another run's, said
	// here: returned, it was this run's progress refused, which stops the run on its node and fails its
	// job (the queue audit, 2026-11-23).
	if err := service.StopUnwanted(ctx, fileOfStore(command.StoreDir)); err != nil {
		service.logger.WarnContext(ctx, "could not stop a run of chunks no player wants",
			slogx.EventKey, "chunkRunStopFailed", logKeyStoreDir, command.StoreDir,
			"jobId", attempt.JobID, "err", err)
	}
	if err := service.keepRunsFast(ctx, attempt.NodeID); err != nil {
		service.logger.WarnContext(ctx, "could not keep a node's runs of chunks faster than playback",
			slogx.EventKey, "chunkRunsSpeedKeepFailed",
			"nodeId", attempt.NodeID, "jobId", attempt.JobID, "err", err)
	}
	return nil
}

// knowStoreOf records the chunk_store row of the store at dir when the tracker has none: a run it
// learns from its node's progress alone, as it does after the core starts again, had no row, and a
// cancel of it matched no job (cancelRun), which made what no one wanted to its end (the queue audit,
// 2026-11-23). A row it cannot record is said, and the run's progress taken all the same.
func (service *Service) knowStoreOf(ctx context.Context, dir string) {
	if storeID, _ := service.runs.making(dir); storeID != 0 {
		return
	}
	named, isStore := storeOf(dir)
	if !isStore {
		service.logger.WarnContext(ctx, "a run's progress names no store of chunks",
			slogx.EventKey, "chunkProgressNoStore", logKeyStoreDir, dir)
		return
	}
	storeID, err := service.storeIDOf(ctx, named.fileID, named.stream, named.key)
	if err != nil {
		service.logger.WarnContext(ctx, "could not record the store of a run's progress",
			slogx.EventKey, "chunkProgressStoreUnrecorded", logKeyStoreDir, dir, "err", err)
		return
	}
	service.runs.knowStoreID(dir, storeID)
}

// recordEnd records what a node's word on how a run ended says of its store, whether or not a job
// still waits for it (nodes.Recorder, node-work-design-2026-12-07 D3): every chunk it made is known
// made, and a player waiting on one is woken, by the store and the run its echoed work names. That is
// so however often the node says it. Its speed and its failure count once each, by its job's attempt
// (takeEnd), so a word the node sends again counts neither twice.
func (service *Service) recordEnd(_ context.Context, _ int64, result nodeproto.Result) error {
	if result.Work == nil || result.Work.MakeChunks == nil {
		return fmt.Errorf("a run's result names no run: %w", nodes.ErrMalformedResult)
	}
	command, report := result.Work.MakeChunks, result.MakeChunks
	if report != nil && report.LastChunk >= command.FirstChunk {
		service.runs.madeThrough(command.StoreDir, command.FirstChunk, report.LastChunk)
	}
	return nil
}

// takeEnd takes the node's word on how a run ended, and says how the job ended: done; FFmpeg
// failing on the source, which fails again; stalled, tried again once; refused for want of room,
// parked until the node's disk has it; refused for its node's card being busy, tried again after a
// wait and never counted as a failure (waitOutBusyCard, D667); refused for its film not at the place
// read, tried again at once at a copy beside it (readElsewhere); or refused otherwise, tried again.
// Whatever the run made before it ended its recorder has already known made (recordEnd).
func (service *Service) takeEnd(
	ctx context.Context, job jobs.Job, nodeID int64, command nodeproto.MakeChunks, report nodeproto.MakeChunksReport,
) error {
	what := "the run of " + command.StoreDir
	if report.State != nodeproto.RunRefused || report.RefusalCode != nodeproto.RefusedBusy {
		service.runs.notBusy(command.StoreDir)
	}
	switch report.State {
	case nodeproto.RunDone:
		service.runs.forget(command.StoreDir, command.FirstChunk)
		service.keepRunSpeed(ctx, nodeID, command, report.SpeedWindow)
		return nil
	case nodeproto.RunFailed:
		service.recordFailure(ctx, command.StoreDir, max(report.LastChunk+1, command.FirstChunk), report.Failure)
		return jobs.MarkPermanent(errors.New(report.Failure))
	case nodeproto.RunStalled:
		return nodes.FFmpegStallOutcome(job, nodeID, what, ptr.ValueOrZero(report.Stall),
			func(string) error {
				service.runs.forget(command.StoreDir, command.FirstChunk)
				return nil
			})
	case nodeproto.RunRefused:
		refused := nodes.RefusalError(nodeID, what, report.Refusal, report.RefusalCode)
		if report.RefusalCode == nodeproto.RefusedBusy {
			return service.waitOutBusyCard(ctx, nodeID, command, refused)
		}
		if report.RefusalCode == nodeproto.RefusedNoRoom {
			// Its prepared directory's disk is full: the node's runs wait until its status shows
			// room (D231 §5).
			return jobs.Park(jobs.Parking{
				Destination: jobs.PreparedDirectoryDestination(nodeID), Reason: "its disk has no room",
				AwaitsSignal: true,
			}, refused)
		}
		if report.RefusalCode == nodeproto.RefusedGone || report.RefusalCode == nodeproto.RefusedChanged {
			return service.readElsewhere(ctx, nodeID, command, refused)
		}
		return refused
	}
	return fmt.Errorf("node %d ended %s in a state this core does not know: %q", nodeID, what, report.State)
}

// hasSound is whether a film whose sounds are those of its audio tracks (SoundsOf) has the made sound
// stream, at whatever bit rate, levelled, unlevelled or as loud as its track's own: a track it has,
// and a boosted mix only of a track with a centre to raise (hasMix).
func hasSound(sounds []Sound, stream Stream) bool {
	if stream.Kind != nodeproto.StreamSound || stream.IsUnlevelled && stream.IsAtOwnLevel {
		return false
	}
	return hasMix(sounds, Sound{AudioTrackIndex: stream.AudioTrackIndex, IsBoosted: stream.IsBoosted})
}

// readElsewhere answers a run its node refused because its film is not at the place it read, or is
// not the file named there (D100): the place is noted absent, so the film is read at another of its
// places on the node until a scan sees it there again, and with one the run is tried again at once,
// at no cost of an attempt; with none it is the refusal, tried again on the job's back-off (D363 §8).
// A play whose first place was renamed away waited on runs refused there though a copy stood beside
// it (staging, 2026-10-27, VQ81).
func (service *Service) readElsewhere(
	ctx context.Context, nodeID int64, command nodeproto.MakeChunks, refused error,
) error {
	read := command.Video
	place := []byte(strings.TrimSuffix(read.RootPath, "/") + "/" + string(read.Path))
	fileID := fileOfStore(command.StoreDir)
	service.absences.Note(ctx, fileID, nodeID, place, refused.Error())
	queries := service.database.Read()
	file, err := library.PlayableFile(ctx, queries, fileID)
	if err != nil {
		return errors.Join(refused, err)
	}
	next, err := library.PlaceOnNodeToRead(ctx, queries, service.nodes, service.absences, file, nodeID)
	if err != nil || service.absences.IsAbsent(nodeID, next.ReportedPathRaw) {
		return refused
	}
	service.logger.InfoContext(ctx, "a run of chunks found its film not at a place; it reads another place "+
		"of it on the node",
		slogx.EventKey, "chunkRunReadsAnotherPlace", "fileId", fileID, "nodeId", nodeID,
		logKeyStoreDir, command.StoreDir)
	service.logger.DebugContext(ctx, "the places a run of chunks leaves and reads instead",
		slogx.EventKey, "chunkRunReadsAnotherPlace", "fileId", fileID, "nodeId", nodeID,
		"from", string(place), "to", string(next.ReportedPathRaw))
	return jobs.Bump(refused)
}
