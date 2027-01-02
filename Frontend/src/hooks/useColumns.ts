import { useSyncExternalStore } from "react";

const read = () => (window.innerWidth >= 1800 ? 5 : window.innerWidth >= 1440 ? 4 : window.innerWidth >= 1024 ? 3 : window.innerWidth >= 640 ? 2 : 1);
const subscribe = (notify: () => void) => {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
};

/** How many cards fit beside each other. */
export const useColumns = () => useSyncExternalStore(subscribe, read);
