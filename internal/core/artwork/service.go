// SPDX-License-Identifier: AGPL-3.0-or-later

package artwork

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// webpSuffix ends the name of every WebP size the art directory holds: "portrait-m.webp".
const webpSuffix = ".webp"

// Queue is where the make_artwork_sizes jobs go: jobs.Queue.
type Queue interface {
	Enqueue(ctx context.Context, job jobs.Request) (bool, error)
}

// Nodes is the node channel (nodes.Service): the node to send work to, and its command queue,
// which parks a job on a node that is not connected (D231 §11).
type Nodes interface {
	ConnectedNodeID(ctx context.Context) (int64, bool)
	Send(ctx context.Context, nodeID int64, command nodeproto.Command) error
	Enqueue(nodeID int64, command nodeproto.Command)
	Unanswered(ctx context.Context, nodeID int64, err error) error
}

// ArtFiles keeps the images' sizes: instancedir.Directories.
type ArtFiles interface {
	WriteArt(sourceSha256Hex, name string, contents []byte) error
	ReadArt(sourceSha256Hex, name string) ([]byte, error)
	HasArt(sourceSha256Hex, name string) (bool, error)
	RemoveArt(sourceSha256Hex, name string) error
	ListArt() ([]instancedir.ArtFile, error)
}

// Settings are what the service reads from the settings.
type Settings interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
	Duration(ctx context.Context, key settings.Key) (time.Duration, error)
	String(ctx context.Context, key settings.Key) (string, error)
}

// Parts are what the service is built from.
type Parts struct {
	Database *store.Database
	Queue    Queue
	Nodes    Nodes
	// Exchanges are how a job asks a node for work and waits for its results; the node channel
	// hands them the results (nodes.Service.SetResultSink), which are the store's one way in (D212 §8).
	Exchanges *nodes.Exchanges
	ArtFiles  ArtFiles
	Cache     *store.Cache // when each image was last served
	Settings  Settings
	Fetchers  map[string]Fetcher // by source: "tmdb"
	Clock     clock.Clock
	Logger    *slog.Logger
	// Raises are the versions of how the node takes a frame still wanted of each file, which name
	// each still taken (frameStillRef, D536, D649 §2); the zero Set is the shipped ones.
	Raises raises.Set
	// OwePass marks a library as owing a pass, which runs soon (identify.Pass.OwePass): the
	// ordinary planning that makes again an image whose record was retired because the art
	// directory lost it (D510 §1). Nil owes nothing: the next scheduled pass makes it.
	OwePass func(ctx context.Context, libraryID int64)
	// OnNothingHeld is called when a look at an image finds nothing of it held. A look is a
	// reading request's, which never writes (D303, DL10), so it asks for SweepLost, which retires
	// the image's records soon (D510 §1). Nil asks for nothing: the scheduled sweep finds it.
	OnNothingHeld func()
}

// Service fetches, re-encodes through the node, and stores artwork.
type Service struct {
	parts Parts

	exchanges *nodes.Exchanges
	holdings  *holdings
	beside    *besideTheMedia
}

// NewService returns the service.
func NewService(parts Parts) *Service {
	service := &Service{
		parts: parts, exchanges: parts.Exchanges,
		holdings: newHoldings(), beside: &besideTheMedia{kindsByItemByLibrary: map[int64]map[int64][]string{}},
	}
	if parts.Exchanges != nil {
		parts.Exchanges.Record(nodeproto.CommandEncodeArtwork, service.recordArtwork)
	}
	return service
}

// isSha256Hex is whether text is a SHA-256 in hex, as art is stored under.
func isSha256Hex(text string) bool {
	decoded, err := hex.DecodeString(text)
	return err == nil && len(decoded) == sha256.Size
}

// artworkJobArgs is a make_artwork_sizes job's arguments: the images one item's source names that are not stored.
type artworkJobArgs struct {
	ArtworkSource string `json:"artworkSource"`
	Refs          []Ref  `json:"refs"`
	// SourceSha256 and SizeNames make sizes of a stored image that are made only on request, from its
	// source fetched again (D212 §2, §3).
	SourceSha256 string                  `json:"sourceSha256,omitempty"`
	SizeNames    []nodeproto.ArtSizeName `json:"sizeNames,omitempty"`
}

// queueOwed queues a job for each item with images owed. An item with a job already open is left to
// it; what that job does not store is owed again at the next pass.
func (service *Service) queueOwed(ctx context.Context, items []ItemImages) {
	queued := 0
	for _, item := range items {
		args, err := json.Marshal(artworkJobArgs{ArtworkSource: item.Source, Refs: item.Refs})
		if err == nil {
			var added bool
			added, err = service.parts.Queue.Enqueue(ctx, jobs.Request{
				Kind: jobs.KindMakeArtworkSizes, Target: jobs.Target{ItemID: item.ItemID}, ArgsJSON: string(args),
				Reason: "the images " + item.Source + " names for it", Destination: service.destinationOf(item.Source),
			})
			if added {
				queued++
			}
		}
		if err != nil {
			service.parts.Logger.ErrorContext(ctx, "could not queue artwork",
				slogx.EventKey, "artworkQueueFailed", "itemId", item.ItemID, "err", err)
			return
		}
	}
	if queued > 0 {
		service.parts.Logger.InfoContext(ctx, "queued artwork", slogx.EventKey, "artworkQueued", "queuedJobs", queued)
	}
}

// destinationOf is what a job for a source's images needs that can be down: its image server; ""
// for images beside the media, whose node is found when the job runs.
func (service *Service) destinationOf(source string) jobs.Destination {
	if fetcher, isKnown := service.parts.Fetchers[source]; isKnown {
		return fetcher.Destination()
	}
	return ""
}

// wantedImage is one image an item's source names, and the job that fetches it.
type wantedImage struct {
	job    jobs.Job
	itemID int64
	source string
	ref    Ref
}

// localFile is the node that holds an image beside the media and its path there. A file gone
// since it was owed is ErrNoImage; one under a root or mount the last scan found missing parks.
func (service *Service) localFile(ctx context.Context, ref string) (int64, *nodeproto.Path, error) {
	fileID, parsed := localRefFileID(ref)
	if !parsed {
		return 0, nil, fmt.Errorf("%q: %w", ref, ErrNoImage)
	}
	file, err := store.OrNotFound(service.parts.Database.Read().GetFileForArtwork(ctx, fileID))
	if errors.Is(err, store.ErrNotFound) {
		return 0, nil, fmt.Errorf("file %d is gone: %w", fileID, ErrNoImage)
	}
	if err != nil {
		return 0, nil, fmt.Errorf("read file %d: %w", fileID, err)
	}
	// Its disk away is not the image's refusal, which would be kept for good (G9), but a wait for a
	// scan that finds it (D231 §5).
	err = library.ParkIfUnder(ctx, service.parts.Database.Read(), file.NodeID, file.ReportedPathRaw,
		fmt.Sprintf("file %d", fileID))
	if err != nil {
		return 0, nil, err
	}
	return file.NodeID, &nodeproto.Path{Text: file.Path, Raw: file.ReportedPathRaw}, nil
}

// anyNode is a connected node to re-encode a download; with none, the job parks until any node
// says hello.
func (service *Service) anyNode(ctx context.Context) (int64, error) {
	nodeID, connected := service.parts.Nodes.ConnectedNodeID(ctx)
	if !connected {
		return 0, jobs.Park(jobs.Parking{
			Destination: jobs.DestinationAnyNode, Reason: "no node is connected", AwaitsSignal: true,
		}, errors.New("no node is connected to re-encode it"))
	}
	return nodeID, nil
}

// isHeld reports whether the item's artwork already has this image, stored or refused: a job
// retried after storing some of its images.
func (service *Service) isHeld(ctx context.Context, want wantedImage) (bool, error) {
	rows, err := service.parts.Database.Read().ListLiveArtwork(ctx, want.itemID)
	if err != nil {
		return false, fmt.Errorf("list item %d's artwork: %w", want.itemID, err)
	}
	return holds(rows, want.source, want.ref), nil
}

// keep stores what the node made, then records it as the item's image of its kind; the node's
// refusal is recorded with no hash. An answer that is not one, with no size asked for or no hash to
// store it under, is no fact of the image: the job fails and is tried again (D508 §2).
func (service *Service) keep(
	ctx context.Context, want wantedImage, sourceSha256Hex string, result nodeproto.ArtworkResult,
) error {
	if result.Skipped != "" {
		return service.recordSkip(ctx, want, result.Skipped)
	}
	if result.Refusal != "" {
		return service.recordRefusal(ctx, want, "the node refused it: "+result.Refusal)
	}
	shape, _ := shapeOf(want.ref.Kind) // checked before fetching
	images := storableImages(result, shape)
	sourceSha256, err := hex.DecodeString(sourceSha256Hex)
	switch {
	case len(images) == 0:
		return fmt.Errorf("item %d's %s %s: the node's answer had no size that was asked for, in WebP",
			want.itemID, want.source, want.ref.SourceRef)
	case err != nil || len(sourceSha256) != sha256.Size:
		return fmt.Errorf("item %d's %s %s: the node named no source hash", want.itemID, want.source,
			want.ref.SourceRef)
	}
	for _, made := range images {
		if err := service.writeArt(ctx, sourceSha256Hex, string(made.SizeName)+webpSuffix, made.WebP); err != nil {
			return err
		}
	}
	if err := service.noteCannotMake(ctx, sourceSha256Hex, sizesTooLarge(shape, result.Images)); err != nil {
		return err
	}
	return service.record(ctx, want, sourceSha256, nil)
}

// storableImages is what of the node's answer may be stored: sizes asked for, in WebP.
func storableImages(result nodeproto.ArtworkResult, shape nodeproto.Shape) []nodeproto.ArtImage {
	asked := fetchedSizes(shape)
	var kept []nodeproto.ArtImage
	for _, image := range result.Images {
		if slices.Contains(asked, image.SizeName) && isWebP(image.WebP) {
			kept = append(kept, image)
		}
	}
	return kept
}

// isWebP reports whether bytes are a RIFF WebP container, as our encoder writes.
func isWebP(image []byte) bool {
	return len(image) > 12 && bytes.Equal(image[:4], []byte("RIFF")) && bytes.Equal(image[8:12], []byte("WEBP"))
}

// recordRefusal records an image that could not be stored, with why and when, so it is not
// fetched again until a person's refresh asks (D231 §4); an older image of the kind stays shown.
func (service *Service) recordRefusal(ctx context.Context, want wantedImage, why string) error {
	service.parts.Logger.WarnContext(ctx, "an image was not stored",
		slogx.EventKey, "imageStoreFailed", "itemId", want.itemID,
		"source", want.source, "sourceRef", want.ref.SourceRef, "reason", why)
	return service.record(ctx, want, nil, &refusal{why: why})
}

// recordSkip records an image of a kind the node does not take, an SVG, as refused, so it is not
// fetched again until a person's refresh asks, as a refusal is; but it is no fault of the image's,
// so it is logged at INFO, by its job and item, and reported to no one (the owner, 2026-12-25: "Skip
// svg", "It should still log the skip").
func (service *Service) recordSkip(ctx context.Context, want wantedImage, skipped nodeproto.ArtSkip) error {
	service.parts.Logger.InfoContext(ctx, "an image of a kind not taken was skipped",
		slogx.EventKey, "imageSkipped", "jobId", want.job.ID, "itemId", want.itemID, "skipped", string(skipped))
	return service.record(ctx, want, nil, &refusal{why: "skipped: an image of kind " + string(skipped)})
}

// RecordFailure records a make_artwork_sizes job that failed as its images' own failure (D231 §4,
// §10): each image it named that its item does not hold is recorded as refused, with why, so the
// sweep does not ask for it again until a person's refresh does. A job making sizes on request
// records nothing: the next request asks again.
func (service *Service) RecordFailure(ctx context.Context, job jobs.Job, failure string) error {
	var args artworkJobArgs
	if err := strictjson.Unmarshal([]byte(job.ArgsJSON), &args); err != nil || len(args.SizeNames) > 0 {
		return nil //nolint:nilerr // arguments that cannot be read name no image to record
	}
	for _, ref := range args.Refs {
		want := wantedImage{job: job, itemID: job.ItemID, source: args.ArtworkSource, ref: ref}
		if _, known := shapeOf(ref.Kind); !known {
			continue
		}
		held, err := service.isHeld(ctx, want)
		if err != nil {
			return err
		}
		if !held {
			if err := service.recordRefusal(ctx, want, "given up: "+failure); err != nil {
				return err
			}
		}
	}
	return nil
}

// shapeOf is the shape an artwork kind is cut to.
func shapeOf(kind string) (nodeproto.Shape, bool) {
	switch kind {
	case library.ArtPoster:
		return nodeproto.ShapePortrait, true
	case library.ArtBackdrop, library.ArtStill:
		return nodeproto.ShapeLandscape, true
	case library.ArtLogo:
		return nodeproto.ShapeLogo, true
	}
	return "", false
}

// fetchedSizes are the shape's sizes made when an image is fetched; the rest are made when asked
// for (D212 §3).
func fetchedSizes(shape nodeproto.Shape) []nodeproto.ArtSizeName {
	var names []nodeproto.ArtSizeName
	for _, size := range shape.Sizes() {
		if !size.IsMadeOnRequest {
			names = append(names, size.Name)
		}
	}
	return names
}
