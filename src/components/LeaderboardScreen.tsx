import React, { useEffect, useState } from 'react';
import { ArrowLeft, Trophy, RefreshCw, Sparkles, Crown, Flame } from 'lucide-react';
import { fetchLeaderboard, SAMPLE_LEADERBOARD } from '../lib/socialService';
import { LeaderboardEntry, ScreenId } from '../types/game';

interface LeaderboardScreenProps {
  currentUserId: string | null;
  onNavigate: (screen: ScreenId) => void;
}

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({
  currentUserId,
  onNavigate,
}) => {
  const [mode, setMode] = useState<'global' | 'weekly'>('global');
  const [sortBy, setSortBy] = useState<'totalTingles' | 'wins' | 'level'>('totalTingles');
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSample, setShowSample] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const list = await fetchLeaderboard(mode, sortBy);
      setRows(list);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sortBy]);

  const displayRows = showSample ? [...rows, ...SAMPLE_LEADERBOARD].sort((a, b) => {
    if (mode === 'weekly') return b.weeklyScore - a.weeklyScore;
    if (sortBy === 'wins') return b.wins - a.wins;
    if (sortBy === 'level') return b.level - a.level;
    return b.totalTingles - a.totalTingles;
  }) : rows;

  const myIndex = currentUserId
    ? displayRows.findIndex((r) => r.userId === currentUserId)
    : -1;

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 overflow-y-auto px-4 py-6 md:px-10 flex flex-col items-center">
      <div className="w-full max-w-[920px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2
              className="text-3xl font-bold text-violet-950 flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Trophy className="h-7 w-7 text-amber-500" />
              Bảng đua top
            </h2>
            <p className="text-xs md:text-sm text-slate-600">
              Dữ liệu thật từ hệ thống Firebase ·{' '}
              {showSample ? 'Đang bật thêm dữ liệu (MẪU) để kiểm tra giao diện' : 'Chỉ hiển thị người chơi thật'}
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
              {showSample ? 'Ẩn dữ liệu mẫu' : 'Xem thử (MẪU)'}
            </button>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-3 py-1.5 text-xs font-bold text-violet-900 hover:bg-purple-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>
        </div>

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
              Toàn cục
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
              Theo tuần
            </button>
          </div>

          {mode === 'global' && (
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'totalTingles', label: 'Điểm Tingle', icon: Sparkles },
                  { id: 'wins', label: 'Trận thắng', icon: Crown },
                  { id: 'level', label: 'Cấp độ', icon: Flame },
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

        {/* Highlight Current Rank */}
        {myIndex >= 0 && (
          <div className="mb-3 rounded-2xl bg-gradient-to-r from-pink-500 to-violet-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm flex items-center justify-between">
            <span>Vị trí hiện tại của bạn: Hạng #{myIndex + 1}</span>
            <span className="tabular-nums">
              {mode === 'weekly'
                ? `${displayRows[myIndex].weeklyScore.toLocaleString('vi-VN')} điểm tuần`
                : `${displayRows[myIndex].totalTingles.toLocaleString('vi-VN')} Tingle · ${displayRows[myIndex].wins} Thắng`}
            </span>
          </div>
        )}

        {/* Table */}
        <div className="overflow-hidden rounded-3xl bg-white/95 border border-white shadow-[0_12px_32px_rgba(76,29,149,0.1)] mb-6">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Đang tải bảng xếp hạng thật...</div>
          ) : displayRows.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <div className="text-sm font-bold text-violet-950">Chưa có người chơi trên bảng xếp hạng này</div>
              <p className="text-xs text-slate-500">
                Đăng nhập và hoàn thành 1 màn Spa hoặc 1 trận 4 người để ghi tên thật của bạn lên đầu bảng!
              </p>
            </div>
          ) : (
            <div className="divide-y divide-purple-100">
              {displayRows.map((entry, idx) => {
                const isMe = currentUserId && entry.userId === currentUserId;
                return (
                  <div
                    key={entry.userId}
                    className={`flex items-center justify-between gap-3 px-4 py-3 ${
                      isMe ? 'bg-pink-50/90' : idx % 2 === 0 ? 'bg-white' : 'bg-purple-50/30'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black tabular-nums ${
                          idx === 0
                            ? 'bg-amber-400 text-amber-950'
                            : idx === 1
                              ? 'bg-slate-300 text-slate-800'
                              : idx === 2
                                ? 'bg-orange-300 text-orange-950'
                                : 'bg-purple-100 text-violet-900'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      {entry.avatarUrl ? (
                        <img
                          src={entry.avatarUrl}
                          alt={entry.displayName}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-full object-cover border border-white shadow-sm shrink-0"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-400 to-violet-500 text-xs font-black text-white">
                          {entry.displayName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-violet-950 truncate flex items-center gap-1.5">
                          <span>{entry.displayName}</span>
                          {isMe && (
                            <span className="rounded-full bg-pink-500 px-2 py-0.5 text-[10px] font-bold text-white">
                              Bạn
                            </span>
                          )}
                          {entry.isSample && (
                            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                              MẪU
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Cấp {entry.level} · {entry.wins} Thắng / {entry.matchesPlayed} Trận
                        </div>
                      </div>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-sm font-black text-pink-700">
                        {mode === 'weekly'
                          ? entry.weeklyScore.toLocaleString('vi-VN')
                          : sortBy === 'wins'
                            ? `${entry.wins} thắng`
                            : sortBy === 'level'
                              ? `Cấp ${entry.level}`
                              : entry.totalTingles.toLocaleString('vi-VN')}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-400">
                        {mode === 'weekly'
                          ? 'điểm tuần'
                          : sortBy === 'totalTingles'
                            ? 'Tingle'
                            : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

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
