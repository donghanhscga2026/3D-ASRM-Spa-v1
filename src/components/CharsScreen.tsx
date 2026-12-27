import React from 'react';
import { ArrowLeft, Lock, Play, Check } from 'lucide-react';
import { CHARACTERS } from '../data/gameData';
import { canUnlockByPlaying, getItemUnlockRequirement } from '../data/education';
import { CharacterStyle, GameState, ScreenId } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

interface CharsScreenProps {
  state: GameState;
  onSelectChar: (id: string) => void;
  onUnlockChar: (id: string) => void;
  onChangeStyle: (style: CharacterStyle) => void;
  onStartGame: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export const CharsScreen: React.FC<CharsScreenProps> = ({
  state,
  onSelectChar,
  onUnlockChar,
  onChangeStyle,
  onStartGame,
  onNavigate,
}) => {
  return (
    <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-[1040px]">
        <div className="text-center mb-4">
          <h2
            className="text-3xl font-bold text-violet-950 mb-1"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Chọn nhân vật
          </h2>
          <p className="text-sm text-slate-600 mb-3">
            3 bộ phong cách · 10 nhân vật nữ đặc sắc · Biểu cảm linh hoạt theo tác động Spa
          </p>

          {/* Character Style Toggle (3 Styles) */}
          <div className="inline-flex flex-wrap items-center justify-center gap-1 rounded-full bg-white/90 border border-purple-200/80 p-1 shadow-sm">
            <button
              type="button"
              onClick={() => onChangeStyle('realistic')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                state.characterStyle === 'realistic'
                  ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-violet-900'
              }`}
            >
              Chân dung người thật
            </button>
            <button
              type="button"
              onClick={() => onChangeStyle('anime2d')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                state.characterStyle === 'anime2d'
                  ? 'bg-gradient-to-r from-rose-400 to-fuchsia-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-violet-900'
              }`}
            >
              Hoạt hình 2D Nhật
            </button>
            <button
              type="button"
              onClick={() => onChangeStyle('pixar3d')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                state.characterStyle === 'pixar3d'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-violet-900'
              }`}
            >
              Hoạt hình 3D Pixar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-6">
          {CHARACTERS.map((char) => {
            const unlocked = state.unlockedChars.includes(char.id);
            const selected = state.selectedChar === char.id;
            const req = getItemUnlockRequirement(char.reqLevel);
            const readyToUnlock = canUnlockByPlaying(
              char.reqLevel,
              state.level,
              state.sessionsCompleted
            );
            return (
              <div
                key={char.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectChar(char.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectChar(char.id);
                  }
                }}
                className={`relative flex flex-col items-center rounded-2xl p-3 text-center transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 ${
                  selected
                    ? 'bg-gradient-to-b from-white to-rose-50 border-2 border-pink-400 shadow-[0_10px_24px_rgba(244,114,182,0.26)] -translate-y-0.5'
                    : unlocked
                      ? 'bg-white/92 border-2 border-white shadow-[0_6px_16px_rgba(76,29,149,0.08)] hover:-translate-y-1'
                      : 'bg-slate-100/90 border-2 border-slate-200/80 opacity-95 hover:-translate-y-0.5'
                }`}
              >
                {/* Status line */}
                <div className="h-4 mb-1 flex items-center justify-center text-[11px] font-bold">
                  {selected ? (
                    <span className="inline-flex items-center gap-0.5 text-pink-600">
                      <Check className="h-3 w-3" /> Đang chọn
                    </span>
                  ) : !unlocked ? (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Lock className="h-3 w-3" /> {readyToUnlock ? 'Sẵn sàng mở!' : `Cấp ${req.minLevel}`}
                    </span>
                  ) : (
                    <span className="text-emerald-700">{char.bonusText}</span>
                  )}
                </div>

                {/* Avatar */}
                <div
                  className={`h-[76px] w-[76px] overflow-hidden border-2 border-white shadow-sm mb-2 ${
                    state.characterStyle === 'realistic' ? 'rounded-full' : 'rounded-2xl'
                  } ${!unlocked ? 'grayscale-[0.55] brightness-95' : ''}`}
                >
                  <CharacterAvatar character={char} style={state.characterStyle} />
                </div>

                <div className="text-[13px] font-extrabold text-violet-950 tracking-wide">
                  {char.name}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {state.characterStyle === 'anime2d' && char.animeRoleLabel
                    ? char.animeRoleLabel
                    : char.trait}
                </div>
                <div className="text-[11px] font-medium text-violet-700 mt-1 leading-snug">
                  {char.pref}
                </div>

                {(selected || !unlocked) && (
                  <div className="mt-1.5 text-[11px] font-semibold text-emerald-700">
                    {unlocked ? char.bonusText : req.label}
                  </div>
                )}

                {!unlocked && (
                  <button
                    type="button"
                    disabled={!readyToUnlock}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUnlockChar(char.id);
                    }}
                    className={`mt-2 w-full rounded-full py-1.5 text-xs font-bold transition-all cursor-pointer ${
                      readyToUnlock
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-sm hover:brightness-105'
                        : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {readyToUnlock ? 'Mở miễn phí' : 'Chơi thêm nhé'}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </button>
          <button
            type="button"
            onClick={onStartGame}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-7 py-2.5 text-sm font-bold text-white shadow-[0_8px_22px_rgba(139,92,246,0.32)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            Xác nhận chọn
          </button>
        </div>
      </div>
    </section>
  );
};
