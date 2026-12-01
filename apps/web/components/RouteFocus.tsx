"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import "@/src/lib/nav"; // remembers the page the app was opened on, for the in-app Back button

const visible = (el: Element) => el.getClientRects().length > 0;

/**
 * After a client-side route change, moves keyboard focus to the new page's heading, so keyboard and screen
 * reader users start at the top of the new page instead of on a link that no longer exists. Leaves focus
 * alone when something on the new page already took it (a sheet, an input). Not on the first load.
 */
export function RouteFocus() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const id = requestAnimationFrame(() => {
      const a = document.activeElement;
      if (a && a !== document.body && a.isConnected && visible(a)) return;
      // Pages kept for Back by Next.js stay in the document, hidden; pick the heading that is on screen.
      const h = Array.from(document.querySelectorAll<HTMLElement>("h1")).find(visible);
      if (!h) return;
      if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [pathname]);
  return null;
}
