# Installation

The package is not published to a registry. Consume a pinned commit of the public
repository <https://github.com/AnimaticML/ml-collab-codec> and build it once.

## Pinned checkout (recommended)

```sh
git clone https://github.com/AnimaticML/ml-collab-codec.git vendor/ml-collab-codec
git -C vendor/ml-collab-codec checkout <commit>
(
  cd vendor/ml-collab-codec &&
    bun install --frozen-lockfile &&
    bun run build &&
    bun pm pack --filename ml-collab-codec.tgz
)
```

In the application's `package.json`, point the dependency at the local archive
and run `bun install` in the application directory.

```json
{ "dependencies": { "ml-collab-codec": "file:vendor/ml-collab-codec/ml-collab-codec.tgz" } }
```

A Git submodule can supply the pinned checkout for the same build and pack commands.
The application install resolves the built library and its runtime dependency. The
frozen install in the checkout supplies the development tools used to build it.
The archive exports one ESM entry (`dist/index.js`) and TypeScript declarations
(`dist/types/index.d.ts`). Rebuild and repack when updating the pinned commit.
`tests/acceptance/mr-distribution.test.ts` builds and packs a clean clone and checks
the installed package in a separate consumer on Node, Bun, and TypeScript.

## Runtimes

| Runtime    | Status                                                                      |
| ---------- | --------------------------------------------------------------------------- |
| Bun        | ≥ 1.2.5 (development and test runner)                                       |
| Node       | ≥ 20.11 (the built package is executed on 20.11 in tests)                   |
| Browsers   | the core has no DOM dependency; a manual Chromium check exists, not CI      |
| TypeScript | declarations checked with 5.9 under `strict` + `exactOptionalPropertyTypes` |

The core uses only ECMAScript built-ins. File access (`src/adapters/file.ts`) and the
HTML bootstrap (`src/adapters/browser.ts`) are separate adapters.
