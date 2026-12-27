import React from 'react';
import { Play, Sparkles, Gift, Trophy, Check, Users, HeartHandshake, Store, Coins, Target } from 'lucide-react';
import { CHARACTERS, DAILY_REWARDS } from '../data/gameData';
import { getNextLockedCharacter } from '../data/characterUnlock';
import { COIN_DISCLAIMER } from '../data/education';
import { CharacterData, GameState, QuestDef, ScreenId } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';
import { SignInInviteCard } from './SignInInviteCard';

interface HomeScreenProps {
  state: GameState;
  selectedChar: CharacterData;
  quests: QuestDef[];
  isPermanentAccount: boolean;
  showSignInInvite: boolean;
  isCloudBusy: boolean;
  onGoogleSignIn: () => void;
  onOpenEmailAuth: () => void;
  onDismissSignInInvite: () => void;
  onNavigate: (screen: ScreenId) => void;
  onStartQuick: () => void;
  onClaimDaily: () => void;
  onClaimQuest: (idx: number, reward: number) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  state,
  selectedChar,
  quests,
  isPermanentAccount,
  showSignInInvite,
  isCloudBusy,
  onGoogleSignIn,
  onOpenEmailAuth,
  onDismissSignInInvite,
  onNavigate,
  onStartQuick,
  onClaimDaily,
  onClaimQuest,
}) => {
  const doneCount = state.quests.claimed.filter(Boolean).length;
  const nextLocked = getNextLockedCharacter(CHARACTERS, state);

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-10 md:py-8 flex items-center justify-center">
      <div className="grid w-full max-w-[1040px] grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-8 items-stretch">
        {/* Hero */}
        <div className="flex flex-col justify-between rounded-3xl bg-white/90 backdrop-blur-md border border-white p-7 md:p-10 shadow-[0_14px_40px_rgba(76,29,149,0.12)]">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800 mb-3">
              <HeartHandshake className="h-3.5 w-3.5" />
              Miễn phí · Không quảng cáo · An toàn cho bạn nhỏ
            </p>
            <h1
              className="text-4xl md:text-6xl font-bold tracking-tight text-violet-950 leading-[1.08] mb-4"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              ASMR:{' '}
              <span className="bg-gradient-to-r from-pink-500 via-violet-500 to-sky-500 bg-clip-text text-transparent">
                Thư Giãn • Spa
              </span>
            </h1>
            <p className="text-[16px] leading-relaxed text-slate-600 max-w-lg mb-3">
              Vui chơi nhẹ nhàng cùng <strong className="text-violet-900 font-semibold">10 nhân vật minh họa khác biệt</strong>, học thói quen chăm sóc bản thân và thực hành tiết kiệm{' '}
              <strong className="text-amber-700 font-semibold">Coin nội bộ</strong> tại Cửa hàng phụ kiện &amp; Chợ trao đổi!
            </p>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50/90 border border-amber-200 rounded-xl px-3 py-1.5 mb-5">
              <Coins className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>{COIN_DISCLAIMER}</span>
            </p>

            {/* Quick selected character strip */}
            <div className="mb-3 flex items-center gap-3.5 py-3 border-y border-purple-100/90">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border-2 border-white shadow-sm">
                <CharacterAvatar character={selectedChar} style={state.characterStyle} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-slate-500">Bạn đang đồng hành cùng</div>
                <div className="text-base font-bold text-violet-950 truncate">
                  {selectedChar.name}{' '}
                  <span className="text-sm font-normal text-slate-500">· {selectedChar.supportSkillName}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('chars')}
                className="rounded-full bg-pink-50 border border-pink-200 px-3.5 py-1.5 text-xs font-bold text-pink-700 hover:bg-pink-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Đổi bạn Spa
              </button>
            </div>

            {nextLocked && (
              <button
                type="button"
                onClick={() => onNavigate('chars')}
                className="mb-5 w-full flex items-center justify-between gap-3 rounded-2xl bg-amber-50/80 border border-amber-200/90 px-3.5 py-2 text-left hover:bg-amber-100/70 transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                    <Target className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span className="truncate">
                      Mở miễn phí: {nextLocked.char.name} ({nextLocked.progress.label})
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white border border-amber-200">
                    <div
                      className={`h-full rounded-full ${nextLocked.progress.met ? 'bg-emerald-500' : 'bg-amber-400'}`}
                      style={{
                        width: `${Math.min(100, Math.round((nextLocked.progress.current / Math.max(1, nextLocked.progress.target)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
                <span className="text-xs font-extrabold text-amber-950 tabular-nums shrink-0">
                  {nextLocked.progress.met ? 'Mở ngay!' : `${nextLocked.progress.current}/${nextLocked.progress.target}`}
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={onStartQuick}
              className="col-span-2 sm:col-span-3 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-7 py-4 text-lg font-bold text-white shadow-[0_8px_22px_rgba(139,92,246,0.32)] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(139,92,246,0.4)] active:translate-y-0 transition-all cursor-pointer whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" />
              Chơi ngay · Spa thư giãn
            </button>
            <button
              type="button"
              onClick={() => onNavigate('multiplayer')}
              className="col-span-2 sm:col-span-3 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-rose-400 to-amber-400 px-6 py-3 text-base font-bold text-white shadow-[0_6px_18px_rgba(244,63,94,0.25)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Users className="h-5 w-5" />
              Chơi cùng bạn (Mã phòng riêng tư)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border-2 border-purple-200 bg-white px-3 py-2.5 text-xs sm:text-sm font-bold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-pink-500 shrink-0" />
              Cửa hàng phụ kiện
            </button>
            <button
              type="button"
              onClick={() => onNavigate('market')}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border-2 border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs sm:text-sm font-bold text-amber-900 shadow-sm hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Store className="h-4 w-4 text-amber-600 shrink-0" />
              Chợ trao đổi
            </button>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-full border-2 border-purple-200 bg-white px-3 py-2.5 text-xs sm:text-sm font-bold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trophy className="h-4 w-4 text-amber-500 shrink-0" />
              Bảng vinh danh
            </button>
          </div>

          {!isPermanentAccount && showSignInInvite && (
            <div className="mt-4">
              <SignInInviteCard
                compact
                isBusy={isCloudBusy}
                onGoogleSignIn={onGoogleSignIn}
                onOpenEmailAuth={onOpenEmailAuth}
                onDismiss={onDismissSignInInvite}
              />
            </div>
          )}
        </div>

        {/* Side cards: Daily Check-in + Learning & Saving Quests */}
        <div className="flex flex-col gap-5 justify-between">
          <div className="rounded-3xl bg-white/90 backdrop-blur-md border border-white p-5 md:p-6 shadow-[0_10px_28px_rgba(76,29,149,0.09)]">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-violet-950">
                <Gift className="h-5 w-5 text-amber-500" />
                Quà chào mỗi ngày
              </h2>
              <button
                type="button"
                disabled={state.dailyClaimed}
                onClick={onClaimDaily}
                className={`rounded-full px-4 py-2 text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  state.dailyClaimed
                    ? 'bg-slate-100 text-slate-500 cursor-not-allowed'
                    : 'bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-sm hover:-translate-y-0.5'
                }`}
              >
                {state.dailyClaimed ? 'Đã nhận hôm nay' : 'Nhận Coin'}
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
                    className={`rounded-2xl border px-1.5 py-2.5 text-center text-xs font-semibold transition-colors ${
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

          <div className="flex-1 rounded-3xl bg-white/90 backdrop-blur-md border border-white p-5 md:p-6 shadow-[0_10px_28px_rgba(76,29,149,0.09)]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-violet-950">
                <Trophy className="h-5 w-5 text-violet-500" />
                Nhiệm vụ học hỏi & tiết kiệm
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
                      <div className="text-sm font-semibold text-slate-800">{q.title}</div>
                      <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {Math.min(q.prog, q.target)}/{q.target} · +{q.reward} Coin
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => onClaimQuest(q.idx, q.reward)}
                      className={`rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        claimed
                          ? 'bg-emerald-50 text-emerald-700 cursor-default'
                          : ready
                            ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-sm hover:-translate-y-0.5'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {claimed ? 'Đã xong' : ready ? 'Nhận Coin' : 'Đang làm'}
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
