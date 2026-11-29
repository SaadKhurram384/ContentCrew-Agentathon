// Links come from search results and model output, so only ordinary web addresses are ever made clickable
// (never javascript:, data: or file: addresses). Returns the address, or null when it is not a web link.
export function httpHref(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}
