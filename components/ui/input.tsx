import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          'flex h-10 w-full rounded-lg border border-[#23232D] bg-[#101014] px-3 py-2 text-sm text-white placeholder:text-[#636370] transition-colors focus-visible:outline-none focus-visible:border-[#8B5CF6] focus-visible:ring-1 focus-visible:ring-[#8B5CF6] disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';
