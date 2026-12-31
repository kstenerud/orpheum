// SPDX-License-Identifier: MPL-2.0

// The lint gate for web/. Every rule here is named, with its reason, in
// docs/contributors/standards/typescript.md. `npm run lint` allows zero warnings, so a rule is
// either an error or off; nothing is advisory.

import eslintComments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import eslintReact from "@eslint-react/eslint-plugin";
import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import unicorn from "eslint-plugin-unicorn";
import globals from "globals";
import tseslint from "typescript-eslint";

const testFiles = ["**/*.test.{ts,tsx}"];
// Playwright loads its config, its global setup and a reporter by their default export.
const toolingFiles = [
  "*.{js,cjs,ts}",
  "*/*/vite.config.ts",
  "e2e/playwright.config.ts",
  "e2e/server.ts",
  "e2e/test-lock.ts",
  "e2e/timings.ts",
  "e2e/acceptance.config.ts",
  "e2e/acceptance-server.ts",
];
const sdkFiles = ["packages/sdk/**", "packages/sdk-web/**"];

// One library per job (standards/typescript.md, "Dependencies"). Each entry names what to use
// instead, so the error message is the fix.
const alternativeLibraries = [
  ["axios", "the generated SDK client in @orpheum/sdk (openapi-fetch)"],
  ["ky", "the generated SDK client in @orpheum/sdk (openapi-fetch)"],
  ["got", "the generated SDK client in @orpheum/sdk (openapi-fetch)"],
  ["superagent", "the generated SDK client in @orpheum/sdk (openapi-fetch)"],
  ["node-fetch", "the generated SDK client in @orpheum/sdk (openapi-fetch)"],
  ["cross-fetch", "the generated SDK client in @orpheum/sdk (openapi-fetch)"],
  // The server's state is the app's own hooks' (D648): TanStack Query was tried and fitted one of
  // the three only as a cache.
  ["swr", "the app's useResource (apps/web/src/use-resource.ts)"],
  ["react-query", "the app's useResource (apps/web/src/use-resource.ts)"],
  ["@tanstack/react-query", "the app's useResource (apps/web/src/use-resource.ts)"],
  ["lodash", "the standard library (Array, Object, structuredClone)"],
  ["lodash-es", "the standard library (Array, Object, structuredClone)"],
  ["underscore", "the standard library (Array, Object, structuredClone)"],
  ["ramda", "the standard library (Array, Object, structuredClone)"],
  ["moment", "Intl.DateTimeFormat and Date; server-formatted values where possible"],
  ["dayjs", "Intl.DateTimeFormat and Date; server-formatted values where possible"],
  ["date-fns", "Intl.DateTimeFormat and Date; server-formatted values where possible"],
  ["luxon", "Intl.DateTimeFormat and Date; server-formatted values where possible"],
  ["uuid", "crypto.randomUUID()"],
  ["classnames", "a template literal or array join"],
  ["clsx", "a template literal or array join"],
  ["jquery", "React and the DOM"],
  ["redux", "React state, context, and the app's useResource for server state"],
  ["@reduxjs/toolkit", "React state, context, and the app's useResource for server state"],
  ["zustand", "React state, context, and the app's useResource for server state"],
  ["mobx", "React state, context, and the app's useResource for server state"],
  ["jotai", "React state, context, and the app's useResource for server state"],
  ["recoil", "React state, context, and the app's useResource for server state"],
  ["styled-components", "a plain CSS file with custom properties"],
  ["@emotion/react", "a plain CSS file with custom properties"],
  ["@emotion/styled", "a plain CSS file with custom properties"],
  ["tailwindcss", "a plain CSS file with custom properties"],
  ["react-intl", "react-i18next (D51)"],
  ["@lingui/react", "react-i18next (D51)"],
  ["video.js", "hls.js through @orpheum/player"],
  ["shaka-player", "hls.js through @orpheum/player"],
  ["plyr", "hls.js through @orpheum/player"],
  ["libass-wasm", "jassub through @orpheum/player"],
  ["jest", "vitest"],
  ["mocha", "vitest"],
  ["chai", "vitest's expect"],
  ["sinon", "a hand-written fake, or vitest's vi.fn at a boundary"],
  ["enzyme", "React DOM in happy-dom, as apps/web/src/test-dom.tsx renders"],
].map(([name, instead]) => ({ name, message: `Use ${instead} instead.` }));

const bannedImportPatterns = [
  {
    group: ["**/packages/*/src/**", "@orpheum/*/src/**", "**/apps/*/src/**"],
    message: "Import a workspace package by its name (@orpheum/sdk), never by its src/ path.",
  },
  {
    regex: String.raw`(^|/)(utils?|helpers?|common|misc|shared)(\.[jt]sx?)?$`,
    message: "No utils/helpers/common modules: name the module for what it holds.",
  },
];

// Server calls go through @orpheum/sdk only (audit §7 item 5).
const networkGlobals = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map((name) => ({
  name,
  message: `Talk to the server through @orpheum/sdk; ${name} is allowed only in packages/sdk.`,
}));

const noDefaultExport = {
  selector: "ExportDefaultDeclaration",
  message: "Use a named export: the name at the import site then matches the definition.",
};
const noEnum = {
  selector: "TSEnumDeclaration",
  message:
    "Use a union of string literals; enums emit runtime code and number enums accept any number.",
};
// D204: the built client reads no environment; what it needs comes from the server.
const noImportMetaEnv = {
  selector: 'MemberExpression[object.type="MetaProperty"][property.name="env"]',
  message:
    "The web client reads no environment (D204); take the value from the server through @orpheum/sdk.",
};
// Every focus the app gives goes through focus-navigation.ts, which decides what a focus shows (the
// architecture audit of 2026-12-05, item 11: 36 direct calls went round the helpers, each a place a
// ring fix was missed).
const noDirectFocus = {
  selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name="focus"]',
  message:
    "Give focus through focus-navigation.ts (focusWithTheBrowsersRing, focusAfterNoPress, focusAndShow), never by .focus() directly.",
};
// Fakes over mocks (standards/testing.md §5): our own modules are never vi.mock'ed; the code under
// test takes its dependency as a parameter instead.
const noMockOfOwnModules = {
  selector: String.raw`CallExpression[callee.object.name="vi"][callee.property.name=/^(mock|doMock)$/] > Literal.arguments:first-child[value=/^(\.|@orpheum\/)/]`,
  message: "Pass a hand-written fake as a parameter; never vi.mock our own modules.",
};
// A browser-mode test waits on a condition, never on a guess at the machine's speed (test audit
// 2026-12-12, T6; standards/testing.md): a count of frames or a fixed sleep passes on a fast machine
// and fails on a slow one. One that is not a guess (it proves nothing happens, or waits out the
// product's own timer) says so in its disable comment's description.
const noGuessedWait = {
  selector:
    "CallExpression:matches([callee.name=/^(requestAnimationFrame|setTimeout)$/], [callee.property.name=/^(requestAnimationFrame|setTimeout)$/])",
  message:
    "Wait on a condition (expect.poll, measuredAtRest in test-at-rest.ts), not on a frame or a sleep; if this one is not a guess at the machine's speed, disable the rule on its line and say why.",
};
// Until react-i18next lands (D51), user-visible text may not be written inline in JSX.
const noInlineUserText = {
  selector: String.raw`JSXText[value=/\p{L}/u]`,
  message: "User-visible text goes through the translation layer (D51), never inline in JSX.",
};
const noInlineAccessibleText = {
  selector:
    "JSXAttribute[name.name=/^(aria-label|aria-description|title|alt|placeholder)$/] > Literal",
  message: "User-visible text goes through the translation layer (D51), never inline in JSX.",
};
// cut-a §5.2: the server's message is an English note for developers; a person is told what went
// wrong by its code, through problemText, in their language.
const noServerMessageShown = {
  selector:
    "MemberExpression[object.type='MemberExpression'][object.property.name='error'][property.name='message']",
  message:
    "The server's message is a note for developers (cut-a §5.2): throw ApiProblem and show problemText's words.",
};
// D51: text in a JSX expression is as visible as text in JSX.
const noInlineExpressionText = {
  selector: String.raw`:matches(JSXElement, JSXFragment) > JSXExpressionContainer > Literal[value=/\p{L}/u], :matches(JSXElement, JSXFragment) > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/\p{L}/u]`,
  message: "User-visible text goes through the translation layer (D51), never inline in JSX.",
};

// What the web page's sources may not import, beyond what every app's may not (the blocks below).
const webPaths = [
  ...alternativeLibraries,
  {
    name: "@orpheum/sdk/playback-report",
    importNames: ["sendReport"],
    message:
      "A page's playback session reports (openPlaybackSession, @orpheum/player); an app posts no play report of its own.",
  },
  {
    name: "@orpheum/sdk/together-connection",
    importNames: ["createTogetherConnection"],
    message:
      "Hold the page's one connection of the membership through session-connection.ts (D759); a connection made here shows as one more device.",
  },
];

export default tseslint.config(
  {
    // Generated code (the OpenAPI client, later) is regenerated, never edited, so never linted.
    ignores: [
      "**/node_modules/",
      "**/dist/",
      "**/.tsbuild/",
      "**/coverage/",
      "packages/sdk/src/gen/",
    ],
  },
  { linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "error" } },

  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  eslintComments.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        // As tsconfig.base.json has it, so consistent-generic-constructors leaves an exported
        // property's written type where the compiler asks for it.
        isolatedDeclarations: true,
      },
      globals: { ...globals.browser },
    },
    plugins: { unicorn },
    rules: {
      // Suppressions must say why; a blanket disable is never allowed.
      "@eslint-community/eslint-comments/require-description": ["error", { ignore: [] }],
      "@eslint-community/eslint-comments/no-unlimited-disable": "error",
      "@eslint-community/eslint-comments/disable-enable-pair": ["error", { allowWholeFile: false }],

      // Types are the first gate: no escape hatches.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-expect-error": "allow-with-description",
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-check": false,
          minimumDescriptionLength: 10,
        },
      ],
      "@typescript-eslint/strict-boolean-expressions": [
        "error",
        { allowString: false, allowNumber: false, allowNullableObject: true },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],
      "@typescript-eslint/explicit-module-boundary-types": "error",
      // isolatedDeclarations (tsconfig.base.json) has the compiler say which exports need their
      // type written: an exported regular expression does, so a rule calling it inferable cannot hold.
      "@typescript-eslint/no-inferrable-types": "off",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/prefer-readonly": "error",

      // Promises: nothing floats, nothing is passed where a void callback is expected.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/only-throw-error": "error",
      "@typescript-eslint/prefer-promise-reject-errors": "error",
      "@typescript-eslint/return-await": ["error", "always"],

      // Names say what a thing is.
      "@typescript-eslint/naming-convention": [
        "error",
        {
          selector: "default",
          format: ["camelCase"],
          leadingUnderscore: "forbid",
          trailingUnderscore: "forbid",
        },
        { selector: "import", format: ["camelCase", "PascalCase"] },
        { selector: "variable", format: ["camelCase", "PascalCase", "UPPER_CASE"] },
        { selector: "function", format: ["camelCase", "PascalCase"] },
        { selector: "parameter", format: ["camelCase"], leadingUnderscore: "allow" },
        { selector: "typeLike", format: ["PascalCase"] },
        { selector: "enumMember", format: ["PascalCase"] },
        {
          selector: ["objectLiteralProperty", "typeProperty"],
          format: null,
          modifiers: ["requiresQuotes"],
        },
        {
          selector: [
            "variable",
            "parameter",
            "classProperty",
            "typeProperty",
            "parameterProperty",
            "accessor",
          ],
          types: ["boolean"],
          format: ["PascalCase"],
          prefix: ["is", "has", "can", "should", "was", "did", "will", "needs", "allows", "shows"],
        },
        { selector: "variable", modifiers: ["destructured"], format: null },
      ],
      "unicorn/name-replacements": [
        "error",
        {
          checkFilenames: true,
          replacements: {
            props: false,
            ref: false,
            refs: false,
            env: false,
            dev: false,
            db: false,
          },
        },
      ],
      "unicorn/filename-case": ["error", { case: "kebabCase" }],

      // Low complexity, enforced.
      complexity: ["error", 10],
      "max-depth": ["error", 3],
      "max-lines": ["error", { max: 800, skipBlankLines: false, skipComments: false }],
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
      "max-params": ["error", 3],
      "max-nested-callbacks": ["error", 3],
      "no-nested-ternary": "error",
      "no-else-return": ["error", { allowElseIf: false }],

      // One way to do each thing.
      "no-restricted-imports": [
        "error",
        { paths: alternativeLibraries, patterns: bannedImportPatterns },
      ],
      "no-restricted-globals": ["error", ...networkGlobals],
      "no-restricted-properties": [
        "error",
        ...["window", "globalThis", "self"].map((object) => ({
          object,
          property: "fetch",
          message:
            "Talk to the server through @orpheum/sdk; fetch is allowed only in packages/sdk.",
        })),
      ],
      "no-restricted-syntax": ["error", noDefaultExport, noEnum, noImportMetaEnv, noDirectFocus],
      "no-console": "error",
      "no-alert": "error",
      eqeqeq: ["error", "always"],
      curly: ["error", "all"],
      "no-param-reassign": ["error", { props: true }],
      "prefer-const": "error",
      "no-var": "error",
      "object-shorthand": "error",
    },
  },

  // An app posts no play report: its playback session does, in @orpheum/player
  // (playback-assembled-once.md phase 6, §5 Q4). A test may send one, to hear the core's answer.
  {
    files: ["apps/**/*.{ts,tsx}"],
    ignores: testFiles,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...alternativeLibraries,
            {
              name: "@orpheum/sdk/playback-report",
              importNames: ["sendReport"],
              message:
                "A page's playback session reports (openPlaybackSession, @orpheum/player); an app posts no play report of its own.",
            },
          ],
          patterns: bannedImportPatterns,
        },
      ],
    },
  },

  // The web page makes its Watch Together connections in session-connection.ts alone: the server
  // counts each socket as a device, so a part that made its own showed as one more (D759). The rule
  // above, repeated, as a later block replaces a rule's options whole.
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: [...testFiles, "apps/web/src/session-connection.ts"],
    rules: {
      "no-restricted-imports": ["error", { paths: webPaths, patterns: bannedImportPatterns }],
    },
  },

  // The menus read and choose a track through the target's tracks alone (D903 §1–§3): a menu that
  // reached the page's tracks or switched a track itself would bypass the one place a choice is made
  // only by a person and a choice of the playing track does nothing. The rules above, repeated.
  {
    files: [
      "apps/web/src/player-menus.tsx",
      "apps/web/src/audio-and-subtitles-menu.tsx",
      "apps/web/src/cast-remote-choices.tsx",
      "apps/web/src/target-menus.tsx",
      "apps/web/src/over-video-menu.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...webPaths,
            {
              name: "./player-tracks-context.ts",
              importNames: ["PlayerTracksContext"],
              message:
                "A menu reads the target's tracks (PlaybackTarget.tracks, D903 §1), never the page's tracks context.",
            },
            {
              name: "@orpheum/player",
              importNames: ["playTrackChosen", "chooseSoundInPlace", "setAudioRendition"],
              message:
                "A menu chooses a track through target.tracks' choose (D903 §3), which does nothing for the track already playing; it never switches one itself.",
            },
          ],
          patterns: bannedImportPatterns,
        },
      ],
    },
  },

  // A test renders under the real input layer only through withInputLayer, so that a change to the
  // layer reaches the tests of input and focus and not every test that renders a screen
  // (dependency-graph-audit-2026-12-20.md, step 5). The rules above, repeated.
  {
    files: ["apps/web/src/test-*.{ts,tsx}"],
    ignores: [...testFiles, "apps/web/src/test-input-layer.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...webPaths,
            {
              name: "./input-layer.tsx",
              message:
                "A test helper renders under the input layer through withInputLayer (test-input-layer.tsx) alone, so a change to the layer reaches only the tests that ask for it.",
            },
          ],
          patterns: bannedImportPatterns,
        },
      ],
    },
  },

  // React: apps only. Packages stay framework-free by dependency-cruiser; these rules only apply
  // where JSX can appear.
  { ...eslintReact.configs["strict-type-checked"], files: ["apps/**/*.tsx"] },
  eslintReact.configs["disable-conflict-eslint-plugin-react-hooks"],
  {
    // The rules of hooks hold where a hook is written, which is a behaviour file (*.ts) as much as
    // a component: the views rule moves the effects there (the owner, 2026-12-08).
    files: ["apps/**/*.ts", "apps/**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      "react-hooks/exhaustive-deps": "error",
      "react-hooks/incompatible-library": "error",
      "react-hooks/unsupported-syntax": "error",
    },
  },
  {
    // The behaviour files that broke the rules of hooks when the rules first read them (2026-12-08),
    // each with the rules it broke. The list only shrinks: use-request, use-resource and use-pages
    // go as the server's state moves to TanStack Query.
    files: [
      "apps/web/src/use-pages.ts",
      "apps/web/src/use-request.ts",
      "apps/web/src/use-resource.ts",
    ],
    rules: {
      "react-hooks/exhaustive-deps": "off",
      "react-hooks/immutability": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/refs": "off",
    },
  },
  { files: ["apps/web/src/seek-ahead.ts"], rules: { "react-hooks/refs": "off" } },
  { files: ["apps/web/src/play-opened.ts"], rules: { "react-hooks/set-state-in-effect": "off" } },
  {
    // useVitest (test-service-worker.ts) is no hook: it hands the worker's tests their test library.
    files: ["apps/web/src/sw.test.ts"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    files: ["apps/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        noDefaultExport,
        noEnum,
        noImportMetaEnv,
        noDirectFocus,
        noInlineUserText,
        noInlineAccessibleText,
        noInlineExpressionText,
        noServerMessageShown,
      ],
    },
  },
  { ...jsxA11y.configs.strict, files: ["apps/**/*.tsx"] },
  {
    // D188: every focusable element has an accessible name. The strict preset leaves these off.
    files: ["apps/**/*.tsx"],
    rules: {
      "jsx-a11y-x/control-has-associated-label": [
        "error",
        {
          depth: 3,
          ignoreElements: ["audio", "canvas", "embed", "input", "textarea", "tr", "video"],
          ignoreRoles: ["grid", "listbox", "menu", "menubar", "radiogroup", "row", "tablist"],
          includeRoles: ["alert", "dialog"],
        },
      ],
      "jsx-a11y-x/no-aria-hidden-on-focusable": "error",
      "jsx-a11y-x/prefer-tag-over-role": "error",
      "jsx-a11y-x/anchor-ambiguous-text": "error",
    },
  },

  // The one module that calls .focus(): the helpers every other focus goes through. A walk's own
  // script (e2e) focuses as a test does, outside the app.
  {
    files: ["apps/web/src/focus-navigation.ts", "e2e/**"],
    rules: { "no-restricted-syntax": ["error", noDefaultExport, noEnum, noImportMetaEnv] },
  },

  // The SDK is the one place that may speak to the network, and it never imports React.
  {
    files: sdkFiles,
    rules: {
      "no-restricted-globals": "off",
      "no-restricted-properties": "off",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...alternativeLibraries,
            { name: "react", message: "The SDK is React-free (D28, web-client.md)." },
            { name: "react-dom", message: "The SDK is React-free (D28, web-client.md)." },
            { name: "@orpheum/player", message: "The SDK may not depend on the player." },
          ],
          patterns: bannedImportPatterns,
        },
      ],
    },
  },

  // Tests: long describe blocks are fine; assertions on test doubles are allowed here only.
  {
    files: testFiles,
    rules: {
      // A skipped test is a weaker test. The only exception is the uncontrolled list in
      // standards/testing.md, cited in the disable comment's description.
      "no-restricted-properties": [
        "error",
        ...["describe", "it", "test"].flatMap((object) =>
          ["only", "skip", "skipIf", "runIf", "todo", "fixme"].map((property) => ({
            object,
            property,
            message: "No focused, skipped or todo tests (standards/testing.md).",
          })),
        ),
      ],
      "no-restricted-syntax": [
        "error",
        noDefaultExport,
        noEnum,
        noImportMetaEnv,
        noMockOfOwnModules,
      ],
      "max-lines-per-function": "off",
      "max-nested-callbacks": ["error", 4],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "as", objectLiteralTypeAssertions: "allow-as-parameter" },
      ],
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },

  // Browser-mode tests: the tests' rules, and no wait that guesses at the machine's speed.
  {
    files: ["**/*.browser.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        noDefaultExport,
        noEnum,
        noImportMetaEnv,
        noMockOfOwnModules,
        noGuessedWait,
      ],
    },
  },

  // Tool configuration files must default-export, and are not in a browser.
  {
    files: toolingFiles,
    languageOptions: { globals: { ...globals.node } },
    rules: {
      "no-restricted-syntax": ["error", noEnum],
      "unicorn/name-replacements": "off",
    },
  },
  { ...tseslint.configs.disableTypeChecked, files: ["**/*.{js,cjs}"] },
  {
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs", globals: { ...globals.node } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);
