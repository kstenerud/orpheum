> **ABOUTME:** What published experts and teams say about splitting a React client into views, behaviours and platform primitives, and about sharing it with React Native; tested against the components-as-views proposal.
> **ABOUTME:** Read before turning that proposal into rules or lint. Research for the owner, not a decision.

# Components as views: what the experts say

Status: research for the owner, not a decision. Date: 2026-12-08.

The proposal under test is [components-as-views-2026-12-08.md](components-as-views-2026-12-08.md);
the React Native (RN) study it leans on is
[audit-shared-clients-2026-12-08.md](audit-shared-clients-2026-12-08.md) (§4.1 and §5). The
owner's words: "UI components should be views whose actions can trigger behaviors, but shouldn't
be manipulating or reaching for things themselves."

How to read the evidence. A quotation in "double quotes" is copied from the page named beside it,
fetched today; its text is kept in the sandbox cache (`/yoloai/cache/research-components/`).
"Paraphrase" marks my summary of a source. "Inference" marks my own reasoning, not a source's.
"From the audit" marks a claim the sibling audit made that I did not re-check.

## Summary

1. **Is views / behaviours / primitives the right split?** Yes in substance, and the experts'
   name for the mechanism is the custom hook. React's own docs send effects, timers and
   subscriptions into named hooks, and Dan Abramov withdrew his old two-file "container and
   presentational" split in favour of hooks. Where they draw the line differently: none of them
   requires one hook per screen, and several say a component may call a data hook wherever it
   needs the data. Adobe's design system splits a primitive further: platform-free state, a
   platform behaviour hook, and the drawing.
2. **May a view keep its own state?** Yes, unanimously: open or closed, the text being typed, a
   hover. The line the experts draw is between "UI state" and "server cache"; this document adds,
   by inference, two more tests for a TV: state that must outlive the view, and state both apps
   must behave the same on, belong to a behaviour.
3. **What shares with RN?** Models and plain logic share whole. Query hooks share, with a small
   per-platform setup. Screen hooks share if they hold no DOM. Screens' markup, styling,
   navigation's chrome, TV focus, long lists and video do not share without a cross-platform
   element layer, and the teams who went furthest still wrote lists and video natively.
4. **One contract, two implementations, screens written once?** The `x.web.tsx` / `x.native.tsx`
   contract is a standard, recommended pattern for widgets (a dialog, a menu). Writing *screens*
   once needs a shared vocabulary of elements underneath (react-native-web, React Strict DOM or
   Tamagui), and each of those is a poor fit here. For a team of one on old Fire TV sticks, the
   evidence favours sharing behaviours and writing each screen's thin markup twice, with the
   contract used for the handful of complex widgets.
5. **Enforcement.** Most of the tooling is already installed: eslint-plugin-react-hooks 7.1.1 with
   the React Compiler's rules, @eslint-react's leak rules, per-file `no-restricted-*` blocks, and
   dependency-cruiser. Two gaps: those React rules run on `.tsx` files only, so the hooks the
   proposal moves logic into (`use-*.ts`) are not checked; and the lint still bans
   `@tanstack/react-query`, which the dependency allowlist admitted today.
6. **Where the proposal should change.** Keep the ban on effects in views. Let views create refs
   and pass them on, but not touch `.current`. Let a view call any named behaviour hook, at any
   depth, instead of exactly one screen hook. Split each primitive into shared state plus a
   platform part. Drop "screens written once" as a goal. Extend the React lint to `.ts` hooks. The
   revised rules are in §7.

## 1. Is this the split experts recommend?

**React's own documentation.** React treats an effect as the exception, not a tool for views:

- "Effects are an escape hatch from the React paradigm. They let you “step outside” of React and
  synchronize your components with some external system like a non-React widget, network, or the
  browser DOM. If there is no external system involved […] you shouldn’t need an Effect."
  (https://react.dev/learn/you-might-not-need-an-effect)
- And where the effect should go: "whenever you write an Effect, consider whether it would be
  clearer to also wrap it in a custom Hook. […] Wrapping it into a custom Hook lets you precisely
  communicate your intent and how the data flows through it."
  (https://react.dev/learn/reusing-logic-with-custom-hooks)
- A limit on those hooks: "Keep custom Hooks focused on concrete high-level use cases. Avoid
  creating and using custom “lifecycle” Hooks that act as alternatives and convenience wrappers for
  the useEffect API itself" (same page). So `useMount(fn)` is out; `useOnlineStatus()` is in.
- Rendering must be pure: "Side effects should not run in render, as React can render components
  multiple times to create the best possible user experience."
  (https://react.dev/reference/rules/components-and-hooks-must-be-pure)
- "Thinking in React" builds the static version first, from props, and adds state only for
  "interactivity, that is, data that changes over time"
  (https://react.dev/learn/thinking-in-react).

Paraphrase: React's docs never name a "view" layer, but their direction is the proposal's: a
component draws from props and state, and anything that synchronises with the outside world is a
named hook.

**Dan Abramov withdrew the hard split.** His 2015 article "Presentational and Container
Components" carries a note added in 2019: "I don’t suggest splitting your components like this
anymore. If you find it natural in your codebase, this pattern can be handy. But I’ve seen it
enforced without any necessity and with almost dogmatic fervor far too many times. The main reason
I found it useful was because it let me separate complex stateful logic from other aspects of the
component. Hooks let me do the same thing without an arbitrary division."
(https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0, read through the Wayback
Machine because Medium refused the fetch.) The same article had said presentational components
"Rarely have their own state (when they do, it’s UI state rather than data)."

Inference: his objection is to a mandatory pair of files per component, not to separating logic.
The proposal asks for logic in hooks, which is what he moved to. The warning to heed is the word
"dogmatic": the rule should be about what a view reaches for, and should not demand a
`FooView`/`FooContainer` pair.

**TkDodo (TanStack Query maintainer), 2021.** He argues against the old split for data: "Should a
reusable Button component do data fetching? Probably not. Does it make sense to split your
Dashboard into a DashboardView and a DashboardContainer that passes data down? Also, probably not."
And on calling the query hook where data is needed: "as long you call the query with the same key
in two different places, they will get the same data" and the library "will also deduplicate
requests" (https://tkdodo.eu/blog/react-query-as-a-state-manager). Dated, but the library's model
has not changed.

**Headless components (Adobe React Aria / React Stately).** Adobe splits each widget into three:
React Stately, "A library of React Hooks that provides cross-platform state management", which
"only provides state management, with no assumptions about the DOM or other view systems"
(https://github.com/adobe/react-spectrum/blob/main/packages/react-stately/README.md); React Aria's
DOM behaviour hooks; and the rendering, which spreads the hook's props on its own element: the
React Aria page shows `let {gridProps} = useCalendarGrid(props, state);`
(https://react-spectrum.adobe.com/react-aria/why.html). A hook that must reach the element takes
the component's ref: the documented signature is `useButton(props: AriaButtonOptions<ElementType>,
ref: RefObject<any>)` (https://react-spectrum.adobe.com/react-aria/useButton.html). Their architecture page, which described
the layers in full, is gone (404 today); not fetched.

Inference: this is the proposal's split applied *inside* a primitive. The platform-free state is
the part RN can share; only the DOM behaviour hook is web-only.

**The RN community's name: the view-model hook.** Amanda Gama (DEV, 2026-05-12): "A custom hook
that owns state and exposes commands is a ViewModel. The “binding” is React's render cycle", and
"If you can't render a component with arbitrary props because it does its own fetching, you've
fused the View and ViewModel without meaning to." She also warns: "A folder structure with views/,
viewmodels/, and models/ doesn't make a codebase MVVM if half the screens still call fetch
directly. Folders are documentation. Lint rules and review are enforcement."
(https://dev.to/aoligama/mvc-mvp-mvvm-in-react-native-what-survives-the-trip-4cg4). One
practitioner's post, not a firm's guidance; my search found nothing on this from Callstack,
Infinite Red or Software Mansion.

**Teams that share web and RN.**

- **Bluesky** (React Native, Expo, web through react-native-web). Their contributor guide: "Use
  file extensions for platform-specific implementations. The bundler resolves them automatically -
  just import the base path normally, never a conditional `require()`", preferring a directory with
  `index.tsx`, `index.web.tsx`, `index.native.tsx` "so the shared surface reads as one “macro”
  module". Components "Should be platform-agnostic when possible", server state lives in
  `src/state/queries/` as TanStack Query hooks, and "This codebase uses React Compiler, so **don't
  proactively add `useMemo` or `useCallback`**."
  (https://github.com/bluesky-social/social-app/blob/main/AGENTS.md, undated, current.)
- **Discord**, 2018: "React and Flux make up our web front-end tech stack. Therefore we can easily
  leverage over nearly all of the business logic (i.e. stores and libraries) […] from web to iOS";
  their chat list, the core view, used a native `UITableView` "for smooth scrolling performance"
  (https://discord.com/blog/why-discord-is-sticking-with-react-native). Old; search results report
  a November 2026 plan to leave RN, from third-party coverage only, not verified.
- **Shopify**, 2025: shared TypeScript and React "opens up new opportunities to share code between
  web and mobile", but the post reports shared *skills*, not shared screens; and on shared
  foundations: "It wasn’t worth investing in creating those shared foundations at the time either
  because we were still learning how to build apps in RN."
  (https://shopify.engineering/five-years-of-react-native-at-shopify, 2025-01-13.)
- **Meta (React Strict DOM)**: see §4.

**Where they draw the lines differently from the proposal** (inference from the above):

- Nobody mandates one hook per screen. React says hooks should be "concrete high-level use cases";
  TkDodo and Bluesky call query hooks wherever the data is needed.
- Nobody bans a view from calling hooks; they ban it from reaching past them.
- Design systems split the primitive further (state, platform behaviour, drawing) than the
  proposal's single "primitive may touch the page".

## 2. A view's own state

All the sources agree that a view may keep state that is only its own:

- Kent C. Dodds splits state into two buckets: "Server Cache - State that's actually stored on the
  server" and "UI State - State that's only useful in the UI for controlling the interactive parts
  of our app (like modal isOpen state)", adding "We make a mistake when we combine the two."
  (https://kentcdodds.com/blog/application-state-management-with-react, 2020.) His colocation
  rule: "Place code as close to where it's relevant as possible"
  (https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster, 2019).
- React's docs: a component with "some local state" is "uncontrolled"; "each component usually has
  some mix of both local state and props", and "for each piece of state, there is a specific
  component that holds that piece of information"; "Instead of duplicating shared state between
  components, lift it up to their common shared parent"
  (https://react.dev/learn/sharing-state-between-components). And: "Avoid redundant state", "Don’t
  mirror props in state" (https://react.dev/learn/choosing-the-state-structure).
- Abramov 2015: presentational components' own state is "UI state rather than data".

**Where the line falls.** The sources give one test: is it server data, or UI? For a TV client I
would add two (inference):

- **Must it outlive the view?** Focus memory per page, the scroll a row returns to, the playback
  position: these survive unmounting, so they are behaviour (the audit already puts focus memory
  in the model).
- **Must both apps behave the same?** If the phone and the TV must agree on it (which episode is
  next, what Back does), it is behaviour, or it drifts.

So: open or closed, the text being typed, which tab of a dialog is showing: view state. The search
the typed text triggers, a debounce, anything saved: behaviour.

## 3. What shares cleanly with RN, layer by layer

| Layer | Shares? | Evidence |
| --- | --- | --- |
| Models, pure logic | Yes, whole | Discord shared "nearly all of the business logic"; the audit counts the SDK about 85% portable already. |
| Server-state hooks (TanStack Query) | Yes, plus a setup file per platform | TanStack's RN page: online status through `onlineManager` with NetInfo, and "Instead of event listeners on window, React Native provides focus information through the AppState module" (https://tanstack.com/query/latest/docs/framework/react/react-native). Bluesky does exactly this. |
| Screen and view-model hooks | Yes, if they name no DOM | Inference from the above; the audit's `app-hooks` package. |
| Screens' markup | Only with a shared element layer | Bluesky writes screens once by using RN's elements on the web (react-native-web); Meta does it the other way round (React Strict DOM). Without one, `<div>` and `<View>` differ. |
| Primitives (dialog, menu, list, input) | Same contract, two implementations | Bluesky's `index.web.tsx`/`index.native.tsx`; zeego: "Radix UI on Web", "Native elements on iOS/Android (where possible)", "Same API cross-platform" (https://github.com/nandorojo/zeego). |
| Styling and tokens | Tokens yes, styles no | Bluesky shares a token system (ALF) with `web()`/`native()` helpers. RSD and Tamagui share styles only by moving them into JavaScript. |
| Navigation | The route model, not the navigator | Expo Router allows `.web.tsx` layouts "only if a non-platform version also exists. This ensures that routes are universal across platforms for deep linking" (https://docs.expo.dev/router/advanced/platform-specific-modules/). |
| TV focus | The model, not the engine | See below. |
| Long lists | No | Discord went native for its chat list (2018). |
| Video | No | The audit keeps native Media3 on Android. |

**TV focus.** react-native-tvos says focus is mostly handled for you: "`Pressable`,
`TouchableHighlight` and `TouchableOpacity` will "just work" on both Apple TV and Android TV"
(https://github.com/react-native-tvos/react-native-tvos, README). The cross-platform library
react-tv-space-navigation says of itself: "if you don’t require web support, **using the native
react-native-tvos solution might be a better fit**"
(https://github.com/bamlab/react-tv-space-navigation). Norigin's library lists RN on Android TV
as supported (https://github.com/NoriginMedia/Norigin-Spatial-Navigation). Inference, agreeing with
the audit §4.2: share the focus *model* (containers, memory, arrival, Back), and let each platform
keep its own *engine*: the web's geometric engine, RN's native one.

**Old TV hardware.** Amazon's developer account measured RN's New Architecture against the old on a
"Fire TV Stick HD running Fire OS 7.6" at "an average of ~1000ms improvement", rendering a card
1500 times (https://dev.to/amazonappdev/how-does-react-natives-new-architecture-affect-performance-1dkf,
2025-02-06). Inference: every layer of indirection between a screen and native elements costs most
on exactly the devices the owner targets.

**What teams regretted.** Abramov: the split "enforced without any necessity and with almost
dogmatic fervor". Shopify: building shared foundations before they knew the platform was not worth
it. Discord: web and iOS on different versions of shared dependencies caused "non-obvious problems
which leads to time-consuming investigation". From the audit, not re-checked: Callstack's report of a
Samsung TV app on react-native-web with unstable navigation, rebuilt in RN.

## 4. One contract, two implementations, screens written once?

**For widgets: yes, it is the standard pattern.** React Native's docs: "When your platform-specific
code is more complex, you should consider splitting the code out into separate files", and "You can
also use the .native.js extension when a module needs to be shared between NodeJS/Web and React
Native but it has no Android/iOS differences. This is especially useful for projects that have
common code shared among React Native and ReactJS"
(https://reactnative.dev/docs/platform-specific-code). Bluesky and zeego do exactly this.

**For whole screens: only on top of a shared element layer.** A screen written once must contain
neither `<div>` nor `<View>`. The options:

- **react-native-web.** Screens in RN's elements, turned into DOM on the web. Bluesky ships it. Its
  own author now writes that this approach "is misaligned with the broader React ecosystem and the
  web platform" (Nicolas Gallagher, https://nicolasgallagher.com/one-react-for-web-and-native/,
  2025-11-24). It would mean rewriting the web client's views and its plain CSS.
- **React Strict DOM.** Screens in a strict subset of HTML and CSS-in-JS, turned into RN elements
  on native. Its maintainer, February 2025: "React Strict DOM is already used in production at Meta
  to render web components using React Native on VR for Facebook and Instagram"
  (https://github.com/facebook/react-strict-dom/discussions/270). Its docs: "React Strict DOM is
  under development. Not all capabilities are available on native yet"
  (https://react.github.io/react-strict-dom/learn/). On npm its latest release is 0.0.55, of
  2026-01-09 (checked today). I found nothing on TV focus in its documentation, and no production
  TV use. It requires its own style API (`css.create`), where the web client today bans CSS-in-JS.
  The audit adds, from a discussion it did not open, that the project has "gone quiet"; not
  verified here.
- **Tamagui.** "universal styling and UI components for React", with an optimising compiler
  (https://tamagui.dev/docs/intro/introduction). A second styling system; the audit already
  recommends against it.
- **Expo DOM components** (`'use dom'`): web components run inside a native web view, for
  "incremental migration" (https://docs.expo.dev/guides/dom-components/). Props must be
  serialisable and "Native actions are always asynchronous". Inference: a web view on a Fire TV
  stick is the slow path; at most for a rarely used page.
- **Our own element layer** (a `Box`, `Text`, `Pressable` with two implementations each).
  Inference: this is a private react-native-web, and Shopify's lesson says not to build such
  foundations before knowing the platform.

**Recommendation for a team of one, TV first, old hardware** (inference from all of the above, and
the same answer as the audit's §4.1): share the behaviours whole; write each screen's markup twice,
kept thin; use the one-contract, two-implementations pattern for the complex widgets both apps
need (focus container, rail or list, dialog, menu, text entry, the video surface). The screen hook's
return type is then the real contract between the two screens. When the UI settles and the RN
client exists, revisit whether a shared element layer has matured.

## 5. Enforcement: what exists, what experts use

Read today in `web/eslint.config.js` and `web/package.json` (not changed):

| Tool | State here |
| --- | --- |
| eslint-plugin-react-hooks 7.1.1, `recommended` | On, for `apps/**/*.tsx` only. It includes the React Compiler's checks: "React Compiler diagnostics are automatically surfaced by this ESLint plugin, and can be used even if your app hasn’t adopted the compiler yet" (https://react.dev/reference/eslint-plugin-react-hooks): `purity`, `refs`, `set-state-in-effect`, `set-state-in-render`, `immutability`, `globals`, `static-components`, all errors. |
| The same plugin's `no-deriving-state-in-effects` | Present in the installed plugin, not in `recommended`, not documented on react.dev; treat as experimental. |
| @eslint-react `strict-type-checked` | On for `.tsx`: `web-api-no-leaked-event-listener`, `-timeout`, `-interval`, `-fetch`, `-resize-observer`, `-intersection-observer` (warnings, which `--max-warnings 0` makes failures). |
| Per-file `no-restricted-globals` / `-properties` / `-syntax` / `-imports` | On: `fetch` and `WebSocket` outside the SDK, `.focus()` outside `focus-navigation.ts`. Flat config's per-glob blocks are how a per-kind rule would be written. |
| dependency-cruiser 18.4.0 | On (`npm run deps:check`); the boundaries tool, so eslint-plugin-boundaries is not needed. |
| eslint-plugin-react-you-might-not-need-an-effect | Not installed. Version 1.4.0, published 2026-12-03. Its README lists Docusaurus, Primer, Sentry and Clerk as users. |
| React Compiler | Not on. React's docs support turning it on gradually: "compilationMode: 'annotation' to only compile components and hooks that explicitly opt in with the "use memo" directive" (https://react.dev/learn/react-compiler/incremental-adoption). |

**Two findings.**

1. **The React rules do not see `.ts` hooks.** The block that turns on `react-hooks` (and
   @eslint-react's) has `files: ["apps/**/*.tsx"]`. The proposal moves effects, timers and refs
   into `use-*.ts` files, which then get neither the rules of hooks nor the compiler's checks.
   Inference, not verified: this may be why the compiler declined about 30 components and hooks
   that the lint had passed.
2. **The lint still bans TanStack Query.** `alternativeLibraries` maps `@tanstack/react-query` to
   "the app's useResource", while `deps/npm.allow` admitted it today. Step 2 of the proposal cannot
   start until the owner changes the lint.

Inference on the you-might-not-need-an-effect plugin: in views it is redundant once views hold no
effects at all; in behaviour hooks it would catch derived state kept in an effect. It is a new
dependency (the owner's decision) and too new to adopt under the two-week rule.

## 6. Where the proposal should change

1. **Effects banned in views: keep.** It is stricter than React's docs, which allow an effect in
   any component, but it is their own advice made mechanical: an effect means an external system,
   and an external system gets a named hook. The escape is cheap (write `useScrollIntoView`), so
   the ban does not force contortions. Abramov's warning applies to demanding file pairs, which
   this does not.
2. **Refs: refine.** React's docs: refs are for "managing focus, scroll position, or calling
   browser APIs that React does not expose" (https://react.dev/learn/manipulating-the-dom-with-refs);
   React Aria's hooks take the component's ref as an argument (`useButton(props, ref)`). So a view may
   create a ref and pass it to an element or a hook; it may not read or write `.current`. "Writes
   no ref" alone would forbid the headless pattern.
3. **One screen hook per screen: soften.** `useFilmPage(id)` as the only door is the
   container/view split by another name, and the experts quoted above warn against it (TkDodo's
   Dashboard example; Abramov). A single hook for a whole page also re-renders the whole page on
   every change, unless the compiler is on (inference). Better: a view may call any named
   behaviour hook, at any depth (`useFilm(id)`, `useWatchedToggle(id)`); a screen hook is optional,
   for composing them when a screen needs it. The query library makes repeated calls free.
4. **Views never import the query library or the SDK; they call named hooks.** The query's key, its
   freshness and its setup then live in one behaviour file both platforms share (Bluesky's
   `state/queries/`). This tightens the proposal, which only bans "the SDK's client".
5. **Primitives: split them.** Following Adobe: each primitive is (a) a platform-free state hook,
   shared; (b) a platform behaviour part, `.web.ts` or `.native.ts`; (c) the drawing. The
   allowance to touch the page covers (b) only. The list stays short and generic, as the proposal
   already says.
6. **Drop "screens written once" as a goal for now** (§4). The proposal's §3 says the primitives
   are "the files React Native gets its own twin of", which is right; it should not be read as
   promising that screens above them are shared.
7. **Extend the React lint to `.ts` hooks** before step 2, and add the @eslint-react leak rules
   there, or the logic moved out of views escapes the checks it had.
8. **Add `requestAnimationFrame`, `matchMedia`, storage and `ResizeObserver` to the view ban**;
   the proposal's list names timers and storage but a pattern lint needs each name.
9. **Order of work: add a step 0**, the owner's lint changes (findings 1 and 2 of §5), before the
   baseline.

## 7. Recommended rules

**Views** (`*.tsx` outside the primitives list):

- Draw from props, from their own state, and from named behaviour hooks; derive values while
  drawing rather than storing them.
- Keep state that is only theirs (open or closed, typed text, the visible tab).
- May create a ref and pass it to an element or a hook; never read or write `.current`.
- Call actions in event handlers.
- Never: `useEffect`, `useLayoutEffect`, `useInsertionEffect`; timers and animation frames;
  `addEventListener`; `document`, `window`, `navigator`, storage, `matchMedia`, observers;
  `@orpheum/sdk`'s client or `@tanstack/react-query`; `.focus()`.

**Behaviours** (`*.ts`, hooks named `use-*.ts`):

- Own the server, storage, timers, sockets, the player, the cast session, focus memory.
- Each hook serves one concrete use; no lifecycle wrappers (`useMount`). Screen hooks optional.
- No JSX. Platform-free unless named `.web.ts` or `.native.ts`, with one shared exported type.
- Linted by the same React rules as views.

**Primitives** (a short list in the lint configuration):

- Generic: no films, no server. A props type in a shared file.
- State in a platform-free hook; the platform part in a `.web` or `.native` file; the drawing.
- Only the platform part touches the page.

**Holding it:** the lint per kind of file, the shrinking baseline, the compiler on per directory
as each comes clean, all as the proposal says; and the shared focus specs and RN build of the
audit's §5 for drift between the two apps.

## 8. Open questions for the owner

Answered by the owner, 2026-12-08, each as recommended, and 4 with a yes: D647.

1. Share behaviours and write each screen's markup twice, with a shared contract only for complex
   widgets (recommended; the audit's §4.1 agrees)? Or aim for screens written once, which needs
   react-native-web, React Strict DOM or our own element layer?
2. May a view call any named behaviour hook at any depth (recommended), or only its screen's one
   hook?
3. May a view create and pass a ref, never touching `.current` (recommended)?
4. The lint changes are gates: extend the React rules to `.ts` files, and lift the TanStack Query
   ban for behaviour files only. Yes?
5. Leave out eslint-plugin-react-you-might-not-need-an-effect for now (recommended), and revisit it
   for behaviour hooks later?

## Sources

Fetched today; text cached under `/yoloai/cache/research-components/`.

- React: https://react.dev/learn/you-might-not-need-an-effect,
  https://react.dev/learn/reusing-logic-with-custom-hooks,
  https://react.dev/learn/thinking-in-react,
  https://react.dev/reference/rules/components-and-hooks-must-be-pure,
  https://react.dev/learn/choosing-the-state-structure,
  https://react.dev/learn/sharing-state-between-components,
  https://react.dev/learn/manipulating-the-dom-with-refs,
  https://react.dev/reference/eslint-plugin-react-hooks,
  https://react.dev/learn/react-compiler/introduction,
  https://react.dev/learn/react-compiler/incremental-adoption (current docs, React 19.3).
- Dan Abramov, "Presentational and Container Components", 2015, note of 2019:
  https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0 (via the Wayback Machine).
- Kent C. Dodds: https://kentcdodds.com/blog/application-state-management-with-react (2020),
  https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster (2019).
- TkDodo: https://tkdodo.eu/blog/react-query-as-a-state-manager (2021).
- TanStack Query on RN: https://tanstack.com/query/latest/docs/framework/react/react-native.
- React Native: https://reactnative.dev/docs/platform-specific-code;
  react-native-tvos README: https://github.com/react-native-tvos/react-native-tvos.
- Expo: https://docs.expo.dev/guides/building-for-tv/, https://docs.expo.dev/guides/dom-components/,
  https://docs.expo.dev/router/advanced/platform-specific-modules/.
- Adobe: https://github.com/adobe/react-spectrum/blob/main/packages/react-stately/README.md,
  https://react-spectrum.adobe.com/react-aria/why.html,
  https://react-spectrum.adobe.com/react-aria/useButton.html.
- React Strict DOM: https://github.com/facebook/react-strict-dom/discussions/270 (2025-02),
  https://react.github.io/react-strict-dom/learn/, the npm registry (0.0.55, 2026-01-09);
  Nicolas Gallagher, https://nicolasgallagher.com/one-react-for-web-and-native/ (2025-11-24).
- Bluesky: https://github.com/bluesky-social/social-app/blob/main/AGENTS.md.
- Discord: https://discord.com/blog/why-discord-is-sticking-with-react-native (2018).
- Shopify: https://shopify.engineering/five-years-of-react-native-at-shopify (2025-01-13).
- Amanda Gama: https://dev.to/aoligama/mvc-mvp-mvvm-in-react-native-what-survives-the-trip-4cg4
  (2026-05-12).
- Amazon: https://dev.to/amazonappdev/how-does-react-natives-new-architecture-affect-performance-1dkf
  (2025-02-06).
- TV focus: https://github.com/bamlab/react-tv-space-navigation,
  https://github.com/NoriginMedia/Norigin-Spatial-Navigation.
- Others: https://github.com/nandorojo/zeego, https://tamagui.dev/docs/intro/introduction,
  https://github.com/NickvanDyke/eslint-plugin-react-you-might-not-need-an-effect.

**Not fetched or not verified:** Adobe's React Spectrum architecture page (404); Callstack, Infinite
Red and Software Mansion writing on view-model hooks (none found); Callstack's Samsung TV case and
the React Strict DOM "gone quiet" discussion (cited only as the audit's); Discord's 2026 move away
from RN (third-party reports only); the gitnation talk on RN for TV (fetch failed).
