// Runs after `vite build`. Writes every public page out as a complete HTML file, so search engines
// and link previews can read it without running JavaScript:
//   index.html, pricing.html, ...  the public pages
//   app.html                       the empty page for everything behind the sign-in, and for wrong addresses
//   sitemap.xml                    only when VITE_SITE_URL is set, because it needs full addresses
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, loadEnv } from "vite";

const dist = new URL("../dist/", import.meta.url);
const read = (name) => readFileSync(new URL(name, dist), "utf8");
const write = (name, text) => writeFileSync(new URL(name, dist), text);
const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const given = loadEnv("production", process.cwd(), "VITE_").VITE_SITE_URL?.trim();
const site = given ? new URL(given).origin : "";

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  mode: "production",
  appType: "custom",
  logLevel: "error",
  optimizeDeps: { noDiscovery: true },
  // Node cannot read names out of react-router-dom, which only passes on what react-router has.
  resolve: { alias: { "react-router-dom": "react-router" } },
});
try {
  const { APP_NAME, PRIVATE_TITLES, PUBLIC_PAGES, render } = await vite.ssrLoadModule("/src/prerender.tsx");

  // The server must know which addresses exist, to answer "not found" for the rest.
  const routes = [...readFileSync("src/App.tsx", "utf8").matchAll(/path="\/([\w-]*)/g)].map((match) => match[1]);
  const served = /\^\/\(([\w|-]+)\)/.exec(readFileSync("nginx.conf", "utf8"))?.[1].split("|") ?? [];
  const known = PUBLIC_PAGES.map((page) => page.path.slice(1));
  for (const route of new Set(routes)) {
    if (known.includes(route)) continue;
    if (!PRIVATE_TITLES[route] || !served.includes(route)) {
      throw new Error(`"/${route}" is in src/App.tsx, but not in both PRIVATE_TITLES (src/lib/site.ts) and nginx.conf.`);
    }
  }

  const template = read("index.html");
  const page = (head, body = "") => {
    const html = template
      .replace(/<!--head-->[\s\S]*<!--\/head-->/, () => head)
      .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
    if (!html.includes(head) || !html.includes(`<div id="root">${body}`)) throw new Error("index.html has lost its <!--head--> or root element.");
    return html;
  };

  for (const { path, title, description } of PUBLIC_PAGES) {
    const body = render(path);
    if (!body.includes("<h1")) throw new Error(`${path} has no heading: it was not written out completely.`);
    const tags = [
      `<title>${escape(title)}</title>`,
      `<meta name="description" content="${escape(description)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:site_name" content="${escape(APP_NAME)}" />`,
      `<meta property="og:title" content="${escape(title)}" />`,
      `<meta property="og:description" content="${escape(description)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    ];
    if (site) {
      tags.push(
        `<link rel="canonical" href="${site}${path}" />`,
        `<meta property="og:url" content="${site}${path}" />`,
        `<meta property="og:image" content="${site}/share.png" />`,
        `<meta property="og:image:width" content="1200" />`,
        `<meta property="og:image:height" content="630" />`,
        `<meta property="og:image:alt" content="A library of saved notes, photos and links, with the words: Save anything. Find it when you need it." />`,
      );
    }
    if (path === "/") {
      const about = {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebSite", name: APP_NAME, ...(site && { url: `${site}/` }) },
          {
            "@type": "WebApplication",
            name: APP_NAME,
            description,
            applicationCategory: "ProductivityApplication",
            operatingSystem: "Any, in a web browser",
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            ...(site && { url: `${site}/`, image: `${site}/share.png` }),
          },
        ],
      };
      tags.push(`<script type="application/ld+json">${JSON.stringify(about).replace(/</g, "\\u003c")}</script>`);
    }
    write(path === "/" ? "index.html" : `${path.slice(1)}.html`, page(tags.join("\n    "), body));
  }

  write("app.html", page(`<title>${escape(APP_NAME)}</title>\n    <meta name="robots" content="noindex" />`));

  const manifest = { ...JSON.parse(read("manifest.webmanifest")), name: APP_NAME, short_name: APP_NAME };
  write("manifest.webmanifest", JSON.stringify(manifest, null, 2));

  if (site) {
    const urls = PUBLIC_PAGES.map(({ path }) => `  <url><loc>${site}${path}</loc></url>`).join("\n");
    write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
    write("robots.txt", `${read("robots.txt").trim()}\n\nSitemap: ${site}/sitemap.xml\n`);
  }
  console.log(`Wrote ${PUBLIC_PAGES.length} public pages${site ? ` and a sitemap for ${site}` : ". Set VITE_SITE_URL to add a sitemap and full addresses"}.`);
} finally {
  await vite.close();
}
