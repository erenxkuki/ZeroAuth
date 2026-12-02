'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          action?: string;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact' | 'flexible';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  action?: string;
  theme?: 'dark' | 'light' | 'auto';
  size?: 'normal' | 'compact' | 'flexible';
  resetKey?: number;
  className?: string;
  onToken: (token: string) => void;
  onExpire?: () => void;
  onError?: (errorCode?: string) => void;
}

export function TurnstileWidget({
  action,
  theme = 'dark',
  size = 'flexible',
  resetKey = 0,
  className,
  onToken,
  onExpire,
  onError,
}: TurnstileWidgetProps) {
  const siteKey = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onToken, onExpire, onError });
  useEffect(() => {
    callbacksRef.current = { onToken, onExpire, onError };
  }, [onToken, onExpire, onError]);

  const [widgetReady, setWidgetReady] = useState(false);
  const [verifiedLocally, setVerifiedLocally] = useState(false);
  const [widgetError, setWidgetError] = useState<string | null>(null);

  const renderWidget = useCallback(() => {
    if (!siteKey || !containerRef.current || !window.turnstile) return;
    if (widgetIdRef.current !== null) return;

    try {
      const id = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        action,
        theme,
        size,
        callback: (token: string) => {
          setWidgetError(null);
          setVerifiedLocally(true);
          callbacksRef.current.onToken(token);
        },
        'expired-callback': () => {
          setVerifiedLocally(false);
          callbacksRef.current.onExpire?.();
        },
        'error-callback': (code?: string) => {
          setVerifiedLocally(false);
          setWidgetError(
            code
              ? `Challenge check failed (${code}). Retry verification.`
              : 'Challenge check failed. Retry verification.'
          );
          callbacksRef.current.onError?.(code);
        },
      });
      widgetIdRef.current = id;
      setWidgetReady(true);
    } catch {
      setWidgetError('Unable to initialize Cloudflare Turnstile widget.');
    }
  }, [action, siteKey, size, theme]);

  useEffect(() => {
    if (window.turnstile) {
      const raf = requestAnimationFrame(() => {
        renderWidget();
      });
      return () => {
        cancelAnimationFrame(raf);
        if (widgetIdRef.current !== null && window.turnstile) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
      };
    }

    return () => {
      if (widgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [renderWidget]);

  useEffect(() => {
    if (resetKey === 0) return;
    if (widgetIdRef.current !== null && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetKey]);

  const handleManualReset = () => {
    setWidgetError(null);
    setVerifiedLocally(false);
    callbacksRef.current.onExpire?.();
    if (widgetIdRef.current !== null && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    } else {
      renderWidget();
    }
  };

  if (!siteKey) {
    return (
      <div
        className={cn(
          'rounded-lg border border-[#23232D] bg-[#101014] p-3.5 text-xs text-[#92929D]',
          className
        )}
      >
        <div className="flex items-center gap-1.5 text-[#D4D4DC]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#34D399]" />
          <span className="font-medium">Turnstile Challenge (Optional)</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#92929D]">
          Set <code className="font-mono text-[#D4D4DC]">NEXT_PUBLIC_TURNSTILE_SITE_KEY</code>{' '}
          and <code className="font-mono text-[#D4D4DC]">TURNSTILE_SECRET_KEY</code> in{' '}
          <code className="font-mono text-[#D4D4DC]">.env.local</code> to enforce Cloudflare Turnstile.
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-lg border border-[#23232D] bg-[#101014] p-3.5',
        className
      )}
    >
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={renderWidget}
        onError={() =>
          setWidgetError(
            'Could not load Cloudflare Turnstile script. Check network or content blockers.'
          )
        }
      />

      <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-[#D4D4DC]">
          <ShieldCheck
            className={cn(
              'h-3.5 w-3.5',
              verifiedLocally ? 'text-[#34D399]' : 'text-[#8B5CF6]'
            )}
          />
          <span className="font-medium">Cloudflare Turnstile</span>
        </div>
        <button
          type="button"
          onClick={handleManualReset}
          className="inline-flex items-center gap-1 text-[11px] text-[#92929D] hover:text-white transition-colors cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>

      {!widgetReady && !widgetError && (
        <div className="flex h-[65px] items-center justify-center gap-2 rounded-md border border-[#23232D] bg-[#080808] text-xs text-[#92929D]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#8B5CF6]" />
          <span>Initializing human verification...</span>
        </div>
      )}

      <div
        ref={containerRef}
        className={cn('min-h-[65px]', !widgetReady && 'hidden')}
      />

      {widgetError && (
        <p className="mt-2 text-xs text-[#F87171]">{widgetError}</p>
      )}
    </div>
  );
}
