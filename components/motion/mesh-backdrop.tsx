'use client';

import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ShieldAlert, Fingerprint, KeyRound, FileCode2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export function MeshGradientBackdrop({
  className,
  showParticles = true,
}: {
  className?: string;
  showParticles?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (typeof window === 'undefined' || prefersReduced) return;
    if (!showParticles || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;

    let animId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth;
      height = parent.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles = Array.from({ length: 24 }, (_, idx) => ({
      x: ((idx * 137) % 100) * 0.01,
      y: ((idx * 293) % 100) * 0.01,
      vx: (((idx % 5) - 2) * 0.00018) || 0.00012,
      vy: (((idx % 7) - 3) * 0.00014) || -0.0001,
      r: (idx % 3 === 0 ? 1.8 : 1.1),
      alpha: idx % 2 === 0 ? 0.24 : 0.14,
    }));

    const renderFrame = () => {
      if (document.hidden || width === 0 || height === 0) {
        animId = window.requestAnimationFrame(renderFrame);
        return;
      }
      context.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = 1;
        if (p.x > 1) p.x = 0;
        if (p.y < 0) p.y = 1;
        if (p.y > 1) p.y = 0;

        context.beginPath();
        context.arc(p.x * width, p.y * height, p.r, 0, Math.PI * 2);
        context.fillStyle = `rgba(168, 85, 247, ${p.alpha})`;
        context.fill();
      }

      animId = window.requestAnimationFrame(renderFrame);
    };

    window.addEventListener('resize', resize);
    animId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(animId);
    };
  }, [showParticles, prefersReduced]);

  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}
    >
      <motion.div
        animate={
          prefersReduced
            ? undefined
            : {
                x: [0, 20, 0],
                y: [0, 15, 0],
                scale: [1, 1.06, 1],
              }
        }
        transition={{
          duration: 12,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -left-24 -top-28 h-[420px] w-[520px] rounded-full opacity-20 blur-[110px]"
        style={{
          background:
            'radial-gradient(circle at center, rgba(139, 92, 246, 0.55), rgba(139, 92, 246, 0) 70%)',
        }}
      />
      <motion.div
        animate={
          prefersReduced
            ? undefined
            : {
                x: [0, -18, 0],
                y: [0, -14, 0],
                scale: [1, 1.05, 1],
              }
        }
        transition={{
          duration: 15,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -bottom-32 right-0 h-[380px] w-[480px] rounded-full opacity-15 blur-[120px]"
        style={{
          background:
            'radial-gradient(circle at center, rgba(168, 85, 247, 0.45), rgba(8, 8, 8, 0) 72%)',
        }}
      />
      {showParticles && (
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      )}
    </div>
  );
}

const PIPELINE_STAGES = [
  {
    step: 'Stage 01',
    title: 'Client Request',
    detail: 'POST + X-ZeroAuth-Client',
    icon: KeyRound,
  },
  {
    step: 'Stage 02',
    title: 'Anti-Fetch Shield',
    detail: 'Nonce & proxy verification',
    icon: ShieldAlert,
  },
  {
    step: 'Stage 03',
    title: 'HWID Engine',
    detail: 'SHA-256 fingerprint match',
    icon: Fingerprint,
  },
  {
    step: 'Stage 04',
    title: 'Script Stream',
    detail: 'Verified payload delivery',
    icon: FileCode2,
  },
];

export function SecurityPipelineSvg({ className }: { className?: string }) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      className={cn(
        'relative rounded-xl border border-[#23232D] bg-[#15151B] p-6',
        className
      )}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-[#A855F7]">
          ZeroAuth Edge Verification Pipeline
        </p>
        <p className="font-mono text-xs text-[#92929D] tabular-nums">
          4-stage request inspection
        </p>
      </div>

      <div className="relative grid gap-4 md:grid-cols-4">
        {/* Desktop SVG connecting flow track */}
        <svg
          aria-hidden="true"
          viewBox="0 0 900 20"
          preserveAspectRatio="none"
          className="pointer-events-none absolute left-[12%] right-[12%] top-7 hidden h-5 w-[76%] md:block"
        >
          <path
            d="M 0 10 L 900 10"
            stroke="#23232D"
            strokeWidth="2"
            fill="none"
          />
          <motion.path
            d="M 0 10 L 900 10"
            stroke="#8B5CF6"
            strokeWidth="2"
            fill="none"
            initial={prefersReduced ? undefined : { pathLength: 0, opacity: 0 }}
            whileInView={prefersReduced ? undefined : { pathLength: 1, opacity: 1 }}
            viewport={{ once: true, margin: '-20px' }}
            transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
          />
          <motion.path
            d="M 0 10 L 900 10"
            stroke="#C084FC"
            strokeWidth="2"
            strokeDasharray="6 26"
            fill="none"
            animate={
              prefersReduced
                ? undefined
                : {
                    strokeDashoffset: [0, -32],
                  }
            }
            transition={{
              duration: 1.8,
              repeat: Infinity,
              ease: 'linear',
            }}
          />
        </svg>

        {PIPELINE_STAGES.map((stage, idx) => {
          const Icon = stage.icon;
          return (
            <motion.div
              key={stage.step}
              initial={prefersReduced ? undefined : { opacity: 0, y: 16, filter: 'blur(4px)' }}
              whileInView={prefersReduced ? undefined : { opacity: 1, y: 0, filter: 'blur(0px)' }}
              viewport={{ once: true, margin: '-20px' }}
              transition={{
                duration: 0.6,
                delay: idx * 0.1,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative z-10 rounded-lg border border-[#23232D] bg-[#080808] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-[#8B5CF6]">
                  {stage.step}
                </span>
                <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[#23232D] bg-[#15151B]">
                  <Icon className="h-3.5 w-3.5 text-[#A855F7]" />
                </div>
              </div>
              <p className="mt-3 text-sm font-semibold text-white">
                {stage.title}
              </p>
              <p className="mt-1 font-mono text-xs text-[#92929D]">
                {stage.detail}
              </p>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
