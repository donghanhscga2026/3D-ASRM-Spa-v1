import React, { useMemo, useState } from 'react';
import {
  Play,
  Sparkles,
  Gift,
  Trophy,
  Check,
  Users,
  HeartHandshake,
  Store,
  Coins,
  Target,
  Shield,
  BookOpen,
  PiggyBank,
  ChevronDown,
  ChevronUp,
  Sun,
} from 'lucide-react';
import { CHARACTERS, DAILY_REWARDS } from '../data/gameData';
import { getNextLockedCharacter } from '../data/characterUnlock';
import { COIN_DISCLAIMER, getTodayLesson, getTodayTheme } from '../data/education';
import { BUILD_LABEL } from '../lib/buildInfo';
import {
  DAILY_MISSION_CONFIGS,
  getGentleStreakMessage,
  getLast7CalendarDays,
  getLocalTodayKey,
  normalizeDailyLearning,
  PIGGY_STEP_AMOUNT,
  PIGGY_WAIT_HOURS,
} from '../lib/dailyLearning';
import { CharacterData, DailyMissionId, GameState, QuestDef, ScreenId } from '../types/game';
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
  claimingQuestKey?: string | null;
  onCompleteLearnMission: () => void;
  onClaimDailyMission: (id: DailyMissionId) => void;
  onPiggyDeposit: (amount: number) => void;
  onPiggyWithdraw: (amount: number) => void;
  onPiggySetGoal?: (goalCoins: number, goalLabel: string, planNote: string) => void;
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
  claimingQuestKey,
  onCompleteLearnMission,
  onClaimDailyMission,
  onPiggyDeposit,
  onPiggyWithdraw,
  onPiggySetGoal,
}) => {
  const [lessonOpen, setLessonOpen] = useState(false);
  const [starterOpen, setStarterOpen] = useState(false);
  const [piggyGoalOpen, setPiggyGoalOpen] = useState(false);
  const [goalDraftCoins, setGoalDraftCoins] = useState(
    String(state.dailyLearning?.piggyGoalCoins || 200)
  );
  const [goalDraftLabel, setGoalDraftLabel] = useState(
    state.dailyLearning?.piggyGoalLabel || 'Mục tiêu tiết kiệm đầu tiên'
  );
  const [goalDraftNote, setGoalDraftNote] = useState(
    state.dailyLearning?.piggyPlanNote || ''
  );

  const todayKey = useMemo(() => getLocalTodayKey(), []);
  const todayTheme = useMemo(() => getTodayTheme(todayKey), [todayKey]);
  const todayLesson = useMemo(() => getTodayLesson(todayKey), [todayKey]);
  const dailyLearning = useMemo(
    () => normalizeDailyLearning(state.dailyLearning, todayKey),
    [state.dailyLearning, todayKey]
  );
  const calendarDays = useMemo(
    () => getLast7CalendarDays(dailyLearning, todayKey),
    [dailyLearning, todayKey]
  );
  const streakMessage = useMemo(
    () => getGentleStreakMessage(dailyLearning, todayKey),
    [dailyLearning, todayKey]
  );

  const starterDoneCount = state.quests.claimed.filter(Boolean).length;
  const starterHasReady = quests.some((q) => q.prog >= q.target && !state.quests.claimed[q.idx]);
  const dailyDoneCount =
    (dailyLearning.playDone ? 1 : 0) +
    (dailyLearning.learnDone ? 1 : 0) +
    (dailyLearning.saveDone ? 1 : 0);

  const nextLocked = getNextLockedCharacter(CHARACTERS, state);

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto lg:overflow-hidden overflow-x-clip px-3 py-3.5 md:px-7 md:py-3 flex items-start lg:items-stretch justify-center">
      <div className="grid w-full max-w-[1240px] min-w-0 grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-3.5 lg:gap-4 lg:h-full items-stretch">
        {/* Hero */}
        <div className="flex flex-col justify-between min-w-0 rounded-3xl bg-white/90 backdrop-blur-md border border-white p-4 md:p-5 shadow-[0_14px_40px_rgba(76,29,149,0.12)]">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800 mb-3">
              <HeartHandshake className="h-3.5 w-3.5" />
              Miễn phí · Không quảng cáo · An toàn cho bạn nhỏ
            </p>
            <h1
              className="text-4xl md:text-[42px] font-bold tracking-tight text-violet-950 leading-[1.08] mb-3"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              ASMR:{' '}
              <span className="bg-gradient-to-r from-pink-500 via-violet-500 to-sky-500 bg-clip-text text-transparent">
                Thư Giãn • Spa
              </span>
            </h1>
            <p className="text-[15px] leading-relaxed text-slate-600 max-w-lg mb-3">
              Vui chơi nhẹ nhàng cùng <strong className="text-violet-900 font-semibold">10 nhân vật minh họa khác biệt</strong>, học thói quen chăm sóc bản thân và thực hành tiết kiệm{' '}
              <strong className="text-amber-700 font-semibold">Coin nội bộ</strong> tại Cửa hàng phụ kiện &amp; Chợ trao đổi!
            </p>

            {/* Optional Today's Challenge Theme */}
            <div className="mb-3 rounded-2xl border border-violet-200/80 bg-gradient-to-r from-violet-50/90 via-pink-50/80 to-sky-50/80 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-violet-900">
                  <Sun className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span>Chủ đề hôm nay: {todayTheme.emoji} {todayTheme.title}</span>
                </div>
                <span className="rounded-full bg-white/90 border border-violet-200 px-2 py-0.5 text-[10px] font-bold text-violet-700 shrink-0">
                  Tùy chọn
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-600 lg:hidden xl:block">
                {todayTheme.suggestion}
              </p>
            </div>

            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50/90 border border-amber-200 rounded-xl px-3 py-1.5 mb-4">
              <Coins className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>{COIN_DISCLAIMER}</span>
            </p>

            {/* Quick selected character strip */}
            <div className="mb-3 flex items-center gap-3.5 py-2.5 border-y border-purple-100/90">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border-2 border-white shadow-sm">
                <CharacterAvatar
                  character={selectedChar}
                  style={state.characterStyle}
                  angle={state.viewAngle || 'front'}
                />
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
                className="mb-4 w-full flex items-center justify-between gap-3 rounded-2xl bg-amber-50/80 border border-amber-200/90 px-3.5 py-2 text-left hover:bg-amber-100/70 transition-colors cursor-pointer"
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
              className="col-span-2 sm:col-span-3 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-7 py-3.5 text-lg font-bold text-white shadow-[0_8px_22px_rgba(139,92,246,0.32)] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(139,92,246,0.4)] active:translate-y-0 transition-all cursor-pointer whitespace-nowrap"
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
                description="Chơi khách chỉ để thử vui — kết quả KHÔNG lưu lên Bảng vinh danh. Đăng nhập để lưu Coin, kho đồ và lịch học hỏi 7 ngày nhé!"
                isBusy={isCloudBusy}
                onGoogleSignIn={onGoogleSignIn}
                onOpenEmailAuth={onOpenEmailAuth}
                onDismiss={onDismissSignInInvite}
              />
            </div>
          )}

          <div className="mt-3 pt-2 border-t border-purple-100/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
            <button
              type="button"
              onClick={() => onNavigate('rules')}
              className="text-violet-700 hover:underline cursor-pointer"
            >
              Xem nhật ký cập nhật &amp; hướng dẫn
            </button>
            <span className="rounded-md bg-purple-50 border border-purple-200 px-2 py-0.5 font-mono text-[11px] font-bold text-violet-800">
              {BUILD_LABEL}
            </span>
          </div>
        </div>

        {/* Side cards: Daily Check-in + Integrated Daily Learning Missions / 7-Day Calendar / Gentle Streak */}
        <div className="flex flex-col gap-3 justify-between min-h-0">
          {/* Existing 5-Day Gift Check-in (kept intact for old progress) */}
          <div className="rounded-3xl bg-white/90 backdrop-blur-md border border-white p-4 shadow-[0_10px_28px_rgba(76,29,149,0.09)]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="flex items-center gap-2 text-sm md:text-base font-bold text-violet-950">
                <Gift className="h-4 w-4 text-amber-500" />
                Quà chào mỗi ngày
              </h2>
              <button
                type="button"
                disabled={state.dailyClaimed}
                onClick={onClaimDaily}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  state.dailyClaimed
                    ? 'bg-slate-100 text-slate-500 cursor-not-allowed'
                    : 'bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-sm hover:-translate-y-0.5'
                }`}
              >
                {state.dailyClaimed ? 'Đã nhận hôm nay' : 'Nhận Coin'}
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {DAILY_REWARDS.map((reward, idx) => {
                const day = idx + 1;
                const isDone =
                  day < state.dailyDay || (day === state.dailyDay && state.dailyClaimed);
                const isToday = day === state.dailyDay && !state.dailyClaimed;
                return (
                  <div
                    key={day}
                    className={`rounded-xl border px-1 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                      isDone
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : isToday
                          ? 'bg-amber-50 border-amber-400 text-amber-900 shadow-sm'
                          : 'bg-purple-50/70 border-purple-100 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-0.5">
                      {isDone && <Check className="h-3 w-3" />}
                      <span>N{day}</span>
                    </div>
                    <div className="mt-0.5 tabular-nums font-bold">+{reward}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Integrated Daily Learning Missions + 7-Day Calendar + Gentle Streak + Piggy Bank */}
          <div className="flex-1 rounded-3xl bg-white/90 backdrop-blur-md border border-white p-4 shadow-[0_10px_28px_rgba(76,29,149,0.09)] flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm md:text-base font-bold text-violet-950">
                <Trophy className="h-4 w-4 text-violet-500" />
                Nhiệm vụ học hỏi &amp; tiết kiệm
              </h2>
              <span className="text-xs font-bold text-violet-700 tabular-nums shrink-0">
                {dailyDoneCount}/3 hôm nay
              </span>
            </div>

            {/* Gentle Streak & Grace Shield strip */}
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-bold text-emerald-900">
                <span>🌱 Nhịp học: {dailyLearning.streakCount} ngày</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  <Shield className="h-3 w-3 text-amber-500" />
                  Lá chắn giữ chuỗi: {dailyLearning.graceCharges}/2
                </span>
              </div>
              <p className="text-[11px] text-emerald-800/90 mt-0.5 leading-snug">
                {streakMessage}
              </p>

              {/* 7-Day Calendar */}
              <div className="grid grid-cols-7 gap-1 mt-2">
                {calendarDays.map((cell) => (
                  <div
                    key={cell.dateKey}
                    className={`rounded-xl border px-0.5 py-1.5 text-center text-[10px] font-bold leading-tight ${
                      cell.isCompleted
                        ? 'bg-emerald-500 border-emerald-600 text-white'
                        : cell.isGraceDay
                          ? 'bg-amber-100 border-amber-300 text-amber-900'
                          : cell.isToday
                            ? 'bg-white border-pink-400 text-violet-950 ring-1 ring-pink-200'
                            : 'bg-white/70 border-slate-200 text-slate-400'
                    }`}
                  >
                    <div>{cell.weekdayLabel}</div>
                    <div className="mt-0.5 flex items-center justify-center">
                      {cell.isCompleted ? (
                        <Check className="h-3 w-3" />
                      ) : cell.isGraceDay ? (
                        <Shield className="h-3 w-3 text-amber-600" />
                      ) : (
                        <span className="text-[9px] tabular-nums">{cell.dayMonthLabel.split('/')[0]}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 3 Daily Missions */}
            <div className="space-y-2">
              {DAILY_MISSION_CONFIGS.map((m) => {
                const done =
                  (m.id === 'play' && dailyLearning.playDone) ||
                  (m.id === 'learn' && dailyLearning.learnDone) ||
                  (m.id === 'save' && dailyLearning.saveDone);
                const claimed = Boolean(dailyLearning.claimed[m.id]);
                const readyToClaim = done && !claimed;

                return (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-purple-100 bg-purple-50/40 px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-violet-950">
                          {m.emoji} {m.title}
                        </div>
                        <div className="text-[10px] text-slate-600 leading-snug mt-0.5">
                          {m.desc} · <strong className="text-amber-700">+{m.reward} Coin</strong>
                        </div>
                      </div>

                      {claimed ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] font-bold text-emerald-700 shrink-0">
                          <Check className="h-3 w-3" />
                          Đã nhận
                        </span>
                      ) : readyToClaim ? (
                        <button
                          type="button"
                          disabled={claimingQuestKey === `daily_${m.id}`}
                          onClick={() => onClaimDailyMission(m.id)}
                          className="rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-1.5 text-[11px] font-bold text-amber-950 shadow-sm hover:-translate-y-0.5 cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-wait"
                        >
                          {claimingQuestKey === `daily_${m.id}` ? 'Đang nhận…' : `Nhận +${m.reward}`}
                        </button>
                      ) : m.id === 'play' ? (
                        <button
                          type="button"
                          onClick={onStartQuick}
                          className="rounded-full bg-white border border-pink-200 px-3 py-1.5 text-[11px] font-bold text-pink-700 hover:bg-pink-50 cursor-pointer shrink-0"
                        >
                          Chơi ngay
                        </button>
                      ) : m.id === 'learn' ? (
                        <button
                          type="button"
                          onClick={() => setLessonOpen((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-full bg-white border border-sky-200 px-3 py-1.5 text-[11px] font-bold text-sky-700 hover:bg-sky-50 cursor-pointer shrink-0"
                        >
                          <BookOpen className="h-3 w-3" />
                          {lessonOpen ? 'Ẩn bài' : 'Đọc bài'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onPiggyDeposit(PIGGY_STEP_AMOUNT)}
                          disabled={state.coins < PIGGY_STEP_AMOUNT}
                          className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-300 px-3 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-50 cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <PiggyBank className="h-3 w-3" />
                          Bỏ {PIGGY_STEP_AMOUNT}
                        </button>
                      )}
                    </div>

                    {/* Inline Today's Lesson Reader for Mission (b) */}
                    {m.id === 'learn' && lessonOpen && !done && (
                      <div className="mt-2 rounded-xl border border-sky-200 bg-sky-50/90 p-2.5">
                        <div className="text-[11px] font-extrabold text-sky-950">
                          {todayLesson.icon} {todayLesson.title}{' '}
                          <span className="font-semibold text-sky-700">· {todayLesson.category}</span>
                        </div>
                        <p className="text-[11px] text-slate-700 leading-relaxed mt-1">
                          {todayLesson.content}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            onCompleteLearnMission();
                            setLessonOpen(false);
                          }}
                          className="mt-2 rounded-full bg-sky-600 px-3.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700 cursor-pointer"
                        >
                          Mình đã đọc &amp; hiểu rồi ✓
                        </button>
                      </div>
                    )}

                    {/* Mini Piggy Bank controls for Mission (c) with Goal, Plan & Waiting Period */}
                    {m.id === 'save' && (() => {
                      const goalCoins = Math.max(20, dailyLearning.piggyGoalCoins || 200);
                      const goalPct = Math.min(100, Math.round((dailyLearning.piggyCoins / goalCoins) * 100));
                      const goalReached = dailyLearning.piggyCoins >= goalCoins;
                      const waitUntilMs = dailyLearning.piggyWaitUntilMs || 0;
                      const waitLeftMs = Math.max(0, waitUntilMs - Date.now());
                      const waitHoursLeft = Math.ceil(waitLeftMs / (60 * 60 * 1000));
                      const canWithdraw = dailyLearning.piggyCoins > 0 && (goalReached || waitLeftMs <= 0);
                      return (
                        <div className="mt-2 space-y-2 rounded-xl bg-amber-50/85 border border-amber-200/80 px-2.5 py-2 text-[10px] font-bold text-amber-900">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <PiggyBank className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                              Ống heo: {dailyLearning.piggyCoins.toLocaleString('vi-VN')}/{goalCoins.toLocaleString('vi-VN')} Coin
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={state.coins < PIGGY_STEP_AMOUNT}
                                onClick={() => onPiggyDeposit(PIGGY_STEP_AMOUNT)}
                                className="rounded-full bg-white border border-amber-300 px-2.5 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                              >
                                +{PIGGY_STEP_AMOUNT}
                              </button>
                              <button
                                type="button"
                                disabled={!canWithdraw}
                                title={
                                  canWithdraw
                                    ? 'Rút Coin từ Ống heo'
                                    : `Đang giữ thói quen chờ ${PIGGY_WAIT_HOURS}h (còn ~${waitHoursLeft}h) hoặc đạt mục tiêu`
                                }
                                onClick={() => onPiggyWithdraw(PIGGY_STEP_AMOUNT)}
                                className="rounded-full bg-white border border-slate-300 px-2.5 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                {canWithdraw
                                  ? `Rút ${Math.min(PIGGY_STEP_AMOUNT, dailyLearning.piggyCoins)}`
                                  : waitHoursLeft > 0
                                    ? `Chờ ${waitHoursLeft}h`
                                    : 'Rút'}
                              </button>
                              {onPiggySetGoal && (
                                <button
                                  type="button"
                                  onClick={() => setPiggyGoalOpen((v) => !v)}
                                  className="rounded-full bg-white border border-amber-300 px-2 py-1 text-[10px] font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                                >
                                  {piggyGoalOpen ? 'Đóng' : 'Mục tiêu'}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white border border-amber-200">
                            <div
                              className={`h-full rounded-full transition-all ${goalReached ? 'bg-emerald-500' : 'bg-amber-400'}`}
                              style={{ width: `${goalPct}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-medium text-amber-800">
                            <span className="truncate">
                              {dailyLearning.piggyGoalLabel || 'Mục tiêu tiết kiệm đầu tiên'}
                              {dailyLearning.piggyPlanNote ? ` · ${dailyLearning.piggyPlanNote}` : ''}
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {goalReached ? 'Đạt mục tiêu!' : `Còn thiếu ${(goalCoins - dailyLearning.piggyCoins).toLocaleString('vi-VN')}`}
                            </span>
                          </div>

                          <div className="text-[10px] font-normal text-amber-900/80">
                            Lưu ý: Mua sắm ở Cửa hàng không tính là tiết kiệm. Rút sớm có thời gian chờ {PIGGY_WAIT_HOURS}h để luyện tính kiên nhẫn.
                          </div>

                          {piggyGoalOpen && onPiggySetGoal && (
                            <div className="pt-1.5 border-t border-amber-200/80 space-y-1.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                <input
                                  type="number"
                                  min={20}
                                  max={5000}
                                  value={goalDraftCoins}
                                  onChange={(e) => setGoalDraftCoins(e.target.value)}
                                  placeholder="Số Coin mục tiêu"
                                  aria-label="Số Coin mục tiêu"
                                  className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-amber-950"
                                />
                                <input
                                  type="text"
                                  maxLength={40}
                                  value={goalDraftLabel}
                                  onChange={(e) => setGoalDraftLabel(e.target.value)}
                                  placeholder="Tên mục tiêu (vd: Nơ hoa)"
                                  aria-label="Tên mục tiêu"
                                  className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                                />
                              </div>
                              <input
                                type="text"
                                maxLength={60}
                                value={goalDraftNote}
                                onChange={(e) => setGoalDraftNote(e.target.value)}
                                placeholder="Kế hoạch nhỏ (vd: Mỗi ngày bỏ 20 Coin)"
                                aria-label="Kế hoạch tiết kiệm"
                                className="w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const num = Math.max(20, Math.min(5000, Math.round(Number(goalDraftCoins) || 200)));
                                  onPiggySetGoal(
                                    num,
                                    goalDraftLabel.trim() || 'Mục tiêu tiết kiệm',
                                    goalDraftNote.trim()
                                  );
                                  setPiggyGoalOpen(false);
                                }}
                                className="rounded-full bg-amber-500 px-3 py-1 text-[10px] font-bold text-amber-950 cursor-pointer"
                              >
                                Lưu mục tiêu
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>

            {/* Collapsible Legacy Starter Quests (keeps old saved progress safe!) */}
            <div className="pt-2 border-t border-purple-100">
              <button
                type="button"
                onClick={() => setStarterOpen((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] font-bold text-slate-600 hover:text-violet-900 cursor-pointer"
              >
                <span>
                  Mốc làm quen ban đầu ({starterDoneCount}/3)
                  {starterHasReady && (
                    <span className="ml-1.5 rounded-full bg-amber-200 px-1.5 py-0.5 text-[9px] text-amber-950">
                      Có quà!
                    </span>
                  )}
                </span>
                {starterOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {starterOpen && (
                <div className="mt-2 divide-y divide-purple-100">
                  {quests.map((q) => {
                    const claimed = !!state.quests.claimed[q.idx];
                    const ready = q.prog >= q.target && !claimed;
                    return (
                      <div
                        key={q.idx}
                        className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800">{q.title}</div>
                          <div className="text-[10px] text-slate-500 tabular-nums">
                            {Math.min(q.prog, q.target)}/{q.target} · +{q.reward} Coin
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!ready || claimingQuestKey === `quest_${q.idx}`}
                          onClick={() => onClaimQuest(q.idx, q.reward)}
                          className={`rounded-full px-3 py-1 text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                            claimed
                              ? 'bg-emerald-50 text-emerald-700 cursor-default'
                              : ready
                                ? 'bg-amber-400 text-amber-950'
                                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {claimed ? 'Đã xong' : claimingQuestKey === `quest_${q.idx}` ? 'Đang nhận…' : ready ? 'Nhận Coin' : 'Đang làm'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
