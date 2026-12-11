"use client";
import { useEffect } from "react";
export function SiteMotion() {
  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>("[data-reveal]");
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add("is-visible"); observer.unobserve(entry.target); }
    }), { threshold: 0.12 });
    elements.forEach(element => { element.classList.add("reveal-ready"); observer.observe(element); });
    const showAll = () => elements.forEach(element => element.classList.add("is-visible"));
    preference.addEventListener("change", showAll);
    return () => { observer.disconnect(); showAll(); preference.removeEventListener("change", showAll); };
  }, []);
  return null;
}
