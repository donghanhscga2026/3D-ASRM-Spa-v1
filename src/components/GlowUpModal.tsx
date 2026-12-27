import React, { useMemo, useState } from 'react';
import { RotateCcw, Sparkles, Star, BookOpen } from 'lucide-react';
import { pickLesson } from '../data/education';
import { CharacterData, CharacterStyle, SessionReward } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

interface GlowUpModalProps {
  character: CharacterData;
  characterStyle?: CharacterStyle;
  reward: SessionReward;
  playerLevel: number;
  beforeSnapshot: string | null;
  afterSnapshot: string | null;
  onReplay: () => void;
  onOpenShop: () => void;
}

export const GlowUpModal: React.FC<GlowUpModalProps> = ({
  character,
  characterStyle = 'realistic',
  reward,
  playerLevel,
  beforeSnapshot,
  afterSnapshot,
  onReplay,
  onOpenShop,
}) => {
  const [slider, setSlider] = useState(50);
  const lesson = useMemo(
    () => pickLesson(reward.tingles + playerLevel + reward.spotsCleared),
    [reward.tingles, playerLevel, reward.spotsCleared]
  );

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="animate-screen-reveal w-full max-w-[500px] max-h-[92dvh] overflow-y-auto rounded-3xl bg-[#fffdfd] border-2 border-pink-200 p-5 md:p-7 text-center shadow-[0_24px_60px_rgba(0,0,0,0.38)]">
        {/* Stars */}
        <div className="flex items-center justify-center gap-1.5 mb-2">
          {[1, 2, 3].map((s) => (
            <Star
              key={s}
              className={`h-7 w-7 ${
                s <= reward.stars
                  ? 'fill-amber-400 text-amber-500'
                  : 'fill-slate-100 text-slate-300'
              }`}
            />
          ))}
        </div>

        <h2
          className="text-2xl md:text-3xl font-bold text-violet-950 mb-1"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Làm Tốt Lắm! Rạng Rỡ Quá!
        </h2>
        <p className="text-xs md:text-sm text-slate-600 mb-4">
          Cảm ơn bạn đã kiên nhẫn chăm sóc {character.name}. Kéo thanh trượt để xem trước và sau nhé!
        </p>

        {/* Interactive Before / After Slider */}
        <div className="relative mx-auto mb-4 h-40 w-full max-w-[380px] overflow-hidden rounded-2xl border border-purple-200 bg-purple-50 select-none">
          {beforeSnapshot && afterSnapshot ? (
            <>
              <img
                src={afterSnapshot}
                alt={`Sau khi chăm sóc ${character.name}`}
                className="h-full w-full object-cover"
                draggable={false}
              />
              <img
                src={beforeSnapshot}
                alt={`Trước khi chăm sóc ${character.name}`}
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  clipPath: `inset(0 ${100 - slider}% 0 0)`,
                  filter: 'saturate(0.8) contrast(0.95)',
                }}
                draggable={false}
              />
            </>
          ) : (
            <div className="flex h-full w-full items-center justify-center gap-6 px-6">
              <div className="flex flex-col items-center">
                <div className="h-24 w-24 rounded-full overflow-hidden border-2 border-white shadow-sm opacity-75 grayscale-[0.25]">
                  <CharacterAvatar character={character} style={characterStyle} />
                </div>
                <span className="mt-1.5 text-[11px] font-bold text-slate-500">Trước</span>
              </div>
              <div className="flex flex-col items-center">
                <div className="h-24 w-24 rounded-full overflow-hidden border-2 border-pink-400 shadow-md">
                  <CharacterAvatar character={character} style={characterStyle} />
                </div>
                <span className="mt-1.5 text-[11px] font-bold text-pink-600">Sau Glow-Up</span>
              </div>
            </div>
          )}

          {beforeSnapshot && afterSnapshot && (
            <>
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.4)]"
                style={{ left: `${slider}%` }}
              />
              <span className="pointer-events-none absolute top-2 left-2.5 rounded-full bg-slate-900/70 px-2.5 py-0.5 text-[11px] font-bold text-white">
                Trước
              </span>
              <span className="pointer-events-none absolute top-2 right-2.5 rounded-full bg-pink-600/85 px-2.5 py-0.5 text-[11px] font-bold text-white">
                Sau
              </span>
              <input
                type="range"
                min={5}
                max={95}
                value={slider}
                onChange={(e) => setSlider(Number(e.target.value))}
                aria-label="So sánh trước và sau"
                className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
              />
            </>
          )}
        </div>

        {/* Rewards */}
        <div className="grid grid-cols-4 gap-2 mb-4">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 py-2.5 px-1.5">
            <div className="text-base font-extrabold text-amber-700 tabular-nums">
              +{reward.coins}
            </div>
            <div className="text-[11px] font-semibold text-amber-800">Sao thưởng</div>
          </div>
          <div className="rounded-2xl bg-violet-50 border border-violet-200 py-2.5 px-1.5">
            <div className="text-base font-extrabold text-violet-700 tabular-nums">
              +{reward.exp}
            </div>
            <div className="text-[11px] font-semibold text-violet-800">XP</div>
          </div>
          <div className="rounded-2xl bg-pink-50 border border-pink-200 py-2.5 px-1.5">
            <div className="text-base font-extrabold text-pink-700 tabular-nums">
              +{reward.tingles.toLocaleString('vi-VN')}
            </div>
            <div className="text-[11px] font-semibold text-pink-800">Thư giãn</div>
          </div>
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 py-2.5 px-1.5">
            <div className="text-base font-extrabold text-emerald-700 tabular-nums">
              {reward.spotsCleared}/8
            </div>
            <div className="text-[11px] font-semibold text-emerald-800">Sạch da</div>
          </div>
        </div>

        {/* Điều hay hôm nay card */}
        <div className="mb-4 rounded-2xl border border-sky-200 bg-sky-50/90 p-3.5 text-left">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-sky-900 mb-1">
            <BookOpen className="h-4 w-4 text-sky-600" />
            <span>Điều hay hôm nay · {lesson.category}</span>
          </div>
          <div className="text-sm font-bold text-violet-950 mb-0.5">
            {lesson.icon} {lesson.title}
          </div>
          <p className="text-xs leading-relaxed text-slate-700">{lesson.content}</p>
        </div>

        {reward.leveledUp && (
          <p className="mb-4 text-sm font-bold text-emerald-700">
            Tuyệt vời! Bạn đã lên Cấp {playerLevel} rồi đấy!
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onReplay}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-6 py-2.5 text-sm font-bold text-white shadow-md hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            Chơi tiếp nhé
          </button>
          <button
            type="button"
            onClick={onOpenShop}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-bold text-violet-900 hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-pink-500" />
            Tủ đồ sưu tập
          </button>
        </div>
      </div>
    </div>
  );
};
