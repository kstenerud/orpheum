// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ErrNameTaken is returned when a live library already has the name.
var ErrNameTaken = errors.New("a library with that name already exists")

// NodeFolder is a folder on a node, by the node's id.
type NodeFolder struct {
	NodeID int64
	Path   string
}

// NewLibrary is a library to create: its name and kind, the three questions asked at creation
// and never defaulted (D184), and the folders it covers, each on its node, as that node names them;
// they may be on several nodes (file-picker.md §7).
type NewLibrary struct {
	Name            string
	Kind            string // movies, shows or other
	MetadataSource  string // nfo_then_tmdb, tmdb or nfo
	ChangeDetection string // watch, interval or manual
	CheckEveryHours *int64 // kept whatever ChangeDetection is, used for interval; nil: newLibraryDefaultScanEveryHours
	IsWritable      bool
	Folders         []NodeFolder
}

// Create adds a library and its roots. The schema's checks refuse a kind or an answer outside
// the closed sets.
func Create(
	ctx context.Context, database *store.Database, clockSource clock.Clock, newLibrary NewLibrary,
) (int64, error) {
	hours, err := hoursToStart(ctx, nil, newLibrary.CheckEveryHours)
	if err != nil {
		return 0, err
	}
	newLibrary.CheckEveryHours = &hours
	var id int64
	err = database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var createErr error
		id, createErr = create(ctx, queries, clockSource, newLibrary)
		return createErr
	})
	return id, err
}

// hoursToStart is a new library's hours between checks, which every library keeps (D541 §1): those
// asked, or else newLibraryDefaultScanEveryHours as reader reads it, its starting value with no reader.
func hoursToStart(ctx context.Context, reader AdminSettings, asked *int64) (int64, error) {
	if asked != nil {
		return *asked, nil
	}
	if reader == nil {
		return settings.StartingInt(settings.NewLibraryDefaultScanEveryHours), nil
	}
	hours, err := reader.Int(ctx, settings.NewLibraryDefaultScanEveryHours)
	if err != nil {
		return 0, fmt.Errorf("read %s: %w", settings.NewLibraryDefaultScanEveryHours, err)
	}
	return hours, nil
}

// create is Create in the caller's transaction.
func create(
	ctx context.Context, queries *sqlcgen.Queries, clockSource clock.Clock, newLibrary NewLibrary,
) (int64, error) {
	newLibrary.Name = textindex.Line(newLibrary.Name) // a person's text is shown to others (D211 §2)
	err := refuseTakenName(ctx, queries, newLibrary.Name)
	if err != nil {
		return 0, err
	}
	writable := int64(0)
	if newLibrary.IsWritable {
		writable = 1
	}
	id, err := queries.InsertLibrary(ctx, sqlcgen.InsertLibraryParams{
		Name: newLibrary.Name, Kind: newLibrary.Kind, MetadataSource: newLibrary.MetadataSource,
		ChangeDetection: newLibrary.ChangeDetection, CheckEveryHours: ptr.ValueOrZero(newLibrary.CheckEveryHours),
		IsWritable:  writable,
		CreatedAtMs: clockSource.Now().UnixMilli(),
	})
	if err != nil {
		return 0, fmt.Errorf("create library %q: %w", newLibrary.Name, err)
	}
	for _, folder := range newLibrary.Folders {
		err = queries.InsertLibraryRoot(ctx, sqlcgen.InsertLibraryRootParams{
			LibraryID: id, NodeID: folder.NodeID, Path: folder.Path,
		})
		if err != nil {
			return 0, fmt.Errorf("add root %s to library %q: %w", folder.Path, newLibrary.Name, err)
		}
	}
	return id, nil
}

// refuseTakenName refuses a name a live library has (ErrNameTaken); name is as Create stores it.
func refuseTakenName(ctx context.Context, queries *sqlcgen.Queries, name string) error {
	_, err := store.OrNotFound(queries.GetLiveLibraryByName(ctx, name))
	if err == nil {
		return fmt.Errorf("%w: %q", ErrNameTaken, name)
	}
	if !errors.Is(err, store.ErrNotFound) {
		return err
	}
	return nil
}
