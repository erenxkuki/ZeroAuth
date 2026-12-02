'use client';

import React, { useEffect, useRef, useState } from 'react';
import { animate, useInView, useReducedMotion } from 'motion/react';

interface AnimatedCounterProps {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  format?: 'number' | 'decimal';
  decimals?: number;
  className?: string;
}

export function AnimatedCounter({
  value,
  duration = 1.0,
  prefix = '',
  suffix = '',
  format = 'number',
  decimals = 0,
  className,
}: AnimatedCounterProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const isInView = useInView(spanRef, { once: true, margin: '-20px' });
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState<string>(() =>
    format === 'decimal' ? (0).toFixed(decimals) : '0'
  );

  useEffect(() => {
    if (!isInView || prefersReduced) return;

    const controls = animate(0, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        if (format === 'decimal') {
          setDisplay(latest.toFixed(decimals));
        } else {
          setDisplay(Math.round(latest).toLocaleString('en-US'));
        }
      },
      onComplete: () => {
        setDisplay(format === 'decimal' ? value.toFixed(decimals) : value.toLocaleString('en-US'));
      },
    });

    return () => controls.stop();
  }, [isInView, value, duration, format, decimals, prefersReduced]);

  const shown = prefersReduced
    ? format === 'decimal'
      ? value.toFixed(decimals)
      : value.toLocaleString('en-US')
    : display;

  return (
    <span ref={spanRef} className={className}>
      {prefix}
      {shown}
      {suffix}
    </span>
  );
}
