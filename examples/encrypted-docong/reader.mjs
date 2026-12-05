import { seal, unseal } from "./envelope.mjs";
import { openSample } from "./native.mjs";
import { pageHtml } from "./page.mjs";

const { document, URL, Blob } = globalThis;
const get = (id) => document.getElementById(id);
const ciphertext = get("encrypted-document").textContent;
const program = get("offline-reader").textContent;
const status = get("status");
const password = get("passphrase");
const unlock = get("unlock");
const save = get("save");
const text = get("text");
let original;
let passphrase;

if (!globalThis.crypto?.subtle) {
  status.textContent = "Web Crypto is unavailable. The document remains locked.";
  unlock.disabled = true;
}

async function open() {
  unlock.disabled = true;
  const candidate = password.value;
  password.value = "";
  try {
    const source = await unseal(ciphertext, candidate);
    const model = openSample(source);
    original = source;
    passphrase = candidate;
    text.value = model.text;
    get("lock").hidden = true;
    get("editor").hidden = false;
    status.textContent = "Document unlocked";
  } catch {
    status.textContent = "Could not unlock this document. Check the passphrase or the file.";
    unlock.disabled = false;
    password.focus();
  }
}

async function download() {
  save.disabled = true;
  try {
    const source = openSample(original).replace(text.value);
    const html = await pageHtml(program, await seal(source, passphrase));
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "offline-document.html";
    link.click();
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = "Encrypted copy downloaded";
  } catch {
    status.textContent = "Could not save the native text edit.";
  } finally {
    save.disabled = false;
  }
}

unlock.addEventListener("click", () => void open());
password.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !unlock.disabled) void open();
});
save.addEventListener("click", () => void download());
