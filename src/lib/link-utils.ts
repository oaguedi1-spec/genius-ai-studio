/** Turn whatever the user typed into a safe http(s) URL, or null if it isn't one. */
export function normalizeUrl(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname;
  if (!host.includes(".") && host !== "localhost") return null;
  return url.href;
}

/** Human-readable site name shown on the button, e.g. "ma-boutique.com". */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return url;
  }
}

