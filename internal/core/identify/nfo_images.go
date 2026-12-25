// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"context"
	"fmt"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/bounded"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// isOwedProviderImages says whether a film is one its NFO identified in a library of NFO files
// first, then a provider: its details stay its NFO's, and its images are asked of the provider by
// the NFO's id (D849). Without it, a film whose images beside the media were gone had only a
// frame still, however good the id its NFO gave (a beta tester, 2026-12-25).
func isOwedProviderImages(title sqlcgen.GetWorkForMatchRow) bool {
	return title.FollowedSource != nil && *title.FollowedSource == sourceNFO &&
		strings.HasPrefix(title.MetadataSource, "nfo_then_")
}

// settledWithoutSearch is a title's match when it needs no search: nothing in a library of NFO
// files alone, or matched, answered, ambiguous or confirmed since it was queued; the provider's
// images, for a film its NFO identified (D849). It is not settled when the title is to be matched.
func (matcher *Matcher) settledWithoutSearch(
	ctx context.Context, title sqlcgen.GetWorkForMatchRow, provider Provider, known bool,
) (outcome Outcome, isSettled bool, err error) {
	switch {
	case title.MetadataSource == sourceNFO:
		return OutcomeNothingToDo, true, nil
	case isOwedProviderImages(title) && known:
		outcome, err := matcher.fetchProviderImages(ctx, provider, title)
		return outcome, true, err
	case title.FollowedSource != nil || ptr.ValueOrZero(title.IdentificationState) != identificationUnidentified:
		return OutcomeNothingToDo, true, nil
	case !known:
		return "", true, fmt.Errorf("library source %s: no provider client", title.MetadataSource)
	}
	return "", false, nil
}

// fetchProviderImages fetches the provider's answer for a film its NFO identified, by the id the
// NFO gives, and keeps it for its images alone: the film keeps its NFO's details and its match.
// The pass offers the answer's images after those beside the media (nfoProviderImages). An id
// the provider does not have is ErrNoMatch, the film's own failure, asked again by a person's
// look again.
func (matcher *Matcher) fetchProviderImages(
	ctx context.Context, provider Provider, title sqlcgen.GetWorkForMatchRow,
) (Outcome, error) {
	id, err := matcher.idInHand(ctx, provider, title.Kind, title.ID)
	if err != nil {
		return "", err
	}
	if id == "" {
		return "", fmt.Errorf("title %d's NFO gives no id %s has: %w", title.ID, provider.Name(), ErrNoMatch)
	}
	body, err := provider.Fetch(ctx, title.Kind, id)
	if err != nil {
		return "", fmt.Errorf("fetch %s %s: %w", provider.Name(), id, err)
	}
	metadata, err := provider.Parse(title.Kind, body)
	if err != nil {
		return "", fmt.Errorf("read %s %s: %w", provider.Name(), id, err)
	}
	bodyGzip, err := bounded.Gzip(body)
	if err != nil {
		return "", fmt.Errorf("keep the provider's answer: %w", err)
	}
	now := matcher.clock.Now().UnixMilli()
	err = matcher.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.UpsertProviderResponse(ctx, sqlcgen.UpsertProviderResponseParams{
			ItemID: title.ID, Provider: provider.Name(), Part: "", FetchedAtMs: now, BodyGzip: bodyGzip,
		})
	})
	if err != nil {
		return "", fmt.Errorf("store title %d's %s answer: %w", title.ID, provider.Name(), err)
	}
	if len(metadata.Artwork) > 0 {
		matcher.pass.runAfterPassHooks(ctx, Report{NamedImages: []NamedImages{
			{ItemID: title.ID, Source: provider.Name(), Refs: metadata.Artwork},
		}})
	}
	return OutcomeImagesFetched, nil
}

// nfoProviderImages reports the images of the provider's answer kept for a title its NFO
// identified (D849), when the answer is still of the work the NFO names: an NFO edited to another
// id has its answer fetched again, the old one dropped.
func (filer *libraryFiler) nfoProviderImages(ctx context.Context, titleID int64, spec titleSpec) error {
	if spec.source != sourceNFO || !strings.HasPrefix(filer.library.MetadataSource, "nfo_then_") {
		return nil
	}
	providerName := providerOf(filer.library.MetadataSource)
	provider, known := filer.providers[providerName]
	if !known {
		return nil
	}
	bodyGzip, found, err := filer.storedResponse(ctx, titleID, providerName, "")
	if err != nil || !found {
		return err
	}
	body, err := bounded.Gunzip(bodyGzip, maxStoredResponseBytes)
	if err != nil {
		return fmt.Errorf("read title %d's %s answer: %w", titleID, providerName, err)
	}
	metadata, err := provider.Parse(spec.kind, body)
	if err != nil {
		return fmt.Errorf("read title %d's %s answer: %w", titleID, providerName, err)
	}
	if !answersTheNFO(metadata, providerName, spec.ids) {
		err := filer.queries.DeleteProviderResponse(ctx, sqlcgen.DeleteProviderResponseParams{
			ItemID: titleID, Provider: providerName, Part: "",
		})
		if err != nil {
			return fmt.Errorf("drop title %d's %s answer of another work: %w", titleID, providerName, err)
		}
		return nil
	}
	filer.reportImages(titleID, providerName, metadata.Artwork)
	return nil
}

// answersTheNFO says whether a provider's answer is of the work an NFO's ids name: by the
// provider's own id when the NFO gives one, else by its IMDb id.
func answersTheNFO(metadata Metadata, provider string, ids map[string]string) bool {
	if own := ids[provider]; own != "" {
		return metadata.ID == own
	}
	imdb := ids[sourceIMDb]
	return imdb != "" && metadata.IDs[sourceIMDb] == imdb
}
