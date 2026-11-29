// Rules for the picture prompt, shared by the server (which clips it) and the page (which shows and checks it).
export const MIN_PROMPT = 8;
export const MAX_PROMPT = 1200;

// Always added to the end of the prompt when the picture is made, so the picture never contains lettering.
export const NO_TEXT = "No text, letters, words, numbers, logos or watermarks anywhere in the image.";

// A plain-words problem with the prompt, or "" when it is fine to send.
export function promptProblem(text) {
  const t = String(text || "").trim();
  if (t.length < MIN_PROMPT) return `Describe the picture in at least ${MIN_PROMPT} characters.`;
  if (t.length > MAX_PROMPT) return `Keep the prompt under ${MAX_PROMPT} characters.`;
  return "";
}
