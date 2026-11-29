"use client";
import { useState } from "react";

export default function CopyPrompt({ text, label = "Copy" }) {
  const [state, setState] = useState("idle");
  return (
    <button
      type="button"
      className="rounded-lg border border-line px-3 py-1 text-xs"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2500);
      }}
    >
      {state === "done" ? "Copied" : state === "failed" ? "Copy was blocked: select the text instead" : label}
    </button>
  );
}
