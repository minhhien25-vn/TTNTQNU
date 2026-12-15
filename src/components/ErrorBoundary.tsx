import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled UI error:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <main
          className="min-h-dvh flex items-center justify-center p-6"
          style={{ backgroundColor: 'var(--bg)', color: 'var(--text)' }}
        >
          <div
            className="w-full max-w-md border p-6 space-y-4 text-center"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-modal)',
            }}
          >
            <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
              Đã xảy ra lỗi hiển thị
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Ứng dụng gặp sự cố bất ngờ. Vui lòng tải lại trang để tiếp tục vào đấu trường.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 text-sm font-medium border cursor-pointer transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--accent-ink)',
                color: 'var(--accent-ink-text)',
                borderColor: 'var(--accent-ink)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              Tải lại trang
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
