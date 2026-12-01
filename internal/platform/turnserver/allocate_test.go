// SPDX-License-Identifier: AGPL-3.0-or-later

package turnserver

import (
	"net"
	"testing"

	pionturn "github.com/pion/turn/v4"
)

// An allocation is made under the credential the server admits, and refused under any other.
func TestAllocate_SucceedsUnderTheAdmittedCredentialOnly(t *testing.T) {
	t.Parallel()
	const realm = "test-realm"
	packets, err := (&net.ListenConfig{}).ListenPacket(t.Context(), "udp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	key := pionturn.GenerateAuthKey("admitted", realm, "the-password")
	server, err := pionturn.NewServer(pionturn.ServerConfig{
		Realm: realm,
		AuthHandler: func(username, _ string, _ net.Addr) ([]byte, bool) {
			return key, username == "admitted"
		},
		PacketConnConfigs: []pionturn.PacketConnConfig{{
			PacketConn: packets,
			RelayAddressGenerator: &pionturn.RelayAddressGeneratorStatic{
				RelayAddress: net.IPv4(127, 0, 0, 1), Address: "127.0.0.1",
			},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = server.Close() }) //nolint:errcheck // the test's end
	address := packets.LocalAddr().String()
	admitted := Credential{Username: "admitted", Password: "the-password", Realm: realm}
	if err = Allocate(t.Context(), address, admitted); err != nil {
		t.Errorf("the admitted credential: %v", err)
	}
	wrong := Credential{Username: "admitted", Password: "wrong", Realm: realm}
	if err = Allocate(t.Context(), address, wrong); err == nil {
		t.Error("a wrong password allocated")
	}
}
