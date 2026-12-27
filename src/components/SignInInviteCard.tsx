import React from 'react';
import { Cloud, Mail, Trophy, X } from 'lucide-react';

interface SignInInviteCardProps {
  title?: string;
  description?: string;
  onGoogleSignIn: () => void;
  onOpenEmailAuth: () => void;
  onDismiss: () => void;
  isBusy?: boolean;
  compact?: boolean;
}

export const SignInInviteCard: React.FC<SignInInviteCardProps> = ({
  title = 'Đăng nhập để giữ tiến trình & lên Bảng vinh danh!',
  description = 'Chơi khách vẫn rất vui để trải nghiệm thử. Khi đăng nhập, Coin, kho đồ, cấp độ và lịch sử sẽ lưu an toàn trên đám mây mọi lúc mọi nơi.',
  onGoogleSignIn,
  onOpenEmailAuth,
  onDismiss,
  isBusy = false,
  compact = false,
}) => {
  return (
    <div
      className={`relative rounded-2xl border border-sky-200 bg-gradient-to-r from-sky-50 via-purple-50 to-pink-50 shadow-sm ${
        compact ? 'p-3 text-left' : 'p-4 text-left'
      }`}
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Để sau"
        title="Để sau"
        className="absolute top-2.5 right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/80 text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      <div className={`flex items-start gap-2.5 pr-6 ${compact ? 'mb-2.5' : 'mb-3'}`}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-violet-500 text-white shadow-sm">
          <Cloud className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className={`${compact ? 'text-xs' : 'text-sm'} font-extrabold text-violet-950`}>
            {title}
          </div>
          <p className={`${compact ? 'text-[11px]' : 'text-xs'} text-slate-600 leading-snug mt-0.5`}>
            {description}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={onGoogleSignIn}
          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
        >
          <Trophy className="h-3.5 w-3.5" />
          Đăng nhập Google
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={onOpenEmailAuth}
          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-violet-200 bg-white px-3.5 py-1.5 text-xs font-bold text-violet-900 hover:bg-purple-50 cursor-pointer disabled:opacity-60"
        >
          <Mail className="h-3.5 w-3.5 text-violet-600" />
          Email & Mật khẩu
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="ml-auto text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-2 py-1 cursor-pointer"
        >
          Để sau
        </button>
      </div>
    </div>
  );
};
