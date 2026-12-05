# Offline encrypted Docong prototype

This example bundles an offline reader and one encrypted native Docong
document in a single HTML file. The editable range is the sample's first
plain-text paragraph. The reader invokes Docong's native validation and
ordinary Codec-backed text command. The browser renders the editable run
as the value of a text control. Downloading creates a separate encrypted
file with a fresh salt and IV.

Only open HTML files and enter your password if you trust their exporter.
The page is executable before unlock. Authenticated encryption protects the
embedded document under a trusted reader, and modifying that reader can
change what happens to your passphrase. Use a strong passphrase. The
browser and device can access the unlocked text while the page is open.
The fixed title and ciphertext size are visible. The page performs no
network access or browser-storage writes.

The envelope authenticates its exact versioned header with AES-256-GCM
and a 128-bit tag. It derives a fresh key for each save with PBKDF2-HMAC-SHA-256
at 600,000 iterations using a random 16-byte salt and a random 12-byte IV.
The prototype size bound is 1 MiB of UTF-8 document source. The browser
requires Web Crypto on direct `file:` launches.

## Generate and verify

Use Bun 1.2.5, Node 24 or a compatible runtime, and a clean, authorized
checkout of the private [Docong repository](https://github.com/AnimaticML/docong)
at `a129c3dcea41e6d23fa0985e2c3b9685b790ec67`. Set `docong_checkout` to its
absolute path. The synthetic `sample.docong` is tracked here. The generated
HTML contains private Docong code, so keep it in a private directory.

Run from the Codec repository root. The test-only passphrase below is for
the synthetic fixture. For real input, provide a passphrase via standard
input without putting it on the command line.

```sh
bun install --frozen-lockfile
bun run build
offline_run=$(mktemp -d)
npm install --prefix "$offline_run/tools" --no-audit --no-fund \
  fflate@0.8.2 playwright-core@1.62.1 @sparticuz/chromium@149.0.0
offline_modules="$offline_run/tools/node_modules"
printf '%s\n' 'offline test passphrase' |
  bun examples/encrypted-docong/export.mjs "$docong_checkout" \
    "$offline_modules/fflate/esm/browser.js" \
    examples/encrypted-docong/sample.docong "$offline_run/sample.html"
```

On Linux, the launcher blocks IPv4 and IPv6 sockets in Chromium and its
subprocesses. The test opens the HTML from disk in fresh browser contexts
and also sets the browser contexts offline. It needs neither an app server
nor an existing browser profile.

```sh
cc -O2 -Wall -Wextra -Werror examples/encrypted-docong/deny-network.c \
  -o "$offline_run/offline-chromium"
OFFLINE_CHROMIUM_BINARY=$(cd "$offline_run/tools" &&
  node --input-type=module -e 'import chromium from "@sparticuz/chromium"; console.log(await chromium.executablePath())') \
  node examples/encrypted-docong/check-browser.mjs \
    "$offline_modules/playwright-core/index.mjs" \
    "$offline_run/offline-chromium" "$offline_run/sample.html"
```

With Chromium 149.0.7827.0 the script returned `OFFLINE_DOCONG_OK` with zero
outbound page requests. A failed unlock followed by a correct unlock took
460 ms in this run. The browser check verifies wrong passphrases, altered
ciphertext, two fresh encrypted exports, reopening both the original and
edited files, stable document IDs, text rendering of angle brackets, and
empty browser storage. It compares the full tagged source with the expected
one-paragraph change after allowing for formatting whitespace.

This prototype covers the single-document flow from [#26](https://github.com/AnimaticML/ml-collab-codec/issues/26).
The separately installed reader discussed in [#25](https://github.com/AnimaticML/ml-collab-codec/issues/25#issuecomment-7359181281)
is a follow-up design for receiving HTML from other people.
