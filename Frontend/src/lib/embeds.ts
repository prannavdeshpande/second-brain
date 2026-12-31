import { youtubeId } from "@/lib/format";

/** A shared ChatGPT chat, whose text is Markdown. */
export const isSharedChat = (link: string) => /^https?:\/\/(www\.)?(chatgpt\.com|chat\.openai\.com)\/share\//.test(link);

/** The player or post that a site offers for other pages, if the link is one we know. */
export function embedFor(link: string): { src: string; title: string; tall: boolean } | null {
  const { hostname, pathname } = new URL(link);
  const host = hostname.replace(/^(www|m|mobile)\./, "");
  const find = (pattern: RegExp) => pattern.exec(pathname)?.[1];

  const video = youtubeId(link);
  if (video) return { src: `https://www.youtube-nocookie.com/embed/${video}`, title: "YouTube video", tall: false };
  if (host === "vimeo.com") {
    const id = find(/^\/(?:video\/)?(\d+)/);
    return id ? { src: `https://player.vimeo.com/video/${id}`, title: "Vimeo video", tall: false } : null;
  }
  if (host === "x.com" || host === "twitter.com") {
    const id = find(/\/status\/(\d+)/);
    const theme = document.documentElement.classList.contains("dark") ? "dark" : "light";
    return id ? { src: `https://platform.twitter.com/embed/Tweet.html?id=${id}&theme=${theme}&dnt=true`, title: "X post", tall: true } : null;
  }
  if (host === "instagram.com") {
    const post = find(/^\/((?:p|reel|tv)\/[\w-]+)/);
    return post ? { src: `https://www.instagram.com/${post}/embed`, title: "Instagram post", tall: true } : null;
  }
  if (host === "tiktok.com") {
    const id = find(/\/video\/(\d+)/);
    return id ? { src: `https://www.tiktok.com/embed/v2/${id}`, title: "TikTok video", tall: true } : null;
  }
  if (host === "open.spotify.com") {
    const what = find(/^\/(?:intl-\w+\/)?((?:track|album|playlist|episode|show)\/\w+)/);
    return what ? { src: `https://open.spotify.com/embed/${what}`, title: "Spotify", tall: true } : null;
  }
  return null;
}
