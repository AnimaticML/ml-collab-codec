// Wire profile for an offline, password-protected document. Uses Web Crypto in both runtimes.
const profile = "docong.offline/1";
const rounds = 600_000;
export const maxSourceBytes = 1024 * 1024;
export const maxEnvelopeChars = 2 * maxSourceBytes;
const utf8 = new globalThis.TextEncoder();

function encode(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return globalThis.btoa(binary);
}

function decode(text) {
  if (typeof text !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(text))
    throw new Error("Invalid encrypted document");
  const bytes = Uint8Array.from(globalThis.atob(text), (char) => char.charCodeAt(0));
  if (encode(bytes) !== text) throw new Error("Invalid encrypted document");
  return bytes;
}

function subtle() {
  const crypto = globalThis.crypto?.subtle;
  if (!crypto) throw new Error("Web Crypto is unavailable in this browser context");
  return crypto;
}

async function keyFor(passphrase, salt, usage) {
  if (typeof passphrase !== "string" || passphrase.length === 0 || passphrase.length > 1024)
    throw new Error("Enter a passphrase between 1 and 1024 characters");
  const crypto = subtle();
  const material = await crypto.importKey("raw", utf8.encode(passphrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.deriveKey(
    { name: "PBKDF2", salt, iterations: rounds, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

function header(salt, iv) {
  return JSON.stringify([profile, rounds, encode(salt), encode(iv)]);
}

const cipher = (iv, header) => ({
  name: "AES-GCM",
  iv,
  additionalData: utf8.encode(header),
  tagLength: 128,
});

export async function seal(source, passphrase) {
  const plaintext = utf8.encode(source);
  if (plaintext.length > maxSourceBytes)
    throw new Error("Document exceeds the prototype size limit");
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const metadata = header(salt, iv);
  const key = await keyFor(passphrase, salt, "encrypt");
  const ciphertext = await subtle().encrypt(cipher(iv, metadata), key, plaintext);
  return JSON.stringify([metadata, encode(new Uint8Array(ciphertext))]);
}

export async function unseal(envelope, passphrase) {
  if (typeof envelope !== "string" || envelope.length > maxEnvelopeChars)
    throw new Error("Encrypted document exceeds the prototype size limit");
  const pair = JSON.parse(envelope);
  if (
    !Array.isArray(pair) ||
    pair.length !== 2 ||
    typeof pair[0] !== "string" ||
    pair[0].length > 160
  )
    throw new Error("Invalid encrypted document");
  const metadata = pair[0];
  const fields = JSON.parse(metadata);
  if (
    !Array.isArray(fields) ||
    fields.length !== 4 ||
    fields[0] !== profile ||
    fields[1] !== rounds
  )
    throw new Error("Unsupported encrypted document profile");
  const salt = decode(fields[2]);
  const iv = decode(fields[3]);
  if (salt.length !== 16 || iv.length !== 12 || metadata !== header(salt, iv))
    throw new Error("Invalid encrypted document header");
  const ciphertext = decode(pair[1]);
  if (ciphertext.length < 16 || ciphertext.length > maxSourceBytes + 16)
    throw new Error("Invalid encrypted document length");
  const key = await keyFor(passphrase, salt, "decrypt");
  const bytes = await subtle().decrypt(cipher(iv, metadata), key, ciphertext);
  return new globalThis.TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
