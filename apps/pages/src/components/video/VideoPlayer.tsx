import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import { parseVideoSource, type VideoSource } from "./player-url";
import "./video-player.css";

function Playback({ source }: { source: VideoSource }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (source.kind !== "hls" || !video.current) return;
    const element = video.current;
    let disposed = false;
    let player: Hls | undefined;
    void import("hls.js").then(({ default: HlsPlayer }) => {
      if (disposed) return;
      if (HlsPlayer.isSupported()) {
        player = new HlsPlayer();
        player.on(HlsPlayer.Events.ERROR, (_event, data) => {
          if (data.fatal && !disposed) setError("The stream could not play. Check the link, provider access and browser permissions.");
        });
        player.loadSource(source.url);
        player.attachMedia(element);
      } else if (element.canPlayType("application/vnd.apple.mpegurl")) element.src = source.url;
      else setError("This browser cannot play this HLS stream.");
    }).catch(() => { if (!disposed) setError("The stream player could not load."); });
    return () => { disposed = true; player?.destroy(); element.removeAttribute("src"); element.load(); };
  }, [source]);

  if (source.kind === "youtube") return <iframe className="video-player__screen" title="YouTube video player" src={source.url}
    allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />;
  return <><video ref={video} className="video-player__screen" controls playsInline preload="metadata" aria-label="Video player"
    src={source.kind === "video" ? source.url : undefined}
    onError={() => setError("The video could not play. Check the link, format and provider access.")} />
    {error && <p role="alert">{error}</p>}</>;
}

export function VideoPlayer() {
  const [draft, setDraft] = useState("");
  const [source, setSource] = useState<VideoSource>();
  const [originalUrl, setOriginalUrl] = useState("");
  const [error, setError] = useState("");
  function open(event: React.FormEvent) {
    event.preventDefault();
    try { setSource(parseVideoSource(draft)); setOriginalUrl(new URL(draft.trim()).href); setError(""); }
    catch (cause) { setSource(undefined); setOriginalUrl(""); setError(cause instanceof Error ? cause.message : "Unable to open this link."); }
  }
  function clear() { setSource(undefined); setOriginalUrl(""); setDraft(""); setError(""); }
  return <section className="panel video-player" aria-label="Video link player">
    <h2>Watch video</h2>
    <p>Paste a YouTube link or a direct video or HLS stream link. The provider must allow playback in your browser.</p>
    <form onSubmit={open}><label>Video URL<input type="url" required maxLength={4096} placeholder="https://…" value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
      <button type="submit" className="primary">Open video</button>{source && <button type="button" onClick={clear}>Close video</button>}</form>
    {error && <p role="alert">{error}</p>}
    {source && <Playback key={`${source.kind}:${source.url}`} source={source} />}
    {originalUrl && <p><a href={originalUrl} target="_blank" rel="noopener noreferrer">Open original link ↗</a></p>}
    <p className="video-player__note">Links stay in this page and are loaded directly by your browser. Some live games require a provider player, sign-in or subscription.</p>
  </section>;
}
