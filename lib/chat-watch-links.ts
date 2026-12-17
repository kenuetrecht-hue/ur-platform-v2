/** Turn a real https video link into something the chat can play. Invented or odd links are dropped. */
export function chatPlayableVideoUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/[.,;:]+$/, "");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return youtubeEmbed(id);
  }
  if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
    const fromQuery = url.searchParams.get("v") ?? "";
    const fromPath = url.pathname.startsWith("/embed/") ? (url.pathname.split("/")[2] ?? "") : "";
    const fromShorts = url.pathname.startsWith("/shorts/") ? (url.pathname.split("/")[2] ?? "") : "";
    return youtubeEmbed(fromQuery || fromPath || fromShorts);
  }
  if (/\.(mp4|webm|mov|m4v)$/i.test(url.pathname)) return url.toString();
  return null;
}

function youtubeEmbed(id: string): string | null {
  if (!/^[\w-]{6,20}$/.test(id)) return null;
  return `https://www.youtube-nocookie.com/embed/${id}`;
}

export function isYoutubeEmbed(url: string): boolean {
  return url.startsWith("https://www.youtube-nocookie.com/embed/");
}

/** Up to two watchable links from an answer. */
export function chatWatchLinks(text: string): string[] {
  const found = text.match(/https:\/\/[^\s<>"')\]]+/gi) ?? [];
  const out: string[] = [];
  for (const raw of found) {
    const playable = chatPlayableVideoUrl(raw);
    if (playable && !out.includes(playable)) out.push(playable);
    if (out.length >= 2) break;
  }
  return out;
}
