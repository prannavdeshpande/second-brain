import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { pageTitle } from "@/lib/site";

/** Keeps the browser tab's title in step with the page. */
export const PageTitle = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = pageTitle(pathname);
  }, [pathname]);
  return null;
};
