> **ABOUTME:** A measured trial of CodeGraph (a local code graph offered to coding agents through MCP)
> against this repository, 2027-01-01: what it answered, what it missed, and whether to adopt it.
> Research only; nothing was installed in the repository or in `.claude/`.

# CodeGraph, tried on this repository

- **Date:** 2027-01-01.
- **Asked by** the owner, in the overnight batch of 2027-01-01 (item 1).
- **What:** <https://github.com/colbymchenry/codegraph>, version 1.6.7, MIT. It parses a tree with
  tree-sitter into a SQLite graph of symbols and edges, and answers `callers`, `impact`,
  `affected` (the tests a change reaches) and `explore` (the source a question needs, in one
  answer) from a command line or as an MCP server.
- **How it was run:** built from source with install scripts off, telemetry and update checks off
  (`DO_NOT_TRACK=1`), on a shallow clone of `main` in the sandbox's cache; never in the repository,
  never registered with Claude Code.

## 1. What it cost

| Step | Measured |
| --- | --- |
| First index (`init --local-only`) | 45 s; 5,254 files, 98,517 symbols, 317,040 edges |
| Index on disk | 345 MB |
| `sync` after one edit | 11 s |
| `callers`, `affected` | about 0.2 s each |
| `explore` | 1.3 s; 25 KB of output, about 6,000 tokens |

## 2. What it answered

Each question is one the lead met in the batches of 2027-01-01, answered again by CodeGraph and by
`grep`.

1. **Who reveals a secret (`secrets.Value.Reveal`, D194)?** CodeGraph listed the calling
   functions by name with their files, 20 of 29 shown. `grep` found 18 call sites outside tests.
   Agreed; CodeGraph's answer names the function around each call, `grep`'s does not.
2. **Who calls `keepMembership`?** CodeGraph: 36 callers, tests included. Right, and shorter to
   read than `grep`'s lines.
3. **Who calls `keepScreenAwake`, changed by the screen-lock fix?** CodeGraph: `index.ts`, which
   re-exports it, and its test. **Missed:** `web/apps/web/src/film-stage-video.ts`, the one caller
   in the app, which imports it by the workspace package's name (`@orpheum/player`). `grep` found
   it at once.
4. **Which tests does a change to `wake.ts` reach?** CodeGraph's `affected`: `wake.test.ts` alone.
   `make spot` runs the web tests of what uses it as well, across the workspace packages (on the
   five commits of 2027-01-01 that held it, 314 test files).
5. **How does a subtitle search reach OpenSubtitles, and what happens with no account set?**
   `explore` returned 8 files verbatim, among them the search's fetch, the dialog and the player's
   subtitle drawing, and the OpenSubtitles hash the node computes; **not** the provider client
   (`internal/core/providers/opensubtitles/client.go`) that decides there is no account, the
   question's point.
6. **`ProtocolVersion`:** three definitions share the name; CodeGraph asks for `--file` to narrow
   it, as it should.

## 3. Verdict

**Not adopted now.** Its Go answers were right and quicker to read than `grep`'s, but the two
places it would earn its keep here both fell short:

- **It does not follow a workspace package's imports** (question 3), and the web client is four
  packages importing each other by name. A caller list that silently leaves out the app is worse
  than `grep`, which an agent knows to distrust.
- **`affected` is narrower than `make spot`**, which already runs the tests a change reaches (D279);
  it adds nothing a gate can use.
- **`explore`** spends about 6,000 tokens and missed the file that answered the question, where a
  `grep` for the words of the error message finds it in one call.

The 345 MB index and an 11 s sync per edit would also want re-running after every commit, and a
stale graph answers confidently.

**Worth a second look if** its resolver learns workspace packages (`package.json` `workspaces`
mapped to their `src/`); the question to re-run is 3.
