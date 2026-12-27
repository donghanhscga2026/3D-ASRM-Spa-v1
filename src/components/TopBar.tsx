import React from 'react';
import { Volume2, VolumeX, Headphones, Coins, Sparkles, Cloud, LogOut } from 'lucide-react';
import { GameState, ScreenId } from '../types/game';
import { expNeededFor } from '../lib/storage';

interface TopBarProps {
  state: GameState;
  activeScreen: ScreenId;
  isMuted: boolean;
  userDisplayName: string | null;
  userPhotoUrl: string | null;
  isCloudBusy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onToggleMute: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  activeScreen,
  isMuted,
  userDisplayName,
  userPhotoUrl,
  isCloudBusy,
  onNavigate,
  onToggleMute,
  onSignIn,
  onSignOut,
}) => {
  const need = expNeededFor(state.level);
  const pct = Math.min(100, Math.round((state.exp / need) * 100));

  const navItems: { id: ScreenId; label: string }[] = [
    { id: 'chars', label: 'Nhân vật' },
    { id: 'shop', label: 'Cửa hàng' },
    { id: 'rules', label: 'Luật chơi' },
  ];

  return (
    <header className="relative z-30 flex items-center justify-between gap-4 px-4 py-3 md:px-6 bg-white/80 backdrop-blur-md border-b border-purple-100/80">
      {/* Brand */}
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="flex items-center gap-2.5 text-left shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 rounded-xl pr-1 cursor-pointer"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-pink-400 to-violet-500 text-white shadow-sm">
          <Headphones className="h-4.5 w-4.5" />
        </span>
        <span className="font-bold tracking-tight text-violet-950 text-[15px] md:text-base whitespace-nowrap">
          ASMR Spa
        </span>
      </button>

      {/* Nav links */}
      <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
        {navItems.map((item) => {
          const isActive = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 rounded ${
                isActive
                  ? 'text-violet-900 font-semibold border-b-2 border-pink-400'
                  : 'text-slate-600 hover:text-violet-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Player Stats & Mute */}
      <div className="flex items-center gap-2.5 md:gap-4 shrink-0">
        {/* Level + EXP */}
        <div className="hidden sm:flex items-center gap-2">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-pink-500 text-white text-xs font-bold tabular-nums shadow-sm"
            title={`Cấp ${state.level}`}
          >
            {state.level}
          </span>
          <div className="w-20">
            <div className="flex items-center justify-between text-[11px] font-semibold text-violet-900 tabular-nums">
              <span>Cấp</span>
              <span>
                {state.exp}/{need}
              </span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-violet-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-400 to-pink-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Coins & Tingles clean tabular readouts */}
        <div className="flex items-center gap-3 text-xs md:text-sm font-bold tabular-nums">
          <span className="flex items-center gap-1 text-amber-700" title="Xu của bạn">
            <Coins className="h-4 w-4 text-amber-500 shrink-0" />
            <span>{state.coins.toLocaleString('vi-VN')}</span>
          </span>
          <span className="hidden sm:flex items-center gap-1 text-pink-700" title="Tổng điểm Tingle">
            <Sparkles className="h-4 w-4 text-pink-500 shrink-0" />
            <span>{state.totalTingles.toLocaleString('vi-VN')}</span>
          </span>
        </div>

        {userDisplayName ? (
          <button
            type="button"
            onClick={onSignOut}
            disabled={isCloudBusy}
            title={`Đang đồng bộ: ${userDisplayName} (nhấn để đăng xuất)`}
            className="flex h-9 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 pl-1 pr-2.5 text-[11px] font-bold text-emerald-800 shadow-sm hover:bg-emerald-100 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            {userPhotoUrl ? (
              <img
                src={userPhotoUrl}
                alt={userDisplayName}
                referrerPolicy="no-referrer"
                className="h-6.5 w-6.5 rounded-full object-cover border border-white"
              />
            ) : (
              <span className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-emerald-500 text-white text-[11px]">
                {userDisplayName.charAt(0).toUpperCase()}
              </span>
            )}
            <LogOut className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={isCloudBusy}
            title="Đăng nhập Google để lưu dữ liệu lên đám mây"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-purple-200/80 bg-white px-3 text-[11px] font-bold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Cloud className="h-3.5 w-3.5 text-violet-500" />
            <span className="hidden sm:inline">{isCloudBusy ? 'Đang tải...' : 'Lưu mây'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          title={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-purple-200/80 bg-white text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
        >
          {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
};
