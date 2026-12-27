import React from 'react';
import { Play, ShoppingBag, Gift, Trophy, Check, Users, Store } from 'lucide-react';
import { DAILY_REWARDS } from '../data/gameData';
import { CharacterData, GameState, QuestDef, ScreenId } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

interface HomeScreenProps {
  state: GameState;
  selectedChar: CharacterData;
  quests: QuestDef[];
  onNavigate: (screen: ScreenId) => void;
  onStartQuick: () => void;
  onClaimDaily: () => void;
  onClaimQuest: (idx: number, reward: number) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  state,
  selectedChar,
  quests,
  onNavigate,
  onStartQuick,
  onClaimDaily,
  onClaimQuest,
}) => {
  const doneCount = state.quests.claimed.filter(Boolean).length;

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-10 md:py-8 flex items-center justify-center">
      <div className="grid w-full max-w-[1040px] grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-8 items-stretch">
        {/* Hero */}
        <div className="flex flex-col justify-between rounded-3xl bg-white/88 backdrop-blur-md border border-white p-7 md:p-10 shadow-[0_14px_40px_rgba(76,29,149,0.12)]">
          <div>
            <p className="text-xs font-semibold text-violet-700 mb-3">
              Phòng Spa 3D · Quy trình 4 bước · So sánh Trước / Sau
            </p>
            <h1
              className="text-5xl md:text-6xl font-bold tracking-tight text-violet-950 leading-[1.06] mb-4"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              ASMR:{' '}
              <span className="bg-gradient-to-r from-pink-500 via-violet-500 to-sky-500 bg-clip-text text-transparent">
                Spa 3D
              </span>
            </h1>
            <p className="text-[15px] leading-relaxed text-slate-600 max-w-lg mb-7">
              Chăm sóc <strong className="text-violet-900 font-semibold">10 nhân vật 3D đặc sắc</strong> với 8 dụng cụ thật, quy trình làm sạch – gắp mụn – đắp mặt nạ – dưỡng môi bóng, 7 biểu cảm sống động và âm thanh{' '}
              <strong className="text-violet-900 font-semibold">Pink Noise & chuông thiền</strong>.
            </p>

            {/* Quick selected character strip */}
            <div className="mb-7 flex items-center gap-3.5 py-3 border-y border-purple-100/90">
              <div
                className={`h-12 w-12 shrink-0 overflow-hidden border-2 border-white shadow-sm ${
                  state.characterStyle === 'realistic' ? 'rounded-full' : 'rounded-xl'
                }`}
              >
                <CharacterAvatar character={selectedChar} style={state.characterStyle} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-slate-500">Đang chọn chăm sóc</div>
                <div className="text-sm font-bold text-violet-950 truncate">
                  {selectedChar.name}{' '}
                  <span className="font-normal text-slate-500">· {selectedChar.pref}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('chars')}
                className="text-xs font-semibold text-pink-600 hover:text-pink-700 underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Đổi nhân vật
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onStartQuick}
              className="col-span-2 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-7 py-3.5 text-base font-bold text-white shadow-[0_8px_22px_rgba(139,92,246,0.32)] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(139,92,246,0.4)] active:translate-y-0 transition-all cursor-pointer whitespace-nowrap"
            >
              <Play className="h-4.5 w-4.5 fill-current" />
              Chơi đơn Spa 3D
            </button>
            <button
              type="button"
              onClick={() => onNavigate('multiplayer')}
              className="col-span-2 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-rose-400 to-amber-400 px-6 py-2.5 text-sm font-bold text-white shadow-[0_6px_18px_rgba(244,63,94,0.25)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Users className="h-4 w-4" />
              Đấu 4 người online
            </button>
            <button
              type="button"
              onClick={() => onNavigate('market')}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-purple-200 bg-white px-4 py-2 text-xs md:text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Store className="h-4 w-4 text-emerald-500" />
              Chợ trao đổi
            </button>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-purple-200 bg-white px-4 py-2 text-xs md:text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trophy className="h-4 w-4 text-amber-500" />
              Bảng đua top
            </button>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-full border border-purple-200 bg-purple-50/70 px-4 py-2 text-xs font-semibold text-violet-900 hover:bg-purple-100/80 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-pink-500" />
              Cửa hàng phụ kiện & trang phục
            </button>
          </div>
        </div>

        {/* Side cards: Daily Check-in + Quests */}
        <div className="flex flex-col gap-5 justify-between">
          <div className="rounded-3xl bg-white/88 backdrop-blur-md border border-white p-5 md:p-6 shadow-[0_10px_28px_rgba(76,29,149,0.09)]">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-violet-950">
                <Gift className="h-4 w-4 text-amber-500" />
                Điểm danh nhận thưởng
              </h2>
              <button
                type="button"
                disabled={state.dailyClaimed}
                onClick={onClaimDaily}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  state.dailyClaimed
                    ? 'bg-slate-100 text-slate-500 cursor-not-allowed'
                    : 'bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-sm hover:-translate-y-0.5'
                }`}
              >
                {state.dailyClaimed ? 'Đã nhận' : 'Nhận quà'}
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {DAILY_REWARDS.map((reward, idx) => {
                const day = idx + 1;
                const isDone =
                  day < state.dailyDay || (day === state.dailyDay && state.dailyClaimed);
                const isToday = day === state.dailyDay && !state.dailyClaimed;
                return (
                  <div
                    key={day}
                    className={`rounded-2xl border px-1.5 py-2.5 text-center text-[11px] font-semibold transition-colors ${
                      isDone
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : isToday
                          ? 'bg-amber-50 border-amber-400 text-amber-900 shadow-sm'
                          : 'bg-purple-50/70 border-purple-100 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-0.5">
                      {isDone && <Check className="h-3 w-3" />}
                      <span>Ngày {day}</span>
                    </div>
                    <div className="mt-1 tabular-nums font-bold">+{reward}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex-1 rounded-3xl bg-white/88 backdrop-blur-md border border-white p-5 md:p-6 shadow-[0_10px_28px_rgba(76,29,149,0.09)]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-violet-950">
                <Trophy className="h-4 w-4 text-violet-500" />
                Nhiệm vụ thư giãn
              </h2>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {doneCount}/3 hoàn thành
              </span>
            </div>

            <div className="divide-y divide-purple-100">
              {quests.map((q) => {
                const claimed = !!state.quests.claimed[q.idx];
                const ready = q.prog >= q.target && !claimed;
                return (
                  <div
                    key={q.idx}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-slate-800">{q.title}</div>
                      <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {Math.min(q.prog, q.target)}/{q.target} · Thưởng +{q.reward} Xu
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => onClaimQuest(q.idx, q.reward)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        claimed
                          ? 'bg-emerald-50 text-emerald-700 cursor-default'
                          : ready
                            ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-sm hover:-translate-y-0.5'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {claimed ? 'Xong' : ready ? 'Nhận' : 'Chưa'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
