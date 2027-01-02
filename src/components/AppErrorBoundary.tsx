import {Component, type ErrorInfo, type ReactNode} from 'react';
import {AlertTriangle, RotateCcw, Trash2} from 'lucide-react';
import {STORAGE_KEYS} from '../domain/storage';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  confirmReset: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    confirmReset: false,
  };

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('F2L Flow encountered a runtime error.', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleConfirmReset = (): void => {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.STATE);
      window.localStorage.removeItem(STORAGE_KEYS.PREV);
      window.localStorage.removeItem('f2l-practice-hide-cube');
    } catch {
      // Ignore storage access errors during recovery
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh w-full flex items-center justify-center p-4 sm:p-6">
        <div
          role="alert"
          aria-live="assertive"
          className="t-card w-full max-w-md p-6 space-y-5 text-center"
        >
          <div className="mx-auto w-12 h-12 rounded-2xl t-well flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 t-accent" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-lg font-bold t-text">Something went wrong</h1>
            <p className="text-xs sm:text-sm t-muted leading-relaxed">
              F2L Flow ran into an unexpected error and paused rendering to protect your session.
            </p>
            {this.state.errorMessage && (
              <p className="t-well mt-2 px-3 py-2 text-[11px] font-mono t-muted break-words text-left">
                {this.state.errorMessage}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="t-btn-primary inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reload App
            </button>

            {!this.state.confirmReset && (
              <button
                type="button"
                onClick={() => this.setState({confirmReset: true})}
                className="t-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Local Data
              </button>
            )}
          </div>

          {this.state.confirmReset && (
            <div className="t-well p-3.5 space-y-3 text-left">
              <p className="text-xs t-muted leading-relaxed">
                This clears saved progress, custom algorithms, notes, and settings stored in this browser, then reloads the app.
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => this.setState({confirmReset: false})}
                  className="t-btn-secondary px-3 min-h-[38px] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={this.handleConfirmReset}
                  className="t-btn-primary px-3 min-h-[38px] text-xs font-semibold cursor-pointer"
                >
                  Confirm Reset
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
}
