"use client";

import { useEffect, useRef, type CSSProperties } from "react";

export type GatewayFlowProps = {
  speed?: number;
  density?: number;
  strokeWidth?: number;
  opacity?: number;
  hue?: number;
  saturation?: number;
  brightness?: number;
  className?: string;
  style?: CSSProperties;
};

type FlowPath = { startY: number; fromLeft: boolean; position: number; velocity: number; phase: number };

function clamp(value: number, minimum: number, maximum: number) { return Math.min(maximum, Math.max(minimum, value)); }

/** Canvas-only adaptation of the supplied Gateway Flow effect. */
export default function GatewayFlow({ speed = 0.72, density = 0.72, strokeWidth = 1, opacity = 1, hue = 0, saturation = 1, brightness = 1, className, style }: GatewayFlowProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvasRef.current;
    const drawingContext = element?.getContext("2d");
    if (!element || !drawingContext) return;
    const canvas: HTMLCanvasElement = element;
    const context: CanvasRenderingContext2D = drawingContext;
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionPreference.matches;
    let visible = false;
    let lastTime = 0;
    const pathCount = Math.round(52 * clamp(density, 0.25, 1.5));
    const paths: FlowPath[] = Array.from({ length: pathCount }, (_, index) => ({ startY: (index / Math.max(1, pathCount - 1)) * 1.25 - 0.1, fromLeft: index % 2 === 0, position: (index * 0.173) % 1, velocity: (0.00055 + ((index * 13) % 17) * 0.000045) * clamp(speed, 0, 2), phase: index * 1.77 }));
    let frame = 0;
    let width = 0;
    let height = 0;
    let pixelRatio = 1;

    function resize() {
      const bounds = canvas.getBoundingClientRect();
      width = bounds.width; height = bounds.height; pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * pixelRatio)); canvas.height = Math.max(1, Math.floor(height * pixelRatio));
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      restart();
    }
    function pointAt(path: FlowPath, progress: number) {
      const left = path.fromLeft;
      const x0 = left ? -width * 0.1 : width * 1.1;
      const y0 = height * path.startY;
      const x1 = left ? width * 0.24 : width * 0.76;
      const y1 = y0 + Math.sin(path.phase) * height * 0.05;
      const x2 = left ? width * 0.39 : width * 0.61;
      const y2 = height * 0.5 + Math.cos(path.phase * 0.7) * height * 0.08;
      const x3 = width * 0.5;
      const y3 = height * 0.5;
      const inverse = 1 - progress;
      return { x: inverse ** 3 * x0 + 3 * inverse ** 2 * progress * x1 + 3 * inverse * progress ** 2 * x2 + progress ** 3 * x3, y: inverse ** 3 * y0 + 3 * inverse ** 2 * progress * y1 + 3 * inverse * progress ** 2 * y2 + progress ** 3 * y3 };
    }
    function draw(time = 0) {
      const elapsed = lastTime && time ? Math.min(3, (time - lastTime) / (1000 / 60)) : 0;
      lastTime = time;
      context.clearRect(0, 0, width, height);
      const glow = context.createRadialGradient(width * 0.5, height * 0.5, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.54);
      glow.addColorStop(0, "rgba(199, 255, 193, 0.20)"); glow.addColorStop(0.42, "rgba(135, 232, 150, 0.07)"); glow.addColorStop(1, "rgba(9, 43, 34, 0)");
      context.fillStyle = glow; context.fillRect(0, 0, width, height);
      paths.forEach((path) => {
        const start = pointAt(path, 0);
        context.beginPath(); context.moveTo(start.x, start.y);
        context.bezierCurveTo(path.fromLeft ? width * 0.24 : width * 0.76, height * path.startY + Math.sin(path.phase) * height * 0.05, path.fromLeft ? width * 0.39 : width * 0.61, height * 0.5 + Math.cos(path.phase * 0.7) * height * 0.08, width * 0.5, height * 0.5);
        context.strokeStyle = "rgba(227, 255, 219, 0.20)"; context.lineWidth = 0.75 * clamp(strokeWidth, 0.4, 3); context.setLineDash([1, 5]); context.stroke(); context.setLineDash([]);
        const particle = pointAt(path, path.position);
        context.beginPath(); context.arc(particle.x, particle.y, path.position > 0.82 ? 2.2 : 1.35, 0, Math.PI * 2); context.fillStyle = "rgba(240, 255, 229, 0.90)"; context.fill();
        if (!reducedMotion) { path.position = (path.position + path.velocity * elapsed) % 1; }
      });
      context.beginPath(); context.arc(width * 0.5, height * 0.5, 5, 0, Math.PI * 2); context.fillStyle = "rgba(229, 255, 215, 0.96)"; context.fill();
      if (!reducedMotion && visible && !document.hidden && speed > 0) frame = window.requestAnimationFrame(draw);
    }
    function restart() {
      window.cancelAnimationFrame(frame);
      lastTime = 0;
      draw();
    }
    function updateMotion() { reducedMotion = motionPreference.matches; restart(); }
    resize();
    const observer = new ResizeObserver(resize); observer.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; restart(); });
    intersection.observe(canvas);
    motionPreference.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", restart);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      intersection.disconnect();
      motionPreference.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", restart);
    };
  }, [density, speed, strokeWidth]);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} style={{ opacity: clamp(opacity, 0.1, 1), filter: `hue-rotate(${clamp(hue, -180, 180)}deg) saturate(${clamp(saturation, 0, 2)}) brightness(${clamp(brightness, 0.35, 1.65)})`, ...style }} />;
}
