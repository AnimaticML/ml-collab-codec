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
    bun pm pack --filename "ml-collab-codec-$(git rev-parse HEAD).tgz"
)
```

In the application's `package.json`, use the archive path with the full commit SHA
printed by `git -C vendor/ml-collab-codec rev-parse HEAD`. Then run `bun install`
in the application directory.

```json
{
  "dependencies": {
    "ml-collab-codec": "file:vendor/ml-collab-codec/ml-collab-codec-<commit-sha>.tgz"
  }
}
```

A Git submodule can supply the pinned checkout for the same build and pack commands.
The application install resolves the built library and its runtime dependency. The
frozen install in the checkout supplies the development tools used to build it.
The archive exports one ESM entry (`dist/index.js`) and TypeScript declarations
(`dist/types/index.d.ts`).

### Upgrade an existing consumer

Check out the new pinned commit and repeat the frozen install, build, and pack
commands above. Change the application's `file:` dependency to the archive with
the new commit SHA and run `bun install`. Keep the existing consumer lockfile and
`node_modules`. Bun can reuse the installed build when only the contents at an
unchanged archive path change. Update the path even when the package version is
the same.

`tests/acceptance/mr-distribution.test.ts` verifies a clean install and an in-place
upgrade through the public package import, with Node, Bun, and TypeScript checks.

## Runtimes

| Runtime    | Status                                                                      |
| ---------- | --------------------------------------------------------------------------- |
| Bun        | ≥ 1.2.5 (development and test runner)                                       |
| Node       | ≥ 20.11 (CI tests the built runtime and packed consumer on 20.11.0)         |
| Browsers   | the core has no DOM dependency; a manual Chromium check exists, not CI      |
| TypeScript | declarations checked with 5.9 under `strict` + `exactOptionalPropertyTypes` |

The core uses only ECMAScript built-ins. File access (`src/adapters/file.ts`) and the
HTML bootstrap (`src/adapters/browser.ts`) are separate adapters.

### Pin a readable source file

`serializePinnedSource(model, profile)` prefixes the tagged document with a
versioned line containing its schema ID and version. `readPinnedSource` can
inspect the header without interpreting the body. To open the file, pass
`parsePinnedSource` a resolver backed by a trusted local profile catalog. It
checks the exact schema version before parsing, so a host can report a missing
profile or run an explicit migration. Bare tagged source remains available
through `parseDocument` and `serializeDocument` when the host already supplies
the interpretation.
