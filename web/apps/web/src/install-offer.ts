// SPDX-License-Identifier: MPL-2.0

/**
 * The browser's offer to install the client, where it makes one by `beforeinstallprompt` rather than
 * having `navigator.install()`: Chrome and Edge on Android, Samsung Internet, and Chrome, Edge and
 * Opera on a computer (docs/contributors/design/research/install-beyond-chrome-2027-01-01.md §1).
 * The offer is kept and its own prompt held back (D715 §4: nothing asks to install but the press),
 * and Install Orpheum web app's press shows it (app-install.ts).
 *
 * The browser makes the offer once its manifest is read and the page engaged, which can be before
 * the page's own part has loaded, so the keeping starts in the page's entry (main.tsx), and this
 * module imports nothing. The offer arrives after the first drawing, so a drawing follows it here
 * (subscribeToInstallOffer), as a drawing reads only state (D650 §3).
 */

/** An offer's prompt: the browser's own, shown once; a second showing is refused. */
export type InstallPrompt = () => void;

let kept: InstallPrompt | undefined;
const listeners = new Set<() => void>();

function tellChanged(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** The event's own `prompt()`, called on it, a refusal or the person's no saying nothing. */
function promptOf(event: Event): InstallPrompt | undefined {
  const prompt: unknown = Reflect.get(event, "prompt");
  if (typeof prompt !== "function") {
    return undefined;
  }
  return () => {
    const asked: unknown = Reflect.apply(prompt, event, []);
    if (asked instanceof Promise) {
      asked.catch(() => undefined);
    }
  };
}

/**
 * Keeps each offer the browser makes at target, the page's window unless another is given, holding
 * back the browser's own prompt of it (its bar on an Android phone's arrival), and forgets it once
 * the client is installed by any way.
 */
export function keepInstallOffers(target: Window = window): void {
  target.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    kept = promptOf(event);
    tellChanged();
  });
  target.addEventListener("appinstalled", () => {
    kept = undefined;
    tellChanged();
  });
}

/** The offer kept now, or undefined where the browser has made none or it is used. */
export function installOffer(): InstallPrompt | undefined {
  return kept;
}

/** Takes the offer kept, which a prompt uses up: the browser makes another if it will. */
export function takeInstallOffer(): InstallPrompt | undefined {
  const taken = kept;
  kept = undefined;
  tellChanged();
  return taken;
}

/** Calls listener whenever the offer kept changes; returns the way to stop. */
export function subscribeToInstallOffer(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
