# A household's own discovery

A household's own discovery lets the people of one household find their server from outside the
house, with no account anywhere else (D603). It runs on a small VPS with a public name, and is the
same `orpheum` program as the server: `orpheum discovery --config <file>`. It serves the web client
at its own name, the issuer, and the server is linked to it from its Remote access page.

Two ways to run it, below: with Docker, by `compose.yaml` here, or the program alone under systemd.
Either way it needs:

- a VPS with a public IPv4 address (Hetzner's smallest plan is enough), and TCP port 443 open to
  everyone in its firewall, with nothing else on the VPS taking it;
- a name pointing at the VPS's address (an `A` record): `discovery.example.org` below; put yours
  everywhere it shows.

Its certificate comes from Let's Encrypt by itself, by TLS-ALPN-01 on port 443, and is renewed while
it runs. Give it an e-mail address in `acme_email`, for Let's Encrypt's notices.

## With Docker

1. Install Docker and its compose plugin on the VPS.
2. Make a folder for it, `/srv/orpheum-discovery`, and in it a folder `state`, owned by the user
   the discovery runs as: `mkdir -p /srv/orpheum-discovery/state && chown 1000:100
   /srv/orpheum-discovery/state`.
3. Copy `compose.yaml` into `/srv/orpheum-discovery`.
4. Write `/srv/orpheum-discovery/discovery.toml`:

   ```toml
   issuer = "discovery.example.org"
   state_dir = "/var/lib/orpheum-discovery"
   listen = ":8443"
   acme_email = "you@example.org"
   ```

5. Write `/srv/orpheum-discovery/.env` holding `DISCOVERY_STATE=/srv/orpheum-discovery/state`.
6. In `/srv/orpheum-discovery`, run `docker compose up -d`, then `docker compose logs`. The first
   start prints a recovery key, once: keep it somewhere safe, off the VPS. It prints the
   discovery's identity too, which the server's Remote access page asks you to compare.
7. Link the server: run `docker compose exec orpheum-discovery orpheum discovery key --config
   /etc/orpheum-discovery/discovery.toml`, and on the server's Remote access page choose **Link
   another way**, type `discovery.example.org`, compare the identity and enter the key it printed.

## The program alone, under systemd

1. Take the `orpheum` program for the VPS's processor from the release image, on any machine with
   Docker: `docker create --name orpheum-copy ghcr.io/kstenerud/orpheum:latest`, then
   `docker cp orpheum-copy:/usr/local/bin/orpheum ./orpheum` and `docker rm orpheum-copy`. Copy it
   to the VPS's `/usr/local/bin/orpheum`.
2. Make a user for it, and its state folder:
   `useradd --system --home /var/lib/orpheum-discovery orpheum-discovery`, then
   `mkdir -p /var/lib/orpheum-discovery && chown orpheum-discovery: /var/lib/orpheum-discovery &&
   chmod 700 /var/lib/orpheum-discovery`.
3. Write `/etc/orpheum-discovery/discovery.toml`:

   ```toml
   issuer = "discovery.example.org"
   state_dir = "/var/lib/orpheum-discovery"
   acme_email = "you@example.org"
   ```

   It listens on port 443, the default.
4. Write `/etc/systemd/system/orpheum-discovery.service`:

   ```ini
   [Unit]
   Description=Orpheum: a household's own discovery
   After=network-online.target
   Wants=network-online.target

   [Service]
   User=orpheum-discovery
   ExecStart=/usr/local/bin/orpheum discovery --config /etc/orpheum-discovery/discovery.toml
   AmbientCapabilities=CAP_NET_BIND_SERVICE
   CapabilityBoundingSet=CAP_NET_BIND_SERVICE
   NoNewPrivileges=true
   ProtectSystem=strict
   ReadWritePaths=/var/lib/orpheum-discovery
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

5. `systemctl daemon-reload && systemctl enable --now orpheum-discovery`, then
   `journalctl -u orpheum-discovery`: keep the recovery key it prints once, off the VPS.
6. Link the server as in step 7 above, with `sudo -u orpheum-discovery orpheum discovery key
   --config /etc/orpheum-discovery/discovery.toml`.

## Your own relay

The same VPS can run the household's own relay beside the discovery (D604). Devices away from home
that cannot reach the server directly, behind a strict network, then reach it through the relay, at
the rate the server's Settings give. It is the same `orpheum` program: `orpheum relay --config
<file>`. It serves TURN by the VPS's IP address, and TURN over TLS (`turns:`) under the discovery's
certificate, at the discovery's name, for a network that lets only TLS out.

Open these ports to everyone in the VPS's firewall, beside the discovery's TCP 443:

| Port | For |
| --- | --- |
| UDP 3478 and TCP 3478 | TURN |
| TCP 5349 | TURN over TLS, and the pairing with the server |
| UDP 49152 to 65535 | the relayed traffic |

With Docker, after the discovery's steps above:

1. Make a folder `relay-state` beside `state`, owned by the same user: `mkdir -p
   /srv/orpheum-discovery/relay-state && chown 1000:100 /srv/orpheum-discovery/relay-state`.
2. Write `/srv/orpheum-discovery/relay.toml`, with the VPS's public IPv4 address:

   ```toml
   mode = "household"
   state_dir = "/var/lib/orpheum-relay"
   public_address = "203.0.113.9"
   listen_tls = ":5349"
   certificate_file = "/var/lib/orpheum-discovery/tls-certificate.pem"
   key_file = "/var/lib/orpheum-discovery/tls-key.pem"
   ```

3. Add these two lines to `/srv/orpheum-discovery/.env`:

   ```sh
   COMPOSE_PROFILES=relay
   RELAY_STATE=/srv/orpheum-discovery/relay-state
   ```

4. Run `docker compose up -d`, then `docker compose logs orpheum-relay`: it starts on the VPS's own
   network, and reads the discovery's certificate from the discovery's state folder, which it never
   writes. Until the discovery has its certificate it pairs and serves TURN, and it serves TURN over
   TLS as soon as the certificate is there.
5. Run `docker compose exec orpheum-relay orpheum relay code --config
   /etc/orpheum-relay/relay.toml`. It prints a code, good once within an hour, and the relay's key's
   fingerprint.
6. On the server's Network page, in **Your own relay**, type `203.0.113.9:5349` in **Relay's
   address** and the code in **Pairing code**, and press **Pair**. Check that the fingerprint the
   section shows is the one step 5 printed.

Within a minute the section says its last test passed, and devices away from home are given the
relay. The server learns the relay's name from its certificate, so nothing else is typed.

Under systemd, the relay is the same: the `relay.toml` above with the folders of that install, run
as the discovery's user, so it reads the certificate in `/var/lib/orpheum-discovery`.

## Back up

Everything the discovery keeps is in its state folder (`/srv/orpheum-discovery/state` with Docker,
`/var/lib/orpheum-discovery` under systemd): its keys, the record of the server it serves, the files
it publishes, and its certificate and Let's Encrypt account. Copy the whole folder off the VPS after
the first start and after linking the server, keeping its files readable by you alone:
`tar -czf discovery-state.tar.gz -C <the state folder> .`, then copy the archive away.

The relay keeps its pairing key and the server's secret in its own state folder
(`/srv/orpheum-discovery/relay-state`): back it up the same way after pairing. Without it, the
relay is paired again with a new code.

Restored on a new VPS under the same name, the discovery is the one the server and every link
already know. Without it, the server must be linked again, and the links people have stop working.

## Update

Keep the discovery at the server's release or newer: a server newer than its discovery may ask it
for what it does not know yet.

- **With Docker:** in `/srv/orpheum-discovery`, run `docker compose pull && docker compose up -d`;
  this updates the relay too.
- **Under systemd:** take the new program as in step 1, copy it over `/usr/local/bin/orpheum`, and
  `systemctl restart orpheum-discovery`.

Back up the state folder first. The certificate needs no step: it is renewed while the discovery
runs.
