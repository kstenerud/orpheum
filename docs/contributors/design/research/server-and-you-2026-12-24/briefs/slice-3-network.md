# Slice 3: network

**Goal:** one page for how the server is reached, at home and away, linked or not.

- **Rulings:** K40–K44, K54. **Mockups:** `network`, `network-unlinked`.
- **Depends on:** slice 2. **Server work:** none.
  *Filed 2026-12-24: the fit report adds the at-home flag on `/me` (K43), [the plan](../../../plans/server-and-you-2026-12-24.md) §3.*

## Build

1. At home: the address in each of its states (learned, set, guessed, unknown), with Change.
2. Away, not linked: Connect, the invitation's sentence, Link another way with its whole flow. Welcome
   leads here on first run; the page must make sense to someone who has seen nothing else.
3. Away, linked: the household and the address to open, one sentence on how it is reached, and the
   warnings of K42 above everything else.
4. Upload speed, the router's port, "Let me administer from away" (K43).
5. Connection details: ports and the router (with fell back and Restart), Check from outside, the
   certificate, identity, keys, fingerprint, networks and path counts, your own relay while none is
   paired, Change this server's key, Leave.
6. The link to the Orpheum account, moved from Server's list.

## Delete

From System: `SystemAddressAtHome`, `SystemNetwork`, `SystemReachability`, the certificate. From Account:
`AdminAway`. From Settings' short page: upload speed and the router's port.

## Watch

- Nothing in K42 may be inside something closed. Write that as a test over every warning state.
- Leave and Change key are dangerous actions (`dangerous-actions.test.ts` lists them).
- The away switch is refused away from home; say where to change it.
- Docs: the System lines about the house's network, ports and the router in `install.md` and
  `setup-problems.md`, and the compose files' comments.

## Tests

One for each state in 1–3 and each warning in K42; the away switch from home and from away;
`system-network`, `system-address-at-home`, `system-reachability` and `account` tests move with their
parts.

## Done when

System says nothing about the network, and a person following the install guide can link a new server
from this page alone.
