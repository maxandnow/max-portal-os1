export type VideoSource = { kind: "youtube" | "hls" | "video"; url: string };

/** Only explicitly submitted HTTPS media and recognised YouTube video URLs are accepted. */
export function parseVideoSource(input: string): VideoSource {
  if (input.trim().length > 4096) throw new Error("Video link is too long.");
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error("Enter a valid HTTPS video link."); }
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Use an HTTPS link without a username or password.");
  const host = url.hostname.toLowerCase();
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com", "youtube-nocookie.com"].includes(host)) {
    let id = "";
    if (host === "youtu.be") id = url.pathname.split("/")[1] ?? "";
    else if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
    else if (/^\/(?:live|embed|shorts)\//.test(url.pathname)) id = url.pathname.split("/")[2] ?? "";
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error("Enter a link to a specific YouTube video or live stream.");
    return { kind: "youtube", url: `https://www.youtube-nocookie.com/embed/${id}` };
  }
  return { kind: /\.m3u8$/i.test(url.pathname) ? "hls" : "video", url: url.href };
}
