"use client";
import { useLayoutEffect, useRef } from "react";

export const calm = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A wrong entry shakes its field once. Use as onInvalidCapture on a form: only the first wrong field moves, the browser says what is missing. */
export function shakeInvalid(event: React.FormEvent<HTMLFormElement>) {
  const field = event.target as HTMLElement;
  if (calm() || field !== event.currentTarget.querySelector(":is(input, select, textarea):invalid")) return;
  (field.closest<HTMLElement>("[data-shake]") ?? field).animate?.([0, -7, 6, -4, 3, -1, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 420, easing: "ease-out" });
}

/** The mark of the active item glides to the next one. The box gets its place as --gx, --gy, --gw and --gh; before that the item marks itself. */
export function useGlide<T extends HTMLElement>(active: string) {
  const box = useRef<T>(null);
  useLayoutEffect(() => {
    const parent = box.current;
    if (!parent) return;
    const place = () => {
      const item = parent.querySelector<HTMLElement>('[aria-checked="true"], [aria-pressed="true"], [aria-current="page"]');
      if (!item?.offsetWidth) { delete parent.dataset.glide; return; }
      const values = { "--gx": item.offsetLeft, "--gy": item.offsetTop, "--gw": item.offsetWidth, "--gh": item.offsetHeight };
      for (const [name, value] of Object.entries(values)) parent.style.setProperty(name, `${value}px`);
      if (!parent.dataset.glide) { parent.dataset.glide = "still"; requestAnimationFrame(() => { if (parent.dataset.glide) parent.dataset.glide = "on"; }); }
    };
    place();
    const size = new ResizeObserver(place); size.observe(parent);
    return () => size.disconnect();
  }, [active]);
  return box;
}

type Studio = { id: string; name: string; place: string };
let opened: Studio | null = null;
/** What the list already knows about a studio, so its page can start with the name instead of grey bars. */
export const openedStudio = (id: string) => opened?.id === id ? opened : null;

/** The tapped card grows into the page of the studio. Browsers without view transitions simply change the page. */
export function growInto(studio: Studio, card: HTMLElement, navigate: () => void) {
  opened = studio;
  if (calm() || !document.startViewTransition) { navigate(); return; }
  card.style.setProperty("view-transition-name", "studio");
  const change = document.startViewTransition(async () => {
    card.style.removeProperty("view-transition-name"); navigate();
    // The page stands still in the meantime, so never wait long for a slow connection.
    for (const until = Date.now() + 500; Date.now() < until && !document.querySelector(".gp-head");) await new Promise(done => setTimeout(done, 16));
  });
  change.finished.catch(() => undefined);
}
