// SPDX-License-Identifier: AGPL-3.0-or-later

package turnserver

import (
	"context"
	"fmt"
	"net"

	pionturn "github.com/pion/turn/v4"
)

// Credential is what an allocation is asked for under: a TURN username, its password and the
// server's realm.
type Credential struct {
	Username string
	Password string
	Realm    string
}

// Allocate makes one allocation on the TURN server at server (host:port, over UDP) under
// credential, from this machine, and ends it: whether a relay works from outside, not that its
// process runs, as a relay's self-test (D567 §1) and a core's test of its own relay (the household
// relay plan's §5, flow 3) both ask. The client's retransmissions bound it, to about eight seconds a
// request; ctx ending ends it sooner.
func Allocate(ctx context.Context, server string, credential Credential) error {
	packets, err := (&net.ListenConfig{}).ListenPacket(ctx, "udp", ":0")
	if err != nil {
		return fmt.Errorf("the allocation's socket: %w", err)
	}
	defer func() { _ = packets.Close() }() //nolint:errcheck // the outcome is known
	//nolint:forbidigo // [guard] one standard-library Close, and no logger in reach (D678)
	stop := context.AfterFunc(ctx, func() { _ = packets.Close() }) //nolint:errcheck // to end it
	defer stop()
	client, err := pionturn.NewClient(&pionturn.ClientConfig{
		STUNServerAddr: server, TURNServerAddr: server, Conn: packets,
		Username: credential.Username, Password: credential.Password, Realm: credential.Realm,
	})
	if err != nil {
		return fmt.Errorf("the allocation's client: %w", err)
	}
	defer client.Close()
	if err = client.Listen(); err != nil {
		return fmt.Errorf("the allocation's client: %w", err)
	}
	relayed, err := client.Allocate()
	if err != nil {
		return fmt.Errorf("an allocation on %s: %w", server, err)
	}
	if err = relayed.Close(); err != nil {
		return fmt.Errorf("end the allocation: %w", err)
	}
	return nil
}
