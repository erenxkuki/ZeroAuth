'use client';

import React, { useRef, useState, useSyncExternalStore } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { cn } from '@/lib/utils';

const emptySubscribe = () => () => {};

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
}

export function TiltCard({ children, className, maxTilt = 4 }: TiltCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [hovered, setHovered] = useState(false);
  const [glowPos, setGlowPos] = useState({ x: 50, y: 50 });

  const reduceMotion = mounted && Boolean(prefersReduced);

  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);

  const springRx = useSpring(rotateX, { stiffness: 260, damping: 24 });
  const springRy = useSpring(rotateY, { stiffness: 260, damping: 24 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduceMotion || !ref.current) return;
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    rotateX.set((0.5 - py) * (maxTilt * 2));
    rotateY.set((px - 0.5) * (maxTilt * 2));
    setGlowPos({ x: Math.round(px * 100), y: Math.round(py * 100) });
  };

  const handleMouseLeave = () => {
    setHovered(false);
    rotateX.set(0);
    rotateY.set(0);
  };

  return (
    <motion.div
      ref={ref}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        !mounted || reduceMotion
          ? undefined
          : {
              transformPerspective: 1000,
              rotateX: springRx,
              rotateY: springRy,
            }
      }
      className={cn(
        'relative overflow-hidden transition-colors duration-200 hover:border-[#8B5CF6]/45',
        className
      )}
    >
      {mounted && !reduceMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: hovered ? 1 : 0,
            background: `radial-gradient(420px circle at ${glowPos.x}% ${glowPos.y}%, rgba(139, 92, 246, 0.10), transparent 60%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}
