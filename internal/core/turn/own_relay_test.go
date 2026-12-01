// SPDX-License-Identifier: AGPL-3.0-or-later

package turn_test

import (
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/turn"
)

// A household's own relay is named by `turn:` and its IP, over UDP and TCP (D604 §2), with a
// credential in relaycred's form whose password the relay checks under the paired secret, and never
// the secret itself.
func TestOwnRelayServer_NamesTheRelayByIPWithACredentialUnderThePairedSecret(t *testing.T) {
	t.Parallel()
	const text = "the-paired-secret-of-at-least-thirty-two-bytes"
	expires := time.Date(2026, 12, 1, 20, 15, 0, 0, time.UTC)
	credential := relaycred.Credential{
		ExpiresAt: expires, Role: relaycred.RoleClient, Household: "household-name", Kbps: relaycred.MaxKbps,
	}
	address := netip.MustParseAddrPort("203.0.113.9:3478")
	server, err := turn.OwnRelayServer(secrets.NewValue(text), address, "", credential)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"turn:203.0.113.9:3478?transport=udp", "turn:203.0.113.9:3478?transport=tcp"}
	if !slices.Equal(server.URLs, want) {
		t.Errorf("the URLs = %v; want %v", server.URLs, want)
	}
	parsed, err := relaycred.Parse(server.Credentials.Username)
	if err != nil || parsed != credential {
		t.Errorf("the username %q reads %+v, %v; want %+v", server.Credentials.Username, parsed, err, credential)
	}
	key, err := relaycred.NewSecret([]byte(text))
	if err != nil {
		t.Fatal(err)
	}
	if !relaycred.Matches(key, server.Credentials.Username, server.Credentials.Password) {
		t.Error("the password is not the username's under the paired secret")
	}
	if strings.Contains(server.Credentials.Password, text) || !server.Credentials.ExpiresAt.Equal(expires) {
		t.Errorf("the credential = %+v; want a derived password, expiring with the credential", server.Credentials)
	}
	if _, err = turn.OwnRelayServer(secrets.NewValue("short"), address, "", credential); err == nil {
		t.Error("a secret shorter than a relay secret made a credential")
	}
}

// A household's own relay whose TLS listener proves a name adds `turns:` at that name, over TCP,
// after its `turn:` by IP, with the same credential (D604 §2, the household relay plan's R4).
func TestOwnRelayServer_AddsTURNOverTLSAtTheNameItsCertificateProves(t *testing.T) {
	t.Parallel()
	credential := relaycred.Credential{
		ExpiresAt: time.Date(2026, 12, 1, 20, 15, 0, 0, time.UTC), Role: relaycred.RoleClient,
		Household: "household-name", Kbps: relaycred.MaxKbps,
	}
	server, err := turn.OwnRelayServer(secrets.NewValue("the-paired-secret-of-at-least-thirty-two-bytes"),
		netip.MustParseAddrPort("203.0.113.9:3478"), "relay.example.org:5349", credential)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"turn:203.0.113.9:3478?transport=udp", "turn:203.0.113.9:3478?transport=tcp",
		"turns:relay.example.org:5349?transport=tcp",
	}
	if !slices.Equal(server.URLs, want) {
		t.Errorf("the URLs = %v; want %v", server.URLs, want)
	}
}
