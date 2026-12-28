import React from 'react';
import {
  Volume2,
  VolumeX,
  Headphones,
  Coins,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { GameState, ScreenId } from '../types/game';
import { COIN_DISCLAIMER } from '../data/education';
import { expNeededFor } from '../lib/storage';

interface TopBarProps {
  state: GameState;
  activeScreen: ScreenId;
  isMuted: boolean;
  userDisplayName: string | null;
  userPhotoUrl: string | null;
  isCloudBusy: boolean;
  isAnonymous?: boolean;
  onNavigate: (screen: ScreenId) => void;
  onToggleMute: () => void;
  onOpenAccount: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  activeScreen,
  isMuted,
  userDisplayName,
  userPhotoUrl,
  isCloudBusy,
  isAnonymous = false,
  onNavigate,
  onToggleMute,
  onOpenAccount,
}) => {
  const need = expNeededFor(state.level);
  const pct = Math.min(100, Math.round((state.exp / need) * 100));

  const navItems: { id: ScreenId; label: string }[] = [
    { id: 'chars', label: 'Nhân vật' },
    { id: 'shop', label: 'Cửa hàng' },
    { id: 'multiplayer', label: 'Chơi cùng bạn' },
    { id: 'market', label: 'Chợ' },
    { id: 'leaderboard', label: 'Bảng vinh danh' },
    { id: 'rules', label: 'Hướng dẫn' },
  ];

  const showMobileNav = activeScreen !== 'game' && activeScreen !== 'multiplayer';
  const isPlayCompact = activeScreen === 'game' || activeScreen === 'multiplayer';

  return (
    <div className="relative z-30 w-full max-w-full min-w-0 overflow-x-clip bg-white/88 backdrop-blur-md border-b border-purple-100/80 shrink-0">
      <header
        className={`flex w-full min-w-0 items-center justify-between gap-2 md:gap-4 ${
          isPlayCompact
            ? 'px-2.5 py-1 md:px-4 md:py-1.5'
            : 'px-3 py-2 md:px-6 md:py-2.5'
        }`}
      >
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-1.5 text-left shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 rounded-xl pr-1 cursor-pointer min-h-[40px]"
        >
          <span
            className={`flex items-center justify-center rounded-xl bg-gradient-to-br from-pink-400 to-violet-500 text-white shadow-sm ${
              isPlayCompact ? 'h-8 w-8' : 'h-9 w-9'
            }`}
          >
            <Headphones className="h-4 w-4" />
          </span>
          <span className="font-bold tracking-tight text-violet-950 text-[14px] md:text-base whitespace-nowrap">
            ASMR Spa
          </span>
        </button>

        {/* Desktop Nav links */}
        <nav className="hidden lg:flex items-center gap-5 text-[14px] font-semibold text-slate-600">
          {navItems.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 rounded ${
                  isActive
                    ? 'text-violet-900 font-bold border-b-2 border-pink-400'
                    : item.id === 'multiplayer'
                      ? 'text-pink-600 hover:text-pink-700'
                      : 'text-slate-600 hover:text-violet-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Player Stats & Account & Mute */}
        <div className="flex items-center gap-2 md:gap-3.5 shrink-0">
          {/* Level + EXP */}
          <div className="hidden sm:flex items-center gap-2">
            <span
              className="flex h-7.5 w-7.5 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-pink-500 text-white text-xs font-bold tabular-nums shadow-sm"
              title={`Cấp ${state.level}`}
            >
              {state.level}
            </span>
            <div className="w-20 hidden xl:block">
              <div className="flex items-center justify-between text-[11px] font-semibold text-violet-900 tabular-nums">
                <span>XP</span>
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

          {/* Coin & Điểm thư giãn */}
          <div className="flex items-center gap-2.5 text-xs md:text-sm font-bold tabular-nums">
            <span
              className="flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-amber-800"
              title={COIN_DISCLAIMER}
            >
              <Coins className="h-4 w-4 text-amber-500 shrink-0" />
              <span>{state.coins.toLocaleString('vi-VN')}</span>
              <span className="hidden md:inline text-[11px] font-semibold">Coin</span>
            </span>
            <span className="hidden sm:flex items-center gap-1 text-pink-700" title="Điểm thư giãn">
              <Sparkles className="h-4 w-4 text-pink-500 shrink-0" />
              <span>{state.totalTingles.toLocaleString('vi-VN')}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenAccount}
            title={
              userDisplayName
                ? isAnonymous
                  ? `Bạn chơi khách: ${userDisplayName} (nhấn để đổi tên an toàn hoặc đăng nhập)`
                  : `Hồ sơ: ${userDisplayName} (đang lưu trên đám mây)`
                : 'Hồ sơ & Đổi tên an toàn'
            }
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-[11px] font-bold shadow-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              userDisplayName && !isAnonymous
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800 hover:bg-emerald-100'
                : userDisplayName && isAnonymous
                  ? 'border-sky-200 bg-sky-50/90 text-sky-900 hover:bg-sky-100'
                  : 'border-purple-200/80 bg-white text-violet-900 hover:bg-purple-50 pl-2.5'
            }`}
          >
            {userDisplayName ? (
              userPhotoUrl ? (
                <img
                  src={userPhotoUrl}
                  alt={userDisplayName}
                  referrerPolicy="no-referrer"
                  className="h-6.5 w-6.5 rounded-full object-cover border border-white"
                />
              ) : (
                <span
                  className={`flex h-6.5 w-6.5 items-center justify-center rounded-full text-white text-[11px] ${
                    isAnonymous ? 'bg-sky-500' : 'bg-emerald-500'
                  }`}
                >
                  {userDisplayName.charAt(0).toUpperCase()}
                </span>
              )
            ) : (
              <UserIcon className="h-3.5 w-3.5 text-violet-500" />
            )}
            <span className="hidden sm:inline max-w-[100px] truncate">
              {isCloudBusy ? 'Đang tải...' : userDisplayName ? userDisplayName : 'Hồ sơ'}
            </span>
          </button>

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

      {/* Mobile / Tablet compact wrapping nav strip (no horizontal scroll) */}
      {showMobileNav && (
        <nav className="flex lg:hidden flex-wrap items-center justify-center gap-1.5 px-2.5 pb-2">
          {navItems.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  isActive
                    ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white border-transparent shadow-sm'
                    : item.id === 'multiplayer'
                      ? 'bg-rose-50 text-pink-700 border-pink-200'
                      : 'bg-white/90 text-slate-600 border-purple-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
