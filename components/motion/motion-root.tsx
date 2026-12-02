'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import Lenis from 'lenis';

const emptySubscribe = () => () => {};

export function MotionRoot({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith('/dashboard');
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || isDashboard) {
      return;
    }

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.2,
    });

    let rafId: number;
    const updateLenis = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(updateLenis);
    };
    rafId = requestAnimationFrame(updateLenis);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, [isDashboard]);

  return (
    <MotionConfig reducedMotion={mounted ? 'user' : 'never'}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={pathname}
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0.96, y: -4 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  );
}
