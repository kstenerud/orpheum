> **ABOUTME:** Which browsers can install the client as an app, by what API, and what each needs of
> the manifest, as of 2027-01-01: the ground for extending D715's Install button past a desktop's
> Chrome. §1 to §4 are research; §5 says what was built; §6 is a proposal for the owner, not built.

# Installing the client beyond a desktop's Chrome

- **Date:** 2027-01-01.
- **Asked by** the lead, to make Install Orpheum web app (D715) work on more than a desktop's
  Chrome.
- **Read for it, 2027-01-01** (where sources differ, the line says so):
  - caniuse, the `beforeinstallprompt` event, mirroring MDN's data:
    <https://caniuse.com/mdn-api_window_beforeinstallprompt_event>
  - web.dev, "What does it take to be installable?": <https://web.dev/articles/install-criteria>
  - Chrome, "Revisiting Chrome's installability criteria":
    <https://developer.chrome.com/blog/update-install-criteria>
  - WebKit, "WebKit Features in Safari 26.0": <https://webkit.org/blog/17333/webkit-features-in-safari-26-0/>;
    firt.dev, "iOS PWA Compatibility": <https://firt.dev/notes/pwa-ios/>
  - Firefox's release notes, 143 and 150: <https://www.firefox.com/firefox/143.0/releasenotes/>,
    <https://www.firefox.com/firefox/150.0/releasenotes/>; Mozilla's Taskbar Tabs bug:
    <https://bugzilla.mozilla.org/show_bug.cgi?id=1915736>
  - W3C public-webapps, 2026, on `beforeinstallprompt` in the manifest specification:
    <https://lists.w3.org/Archives/Public/public-webapps/2026JanMar/0016.html>
  - Nothing was tried on a device: that is `VQ650`.
- **Builds on:** [install-button-2026-12-14.md](install-button-2026-12-14.md) (the
  `navigator.install()` research behind D715).

## 1. Which browsers install, and by what

| Browser | Install by the page's own press | The API | Else |
| --- | --- | --- | --- |
| Chrome, Edge on a computer (Windows, macOS, Linux, ChromeOS) | yes | `navigator.install()` (Chrome 158 and later by default; D715) and `beforeinstallprompt` | the address bar's install icon |
| Opera on a computer | yes | `beforeinstallprompt` (48 and later) | its menu |
| Chrome on Android | yes | `beforeinstallprompt` (caniuse lists the current 159). `navigator.install()`: "Android is planned later" (the intent to ship), not found shipped | the menu's Add to home screen / Install app |
| Edge on Android, Opera Mobile, UC Browser | yes | `beforeinstallprompt` (Chromium) | their menus |
| Samsung Internet | yes | `beforeinstallprompt` (8.2 and later) | the address bar's install icon, the menu |
| Safari on iPhone and iPad (and every iOS browser, all WebKit) | no | none: WebKit's standards position on the Web Install API is opposed; `beforeinstallprompt` unsupported through Safari 27.4 (caniuse); its place in the specification was still being asked of WebKit in 2026 | Share → Add to Home Screen. Since iOS 26 every site added there opens as a web app by default ("Open as Web App" on), the manifest or no |
| Safari on a Mac (Sonoma and later) | no | none | File → Add to Dock |
| Firefox on a computer | no | none: `beforeinstallprompt` unsupported (caniuse, through 162); no signal on `navigator.install` | On Windows alone, since Firefox 143 (2025-09-16; Microsoft Store installs since 150, 2026-04-21), a site can be pinned as a "web app" (Mozilla's Taskbar Tabs), from the address bar; macOS and Linux have nothing |
| Firefox on Android | no | none | the menu's Add to home screen (Install), which does open the site as an app |
| Silk on a Fire TV, a Chromecast's receiver | no | none | nothing; stays so (the 2026-12-14 research) |

So a press of the page's own button can install the client wherever the browser is Chromium:
`navigator.install()` where it exists, else the prompt of the `beforeinstallprompt` event. WebKit and
Gecko give a page no way at all; their people install from the browser's own menu.

## 2. How `beforeinstallprompt` works, and what it asks of the page

- The browser fires it on `window` when it judges the page installable and the app not installed.
  The page's `preventDefault()` holds back the browser's own promotion (on Android, a bar on
  arrival); the page keeps the event and calls its `prompt()` on a press (it needs the press's
  activation). `prompt()` works once per event; a second call is refused. Its promise, and the
  event's `userChoice`, give `{ outcome: "accepted" | "dismissed" }`.
- `appinstalled` fires on `window` when the app is installed by any way, the browser's menu too.
- It may fire well after the page loads, and it may fire before a lazily loaded part of the page has
  run: a page keeps it from its first script.
- It does not fire in the installed app's own window, nor again for an installed app; after a
  person dismisses the prompt, Chrome may fire it again on a later visit, throttled.
- **Chrome's criteria for it** (web.dev, current): HTTPS; a manifest with `name` or `short_name`,
  icons of 192 and 512 pixels, `start_url`, `display` of `fullscreen`, `standalone`, `minimal-ui`
  or `window-controls-overlay`, and `prefer_related_applications` absent or false; the person has
  pressed the page once and spent 30 seconds on it, at any time; not already installed.
- **A service worker is no longer asked.** Chrome dropped the fetch-handler requirement for the
  menu's install at 108 (Android) and 112 (desktop); its post then said the automatic prompt still
  wanted one, but web.dev's current criteria for `beforeinstallprompt` name no service worker.
  Samsung Internet and Edge follow Chromium. `VQ650` confirms this on the Pixel: if the event never
  fires there, the client lacks a worker with a fetch handler, which is the owner's decision to add.

## 3. What the client's manifest and page have, against that

`web/apps/web/public/manifest.webmanifest`: `id` "/", `name` and `short_name`, `start_url` "/",
`display` "standalone", icons at 192 and 512 PNG plus the SVG, `background_color` and
`theme_color`, no `prefer_related_applications`. `index.html` links it, with `apple-touch-icon`
and a `theme-color`. Every criterion of §2 that is the page's own is met; the client is served
over HTTPS by its public address. **Nothing to change** for Chrome, Edge or Samsung Internet on
Android.

**iOS:** since iOS 26 a site added to the home screen opens as a web app with no tag; before it,
Safari opened it so where the manifest's `display` is `standalone` (read since iOS 11.3) or the
page carries `apple-mobile-web-app-capable`, so the client's manifest already does it. The icon is
`apple-touch-icon`, present. `apple-mobile-web-app-status-bar-style` (how the status bar sits over
the app) and startup images are looks, the owner's to choose; none is needed to install.

## 4. What the page can know

No browser tells a page "installable, but only from the menu", so a page cannot offer steps only
where they would work except by naming the browser from its user agent. A page can tell that it is
already the installed app's window (`display-mode: standalone`, and on iOS `navigator.standalone`).

## 5. What was built (no new decision: D715's mechanism, another API)

Install Orpheum web app, the same button with the same words and the same rules (D715 §2–§4),
now has two routes:

- `navigator.install()` where the browser has it, as before;
- else the prompt of the browser's `beforeinstallprompt` offer, kept from the page's entry
  (`web/apps/web/src/install-offer.ts`, started in `main.tsx`), its own promotion held back (D715
  §4: nothing asks but the press). The button shows once the offer comes, and goes when the press
  uses it up (the browser may offer again) or the client is installed by any way (`appinstalled`).
  Not in the installed app's window nor in a frame, as before.

Proven by `web/apps/web/src/install-offer.test.ts` and the "by the browser's offer" tests of
`web/apps/web/src/this-device.test.tsx`; the browser's prompt itself is `VQ650`, on the Pixel.

## 6. Proposal for the owner: the browsers with no API (not built)

D715 §5 put written steps off "until an iPad joins the households". Where the button cannot help,
the proposal is the same row on This device, in the button's place, a line of text (no button,
nothing that looks like the browser's own), shown only where the user agent names the browser and
the page is not already the installed app:

| Where | The line |
| --- | --- |
| Safari, or any browser, on an iPhone or iPad | "To install Orpheum, tap Share, then Add to Home Screen." |
| Safari on a Mac | "To install Orpheum, choose File, then Add to Dock." |
| Firefox on Android | "To install Orpheum, open Firefox's menu, then Add to home screen." |
| Firefox on Windows | "To install Orpheum, use the web app button in Firefox's address bar." |
| Firefox on macOS or Linux, Silk, a Chromecast | nothing: no install there |

The Chromium browsers need no line: there the button is shown once the browser offers, and before
it offers (the 30 seconds and the press of §2) the row is empty. Costs: five strings to keep current
by hand as browsers rename their menus, and a user-agent reading (device-description.ts has the
means). Each line needs a `VQ` walk on its device; the lead's iPhone covers iOS.
