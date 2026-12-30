// SPDX-License-Identifier: MPL-2.0

// What a view may not do (docs/contributors/design/research/components-as-views-2026-12-08.md and
// its expert-opinion note, §7): a component draws from props, its own state and named behaviour
// hooks, and its actions trigger behaviours; it holds no effect, timer or listener, touches no page,
// reads and writes no ref, measures no element, calls no server and declares no hook. Those belong to a behaviour (a `*.ts` hook or model).
//
// Not part of `npm run lint`: scripts/check_views.py runs this configuration alone, reads each
// finding's kind from the word before its message's colon, and holds the files that break the rule
// today to scripts/views.allow, which only shrinks. No type information is read, so it is quick.

import tseslint from "typescript-eslint";

/** A global a view may not name, with the kind of reach it is. */
function reach(kind, names) {
  return names.map((name) => ({
    name,
    message: `${kind}: a view does not reach for ${name}; a behaviour hook does, and the view calls it.`,
  }));
}

const effectHooks = "/^use(Layout|Insertion)?Effect$/";

// What is built is not walked, as in eslint.config.js: a build that rewrote apps/web/dist while
// this ran took a file from under ESLint's walk of `apps`, and the gate failed on no finding.
const built = { ignores: ["**/node_modules/", "**/dist/", "**/.tsbuild/", "**/coverage/"] };

export default tseslint.config(built, {
  files: ["apps/**/*.tsx"],
  ignores: ["**/*.test.tsx", "**/test-*.tsx"],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
  // No comment in a file is read: the main lint's disable comments name rules this configuration does
  // not load (ESLint then reports "Definition for rule … was not found"), and a view takes no
  // exception here but the list's (scripts/views.allow).
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
  rules: {
    "no-restricted-globals": [
      "error",
      ...reach("page", [
        "document",
        "window",
        "navigator",
        "location",
        "history",
        "matchMedia",
        "MutationObserver",
        "ResizeObserver",
        "IntersectionObserver",
      ]),
      ...reach("storage", ["localStorage", "sessionStorage", "indexedDB", "caches"]),
      ...reach("timer", [
        "setTimeout",
        "setInterval",
        "requestAnimationFrame",
        "requestIdleCallback",
      ]),
    ],
    "no-restricted-syntax": [
      "error",
      {
        selector: `CallExpression[callee.name=${effectHooks}], CallExpression[callee.property.name=${effectHooks}]`,
        message:
          "effect: a view holds no effect; the outside system it follows gets a named hook in a behaviour file.",
      },
      {
        // A hook is a behaviour: it lives in a sibling *.ts file (the client audit's wave 2 (e)).
        selector: [
          "Program > FunctionDeclaration[id.name=/^use[A-Z]/]",
          "Program > ExportNamedDeclaration > FunctionDeclaration[id.name=/^use[A-Z]/]",
          "Program > VariableDeclaration > VariableDeclarator[id.name=/^use[A-Z]/]",
          "Program > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[id.name=/^use[A-Z]/]",
        ].join(", "),
        message:
          "hook: a view declares no hook; its behaviour is a hook in a sibling *.ts file, which the view calls.",
      },
      {
        selector: "CallExpression[callee.property.name='addEventListener']",
        message: "listener: a view adds no listener; a behaviour hook does.",
      },
      {
        selector:
          "AssignmentExpression[left.type='MemberExpression'][left.property.name='current']",
        message: "ref: a view writes no ref; it may make one and pass it to an element or a hook.",
      },
      {
        // A handler that reads a ref's element works the element itself: a behaviour does, by name.
        selector:
          "MemberExpression[property.name='current'][object.name=/(^r|R)ef$/], MemberExpression[property.name='current'][object.property.name=/(^r|R)ef$/]",
        message:
          "ref: a view reads no ref; it passes the ref to a behaviour, whose hook or function reads it.",
      },
      {
        selector:
          "CallExpression[callee.property.name=/^(getBoundingClientRect|getClientRects|querySelector|querySelectorAll|closest|scrollIntoView|scrollTo|scrollBy|getComputedStyle)$/]",
        message:
          "page: a view measures and searches no element; a behaviour does, and the view calls it.",
      },
      {
        selector: "CallExpression[callee.property.name=/^(GET|POST|PUT|PATCH|DELETE)$/]",
        message: "server: a view calls no server; a behaviour hook reads and writes for it.",
      },
      {
        // Taking the client to hand it to a helper is the same reach, one call away.
        selector:
          "VariableDeclarator > ObjectPattern > Property[key.name='api'], MemberExpression[object.callee.name='useServices'][property.name='api'], MemberExpression[object.name='services'][property.name='api']",
        message:
          "server: a view takes no server client from the services; a behaviour hook does, and the view calls it.",
      },
    ],
    "no-restricted-imports": [
      "error",
      {
        paths: [
          {
            name: "@tanstack/react-query",
            message: "server: a view imports no query library (and the app takes none: D648).",
          },
        ],
      },
    ],
  },
});
