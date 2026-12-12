import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0D150E] text-neutral-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#18261A] border border-rose-500/40 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-300">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Zaitoon Master Admin Recovery
                </h2>
                <p className="text-xs text-neutral-400">
                  A rendering error was safely intercepted.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#121C14] border border-[#243526] text-xs font-mono text-rose-300 break-words">
              {this.state.errorMessage}
            </div>

            <button
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold text-xs transition-colors cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Reload Control Center</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
