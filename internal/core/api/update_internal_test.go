// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"reflect"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// heldReleases is a server's release check that knows known, and is never checked again.
type heldReleases struct{ known discovery.Release }

func (releases heldReleases) Release() discovery.Release { return releases.known }

func (releases heldReleases) CheckReleaseNow(context.Context) (discovery.Release, error) {
	return releases.known, nil
}

// A release held back until the discovery is updated is said with what it needs and the discovery
// that must be updated, the suggested service or the household's own, and nothing is offered to
// install, a pending fix's command no more than the latest's (D586 §4, §8). The Update page has it
// as a notice of its own, not as an update available; the fix still lacked stays a problem.
func TestUpdate_AReleaseHeldBackIsSaidWithItsDiscoveryAndNothingToInstall(t *testing.T) {
	t.Parallel()
	dependencies := &Dependencies{
		Releases: heldReleases{known: discovery.Release{
			Version: "v0.3.1", Security: &release.Fix{Summary: "a sign-in could be guessed", FixedIn: "v0.3.2"},
			HeldBack: &discovery.HeldBack{Version: "v0.4.0", Needs: release.Needs{"discovery-core": "2"}},
		}},
		Installation: Installation{PublishedImage: "ghcr.io/example/orpheum", Directory: "/srv/orpheum"},
	}
	body := knownUpdateOutput(dependencies).Body
	if body.Latest != "" || body.Command != "" || body.InstallDirectory != "" || body.Security == nil ||
		body.HeldBack == nil || body.HeldBack.Version != "v0.4.0" ||
		!slices.Equal(body.HeldBack.Needs, []string{"discovery-core=2"}) {
		t.Errorf("a release held back: %+v; want it said with what it needs, the fix lacked, nothing to install", body)
	}
	for _, status := range []discovery.Status{
		{Issuer: "https://discovery.example", Name: "Example", DiscoveryRelease: "v0.3.9", IsSuggested: true},
		{Issuer: "https://home.example", DiscoveryRelease: "v0.3.9"},
	} {
		held := heldBackBody(discovery.HeldBack{Version: "v0.4.0"}, status)
		if want := (HeldBackBody{
			Version: "v0.4.0", Needs: []string{}, Issuer: status.Issuer, Name: status.Name, Release: "v0.3.9",
			IsSuggested: status.IsSuggested,
		}); !reflect.DeepEqual(*held, want) {
			t.Errorf("held back at %s: %+v; want %+v", status.Issuer, *held, want)
		}
	}
	want := attentionPage{
		{Kind: attentionUpdateWaits, Version: "v0.4.0"},
		{Kind: attentionSecurityFix, IsProblem: true, Version: "v0.3.2", Detail: "a sign-in could be guessed"},
	}
	if items := updateAttention(dependencies); !reflect.DeepEqual(items, want) {
		t.Errorf("the Update page's items %+v; want %+v", items, want)
	}
}

// A server on a withdrawn release has it as a problem on Updates and backups, its own version and
// why, so the menu's mark and Overview lead its admin to the owner's advice (D852 §2).
func TestUpdate_AWithdrawnReleaseIsAProblemOfTheUpdatePage(t *testing.T) {
	t.Parallel()
	dependencies := &Dependencies{
		Releases: heldReleases{known: discovery.Release{
			Version: "v0.3.1",
			Withdrawn: &release.Withdrawn{Withdrawal: release.Withdrawal{
				Why: "a scan loses watched marks", Advice: release.Advice{Kind: release.AdviceWait},
			}},
		}},
	}
	want := attentionPage{
		{Kind: attentionReleaseWithdrawn, IsProblem: true, Version: "v0.3.1", Detail: "a scan loses watched marks"},
	}
	if items := updateAttention(dependencies); !reflect.DeepEqual(items, want) {
		t.Errorf("the Update page's items %+v; want %+v", items, want)
	}
}
