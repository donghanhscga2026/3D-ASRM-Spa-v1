import React, { useMemo } from 'react';
import { RotateCcw, Sparkles, Star } from 'lucide-react';
import { getTodayLesson } from '../data/education';
import { useModalA11y } from '../lib/useModalA11y';
import { CharacterData, CharacterStyle, CharacterViewAngle, SessionReward } from '../types/game';
import { BeforeAfterCard } from './BeforeAfterCard';

interface GlowUpModalProps {
  character: CharacterData;
  characterStyle?: CharacterStyle;
  viewAngle?: CharacterViewAngle;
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
  viewAngle = 'front',
  reward,
  playerLevel,
  beforeSnapshot,
  afterSnapshot,
  onReplay,
  onOpenShop,
}) => {
  const lesson = useMemo(() => getTodayLesson(), []);
  const dialogRef = useModalA11y<HTMLDivElement>(true);

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kết quả buổi Spa thư giãn"
    >
      <div
        ref={dialogRef}
        className="animate-screen-reveal w-full max-w-[520px] max-h-[92dvh] overflow-y-auto rounded-3xl bg-[#fffdfd] border-2 border-pink-200 p-5 md:p-6 text-center shadow-[0_24px_60px_rgba(0,0,0,0.38)]"
      >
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
        <p className="text-xs md:text-sm text-slate-600 mb-3">
          Cảm ơn bạn đã kiên nhẫn chăm sóc {character.name}. Kéo thanh trượt xem Trước / Sau hoặc tải thẻ nhé!
        </p>

        {/* Privacy-safe Before / After Card (NO name, email, uid, room code) */}
        <div className="mb-3.5">
          <BeforeAfterCard
            character={character}
            characterStyle={characterStyle}
            viewAngle={viewAngle}
            modeLabel="Spa thư giãn"
            score={reward.tingles}
            stars={reward.stars}
            lesson={lesson}
            beforeSnapshot={beforeSnapshot}
            afterSnapshot={afterSnapshot}
          />
        </div>

        {/* Rewards */}
        <div className="grid grid-cols-4 gap-2 mb-4">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 py-2.5 px-1.5">
            <div className="text-base font-extrabold text-amber-700 tabular-nums">
              +{reward.coins}
            </div>
            <div className="text-[11px] font-semibold text-amber-800">Coin</div>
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

        {reward.leveledUp && (
          <p className="mb-4 text-sm font-bold text-emerald-700">
            Tuyệt vời! Bạn đã lên Cấp {playerLevel} rồi đấy!
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onReplay}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-6 py-2.5 text-sm font-bold text-white shadow-md hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            Chơi tiếp nhé
          </button>
          <button
            type="button"
            onClick={onOpenShop}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-bold text-violet-900 hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-pink-500" />
            Cửa hàng
          </button>
        </div>
      </div>
    </div>
  );
};
