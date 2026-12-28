import { DailyLearningState, DailyMissionId } from '../types/game';

export const PIGGY_STEP_AMOUNT = 20;
export const PIGGY_WAIT_HOURS = 24;
export const MAX_GRACE_CHARGES = 2;

export interface DailyMissionConfig {
  id: DailyMissionId;
  emoji: string;
  title: string;
  desc: string;
  reward: number;
}

export const DAILY_MISSION_CONFIGS: DailyMissionConfig[] = [
  {
    id: 'play',
    emoji: '🫧',
    title: 'Chơi 1 buổi Spa thư giãn',
    desc: 'Hoàn thành 1 buổi chăm sóc Spa (chơi đơn hoặc cùng bạn).',
    reward: 35,
  },
  {
    id: 'learn',
    emoji: '📖',
    title: 'Học 1 điều hay hôm nay',
    desc: 'Đọc và ghi nhớ mẩu kiến thức sức khỏe / thói quen tốt hôm nay.',
    reward: 30,
  },
  {
    id: 'save',
    emoji: '🐷',
    title: 'Tiết kiệm vào Ống heo hôm nay',
    desc: 'Bỏ Coin nội bộ vào Ống heo tiết kiệm để đạt mục tiêu (mua sắm không tính nhiệm vụ này).',
    reward: 35,
  },
];

export function formatLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalTodayKey(): string {
  return formatLocalDateKey(new Date());
}

export function parseLocalDateKey(key: string | null | undefined): Date | null {
  if (!key || typeof key !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function diffCalendarDays(fromKey: string | null | undefined, toKey: string): number {
  const a = parseLocalDateKey(fromKey);
  const b = parseLocalDateKey(toKey);
  if (!a || !b) return 9999;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

export function getOffsetDateKey(todayKey: string, offsetDays: number): string {
  const base = parseLocalDateKey(todayKey) || new Date();
  const shifted = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  return formatLocalDateKey(shifted);
}

function safeNonNegInt(val: unknown, fallback = 0, max = 10000000): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(max, Math.round(val)));
}

export function createDefaultDailyLearning(todayKey = getLocalTodayKey()): DailyLearningState {
  return {
    dateKey: todayKey,
    playDone: false,
    learnDone: false,
    saveDone: false,
    claimed: { play: false, learn: false, save: false },
    piggyCoins: 0,
    piggyDepositedToday: 0,
    piggyGoalCoins: 200,
    piggyGoalLabel: 'Mục tiêu tiết kiệm đầu tiên',
    piggyPlanNote: '',
    piggyWaitUntilMs: 0,
    completedDates: [],
    streakCount: 0,
    graceUsedDate: null,
    graceCharges: 1, // One gentle grace shield included by default!
    lastActiveDate: null,
  };
}

/**
 * Normalizes daily learning state for the given local calendar date.
 * Keeps piggyCoins, calendar history, streak, and grace charges intact;
 * resets only the daily mission completion/claim flags when the calendar date advances.
 */
export function normalizeDailyLearning(
  raw: unknown,
  todayKey = getLocalTodayKey()
): DailyLearningState {
  const base = createDefaultDailyLearning(todayKey);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<DailyLearningState>;
  const rawDate = typeof r.dateKey === 'string' && parseLocalDateKey(r.dateKey) ? r.dateKey : '';
  const sameDay = rawDate === todayKey;

  const completedDates = Array.isArray(r.completedDates)
    ? Array.from(
        new Set(
          r.completedDates.filter(
            (x): x is string => typeof x === 'string' && Boolean(parseLocalDateKey(x))
          )
        )
      )
        .sort()
        .slice(-21)
    : [];

  const graceUsedDate =
    typeof r.graceUsedDate === 'string' && parseLocalDateKey(r.graceUsedDate)
      ? r.graceUsedDate
      : null;

  const lastActiveDate =
    typeof r.lastActiveDate === 'string' && parseLocalDateKey(r.lastActiveDate)
      ? r.lastActiveDate
      : completedDates.length > 0
        ? completedDates[completedDates.length - 1]
        : null;

  const claimedObj = (r.claimed || {}) as Partial<Record<DailyMissionId, boolean>>;

  return {
    dateKey: todayKey,
    playDone: sameDay ? Boolean(r.playDone) : false,
    learnDone: sameDay ? Boolean(r.learnDone) : false,
    saveDone: sameDay ? Boolean(r.saveDone) : false,
    claimed: {
      play: sameDay ? Boolean(claimedObj.play) : false,
      learn: sameDay ? Boolean(claimedObj.learn) : false,
      save: sameDay ? Boolean(claimedObj.save) : false,
    },
    piggyCoins: safeNonNegInt(r.piggyCoins, 0, 10000000),
    piggyDepositedToday: sameDay ? safeNonNegInt(r.piggyDepositedToday, 0, 10000000) : 0,
    piggyGoalCoins: Math.max(20, safeNonNegInt(r.piggyGoalCoins, 200, 100000)),
    piggyGoalLabel:
      typeof r.piggyGoalLabel === 'string' && r.piggyGoalLabel.trim()
        ? r.piggyGoalLabel.trim().slice(0, 60)
        : 'Mục tiêu tiết kiệm đầu tiên',
    piggyPlanNote:
      typeof r.piggyPlanNote === 'string' ? r.piggyPlanNote.trim().slice(0, 120) : '',
    piggyWaitUntilMs: safeNonNegInt(r.piggyWaitUntilMs, 0, 4102444800000),
    completedDates,
    streakCount: safeNonNegInt(r.streakCount, 0, 9999),
    graceUsedDate,
    graceCharges: Math.min(MAX_GRACE_CHARGES, safeNonNegInt(r.graceCharges, 1, MAX_GRACE_CHARGES)),
    lastActiveDate,
  };
}

/**
 * Marks a daily mission as completed and gently advances streak/grace status.
 * Missing 1 day uses a grace shield automatically (no shaming, keeps momentum!).
 */
export function applyDailyMissionProgress(
  current: DailyLearningState | undefined,
  missionId: DailyMissionId,
  todayKey = getLocalTodayKey()
): { next: DailyLearningState; streakMessage: string | null } {
  const s = normalizeDailyLearning(current, todayKey);
  const next: DailyLearningState = {
    ...s,
    claimed: { ...s.claimed },
    completedDates: [...s.completedDates],
  };

  if (missionId === 'play') next.playDone = true;
  if (missionId === 'learn') next.learnDone = true;
  if (missionId === 'save') next.saveDone = true;

  let streakMessage: string | null = null;
  const alreadyCompletedToday = next.completedDates.includes(todayKey);

  if (!alreadyCompletedToday) {
    next.completedDates.push(todayKey);
    next.completedDates = Array.from(new Set(next.completedDates)).sort().slice(-21);

    const gap = diffCalendarDays(next.lastActiveDate, todayKey);
    if (!next.lastActiveDate || gap < 0 || next.streakCount <= 0) {
      next.streakCount = 1;
    } else if (gap === 0) {
      // Same day already counted
    } else if (gap === 1) {
      next.streakCount += 1;
    } else if (gap === 2 && next.graceCharges > 0) {
      // Gentle grace day automatically saves the streak!
      next.graceCharges -= 1;
      next.graceUsedDate = getOffsetDateKey(todayKey, -1);
      next.streakCount += 1;
      streakMessage =
        'Lá chắn giữ chuỗi đã giúp bạn giữ nhịp! Nghỉ 1 hôm vẫn không sao cả nhé 💛';
    } else {
      // Kind fresh restart — zero shaming!
      next.streakCount = 1;
      streakMessage =
        'Bắt đầu lại nhịp mới thật nhẹ nhàng hôm nay nhé! Mỗi ngày nhỏ đều đáng quý 🌱';
    }
    next.lastActiveDate = todayKey;
  }

  // Bonus: completing all 3 missions in a day earns +1 gentle grace shield (up to MAX_GRACE_CHARGES)
  const allThreeJustDone =
    next.playDone &&
    next.learnDone &&
    next.saveDone &&
    !(s.playDone && s.learnDone && s.saveDone);
  if (allThreeJustDone && next.graceCharges < MAX_GRACE_CHARGES) {
    next.graceCharges += 1;
    if (!streakMessage) {
      streakMessage = 'Hoàn thành 3/3 nhiệm vụ hôm nay! Tặng thêm 1 Lá chắn giữ chuỗi 🛡️';
    }
  }

  return { next, streakMessage };
}

export interface CalendarDayCell {
  dateKey: string;
  weekdayLabel: string;
  dayMonthLabel: string;
  isToday: boolean;
  isCompleted: boolean;
  isGraceDay: boolean;
}

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function getLast7CalendarDays(
  state: DailyLearningState,
  todayKey = getLocalTodayKey()
): CalendarDayCell[] {
  const completedSet = new Set(state.completedDates);
  const cells: CalendarDayCell[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const key = getOffsetDateKey(todayKey, offset);
    const dt = parseLocalDateKey(key) || new Date();
    cells.push({
      dateKey: key,
      weekdayLabel: offset === 0 ? 'Nay' : WEEKDAY_SHORT[dt.getDay()],
      dayMonthLabel: `${dt.getDate()}/${dt.getMonth() + 1}`,
      isToday: offset === 0,
      isCompleted: completedSet.has(key),
      isGraceDay: Boolean(state.graceUsedDate && state.graceUsedDate === key && !completedSet.has(key)),
    });
  }
  return cells;
}

export function getGentleStreakMessage(
  state: DailyLearningState,
  todayKey = getLocalTodayKey()
): string {
  const gap = diffCalendarDays(state.lastActiveDate, todayKey);
  if (state.streakCount <= 0) {
    return 'Làm 1 nhiệm vụ nhỏ hôm nay để bắt đầu nhịp học vui nhé 🌱';
  }
  if (gap <= 1) {
    return `Bạn đang giữ nhịp ${state.streakCount} ngày — tuyệt vời lắm!`;
  }
  if (gap === 2 && state.graceCharges > 0) {
    return 'Hôm qua nghỉ một chút không sao! Lá chắn sẽ giữ nhịp giúp bạn hôm nay 💛';
  }
  return 'Chào mừng bạn quay lại! Bắt đầu nhịp mới nhẹ nhàng bất cứ lúc nào nhé 🌈';
}
