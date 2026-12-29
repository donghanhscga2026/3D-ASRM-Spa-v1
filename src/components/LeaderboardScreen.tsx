import React, { useEffect, useState } from 'react';
import { ArrowLeft, Award, RefreshCw, Sparkles, Heart, Flame, ShieldCheck, Info } from 'lucide-react';
import { fetchLeaderboardWithMeta, SAMPLE_LEADERBOARD } from '../lib/socialService';
import { CHARACTERS } from '../data/gameData';
import {
  normalizeCharacterStyle,
  normalizeViewAngle,
  pickDeterministicCharId,
} from '../lib/characterStyles';
import { LeaderboardEntry, ScreenId } from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';
import { SignInInviteCard } from './SignInInviteCard';

interface LeaderboardScreenProps {
  currentUserId: string | null;
  isPermanentAccount: boolean;
  isAnonymous?: boolean;
  playerStatsKey: string;
  showSignInInvite: boolean;
  isCloudBusy: boolean;
  onGoogleSignIn: () => void;
  onOpenEmailAuth: () => void;
  onDismissSignInInvite: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({
  currentUserId,
  isPermanentAccount,
  isAnonymous = false,
  playerStatsKey,
  showSignInInvite,
  isCloudBusy,
  onGoogleSignIn,
  onOpenEmailAuth,
  onDismissSignInInvite,
  onNavigate,
}) => {
  const [mode, setMode] = useState<'global' | 'weekly'>('global');
  const [sortBy, setSortBy] = useState<'totalTingles' | 'wins' | 'level'>('totalTingles');
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [excludedGuestCount, setExcludedGuestCount] = useState(0);
  const [mergedDuplicateCount, setMergedDuplicateCount] = useState(0);
  const [legacyCount, setLegacyCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showSample, setShowSample] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchLeaderboardWithMeta(mode, sortBy, {
        excludeAnonymousUid: isAnonymous && currentUserId ? currentUserId : null,
      });
      setRows(res.entries);
      setExcludedGuestCount(res.excludedGuestCount);
      setMergedDuplicateCount(res.mergedDuplicateCount);
      setLegacyCount(res.legacyCount);
    } catch {
      setRows([]);
      setExcludedGuestCount(0);
      setMergedDuplicateCount(0);
      setLegacyCount(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sortBy, playerStatsKey, isAnonymous, currentUserId]);

  const activeUserId = isPermanentAccount ? currentUserId : null;
  const myIndex = activeUserId
    ? rows.findIndex((r) => r.userId === activeUserId)
    : -1;

  const sortedSamples = [...SAMPLE_LEADERBOARD].sort((a, b) => {
    if (mode === 'weekly') return b.weeklyScore - a.weeklyScore;
    if (sortBy === 'wins') return b.wins - a.wins;
    if (sortBy === 'level') return b.level - a.level;
    return b.totalTingles - a.totalTingles;
  });

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-3.5 py-5 md:px-8 flex flex-col items-center">
      <div className="w-full max-w-[920px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2
              className="text-3xl font-bold text-violet-950 flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Award className="h-7 w-7 text-amber-500" />
              Bảng vinh danh tinh thần
            </h2>
            <p className="text-xs md:text-sm text-slate-600">
              Tôn vinh sự chăm chỉ, kiên nhẫn và niềm vui mỗi ngày của các bạn có tài khoản chính thức!
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSample((s) => !s)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                showSample
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-white border-purple-200 text-slate-600 hover:bg-purple-50'
              }`}
            >
              {showSample ? 'Ẩn bảng ví dụ' : 'Xem bảng ví dụ'}
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-3 py-1.5 text-xs font-bold text-violet-900 hover:bg-purple-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>
        </div>

        {/* Clear official-only & ranking rule notice */}
        <div className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          <div className="space-y-0.5">
            <div>
              Chỉ tài khoản Google hoặc Email &amp; Mật khẩu mới ghi danh trên Bảng vinh danh (mỗi tài khoản 1 dòng duy nhất). Chơi khách chỉ để thử vui và không lưu lên bảng chính.
            </div>
            <div className="text-[11px] font-bold text-violet-800">
              Xếp hạng theo Điểm — % hoàn thành chỉ dùng khi bằng điểm
            </div>
          </div>
        </div>

        {(excludedGuestCount > 0 || mergedDuplicateCount > 0 || legacyCount > 0) && !loading && (
          <div className="mb-3 rounded-2xl border border-sky-200 bg-sky-50/85 px-4 py-2 text-[11px] font-semibold text-sky-900 flex items-center gap-2">
            <Info className="h-3.5 w-3.5 shrink-0 text-sky-600" />
            <span>
              Đã tự động lọc sạch bảng:{' '}
              {[
                mergedDuplicateCount > 0 ? `gộp ${mergedDuplicateCount} bản trùng` : '',
                excludedGuestCount > 0 ? `ẩn ${excludedGuestCount} dòng khách/thử nghiệm` : '',
                legacyCount > 0 ? `${legacyCount} hồ sơ cũ sẽ tự xác minh khi đăng nhập lại` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              .
            </span>
          </div>
        )}

        {/* Dismissible sign-in encouragement for guests */}
        {!isPermanentAccount && showSignInInvite && (
          <div className="mb-4">
            <SignInInviteCard
              title="Đăng nhập để ghi tên mình lên Bảng vinh danh!"
              description="Chơi khách chỉ để thử vui nên chưa ghi danh lên Bảng vinh danh. Đăng nhập bằng Google hoặc Email để lưu thành tích thật và nhận huy chương nhé!"
              isBusy={isCloudBusy}
              onGoogleSignIn={onGoogleSignIn}
              onOpenEmailAuth={onOpenEmailAuth}
              onDismiss={onDismissSignInInvite}
            />
          </div>
        )}

        {/* Mode & Sort Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="inline-flex rounded-full bg-white p-1 border border-purple-100 shadow-sm">
            <button
              type="button"
              onClick={() => setMode('global')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
                mode === 'global'
                  ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white'
                  : 'text-slate-600'
              }`}
            >
              Hành trình dài
            </button>
            <button
              type="button"
              onClick={() => setMode('weekly')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
                mode === 'weekly'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white'
                  : 'text-slate-600'
              }`}
            >
              Tuần này
            </button>
          </div>

          {mode === 'global' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'totalTingles', label: 'Điểm thư giãn', icon: Sparkles },
                  { id: 'wins', label: 'Thắng online', icon: Heart },
                  { id: 'level', label: 'Mức độ chăm chỉ', icon: Flame },
                ] as const
              ).map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSortBy(s.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold cursor-pointer border ${
                      sortBy === s.id
                        ? 'bg-amber-400 border-amber-400 text-amber-950'
                        : 'bg-white border-purple-100 text-slate-600 hover:bg-purple-50'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {s.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Highlight Current Signed-in Player Summary */}
        {myIndex >= 0 ? (
          <div className="mb-3 rounded-2xl bg-gradient-to-r from-pink-500 to-violet-500 px-4 py-3 text-xs md:text-sm font-bold text-white shadow-sm flex flex-wrap items-center justify-between gap-2">
            <span>
              Vị trí #{myIndex + 1} · Tiến bộ của bạn rất đáng khen! 🌟
            </span>
            <span className="tabular-nums">
              {mode === 'weekly'
                ? `${rows[myIndex].weeklyScore.toLocaleString('vi-VN')} điểm tuần`
                : `${rows[myIndex].totalTingles.toLocaleString('vi-VN')} điểm · ${rows[myIndex].sessionsCompleted ?? 0} buổi Spa đơn · ${rows[myIndex].wins} thắng online · Cấp ${rows[myIndex].level}`}
            </span>
          </div>
        ) : isPermanentAccount && !loading ? (
          <div className="mb-3 rounded-2xl border border-purple-200 bg-purple-50/90 px-4 py-2.5 text-xs font-semibold text-violet-900">
            {mode === 'weekly'
              ? 'Tuần này bạn chưa có điểm. Hoàn thành 1 buổi Spa hoặc 1 trận chơi cùng bạn để xuất hiện ngay trên Bảng tuần nhé!'
              : 'Hoàn thành 1 buổi Spa hoặc bấm "Đồng bộ đám mây ngay" trong Hồ sơ để cập nhật vị trí của bạn nhé!'}
          </div>
        ) : null}

        {/* Official Community Honor List */}
        <div className="overflow-hidden rounded-3xl bg-white/95 border border-white shadow-[0_12px_32px_rgba(76,29,149,0.1)] mb-5">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Đang tải Bảng vinh danh...</div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <div className="text-base font-bold text-violet-950">Chưa có tài khoản chính thức nào ghi danh</div>
              <p className="text-xs md:text-sm text-slate-500">
                Đăng nhập Google hoặc Email và hoàn thành 1 buổi Spa thư giãn để trở thành người đầu tiên tỏa sáng nhé!
              </p>
            </div>
          ) : (
            <div className="divide-y divide-purple-100">
              {rows.map((entry, idx) => {
                const isMe = Boolean(activeUserId && entry.userId === activeUserId);
                return (
                  <div
                    key={entry.userId}
                    className={`flex items-center justify-between gap-3 px-4 py-3.5 ${
                      isMe
                        ? 'bg-pink-50 border-l-4 border-pink-500'
                        : idx % 2 === 0
                          ? 'bg-white'
                          : 'bg-purple-50/30'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-black text-amber-800 tabular-nums">
                        {idx === 0 ? '🌟' : idx === 1 ? '💖' : idx === 2 ? '🌸' : `#${idx + 1}`}
                      </span>
                      {(() => {
                        const validIds = CHARACTERS.map((c) => c.id);
                        const resolvedCharId =
                          entry.charId && validIds.includes(entry.charId)
                            ? entry.charId
                            : pickDeterministicCharId(entry.userId, validIds);
                        const entryChar =
                          CHARACTERS.find((c) => c.id === resolvedCharId) || CHARACTERS[0];
                        const entryStyle = normalizeCharacterStyle(entry.charStyle);
                        const entryAngle = normalizeViewAngle(entry.viewAngle);
                        return (
                          <div className="h-10 w-10 rounded-full overflow-hidden border-2 border-white shadow-sm shrink-0">
                            <CharacterAvatar
                              character={entryChar}
                              style={entryStyle}
                              angle={entryAngle}
                            />
                          </div>
                        );
                      })()}
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-violet-950 truncate flex items-center gap-1.5">
                          <span>{entry.displayName}</span>
                          {isMe && (
                            <span className="rounded-full bg-pink-500 px-2 py-0.5 text-[10px] font-bold text-white">
                              Bạn
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          Cấp {entry.level} · {entry.sessionsCompleted ?? 0} buổi Spa đơn · {entry.wins} thắng online · {entry.matchesPlayed} trận online
                        </div>
                      </div>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-sm font-black text-pink-700">
                        {mode === 'weekly'
                          ? entry.weeklyScore.toLocaleString('vi-VN')
                          : sortBy === 'wins'
                            ? `${entry.wins} thắng online`
                            : sortBy === 'level'
                              ? `Cấp ${entry.level}`
                              : entry.totalTingles.toLocaleString('vi-VN')}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-400">
                        {mode === 'weekly'
                          ? 'điểm tuần'
                          : sortBy === 'totalTingles'
                            ? 'điểm thư giãn'
                            : sortBy === 'wins'
                              ? `${entry.matchesPlayed} trận online`
                              : `${entry.totalTingles.toLocaleString('vi-VN')} điểm`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Separated Sample Preview Section (never mixed into real rankings) */}
        {showSample && (
          <div className="overflow-hidden rounded-3xl bg-amber-50/70 border border-dashed border-amber-300 shadow-sm mb-6">
            <div className="px-4 py-2.5 bg-amber-100/80 border-b border-amber-200 flex items-center justify-between">
              <span className="text-xs font-extrabold text-amber-950">
                Bảng ví dụ minh họa (tách riêng — không tính vào xếp hạng thật)
              </span>
              <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                Ví dụ
              </span>
            </div>
            <div className="divide-y divide-amber-200/70">
              {sortedSamples.map((entry, idx) => (
                <div
                  key={entry.userId}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-slate-700"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-200/70 text-[11px] font-black text-amber-900 tabular-nums">
                      #{idx + 1}
                    </span>
                    {(() => {
                      const validIds = CHARACTERS.map((c) => c.id);
                      const resolvedCharId =
                        entry.charId && validIds.includes(entry.charId)
                          ? entry.charId
                          : pickDeterministicCharId(entry.userId, validIds);
                      const entryChar =
                        CHARACTERS.find((c) => c.id === resolvedCharId) || CHARACTERS[0];
                      return (
                        <div className="h-9 w-9 rounded-full overflow-hidden border border-white shrink-0">
                          <CharacterAvatar
                            character={entryChar}
                            style={normalizeCharacterStyle(entry.charStyle)}
                            angle={normalizeViewAngle(entry.viewAngle)}
                          />
                        </div>
                      );
                    })()}
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-amber-950 truncate">
                        {entry.displayName}
                      </div>
                      <div className="text-[11px] text-amber-900/75 tabular-nums">
                        Cấp {entry.level} · {entry.sessionsCompleted ?? 0} buổi Spa đơn · {entry.wins} thắng online · {entry.matchesPlayed} trận online
                      </div>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0 text-xs font-black text-amber-900">
                    {mode === 'weekly'
                      ? `${entry.weeklyScore.toLocaleString('vi-VN')} điểm tuần`
                      : sortBy === 'wins'
                        ? `${entry.wins} thắng online`
                        : sortBy === 'level'
                          ? `Cấp ${entry.level}`
                          : `${entry.totalTingles.toLocaleString('vi-VN')} điểm`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </button>
        </div>
      </div>
    </section>
  );
};
