"use client";

import { useEffect, useRef } from "react";

/**
 * A deliberately asset-free scroll reveal: the visual is rendered in CSS so the
 * landing page stays fast and does not depend on an externally hosted video.
 */
export function TriftiScrollReveal() {
  const rootRef = useRef<HTMLElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const introRef = useRef<HTMLDivElement>(null);
  const outroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rootRef.current || !pinRef.current || !portalRef.current || !sceneRef.current || !introRef.current || !outroRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      portalRef.current.style.clipPath = "circle(150% at 50% 50%)";
      outroRef.current.style.opacity = "1";
      return;
    }

    let revertAnimation: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const { gsap } = await import("gsap");
      const { ScrollTrigger } = await import("gsap/ScrollTrigger");
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      const context = gsap.context(() => {
        gsap.set(portalRef.current, { clipPath: "circle(13% at 50% 52%)" });
        gsap.set(outroRef.current, { autoAlpha: 0, y: 28 });
        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: rootRef.current,
            start: "top top",
            end: "+=220%",
            scrub: 1.05,
            pin: pinRef.current,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });
        timeline
          .to(introRef.current, { autoAlpha: 0, y: -35, duration: 0.22 }, 0)
          .to(portalRef.current, { clipPath: "circle(150% at 50% 52%)", duration: 0.78, ease: "none" }, 0.05)
          .fromTo(sceneRef.current, { scale: 1.2, rotate: -2 }, { scale: 1, rotate: 0, duration: 1, ease: "none" }, 0)
          .to(outroRef.current, { autoAlpha: 1, y: 0, duration: 0.26 }, 0.67);
      }, rootRef);
      revertAnimation = () => context.revert();
    })();
    return () => { cancelled = true; revertAnimation?.(); };
  }, []);

  return <section className="trifti-reveal" ref={rootRef} aria-label="How consistency makes your membership more valuable">
    <div className="trifti-reveal-pin" ref={pinRef}>
      <div className="trifti-reveal-intro" ref={introRef}>
        <p className="eyebrow">One visit can change the math</p>
        <h2>SHOW UP.<br /><em>GET IT BACK.</em></h2>
        <p>Scroll to see what a training day is worth.</p>
        <span className="trifti-scroll-cue" aria-hidden="true"><i /> Scroll to reveal</span>
      </div>
      <div className="trifti-reveal-portal" ref={portalRef} aria-hidden="true">
        <div className="trifti-reveal-scene" ref={sceneRef}>
          <div className="trifti-scene-grid" />
          <div className="trifti-sun" />
          <div className="trifti-horizon" />
          <div className="trifti-track track-one" /><div className="trifti-track track-two" /><div className="trifti-track track-three" />
          <div className="trifti-scene-brand">GYMORA<span> / TRAIN. EARN. REPEAT.</span></div>
          <div className="trifti-motion-card"><div className="trifti-motion-card-head"><span>TRAINING DAY</span><span>VALIDATED</span></div><strong>+ CHF 5</strong><p>Reward pending · Urban Athletics</p><div className="trifti-motion-progress"><i /></div></div>
          <div className="trifti-floating-stat stat-visits"><span>THIS MONTH</span><b>14 visits</b></div>
          <div className="trifti-floating-stat stat-streak"><span>ON A STREAK</span><b>5 days 🔥</b></div>
          <span className="trifti-corner corner-tl" /><span className="trifti-corner corner-tr" /><span className="trifti-corner corner-bl" /><span className="trifti-corner corner-br" />
        </div>
      </div>
      <div className="trifti-reveal-outro" ref={outroRef}><p className="eyebrow">Consistency looks good on you</p><h3>ONE DAY.<br /><span>CHF 5 BACK.</span></h3><p>Train regularly and earn back up to your monthly membership cost.</p></div>
    </div>
  </section>;
}
