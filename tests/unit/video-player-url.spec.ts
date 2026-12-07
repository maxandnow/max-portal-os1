import { describe, expect, it } from "vitest";
import { parseVideoSource } from "../../apps/pages/src/components/video/player-url";

describe("video link parsing", () => {
  it.each([
    "https://www.youtube.com/watch?v=abcdefghijk",
    "https://youtu.be/abcdefghijk",
    "https://www.youtube.com/live/abcdefghijk",
    "https://www.youtube.com/embed/abcdefghijk",
  ])("converts a YouTube video URL to a fixed embed", (url) => {
    expect(parseVideoSource(url)).toEqual({ kind: "youtube", url: "https://www.youtube-nocookie.com/embed/abcdefghijk" });
  });
  it("supports direct HLS and video URLs while preserving signed query strings", () => {
    expect(parseVideoSource("https://video.example/live.M3U8?token=example")).toEqual({ kind: "hls", url: "https://video.example/live.M3U8?token=example" });
    expect(parseVideoSource("https://video.example/game.mp4")).toEqual({ kind: "video", url: "https://video.example/game.mp4" });
  });
  it("rejects unsafe or incomplete URLs and lookalike YouTube hosts do not become embeds", () => {
    for (const input of ["javascript:alert(1)", "http://example.com/video.mp4", "https://user:pass@example.com/video.mp4", "https://www.youtube.com/watch?v=invalid", "not a url"])
      expect(() => parseVideoSource(input)).toThrow();
    expect(parseVideoSource("https://youtube.com.example.com/watch?v=abcdefghijk").kind).toBe("video");
  });
});
