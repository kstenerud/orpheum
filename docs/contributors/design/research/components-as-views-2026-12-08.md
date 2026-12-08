> **ABOUTME:** A proposal for making the web client's components views: what they reach for today, the three kinds of file proposed, the lint that would hold it, and the order of work.
> **ABOUTME:** Research for the owner, not a decision. Counts are at "build(deps): size-limit is not taken up, the page ceilings being held by the build's own test".

# Components as views

Status: the owner agreed in principle (2026-12-08) and asked for expert opinion, which is in
[components-as-views-expert-opinion-2026-12-08.md](components-as-views-expert-opinion-2026-12-08.md):
its §7 revises the rules of §3 below. Step 1 of §5 is built: `make check` runs
`scripts/check_views.py`, and `scripts/views.allow` lists the 165 files that reach today.

The owner, 2026-12-08: "UI components should be views whose actions can trigger behaviors, but
shouldn't be manipulating or reaching for things themselves."

## 1. What the components reach for today

Counted by a pattern search over `web/apps/web/src/*.tsx` without its tests, so approximate: a
pattern sees a call, not who it serves.

| | Files |
| --- | --- |
| Draw markup | 243 |
| Reach for nothing | 97 |
| Hold an effect (`useEffect`, `useLayoutEffect`; 240 effects in all) | 93 |
| Call the server (`api.GET`, `client.POST`, …) | 64 |
| Touch the page (`document`, `window`, `navigator`, `addEventListener`) | 54 |
| Write a ref (`x.current = …`; 102 writes) | 35 |
| Start a timer or a frame | 25 |
| Call the server and touch the page or a timer, in one file | 11 |

Six in ten of the files that draw also do something else. The heaviest: `cast-receiver.tsx`,
`popover.tsx`, `alphabet-rail.tsx`, `loader-main.tsx`, `player-overlay.tsx`, `film-player.tsx`,
`live.tsx`, `page-controls.tsx`, `up-next.tsx`, `remote-pad.tsx`, `list-box.tsx`.

The React Compiler, tried the same day, says the same from the other side: it declined about 30
components and hooks for reading a ref while rendering or changing a value after render, and 15
unit tests failed on what it did compile. A component that only draws what it is given compiles
without either.

## 2. What it costs

- **Work done twice.** 64 files each ask the server themselves, so two parts of a page that need
  one answer ask twice, and each keeps its own loading and failure states.
- **Drift.** The same behaviour written in each component that needs it (a timer that hides a
  control, a listener for a key) is changed in one and not the others.
- **Responsiveness.** A component that reads a ref or changes a value while rendering cannot be
  memoised, by hand or by the compiler, so it draws again whenever its parent does.
- **No sharing with React Native.** A component that names `document` runs on the web alone; the
  screen it sits in cannot be written once (audit-shared-clients-2026-12-08.md §5).
- **Tests that need a browser.** A view of props is tested by giving it props. A component that
  reaches needs the thing it reaches for, faked or real.

## 3. The proposal: three kinds of file

1. **Views.** Every screen and every part of one. A view takes what it shows and the actions it
   offers as props, or from one hook named at its top. It holds no effect, timer, listener or
   server call, writes no ref, and names no `document`, `window`, `navigator` or storage. State that
   is only the view's own (is this row open) stays in it.
2. **Behaviours.** Models and hooks (`*.ts`, `use-*.ts`), which own the server, storage, timers,
   sockets, the player and the cast session. A screen's hook answers what the view shows and the
   actions it may trigger: `const { film, play, markWatched } = useFilmPage(id)`. Server reads go
   through TanStack Query here, which is what makes one answer serve every asker.
3. **Primitives.** The few components whose job is the platform itself: `popover.tsx`,
   `list-box.tsx`, `alphabet-rail.tsx`, the focus layer, the video element's holder. They may touch
   the page, because measuring and focusing is what they are for. They take props in the shared
   form, know nothing of films or the server, and are the files React Native gets its own twin of.

The allowance for primitives is the part to watch: it must stay a short named list, or it becomes
where everything goes.

## 4. What would hold it

A prose rule is followed unevenly (principles §17), so:

- **A lint**, by kind of file: in a view, `useEffect`, `useLayoutEffect`, timers, `addEventListener`,
  `document`, `window`, `navigator`, storage, the SDK's client and a write to `.current` are errors.
  The primitives are a list in the lint's configuration; a behaviour is any `*.ts` file.
- **A baseline that only shrinks**: the 146 files that break the rule today are listed, a new file
  cannot join the list, and a listed file that comes clean is removed. This is how the page
  ceilings and the tests-read-code check already work.
- **The React Compiler as the second check**, turned on per file as each comes clean, and for the
  whole client once the list is empty.

## 5. The order of work

Each step is a batch that passes the gate alone and changes nothing a person sees.

1. The lint and its baseline. From then on nothing new breaks the rule.
2. Server calls out of components, into screen hooks on TanStack Query: 64 files, the largest win
   for work done twice, and the step that most needs care with loading and failure states.
3. The primitives named and given the shared props (with the React Native test client's first
   screen, which shows whether the contract holds on both sides).
4. Effects, timers and listeners out of the remaining views, the heaviest files first; the player's
   overlay and the cast remote last, being the most entangled.
5. The compiler on for the whole client.

## 6. For the owner

1. Is §3 the rule as meant: three kinds, with primitives the one place a component touches the
   page? Or is the rule stricter (no component touches the page at all; primitives too take it from
   a hook)?
2. May a view keep state that is only its own (open or closed, the text being typed)?
   Recommended: yes.
3. The lint with a shrinking baseline as the first step? Recommended: yes.
4. Does this go ahead of the React Native test client, or beside it? Recommended: step 1 and 2
   first; step 3 with the test client.
