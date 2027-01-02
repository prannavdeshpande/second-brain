/** The name people see. Changing it here changes it on every page, in search results and in the installed app. */
export const APP_NAME = "Second Brain";

interface PublicPage {
  path: string;
  title: string;
  description: string;
}

/** The pages anyone can open. Each is written out as a complete page when the site is built, for search engines. */
export const PUBLIC_PAGES: PublicPage[] = [
  {
    path: "/",
    title: `${APP_NAME} – Save, search and ask your notes and links`,
    description: `Save articles, videos, files and photos. ${APP_NAME} reads them for you, so you can search them, ask questions and use them in your own work.`,
  },
  {
    path: "/pricing",
    title: `Pricing – ${APP_NAME}`,
    description: "Every plan has every feature. Your first 50 items are free, and you only pay when you need more room.",
  },
  {
    path: "/faq",
    title: `Questions and answers – ${APP_NAME}`,
    description: "What you can save, where the AI answers come from, who can see your notes, and how to take everything with you.",
  },
  {
    path: "/docs",
    title: `Guide – ${APP_NAME}`,
    description: "How to save links and files, ask questions about your notes, organize them in folders, share them, and use the keyboard.",
  },
  {
    path: "/signup",
    title: `Create an account – ${APP_NAME}`,
    description: `Create a free ${APP_NAME} account and save your first article, video, file or photo.`,
  },
  {
    path: "/login",
    title: `Sign in – ${APP_NAME}`,
    description: `Sign in to your ${APP_NAME} library.`,
  },
];

/** Pages behind the sign-in, by the first part of their address. Search engines are told to leave these out. */
export const PRIVATE_TITLES: Record<string, string> = {
  dashboard: "Home",
  library: "Library",
  view: "Library",
  ask: "Chats",
  graph: "Map",
  upload: "Save something",
  review: "Weekly review",
  notebooks: "Notebooks",
  n: "Shared notebook",
  profile: "Settings",
  settings: "Settings",
  auth: "Signing in",
};

export function pageTitle(pathname: string): string {
  const path = pathname.replace(/(.)\/+$/, "$1");
  const page = PUBLIC_PAGES.find((each) => each.path === path);
  if (page) return page.title;
  const name = PRIVATE_TITLES[path.split("/")[1]];
  return `${name ?? "Page not found"} – ${APP_NAME}`;
}
