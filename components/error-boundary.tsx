'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-[#23232D] bg-[#15151B] p-8 text-center">
          <AlertTriangle className="mb-3 h-8 w-8 text-[#F59E0B]" />
          <h2 className="text-lg font-semibold text-white">
            Something went wrong in this workspace
          </h2>
          <p className="mt-2 max-w-md text-sm text-[#92929D]">
            {this.state.message.startsWith('{')
              ? 'A database permission or validation check failed. Try refreshing or signing back in.'
              : this.state.message}
          </p>
          <Button
            variant="secondary"
            className="mt-5"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            <RotateCcw className="h-4 w-4" />
            Retry View
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}
