import React, { useEffect, useState } from 'react';

interface Ripple {
  id: number;
  x: number;
  y: number;
}

let nextRippleId = 1;

/**
 * Global, non-blocking touch/click ripple burst animation matching the active theme color.
 * Respects prefers-reduced-motion and uses pointer-events: none so taps never get intercepted.
 */
export const TapRippleLayer: React.FC = () => {
  const [ripples, setRipples] = useState<Ripple[]>([]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const onPointerDown = (e: PointerEvent) => {
      // Only animate primary clicks / touches
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const id = nextRippleId++;
      const x = e.clientX;
      const y = e.clientY;

      setRipples((prev) => [...prev.slice(-5), { id, x, y }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 560);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  if (ripples.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[9999] pointer-events-none overflow-hidden"
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          style={{ left: r.x, top: r.y }}
          className="dc-tap-ripple"
        >
          <span className="dc-tap-ripple-ring" />
          <span className="dc-tap-ripple-dot" />
        </span>
      ))}
    </div>
  );
};
