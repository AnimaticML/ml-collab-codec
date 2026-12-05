export async function pageHtml(program, envelope) {
  if (
    /<(?:\/?script|!--)/i.test(program) ||
    !/^[\x20-\x7e]+$/.test(envelope) ||
    envelope.includes("<")
  )
    throw new Error("Offline page contains an invalid script or envelope");
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new globalThis.TextEncoder().encode(program),
  );
  const hash = globalThis.btoa(String.fromCharCode(...new Uint8Array(digest)));
  const policy = `default-src 'none'; script-src 'sha256-${hash}'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>Offline document</title>
</head>
<body>
<main>
<h1>Offline document</h1>
<p>Enter a passphrase only if you trust the exporter of this HTML file.</p>
<p id="status" role="status">Locked</p>
<div id="lock">
<label>Passphrase <input id="passphrase" type="password" autocomplete="off" maxlength="1024"></label>
<button id="unlock" type="button">Unlock</button>
</div>
<div id="editor" hidden>
<label>Document text <textarea id="text" rows="4" cols="45"></textarea></label>
<button id="save" type="button">Download encrypted copy</button>
</div>
</main>
<script id="encrypted-document" type="application/json">${envelope}</script>
<script id="offline-reader">${program}</script>
</body>
</html>
`;
}
