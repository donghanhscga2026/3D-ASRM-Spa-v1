import React, { useEffect, useState } from 'react';
import {
  X,
  User as UserIcon,
  Save,
  LogOut,
  Star,
  Trophy,
  History,
  Award,
  Sparkles,
  Check,
} from 'lucide-react';
import { ACHIEVEMENTS } from '../data/gameData';
import { filterSafeDisplayName, SAFE_SUGGESTED_NAMES } from '../data/education';
import { CoinTransaction, GameState } from '../types/game';
import { expNeededFor } from '../lib/storage';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  state: GameState;
  userUid: string | null;
  userEmail: string | null;
  userDisplayName: string | null;
  userPhotoUrl: string | null;
  isAnonymous: boolean;
  isCloudBusy: boolean;
  transactions: CoinTransaction[];
  authError: string | null;
  onGoogleSignIn: () => void;
  onEmailSignIn: (email: string, pass: string) => Promise<void>;
  onEmailRegister: (email: string, pass: string, displayName: string) => Promise<void>;
  onSignOut: () => void;
  onSaveNow: () => void;
  onUpdateDisplayName: (name: string) => void;
  onRefreshTransactions: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  onClose,
  state,
  userUid,
  userEmail,
  userDisplayName,
  userPhotoUrl,
  isAnonymous,
  isCloudBusy,
  transactions,
  authError,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  onSignOut,
  onSaveNow,
  onUpdateDisplayName,
  onRefreshTransactions,
}) => {
  const [tab, setTab] = useState<'profile' | 'history' | 'badges'>('profile');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [editName, setEditName] = useState(state.displayName || userDisplayName || '');
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    if (open) {
      setEditName(state.displayName || userDisplayName || '');
    }
  }, [open, state.displayName, userDisplayName]);

  if (!open) return null;

  const need = expNeededFor(state.level);
  const expPct = Math.min(100, Math.round((state.exp / need) * 100));

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    if (authMode === 'login') {
      await onEmailSignIn(email.trim(), password);
    } else {
      await onEmailRegister(email.trim(), password, regName.trim() || 'Người chơi Spa');
    }
  };

  const [nameNote, setNameNote] = useState<string | null>(null);

  const handleSaveName = () => {
    const filtered = filterSafeDisplayName(editName, 'Bạn Nhỏ Spa');
    setEditName(filtered.name);
    onUpdateDisplayName(filtered.name);
    if (filtered.wasFiltered) {
      setNameNote('Đã đổi sang tên thân thiện hơn để giữ môi trường an toàn nhé!');
    } else {
      setNameNote(null);
    }
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-violet-950/55 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Hồ sơ & Tài khoản người chơi"
    >
      <div className="relative flex w-full max-w-[540px] max-h-[88dvh] flex-col overflow-hidden rounded-3xl bg-white border border-purple-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-pink-50 via-purple-50 to-sky-50 border-b border-purple-100">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 to-violet-500 text-white shadow-sm">
              <UserIcon className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-violet-950">
                Hồ sơ & Tài khoản
              </h3>
              <p className="text-[11px] font-medium text-slate-500">
                {userUid
                  ? isAnonymous
                    ? 'Chế độ khách Online (phiên ẩn danh Firebase)'
                    : 'Đã kết nối lưu trữ đám mây'
                  : 'Chế độ chơi khách (vẫn đấu Online ngay không cần tài khoản)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-slate-500 hover:bg-purple-100 hover:text-violet-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 pb-2 border-b border-purple-100/70">
          {(
            [
              { id: 'profile', label: 'Hồ sơ', icon: UserIcon },
              { id: 'history', label: 'Sao thưởng', icon: History },
              { id: 'badges', label: 'Huy hiệu', icon: Award },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  if (t.id === 'history') onRefreshTransactions();
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 hover:bg-purple-50 hover:text-violet-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {tab === 'profile' && (
            <>
              {/* Player Overview Card */}
              <div className="rounded-2xl bg-gradient-to-br from-purple-50/80 to-pink-50/80 border border-purple-100 p-4">
                <div className="flex items-center gap-3.5 mb-3">
                  {userPhotoUrl ? (
                    <img
                      src={userPhotoUrl}
                      alt={userDisplayName || 'Avatar'}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-full object-cover border-2 border-white shadow-sm"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-pink-400 to-violet-500 text-white text-xl font-black border-2 border-white shadow-sm">
                      {(state.displayName || userDisplayName || 'K').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-extrabold text-violet-950 truncate">
                      {state.displayName || userDisplayName || 'Khách Spa'}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {userEmail ||
                        (isAnonymous
                          ? 'Khách Online (không cần tài khoản)'
                          : 'Chưa đăng nhập tài khoản')}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900 tabular-nums">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {state.coins.toLocaleString('vi-VN')} Sao thưởng
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-pink-100 px-2.5 py-0.5 text-pink-800 tabular-nums">
                        <Sparkles className="h-3 w-3" /> Cấp {state.level}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800 tabular-nums">
                        <Trophy className="h-3 w-3" /> {state.sessionsCompleted} Buổi Spa
                      </span>
                    </div>
                  </div>
                </div>

                {/* EXP Bar */}
                <div className="text-[11px] font-semibold text-violet-900 flex justify-between mb-1 tabular-nums">
                  <span>Kinh nghiệm (XP)</span>
                  <span>
                    {state.exp} / {need}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-400 to-pink-400"
                    style={{ width: `${expPct}%` }}
                  />
                </div>

                {/* Edit Display Name */}
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={28}
                    placeholder="Tên dễ thương của bạn..."
                    className="flex-1 rounded-xl border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-violet-950 focus:outline-none focus:ring-2 focus:ring-pink-400"
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-700 cursor-pointer whitespace-nowrap"
                  >
                    {savedFlag ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                    {savedFlag ? 'Đã đổi' : 'Đổi tên'}
                  </button>
                </div>
                {nameNote && (
                  <p className="mt-1.5 text-[11px] font-semibold text-amber-800">{nameNote}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SAFE_SUGGESTED_NAMES.slice(0, 6).map((sn) => (
                    <button
                      key={sn}
                      type="button"
                      onClick={() => setEditName(sn)}
                      className="rounded-full border border-purple-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-violet-800 hover:bg-purple-50 cursor-pointer"
                    >
                      {sn}
                    </button>
                  ))}
                </div>
              </div>

              {/* Action Buttons when Logged In (Full Account or Anonymous) */}
              {userUid && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isCloudBusy}
                    onClick={onSaveNow}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" />
                    {isCloudBusy ? 'Đang lưu...' : 'Đồng bộ đám mây ngay'}
                  </button>
                  <button
                    type="button"
                    disabled={isCloudBusy}
                    onClick={onSignOut}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    {isAnonymous ? 'Thoát phiên khách' : 'Đăng xuất'}
                  </button>
                </div>
              )}

              {(!userUid || isAnonymous) && (
                <div className="space-y-3 rounded-2xl border border-purple-100 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-violet-950">
                      {isAnonymous
                        ? 'Đăng nhập Google / Email để lưu vĩnh viễn trên nhiều thiết bị'
                        : 'Đăng nhập để đồng bộ nhiều thiết bị (không bắt buộc để đấu Online)'}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isCloudBusy}
                    onClick={onGoogleSignIn}
                    className="w-full rounded-full bg-gradient-to-r from-pink-500 to-violet-500 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
                  >
                    Đăng nhập nhanh bằng Google
                  </button>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span>hoặc Email / Mật khẩu</span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  <div className="flex gap-1 rounded-full bg-white p-1 border border-purple-100">
                    <button
                      type="button"
                      onClick={() => setAuthMode('login')}
                      className={`flex-1 rounded-full py-1 text-[11px] font-bold cursor-pointer ${
                        authMode === 'login' ? 'bg-violet-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Đăng nhập
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode('register')}
                      className={`flex-1 rounded-full py-1 text-[11px] font-bold cursor-pointer ${
                        authMode === 'register' ? 'bg-violet-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Đăng ký mới
                    </button>
                  </div>

                  <form onSubmit={handleSubmitAuth} className="space-y-2">
                    {authMode === 'register' && (
                      <input
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Tên hiển thị của bạn"
                        className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                      />
                    )}
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email"
                      className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mật khẩu (tối thiểu 6 ký tự)"
                      className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                    />
                    {authError && (
                      <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-medium text-rose-700 leading-relaxed">
                        {authError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={isCloudBusy}
                      className="w-full rounded-full bg-violet-700 py-2 text-xs font-bold text-white hover:bg-violet-800 cursor-pointer disabled:opacity-60"
                    >
                      {authMode === 'login' ? 'Đăng nhập bằng Email' : 'Tạo tài khoản'}
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full rounded-full border border-purple-200 bg-white py-2 text-xs font-semibold text-slate-600 hover:bg-purple-50 cursor-pointer"
                  >
                    Tiếp tục chơi khách (có thể Đấu Online ngay)
                  </button>
                </div>
              )}
            </>
          )}

          {tab === 'history' && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500 mb-2">
                Ghi nhận 30 lần nhận Sao thưởng gần nhất {userUid ? 'trên tài khoản đám mây' : '(chế độ khách trên thiết bị)'}. Sao thưởng dùng để khích lệ — không thể mua bán hay trao đổi.
              </p>
              {transactions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-purple-200 p-6 text-center text-xs text-slate-500">
                  Chưa có Sao thưởng nào. Hãy hoàn thành 1 buổi Spa để nhận ngôi sao đầu tiên nhé!
                </div>
              ) : (
                transactions.map((tx) => {
                  const pos = tx.amount >= 0;
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-purple-100 bg-purple-50/40 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-violet-950 truncate">{tx.reason}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {new Date(tx.createdAt).toLocaleString('vi-VN')} · Tổng{' '}
                          {tx.balanceAfter.toLocaleString('vi-VN')} Sao thưởng
                        </div>
                      </div>
                      <span
                        className={`text-xs font-extrabold tabular-nums shrink-0 ${
                          pos ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {pos ? `+${tx.amount}★` : `${tx.amount}★`}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'badges' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = state.achievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`flex items-start gap-2.5 rounded-2xl border p-3 ${
                      unlocked
                        ? 'bg-gradient-to-br from-amber-50 to-pink-50 border-amber-300'
                        : 'bg-slate-50 border-slate-200 opacity-70'
                    }`}
                  >
                    <span className="text-2xl leading-none">{ach.icon}</span>
                    <div>
                      <div className="text-xs font-extrabold text-violet-950">{ach.title}</div>
                      <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                        {ach.desc}
                      </div>
                      <div
                        className={`mt-1 text-[10px] font-bold ${
                          unlocked ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {unlocked ? '✓ Đã đạt' : 'Chưa mở khóa'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
