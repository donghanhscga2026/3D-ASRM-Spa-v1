import React from 'react';
import { AlertTriangle, RotateCcw, ArrowLeft, X } from 'lucide-react';

interface ErrorBoundaryProps {
  scopeName: string;
  variant?: 'fullscreen' | 'modal' | 'panel';
  onClose?: () => void;
  onReset?: () => void;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorCode: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorCode: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const rawMsg = error instanceof Error ? error.message : String(error || 'Unknown render error');
    const code =
      error && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : error instanceof Error
          ? error.name
          : 'RENDER_ERROR';
    return {
      hasError: true,
      errorMessage: rawMsg.slice(0, 180),
      errorCode: code.slice(0, 48),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.scopeName}]`, error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', errorCode: '' });
    this.props.onReset?.();
  };

  private handleBackOrReload = () => {
    if (this.props.onClose) {
      this.setState({ hasError: false, errorMessage: '', errorCode: '' });
      this.props.onClose();
      return;
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { scopeName, variant = 'panel', onClose } = this.props;
    const isFullscreen = variant === 'fullscreen';
    const isModal = variant === 'modal';

    const card = (
      <div className="w-full max-w-md rounded-3xl bg-white border-2 border-rose-200 p-6 shadow-2xl text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-extrabold text-violet-950">
            Ôi, phần {scopeName} gặp sự cố nhỏ
          </h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Dữ liệu của bạn vẫn an toàn. Bạn bấm <strong>Thử lại</strong> hoặc{' '}
            <strong>{onClose ? 'Đóng' : 'Tải lại trang'}</strong> để tiếp tục nhé!
          </p>
        </div>

        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-left text-[11px] text-rose-800 break-words">
          <div className="font-semibold">
            Không thể hiển thị phần này lúc này. Bạn hãy thử bấm Thử lại hoặc quay về Trang chủ nhé!
          </div>
          <div className="mt-0.5 text-[10px] font-mono text-rose-500">
            Mã hỗ trợ: {(this.state.errorCode || 'RENDER_ERROR').replace(/[^A-Z0-9_-]/gi, '').slice(0, 24)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Thử lại
          </button>
          <button
            type="button"
            onClick={this.handleBackOrReload}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border-2 border-purple-200 bg-white px-5 py-2.5 text-xs font-bold text-violet-900 hover:bg-purple-50 cursor-pointer"
          >
            {onClose ? <ArrowLeft className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
            {onClose ? 'Đóng / Quay lại' : 'Tải lại trang'}
          </button>
        </div>
      </div>
    );

    if (isFullscreen) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center p-4 bg-gradient-to-br from-[#fdf2f8] via-[#f5f3ff] to-[#e0f2fe]">
          {card}
        </div>
      );
    }

    if (isModal) {
      return (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-violet-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          {card}
        </div>
      );
    }

    return (
      <section className="relative z-10 flex-1 overflow-y-auto px-4 py-8 flex items-center justify-center">
        {card}
      </section>
    );
  }
}
