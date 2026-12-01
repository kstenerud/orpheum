// SPDX-License-Identifier: AGPL-3.0-or-later

package turn

import (
	"fmt"
	"net/netip"

	"github.com/kstenerud/orpheum/discovery/relaycred"
	"github.com/kstenerud/orpheum/internal/core/secrets"
)

// OwnRelayServer is a household's own relay as an ICE server (D604): its address by IP, over UDP
// and TCP by `turn:`, and, when secured names the relay's TLS listener by the name its certificate
// proves (host:port), over TLS by `turns:` there too (D604 §2, R4), with credential's username and
// its password under the secret the relay made for the household at pairing (relaycred's form, the
// household relay plan's §5). The secret's text is the key, as the relay keeps it. The secret is
// revealed here, where TURN credentials are derived, and nowhere else (D194 §5).
func OwnRelayServer(
	secret secrets.Value, address netip.AddrPort, secured string, credential relaycred.Credential,
) (ICEServer, error) {
	key, err := relaycred.NewSecret([]byte(secret.Reveal()))
	if err != nil {
		return ICEServer{}, fmt.Errorf("the own relay's secret: %w", err)
	}
	username, password, err := relaycred.Make(key, credential)
	if err != nil {
		return ICEServer{}, fmt.Errorf("the own relay's credential: %w", err)
	}
	where := address.String()
	urls := []string{"turn:" + where + "?transport=udp", "turn:" + where + "?transport=tcp"}
	if secured != "" {
		urls = append(urls, "turns:"+secured+"?transport=tcp")
	}
	return ICEServer{
		URLs:        urls,
		Credentials: Credentials{Username: username, Password: password, ExpiresAt: credential.ExpiresAt},
	}, nil
}
