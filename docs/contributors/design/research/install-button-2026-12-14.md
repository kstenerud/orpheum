> **ABOUTME:** What an Install button in the client would take, by the Web Install API
> (`navigator.install()` and the `<install>` element): where it works, what it needs of the
> client's manifest, what the browsers without it get, and where the button could go. Research for
> the owner's decision; nothing here is built.

# An Install button by the Web Install API

- **Date:** 2026-12-14.
- **Requested by** the owner, 2026-12-13 ("Next batch: an Install button by the Web Install API"
  in [the plan](../plans/navigation-and-widgets-answers-2026-10-27.md)).
- **Read for it, 2026-12-14:** Microsoft's post of 2026-12-10 on the Edge developers' blog; Chrome's
  guide "Installing web applications" (developer.chrome.com, modern web guidance); the "Intent to
  Ship: Web Install API" thread on blink-dev; the draft at `wicg.github.io/install-element`. What a
  line rests on is said where the sources differ. Nothing was tried on a browser: the sandbox has
  no Chrome of the version that has it by default.

## 1. What the plan's entry asked to look up

| Question | Answer | From |
| --- | --- | --- |
| Is a press required? | Yes. `navigator.install()` needs the press's transient activation and rejects with `NotAllowedError` without it; it must be called directly in the click handler, not after an `await`. The `<install>` element is the browser's own button, so the press is its own. | Chrome's guide |
| Where does it stand as a standard? | A WICG draft, not a W3C recommendation. Shipped in one engine (Chromium). Chrome's own guide marks it "volatile: may change". | the intent thread; Chrome's guide |
| Safari | Opposed: WebKit's standards position 463. | the intent thread |
| Firefox | No signal: Mozilla's standards position 1179 is unanswered. | the intent thread |
| Chrome on Android | Not in this shipment: "Android is planned later", and no plan for Android WebView. | the intent thread |
| Which version | The post says Edge and Chrome 158 and later by default; the intent thread says desktop in milestone 156. The two differ and neither was checked on a browser. | both |
| Desktop systems | Windows, macOS, Linux, ChromeOS. | both |

So of the devices the client runs on, the button would work on a desktop's Chrome and Edge alone.
A Fire TV's Silk, an Android phone, a Chromecast's receiver, an iPhone, an iPad, Safari and Firefox
get nothing from it.

## 2. What the call does

- `navigator.install()` with no argument installs the app of the page's own manifest. With
  `{ manifest, manifestId }` it installs another site's app; that route also passes a
  `web-app-installation` permission.
- The browser shows its own prompt. The promise resolves when the person installs, **or agrees to
  open an app already installed**: the page cannot tell the two apart.
- It rejects with `AbortError` (the person said no, or the browser refused), `DataError` (the
  manifest is missing, not JSON, redirected, or has no `id`), `NotAllowedError` (no press),
  `SecurityError` (a permissions policy or a sandbox forbids it), `InvalidStateError` (in a frame).
- To tell whether the browser has it: `typeof Navigator.prototype.install === "function"`.
- Chrome's guidance: show no button where the call is absent, and never draw one that imitates the
  browser's own.

## 3. What the client lacks today

- **The manifest has no `id`.** `web/apps/web/public/manifest.webmanifest` gives `start_url: "/"`
  and no `id`, and the no-argument call needs one. A browser computes a missing id from
  `start_url`, so `"id": "/"` names the same app a person has already installed from the menu:
  adding it moves nobody's installed app. (Read from Chrome's guide's rule for the computed id; to
  confirm on a browser with the client installed before and after.)
- **Nothing knows the client is installed.** No code reads `display-mode: standalone`. A button
  shown inside the installed app would only offer to open the app it is in, so the button needs
  that reading to hide itself.
- **By the public address the page is the loader's, not the core's** (D308 §2: the loader's page
  runs the client its core serves, at the loader's origin). The manifest that counts there is the
  one the loader's page links, and a search of `orpheum-connect` for a linked web manifest found
  none (a grep, to confirm in a browser's Application panel): if so, the client cannot be
  installed at all by the public address today, by button or by menu, beyond a plain shortcut.
  **Wrong, as checked on 2026-12-14:** the loader serves the client's own built page and files
  (`internal/webclient` there), so its page links `/manifest.webmanifest` and serves it, as the
  public address showed. The grep found nothing because the link is in the client's `index.html`,
  not in the service's code. The loader needs no manifest of its own: the client's `id` is its.

## 4. The second question: whose app is it

An installed app belongs to the origin of its manifest. The plan's entry leaves open whether a
household's installed client belongs to the loader's origin or the core's. The API does not answer
it; it only makes the answer matter sooner, because a button makes installing easy and an app
installed for the wrong origin is one a person must remove by hand.

- **The core's own address:** the app is the client itself and nothing sits between. It works only
  where a browser reaches the core directly with a certificate it trusts.
- **The loader's origin:** one app for a household wherever it is, and the loader is what a person
  opens today. The loader's page then needs a manifest of its own, with an `id`, and staging's
  client origins are one per core (D319), so each household's app is its own there.

**Recommended:** answer this first, and build the button for whichever page a person actually
opens. From the owner's own use (reports come by the public address) that is the loader's.

## 5. Options for the button

1. **Nothing.** The browser's menu stays the one way. No cost; the people who do not find the menu
   stay without.
2. **A button on This device, shown only where it can work.** Hidden where the call is absent,
   where the page is already the installed app, and inside a frame. One line beside it saying what
   installing gives (its own window, its own icon). Never a prompt on arrival: the commenters the
   owner pointed at resent being asked, and Chrome's reviewer raised the same.
3. **As 2, and written steps for the others on the same row:** "Add to Home Screen" for an iPhone
   and an iPad, the browser's menu for Firefox on Android. These are the people the button cannot
   help, and by the reports the owner pointed at they are the ones who do not find the way. Words
   to keep current by hand, per browser.
4. **The `<install>` element in place of the call.** The browser draws and words the button, and
   its fallback content shows elsewhere. Less to build, but the look is not the client's, and its
   own origin trial was said to end at version 153: its state in 158 was not established.

**Recommended: 2 now, 3 when an iPad joins the households.** 2 is small (a manifest line, a
reading of the display mode, one button and its test with the call faked), and helps the desktop
only, which is where the owner and both testers have a Chrome. 3 is where most of the worth is, but
it is wording per browser, the owner's, and no beta household has asked. Neither helps a television:
Silk has no install at all, and that stays so.

## 6. Before building

- Try the call on a desktop Chrome of the shipping version against staging, and read what
  `Navigator.prototype.install` says there: the two sources disagree on the version.
- Confirm that adding `"id": "/"` leaves an already installed client the same app.
- **Checked, 2026-12-14.** Chrome for Testing 159 (stable) has `Navigator.prototype.install` with
  no flag; Chromium 153 does not. For the client's manifest Chrome's DevTools protocol
  (`Page.getAppId`) computes the app id as the origin's `/` and recommends `"id": "/"`, so the
  `id` names the app a browser already computes. Not tried: an installed app before and after, which
  no headless browser here can hold; `VQ492` covers it.
- A test cannot press the browser's prompt: the button's test fakes `navigator.install`, and the
  prompt itself is a `VQ` item for the owner's Mac.
