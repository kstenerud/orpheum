> **ABOUTME:** The plan for a media node on another machine than its core (D891 §5): what is
> built for one machine today, what a second machine needs, and the owner's decisions it waits on.
> The owner took every proposal of §4 (D894).

# Nodes on other machines (2026-12-30)

Where it stands: [status.md](../../status.md), row `separate-nodes`.

[D891](../../decisions/working-notes.md#d891--the-api-and-networking-audits-batch-is-built-whole-a-private-servers-scale-makes-memory-the-first-home-of-small-hot-state)
§5 makes a node on another machine a goal and asks for this plan before anything is built. At a
private server's scale (D891 §1) there are at most ten nodes, so every choice below favours the
simple, by-construction answer over one that scales.

## 1. What is built for one machine

- **Two Unix sockets** (D127, D193 §1): the node dials the core's node socket for its hello,
  report stream, long-poll and results; the core dials the node's **byte socket** for every byte
  of a media file and everything the node makes (D193 §1, the core never opens a file).
- **Each socket asks for a key** made at each start and kept beside it, mode 0600 (D331 §1): the
  socket file's permissions and the key are the whole of the authentication. Nothing on either
  side is reachable from the network.
- **Commands arrive as the answer to the node's poll** (D127 §2), so the dangerous direction,
  core to node (D107), has no network path of its own.
- **A node is known by its configured name** (D207) and enrolled by its hello. Its roots are its
  own configuration, never set by the core (D107 §2).
- **The core and node versions move together:** one binary, one image, and the node's protocol
  (103) is checked at the hello.

## 2. What another machine changes

| Today | On another machine |
| --- | --- |
| The socket file's mode keeps others out | The network reaches the listener: it needs authentication and encryption |
| A key beside the socket, made each start | No shared directory: a secret is established once, at enrolment |
| The hello enrols any node by name | Enrolment is a deliberate act by an admin (D107 §1) |
| The core dials the node's byte socket | The core reaching the node is an inbound connection to the node, which D127 avoids |
| Core and node are always the same version | They are upgraded separately, so the core serves a node one version behind |
| A node's bytes reach a client through the core | They may go straight from the node, when the client can reach it |

## 3. The proposal

1. **Transport: TLS over TCP, the node dialling out**, the same HTTP+JSONL the Unix socket
   carries (D127 §2). One protocol, two carriers: the local install keeps exercising what the
   remote one depends on.
2. **Authentication: a per-node secret made at enrolment**, sent as a bearer token on every
   request, over TLS whose certificate the node pins at enrolment. A secret rather than client
   certificates: no certificate authority to run, rotation is one admin action, and it is the shape
   device pairing already has (D107 §1 asks to reuse D93's).
3. **Enrolment: a pairing code.** The admin presses "Add a node" on the server's machines page and
   gets a one-time code; the node is started with the core's address and the code; its first hello
   trades the code for its secret and the core's certificate fingerprint. A hello without a known
   secret is refused, and the page shows the attempt.
4. **Bytes: the node's byte socket rides the node's own outbound connection.** The core asks for
   bytes over the channel the node opened (one HTTP/2 connection, the core's requests carried as
   streams the node answers), so the node keeps no inbound port. A node that can be reached
   directly may later serve a client itself, by grant (D154), as media-nodes.md foresaw; that is a
   second step, not the first.
5. **A version window for nodes:** the core serves a node of its own node protocol and the one
   before it, the same compatibility-window test (D891 §4) applied to `nodeproto`, so the core is
   upgraded first and a node follows.
6. **Memory first holds** (D891 §2): the core keeps every node's state, secret's hash included, in
   memory, written through to the database.

## 4. The owner's decisions

1. **Bearer secret over pinned TLS, or mutual TLS?** The plan proposes the secret (§3.2).
2. **Should bytes reach a client straight from a node, ever?** It saves the core's upload, which
   matters when the node and the viewer are on one network and the core is not; it costs a grant
   check on the node and a second address for the client to reach. The plan builds the relayed
   path first (§3.4).
3. **How long a version window for nodes?** The plan proposes one node version behind (§3.5).
4. **Is a node across the internet in scope, or only one on the same network as its core?** On one
   network the core's address is stable and no relay is needed; across the internet the node may
   need the hosted relay (hosted-relay.md). The plan assumes the same network first.
5. **Does a remote node keep the confinement it has today** (Landlock, seccomp per run), with its
   own key files, or does its machine's own isolation suffice? The plan keeps it: the node runs
   the same binary.

## 5. The order of the work, once decided

1. Enrolment by code, and a per-node secret, used on the Unix socket too, so the local path
   proves it before TCP exists.
2. The TCP carrier with TLS, behind a node setting; the byte requests carried over the node's
   connection.
3. The node version window and its test.
4. A device-lab walk: a node on a second machine, a film played through it, the node restarted and
   upgraded behind its core.
