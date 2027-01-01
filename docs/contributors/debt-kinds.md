> **ABOUTME:** The catalogue of the kinds of technical debt and bad architecture this project has met
> (D918): one card per kind, with how it creeps in, its known cases, the owner's yardstick, how a sweep
> finds it and what holds it now. The technical sweep reads it; it grows with every case found.

# Debt kinds

The owner, 2027-01-01: an audit that "not only finds technical debt and bad architecture, but also
can grow as we discover new ways for technical debt to sneak in". This is what grows. The procedure
that reads it is [technical-sweep.md](technical-sweep.md), and the backlog of found debt is
[code-debt.md](code-debt.md), each row tagged with its kind.

The yardstick behind every card (the owner, 2026-12-08): "I'm not interested in reducing the LOC
count... What I want is an efficient system that doesn't duplicate work, drift implementations, or hurt
the user experience (especially when it comes to responsiveness)." And the reason each card climbs
toward a gate (the owner, 2026-12-16): "Anything that doesn't have a mechanical check on it will be
missed by an LLM."

## How a card grows

**The ratchet.** Each kind is held by one of three things, and climbs them:

1. **A question**: a sweep's reader asks it of the code. It holds only while someone asks.
2. **A count**: `scripts/sweep_counts.py` prints a number, and the sweep compares it with the
   last sweep's. A rising count is a finding, whoever raised it.
3. **A gate**: a lint, a `TestArch_` test or a script in `make check` refuses the case. The count
   that became a gate leaves the count script.

A card says which it is at under **Held by**. A sweep that finds a case of a kind at rung 1 or 2
asks whether the kind can climb, and proposes the count or the gate when it can.

**What adds a case or a kind.** Each of these is read for its kind, and recorded under the card as a
case, or as a new card when no card fits:

- an owner's correction of a design (agent-failures.md, rule 15);
- an agent failure whose cause was the design, not the agent's care;
- a sweep's or an audit's finding;
- a commit that removes debt: its `Debt-Kind:` trailer names the kind (below).

A finding closes with a check that fails if the copy returns, or with the reason why no check can
exist (A130). A card's id is never reused; a kind that proves to be two is split into new ids, and
the old card says where its cases went.

**The trailer.** Every `fix` and `refactor` commit carries `Debt-Kind: K<n>` (several, comma
separated) naming the kinds it removes or whose harm it mends, or `Debt-Kind: none` for a fix that
touches no kind: a slip of logic, a wrong word. `make lint-commits` and the commit-msg hook refuse
one without it, or naming a card this file has not (`scripts/debt_kinds.py`). The history then says
which kinds cost the most fixes, and the sweep counts them (step 3 of the procedure).

**A card's parts.** What it is; how it creeps in; the known cases, cited; the owner's yardstick where
the owner gave one; how a sweep finds it (**Count**, **Trace**, **Measure** or **Question**); and
what holds it now.

## Truth

### K1 — Two owners for one fact

**What:** one fact held in two places, each written by its own code, so that they can disagree: a
value stored twice, a state kept by both ends of a wire, a description and a decision about a
device computed apart.

**Creeps in:** a second place needs the fact and keeps its own copy to save a lookup or a message;
a cache is written as if it were the truth.

**Cases:** D238 (no node.db: the node keeps nothing the core already holds, "nothing is held twice
by design"); D912 and D914 (a device's description versus the decision made from it); D905 (the
castee echoes only what it alone knows); D547.

**Yardstick:** the owner, 2026-12-05, on an external system's truth: "The moment we depart from
that, we start to drift."

**Finds it:** Question: for each stored or cached value, who writes it, and is there a second
writer or a second copy? Trace: what each end of a wire keeps of the other's state.

**Held by:** gate in part: `TestArch_EachTableHasOneWritingPackage`,
`TestArch_OnlyTheQueueWritesWhoHoldsAJob`. Copies outside the database: question.

### K2 — Derived data with no refresh owner

**What:** a value computed from others (a sort key, a search alternate, a queue, a count) with no
one code path that recomputes it when its inputs change.

**Creeps in:** the derivation is written at insert time, and the update path is forgotten.

**Cases:** D161; D231 (the queue is regenerable: it can be rebuilt from what it derives from);
D671 §3.

**Finds it:** Question: audit-checklist item 9 asks it of every derived table and cached value: what
recomputes it, and when?

**Held by:** question.

### K3 — Several writers to one region

**What:** two code paths writing the same rows, the same topic or the same piece of state, each
unaware of the other: their races and their overwrites.

**Creeps in:** a second feature needs to change what the first owns, and writes it directly.

**Cases:** D363 replaced by D671's unique index; D163; D876; D621 §4 (one publisher per topic); D893
(every write through the one owner).

**Finds it:** Count: writers per table and per topic. Question: what else writes this?

**Held by:** gate: `TestArch_EachTableHasOneWritingPackage`, `TestArch_EachEventTopicHasOnePublisher`.

### K4 — Inferring instead of sensing

**What:** code that guesses a state from side signals (a timing, a user agent, a missing reply)
where the thing itself could be asked, or could report it.

**Creeps in:** the direct signal is a change in another component, and the guess is local.

**Cases:** principle §09 (sensors report); principle §13 (state attaches to what you observed);
D912 and D914 (a device says what it is rather than being guessed from its agent string).

**Finds it:** Question: for each branch on a platform, a timing or an absence, is there a report
the code could read instead?

**Held by:** question.

## One way

### K5 — Two mechanisms for one job

**What:** two ways to do the same thing in the running system: two notification paths, two
retry loops, two ways to start a playback.

**Creeps in:** a new need is met beside the old mechanism, not through it, because changing the old
one is a bigger diff.

**Cases:** D621 (three notify mechanisms made into events topics); D903 and D902; D735 and D369;
D343; principle §04 (one way); principle §41 (one way for each interaction).

**Finds it:** Question: for each mechanism the reader meets, does another do its job? Read the
[look-alike watch list](look-alike-watch-list.md) and D229 §2 before reporting one.

**Held by:** gate in part: `dupl`, depguard deny-lists, `check_layout_repeats.py`. The rest:
question.

### K6 — A rule written twice

**What:** one rule (a limit, a format, a policy, a list) stated in two places, often in two
languages, which drift: a Go constant and its TypeScript twin, a server check and a client check.

**Creeps in:** the client needs the rule before it asks the server, and copies it.

**Cases:** the protocol twins (live-welcome.json, together-client.json and their tests, which
guard them); D459.

**Finds it:** Question: for each limit or format the web checks, where does the server say it?
Count: literals the Go and the web share.

**Held by:** gate where a golden or a generated file carries the rule; question elsewhere.

### K7 — A helper bypassed

**What:** the sanctioned helper for a job exists, and code does the job directly: a `.focus()` where
the focus helper is, a bare `browserStorage()` where a typed store is, a `time.Now()` where the clock
is.

**Creeps in:** the direct call is shorter, and the writer did not know the helper.

**Cases:** 36 direct `.focus()` calls and 21 `browserStorage()` calls at the audit of 2027-01-01;
the clock and logger (forbidigo).

**Finds it:** Count: `sweep_counts.py`, per helper.

**Held by:** gate for the clock and the logger (forbidigo); count for the rest.

### K8 — Duplication left "for later"

**What:** a copy seen, and left to be removed "as each file is next touched", which never comes.

**Creeps in:** removing it is out of the change's scope, and a promise costs nothing.

**Cases:** A130. The owner prefers a check now.

**Finds it:** Question: each code-debt.md row older than a month, and each sweep finding left open.

**Held by:** the sweep's ledger (technical-sweep.md), which re-checks every open finding.

## Wire

### K9 — A chatty or over-fetching exchange

**What:** a screen or an action that needs several round trips where one would do, or fetches more
than it shows.

**Creeps in:** each piece of a page gets its own endpoint, and the page calls them in turn.

**Cases:** D723 (three round trips made into one start request); principle §30 (one request before
the person acts); D748 (Trakt); D891 §3 (ETags); D901.

**Yardstick:** the owner, 2026-12-15: one request whose reply "contains the info that the app will
need to lay out the page".

**Finds it:** Trace: each traced flow's requests, in order, with their bytes (technical-sweep.md
step 4).

**Held by:** trace.

### K10 — Polling and background work

**What:** work on a timer where an event would do, or that runs while no one looks: a hidden tab's
polling, a server loop that wakes with nothing to do.

**Creeps in:** a timer is the simplest way to see a change.

**Cases:** D891 §3 (hidden-tab polling stops); D168.

**Finds it:** Count: `setInterval` and timers with no visibility gate; tickers in Go. Trace: what an
idle page requests over a minute.

**Held by:** count.

### K11 — A lost message

**What:** a design that is correct only if every message arrives: a state sent once and never
re-sent, a reply assumed.

**Creeps in:** the happy path is all the tests exercise.

**Cases:** principle §28 (messages get lost); D166; D482; D896.

**Finds it:** Question: for each message that changes state, what happens when it is lost, and
when it arrives twice?

**Held by:** question.

### K12 — A compatibility shim in beta

**What:** code kept to serve an old client, an old config or an old shape, when in beta both ends
change together.

**Creeps in:** a change is made soft to spare a version raise.

**Cases:** D455 (no config compatibility); D895; D786; D910 (a design steering round a version raise
shows the direct form first). The sweep of 2027-01-01: the readers D783 said go "after one release"
(2026-12-22), still there six releases on, in core, the relay, the player, the sdk and the web: a
promise of removal with nothing that keeps it (K17). A file written before the rename and never
rewritten still holds the old key, so removing one needs a rewrite or a check that none remain.

**Finds it:** Question: each `legacy`, `old`, `compat` or fallback branch: who still sends this?
Count: such names, and the readers marked to go after a release.

**Held by:** `check_docs.py` check 8 (a decision that steers round a raise shows its direct form);
question for code.

## Layers

### K13 — The wrong owner of a concept

**What:** a concept held by a layer or tier that is not its owner: policy in a handler, media work
in the core, a session owned by the device that joined it.

**Creeps in:** the code that first needed it wrote it where it stood.

**Cases:** D33 and D193 (the core never runs FFmpeg); D493; D906, D908, D911; D547.

**Yardstick:** the owner, 2026-11-25, on cast session ownership; 2026-12-27: "A seat should exist
outside of any keys".

**Finds it:** Question: per layer, read as its owner would: what here is another layer's?

**Held by:** gate in part (depguard, the architecture map, `TestArch_` layering tests); question.

### K14 — A view that acts

**What:** a component that holds logic, state it does not show, or side effects, instead of showing
state and calling back.

**Creeps in:** the handler is nearest the button.

**Cases:** D844–D847; D913; D895 §1(e).

**Yardstick:** the owner, 2026-12-08: "UI components should be views whose actions can trigger
behaviors".

**Finds it:** Count: the files `scripts/views.allow` lets act, which only shrinks.

**Held by:** gate: `check_views.py`.

### K15 — Steering around a seam

**What:** a design bent to avoid changing an interface, a version or a schema, when the direct form
was cheap.

**Creeps in:** the change to the seam looks bigger than it is.

**Cases:** D908, D909, D910.

**Finds it:** Question: would a greenfield design put this here? (the hindsight reader,
technical-sweep.md step 6).

**Held by:** `check_docs.py` check 8 for decisions; question for code.

### K16 — Code shaped to its tests or its gates

**What:** production code bent to make a test easy or a gate quiet, or a gate's letter met while its
purpose is missed.

**Creeps in:** the test or the gate is in the way, and it is nearer than the design.

**Cases:** A16; A112; principle §42 (a test serves the intended behaviour).

**Yardstick:** the owner, 2026-12-03: "the tests cater to the implementation we intend"; A16: "If
machinery we've set up isn't handling our development use cases properly, then it's time to
redesign the machinery".

**Finds it:** Question: for each test-only seam, export or flag, is it there for the design or for
the test? For each suppression, is its reason true?

**Held by:** question; `make check-test-weakening` for tests bent the other way.

### K17 — A rule that relies on memory

**What:** a rule kept only by prose, where a mechanism could keep it: "remember to", "always call",
"never forget".

**Creeps in:** writing the rule is quicker than building its check.

**Cases:** D200–D202; D456; D678 (pkg/guard); D893; principle §17 (a rule nothing runs).

**Yardstick:** the owner, 2026-12-15: "Anything written as a rule is no guarantee that an LLM will
follow it. The only guarantees are what we enforce mechanically. But those mechanical enforcements
have to be built with care."

**Finds it:** Count: "must", "always", "never", "remember" in doc.go and README invariants with no
test named beside them (`make check-claims` covers named claims).

**Held by:** gate in part: `make check-claims`; question.

### K18 — A second way home, unread

**What:** a flow with two paths to the same end (two exits, two ways a receiver stops, two readings
of one state), built or fixed on one and left unread on the other.

**Creeps in:** the path that was tested is the one that was thought of.

**Cases:** A123; A157; A159.

**Finds it:** Question: for each fix in the hot spots (step 3), what other path reaches the same
state?

**Held by:** question.

### K27 — A file that holds several concerns

**What:** a file grown past one job, whose parts change for different reasons; the sign is its size.

**Creeps in:** the next function goes where its neighbours are.

**Cases:** code-debt.md's `check_revert_red.py` at its ceiling.

**Finds it:** Count: files over check_source.py's warning size, and those allowlisted over its limit.

**Held by:** gate: `check_source.py` refuses a file over its limit unless allowlisted; count for the
warning size.

### K28 — A gate that matches one spelling

**What:** a gate that knows one name for the access it guards, while a wrapper, a sibling helper or
a value taken from a context reaches the same thing under another; the gate passes and guards less
than it says.

**Creeps in:** the gate is written against the code of its day; the next helper is written beside it.

**Cases:** the sweep of 2027-01-01: `storage-through-services.test.ts` sees imports of
`browserStorage` alone, not `tabStorage`, `storageIfAllowed` or `storageThatNeverThrows`, and not the
packages; the views lint's storage reach is the four bare globals, not the wrappers or `storage`
from `useServices`.

**Finds it:** Question: for each gate, what are all the ways to reach what it guards, and does it
match each? Write a case of each way in its test.

**Held by:** question.

## Robustness

### K19 — A swallowed failure

**What:** an error caught and dropped, a promise left floating, a fallback that hides why.

**Creeps in:** the failure "cannot happen", or handling it was out of scope.

**Finds it:** Count: bare `catch {}` and `.catch(() =>` in the web; `_ =` of an error in Go.

**Held by:** gate in part: errcheck, exhaustive, no-floating-promises; count for the rest.

### K20 — A missing bound

**What:** work with no limit on its time, size or lifetime: a read with no cap, a child process
with no timeout, a goroutine with no owner.

**Creeps in:** the input is trusted, or small, today.

**Cases:** the server never goes down: a panic is caught per unit of work. The sweep of 2027-01-01:
the node's client of the core's socket has no timeout, and none of its posts a deadline.

**Finds it:** Count: `io.ReadAll`, `exec.Command` without a context, `subprocess.run` without a
timeout, `http.Client`s built in Go. Question: for each client, what bounds a call whose answer
never comes?

**Held by:** gate for goroutines (`TestArch_NoBareGoStatement`); count for the rest.

### K21 — An authority gap

**What:** an operation reachable by a caller who should not reach it: a handler that trusts its
route, a check made on one path and not another.

**Creeps in:** a new endpoint copies one that was checked somewhere else.

**Finds it:** Question: per new endpoint and message, who may call it?

**Held by:** gate: `TestArch_EveryHandlerChecksTheCallersItsOperationDeclares`.

### K22 — Cost a person waits for

**What:** work between the person's action and what they see: bytes before the first draw, main
thread time on a weak device, a query that scans, a page size raised past its ceiling.

**Creeps in:** the development machine is fast, and the library is small.

**Cases:** D303 (data access); principle §11 (hot-path values are cached); D891 §1 (the assumed
scale: at most 10 nodes and 100 people).

**Finds it:** Measure: the bundle's first-draw bytes; a traced flow's time; `EXPLAIN` of the
queries a hot path runs.

**Held by:** gate in part: `home-imports.test.ts`, page size ceilings, audit-checklist item 23;
measure.

## Drift

### K23 — Naming and unit drift

**What:** one thing named two ways, a name that no longer says what the code does, a value whose
unit its name does not carry.

**Creeps in:** a rename stops at the file being changed.

**Cases:** D227; D459; A8.

**Finds it:** Question: audit-checklist items 7 and 8.

**Held by:** gate for wire units (`TestArch_WireUnitsAreInTheirNames`); question.

### K24 — Documents that no longer say what is true

**What:** a doc comment, a package's invariants, a decision or a status row that says what the code
no longer does.

**Creeps in:** the code changes and the prose beside it does not.

**Finds it:** Question: audit-checklist items 5, 6 and 19.

**Held by:** gate in part: `make check-docs`, `make check-claims`, `make check-status`.

### K25 — Dead code

**What:** code nothing reaches: an export no one imports, a branch no input takes, a flag no one
sets.

**Creeps in:** the caller was removed and the callee was not.

**Finds it:** Count: knip for the web; unused exported Go identifiers.

**Held by:** gate for the web (knip); count for Go.

### K26 — A hardcoded or an untuned value

**What:** a value that ought to be a setting, a token or a named constant, or a guessed value never
revisited with what was learned.

**Finds it:** Question: audit-checklist items 21 and 22. Count: raw colours and sizes outside tokens
(principle §34).

**Held by:** question; the count, once the script has it.
