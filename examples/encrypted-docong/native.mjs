// These aliases are resolved from the exact Docong checkout by export.mjs.
import { openNativeSource } from "docong-native";
import { CurrentFormatSession } from "docong-session";

const owner = "offline-edit";

export function openSample(source) {
  const { currentFormat } = openNativeSource(source).content;
  const body = currentFormat.root.content[0]?.content[0];
  const first = body?.content[0];
  if (first?.id !== owner || first.content.length !== 1 || typeof first.content[0] !== "string")
    throw new Error("The offline prototype requires its native sample with one editable run");
  const before = first.content[0];
  const session = new CurrentFormatSession(currentFormat);
  return {
    text: before,
    replace(text) {
      if (text.length === 0) throw new Error("Keep at least one character in the sample paragraph");
      const accepted = session.commitOrdinary({
        owner,
        run: `projection:${owner}:0`,
        from: 0,
        to: before.length,
        text,
        before,
      });
      if (!accepted) throw new Error("The native text edit was refused");
      const tagged = session.exportTagged();
      openNativeSource(tagged);
      return tagged;
    },
  };
}
