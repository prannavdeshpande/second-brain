import { toast } from "sonner";

const RELOADED = "sb_reloaded_at";
const EVERY = 5 * 60_000;

/** The name of the app's main file, which changes with every build. */
const mainFile = (html: string) => /\/assets\/index-[\w-]+\.js/.exec(html)?.[0];

/**
 * A tab can stay open while a new version is installed. Pages it has not opened yet are then
 * gone from the server, so it must load the new version instead of failing.
 */
export function watchForNewVersion() {
  window.addEventListener("vite:preloadError", (event) => {
    // Once only: if it fails again, something else is wrong and the error should show.
    if (Date.now() - Number(window.sessionStorage.getItem(RELOADED)) < 30_000) return;
    event.preventDefault();
    window.sessionStorage.setItem(RELOADED, String(Date.now()));
    window.location.reload();
  });

  if (!import.meta.env.PROD) return;
  const running = mainFile(document.documentElement.innerHTML);
  let last = Date.now();
  let told = false;
  const check = async () => {
    last = Date.now();
    try {
      const latest = mainFile(await (await fetch("/", { cache: "no-store" })).text());
      if (told || !latest || latest === running) return;
      told = true;
      toast("A new version is ready", {
        duration: Infinity,
        action: { label: "Reload", onClick: () => window.location.reload() },
      });
    } catch {
      // Offline, or the server is just restarting. There is a next time.
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - last > 10_000) void check();
  });
  window.setInterval(() => void check(), EVERY);
}
