import React from 'react';
import { Coffee, RotateCw, Home } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log technical details only to developer console, never expose to users
    console.error('[Interora UI Guard]', error, info);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl p-6 sm:p-8 border border-slate-200 shadow-sm text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Coffee className="w-7 h-7" />
            </div>

            <div className="space-y-2">
              <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700">
                Tiny Plot Twist
              </span>
              <h1 className="text-xl font-bold text-slate-900">
                Well, this page tripped over its shoelaces!
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                Don&apos;t worry — your account and data are completely safe. Give the page a quick refresh or head back home.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <Button
                variant="primary"
                size="sm"
                className="w-full sm:w-auto justify-center"
                onClick={() => window.location.reload()}
              >
                <RotateCw className="w-3.5 h-3.5 mr-1.5" />
                Refresh Page
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto justify-center"
                onClick={() => {
                  this.setState({ hasError: false });
                  window.location.href = '/';
                }}
              >
                <Home className="w-3.5 h-3.5 mr-1.5" />
                Go to Home
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
