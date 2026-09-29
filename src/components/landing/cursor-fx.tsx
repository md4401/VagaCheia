"use client";

// Só desktop: a tesourinha segue o mouse, e de vez em quando — ao rolar a
// página — solta uns fiapos de cabelo perto do cursor. Puramente decorativo:
// não deve nunca interceptar cliques (tudo pointer-events-none).
import { motion, useMotionValue, useSpring } from "framer-motion";
import { Scissors } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

type Snip = { id: number; x: number; y: number; dx: number; rotate: number };

// Renderizado só no cliente (ver dynamic import com ssr:false em page.tsx),
// então dá pra checar matchMedia direto no estado inicial sem risco de
// descompasso de hidratação.
function shouldActivate() {
  return (
    window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function CursorFx() {
  const [active] = useState(shouldActivate);
  const [snips, setSnips] = useState<Snip[]>([]);
  const mouseX = useMotionValue(-100);
  const mouseY = useMotionValue(-100);
  const springX = useSpring(mouseX, { damping: 22, stiffness: 220, mass: 0.4 });
  const springY = useSpring(mouseY, { damping: 22, stiffness: 220, mass: 0.4 });
  const nextId = useRef(0);
  const lastSnipAt = useRef(0);

  useEffect(() => {
    if (!active) return;

    const onMove = (e: MouseEvent) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY);
    };
    window.addEventListener("mousemove", onMove);

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const now = Date.now();
        // Só de vez em quando — não a cada rolagem — pra não virar poluição visual.
        if (now - lastSnipAt.current < 2200 || Math.random() > 0.5) return;
        lastSnipAt.current = now;
        const x = mouseX.get();
        const y = mouseY.get();
        if (x < 0) return;
        const batch: Snip[] = Array.from({ length: 2 }, () => ({
          id: nextId.current++,
          x: x + (Math.random() * 16 - 8),
          y: y + (Math.random() * 10 - 4),
          dx: Math.random() * 24 - 12,
          rotate: Math.random() * 60 - 30,
        }));
        setSnips((prev) => [...prev, ...batch]);
        batch.forEach((s) => {
          setTimeout(() => setSnips((prev) => prev.filter((p) => p.id !== s.id)), 950);
        });
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("scroll", onScroll);
    };
  }, [active, mouseX, mouseY]);

  if (!active) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-40">
      <motion.div
        style={{ x: springX, y: springY }}
        className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2 text-brass/60"
      >
        <Scissors className="size-5 -rotate-45" />
      </motion.div>
      {snips.map((s) => (
        <svg
          key={s.id}
          viewBox="0 0 14 30"
          width={10}
          height={22}
          className="hair-snip absolute"
          style={
            {
              left: s.x,
              top: s.y,
              "--snip-x": `${s.dx}px`,
              "--snip-rotate": `${s.rotate}deg`,
            } as CSSProperties
          }
        >
          <path d="M5 1 C 0 8, 10 14, 4 22 C 1 26, 8 28, 5 29" fill="none" stroke="#2a2117" strokeWidth={1.6} strokeLinecap="round" />
        </svg>
      ))}
    </div>
  );
}
