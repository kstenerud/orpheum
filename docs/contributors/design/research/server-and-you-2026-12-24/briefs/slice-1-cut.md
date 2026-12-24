# Slice 1: cut

**Goal:** System and Needs attention stop reporting that nothing is wrong. No page moves.

- **Rulings:** K3, K4, K15, K16.
- **Depends on:** nothing. **Server work:** none.

## Build

1. System: queue kinds with nothing in them are not drawn, nor the section when all are empty.
2. Passing checks fold into one closed line, "8 checks passed", opening on their names; a check's
   detail opens beneath its name. Those that need the admin stay open, first.
3. The operating system is one line. A media node's own is left out while there is one node on the
   server's build and system. **Leave the full facts in the page, folded, until Copy details exists
   (slice 6)**, so none is lost in between.
4. The encoder trials fold; the verdict above them stays open.
5. Needs attention: a `finding`'s line is the check's name and its `action`, without `detail`; its link
   leads to that check on System. A title is said once: by name while there are few, else as a count.

## Delete

`system-contents.tsx`, `SystemRemoteAccess`, `UpdateSystem`, `MultipathTcpNote`, providers' request
rates, and their words. Keep `isMultipathTcpOn` in the API.

## Tests

- With every queue empty and every check passing, System draws neither a zero nor a check's detail.
- A Needs attention line for a finding whose detail holds a path does not contain that path.
- `system.test.tsx` pins the MPTCP note and the pointer to Network; `system-contents`' users go. Each
  needs `Test-Weakened:` naming its ruling.

## Done when

System on staging is under a third of its baseline height, and nothing that needs the admin is folded.
