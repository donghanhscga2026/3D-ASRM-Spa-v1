import React, { useEffect, useState } from 'react';
import {
  X,
  User as UserIcon,
  Save,
  LogOut,
  Coins,
  Trophy,
  History,
  Award,
  Sparkles,
  Check,
  PiggyBank,
  MailCheck,
  MailWarning,
  KeyRound,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { ACHIEVEMENTS } from '../data/gameData';
import { COIN_DISCLAIMER, filterSafeDisplayName, SAFE_SUGGESTED_NAMES } from '../data/education';
import { BUILD_CHANGELOG, BUILD_LABEL } from '../lib/buildInfo';
import { MappedAuthError, UpgradeConflictNotice } from '../lib/authHelpers';
import { CoinTransaction, GameState } from '../types/game';
import { expNeededFor } from '../lib/storage';
import { useModalA11y } from '../lib/useModalA11y';
import { ErrorBoundary } from './ErrorBoundary';

function safeInt(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
}

function safeFmt(val: unknown, fallback = 0): string {
  try {
    return safeInt(val, fallback).toLocaleString('vi-VN');
  } catch {
    return String(safeInt(val, fallback));
  }
}

function safeStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}

function safeDateStr(val: unknown): string {
  try {
    const ms = typeof val === 'number' && Number.isFinite(val) ? val : Date.now();
    return new Date(ms).toLocaleString('vi-VN');
  } catch {
    return 'Vừa xong';
  }
}

function normalizeAuthError(err: unknown): MappedAuthError | null {
  if (!err) return null;
  if (typeof err === 'string') return { message: err, code: null };
  if (typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string') {
    const e = err as { message: string; code?: unknown };
    return { message: e.message, code: typeof e.code === 'string' ? e.code : null };
  }
  return { message: 'Chưa thể hoàn tất thao tác tài khoản lúc này. Vui lòng thử lại nhé.', code: null };
}

interface AccountModalProps {
  open: boolean;
  initialAuthMode?: 'login' | 'register' | 'reset';
  onClose: () => void;
  state: GameState;
  userUid: string | null;
  userEmail: string | null;
  userDisplayName: string | null;
  userPhotoUrl: string | null;
  isAnonymous: boolean;
  emailVerified: boolean;
  hasPasswordProvider: boolean;
  isCloudBusy: boolean;
  transactions: CoinTransaction[];
  authError: MappedAuthError | null;
  authNotice: string | null;
  conflictNotice: UpgradeConflictNotice | null;
  onDismissConflict: () => void;
  onGoogleSignIn: () => void;
  onEmailSignIn: (email: string, pass: string) => Promise<void>;
  onEmailRegister: (email: string, pass: string, displayName: string) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<boolean>;
  onResendVerification: () => Promise<void>;
  onRefreshVerification: () => Promise<void>;
  onChangePassword: (currentPass: string, newPass: string) => Promise<boolean>;
  onSignOut: () => void;
  onSaveNow: () => void;
  onUpdateDisplayName: (name: string) => void;
  onRefreshTransactions: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  initialAuthMode = 'login',
  onClose,
  state,
  userUid,
  userEmail,
  userDisplayName,
  userPhotoUrl,
  isAnonymous,
  emailVerified,
  hasPasswordProvider,
  isCloudBusy,
  transactions,
  authError,
  authNotice,
  conflictNotice,
  onDismissConflict,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  onSendPasswordReset,
  onResendVerification,
  onRefreshVerification,
  onChangePassword,
  onSignOut,
  onSaveNow,
  onUpdateDisplayName,
  onRefreshTransactions,
}) => {
  const [tab, setTab] = useState<'profile' | 'history' | 'badges'>('profile');
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>(initialAuthMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [editName, setEditName] = useState(state.displayName || userDisplayName || '');
  const [savedFlag, setSavedFlag] = useState(false);
  const [nameNote, setNameNote] = useState<string | null>(null);

  // Change password form (signed-in Email/Password users)
  const [showChangePass, setShowChangePass] = useState(false);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [localPassError, setLocalPassError] = useState<string | null>(null);
  const [resetSentEmail, setResetSentEmail] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEditName(safeStr(state?.displayName) || safeStr(userDisplayName));
      setAuthMode(initialAuthMode);
      setPassword('');
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      setLocalPassError(null);
      setResetSentEmail(null);
    }
    // Only reset form mode when modal opens or initialAuthMode explicitly changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialAuthMode]);

  const modalRef = useModalA11y<HTMLDivElement>(open, onClose);

  if (!open) return null;

  const isPermanentAccount = Boolean(userUid && !isAnonymous);
  const safeLevel = Math.max(1, safeInt(state?.level, 1));
  const safeExp = Math.max(0, safeInt(state?.exp, 0));
  const safeCoins = Math.max(0, safeInt(state?.coins, 0));
  const safeWins = Math.max(0, safeInt(state?.wins, 0));
  const safeSessions = Math.max(0, safeInt(state?.sessionsCompleted, 0));
  const safeAchievements = Array.isArray(state?.achievements) ? state.achievements : [];
  const safeTransactions = Array.isArray(transactions)
    ? transactions.filter((t): t is CoinTransaction => Boolean(t && typeof t === 'object'))
    : [];
  const safeDisplayName = safeStr(state?.displayName) || safeStr(userDisplayName) || 'Khách Spa';
  const need = Math.max(1, expNeededFor(safeLevel));
  const expPct = Math.min(100, Math.round((safeExp / need) * 100));

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) return;
    if (authMode === 'reset') {
      const ok = await onSendPasswordReset(cleanEmail);
      if (ok) {
        setResetSentEmail(cleanEmail);
      }
      return;
    }
    if (!password) return;
    if (authMode === 'login') {
      await onEmailSignIn(cleanEmail, password);
      setPassword('');
    } else {
      await onEmailRegister(cleanEmail, password, regName.trim() || editName.trim() || 'Bạn Nhỏ Spa');
      setPassword('');
    }
  };

  const handleSubmitChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalPassError(null);
    if (!curPass || !newPass || !confirmPass) {
      setLocalPassError('Bạn vui lòng nhập đầy đủ cả 3 ô mật khẩu nhé.');
      return;
    }
    if (newPass.length < 6) {
      setLocalPassError('Mật khẩu mới cần ít nhất 6 ký tự nhé.');
      return;
    }
    if (newPass !== confirmPass) {
      setLocalPassError('Mật khẩu mới nhập lại chưa khớp.');
      return;
    }
    const ok = await onChangePassword(curPass, newPass);
    setCurPass('');
    setNewPass('');
    setConfirmPass('');
    if (ok) {
      setShowChangePass(false);
    }
  };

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

  const renderAuthError = () => {
    const err = normalizeAuthError(authError);
    if (!err) return null;
    return (
      <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-medium text-rose-700 leading-relaxed space-y-0.5">
        <p>{err.message}</p>
        {err.code && (
          <p className="text-[10px] font-mono text-rose-500/90">Mã hỗ trợ: {err.code}</p>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-violet-950/55 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Hồ sơ & Tài khoản người chơi"
    >
      <div
        ref={modalRef}
        className="relative flex w-full max-w-[560px] max-h-[90dvh] flex-col overflow-hidden rounded-3xl bg-white border border-purple-100 shadow-2xl"
      >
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
              <p className="text-[11px] font-medium text-slate-600">
                {isPermanentAccount
                  ? 'Tài khoản chính thức · Đồng bộ đám mây & Bảng vinh danh'
                  : 'Chế độ chơi khách (chỉ để chơi thử — đăng nhập để lưu lâu dài)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 hover:bg-purple-100 hover:text-violet-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 pb-2 border-b border-purple-100/70">
          {(
            [
              { id: 'profile', label: 'Hồ sơ', icon: UserIcon },
              { id: 'history', label: 'Sổ tiết kiệm Coin', icon: History },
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

        {/* Body guarded by inner ErrorBoundary so Header + Close always stay interactive */}
        <ErrorBoundary scopeName="Hồ sơ & Đăng nhập" variant="panel" onClose={onClose}>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {conflictNotice && (
            <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5 space-y-2 text-xs text-amber-950">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 font-extrabold">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Tài khoản {conflictNotice.providerLabel} đã có hồ sơ riêng</span>
                </div>
                <button
                  type="button"
                  onClick={onDismissConflict}
                  className="text-amber-700 hover:text-amber-950 font-bold text-[11px] cursor-pointer"
                >
                  Đã hiểu
                </button>
              </div>
              <p className="leading-relaxed">
                Để không ghi đè mất dữ liệu hay cộng trùng Coin, trò chơi giữ nguyên hồ sơ có sẵn của tài khoản này:
              </p>
              <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                <div className="rounded-xl bg-white/90 border border-emerald-200 p-2">
                  <div className="font-bold text-emerald-800">Đang giữ (tài khoản)</div>
                  <div>
                    {safeFmt(conflictNotice.keptCoins)} Coin · Cấp {safeInt(conflictNotice.keptLevel, 1)} · {safeInt(conflictNotice.keptItemsCount)} món
                  </div>
                </div>
                <div className="rounded-xl bg-white/70 border border-slate-200 p-2 text-slate-600">
                  <div className="font-bold">Tiến trình khách trước đó</div>
                  <div>
                    {safeFmt(conflictNotice.guestCoins)} Coin · Cấp {safeInt(conflictNotice.guestLevel, 1)} · {safeInt(conflictNotice.guestItemsCount)} món
                  </div>
                </div>
              </div>
            </div>
          )}

          {authNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              {authNotice}
            </div>
          )}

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
                      {safeDisplayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-base font-extrabold text-violet-950 truncate">
                        {safeDisplayName}
                      </span>
                      {isPermanentAccount ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <ShieldCheck className="h-3 w-3" /> Chính thức
                        </span>
                      ) : (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                          Chơi khách
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {userEmail ||
                        (isAnonymous
                          ? 'Khách Online (chỉ để chơi thử vui)'
                          : 'Chưa đăng nhập tài khoản')}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900 tabular-nums">
                        <Coins className="h-3 w-3 text-amber-600" /> {safeFmt(safeCoins)} Coin
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-pink-100 px-2.5 py-0.5 text-pink-800 tabular-nums">
                        <Sparkles className="h-3 w-3" /> Cấp {safeLevel}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800 tabular-nums">
                        <Trophy className="h-3 w-3" /> {safeWins} thắng · {safeSessions} Spa
                      </span>
                    </div>
                  </div>
                </div>

                {/* Email verification status (for permanent accounts with email) */}
                {isPermanentAccount && userEmail && (
                  <div
                    className={`mb-3 rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                      emailVerified
                        ? 'bg-emerald-50/90 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50/90 border-amber-300 text-amber-900'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      {emailVerified ? (
                        <>
                          <MailCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                          Email đã xác minh
                        </>
                      ) : (
                        <>
                          <MailWarning className="h-4 w-4 text-amber-600 shrink-0" />
                          Chưa xác minh email
                        </>
                      )}
                    </span>
                    {!emailVerified && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isCloudBusy}
                          onClick={() => void onResendVerification()}
                          className="rounded-full bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-amber-600 cursor-pointer disabled:opacity-60"
                        >
                          Gửi lại email xác minh
                        </button>
                        <button
                          type="button"
                          disabled={isCloudBusy}
                          onClick={() => void onRefreshVerification()}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Làm mới
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* EXP Bar */}
                <div className="text-[11px] font-semibold text-violet-900 flex justify-between mb-1 tabular-nums">
                  <span>Kinh nghiệm (XP)</span>
                  <span>
                    {safeExp} / {need}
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
                    {isCloudBusy ? 'Đang tải...' : 'Đồng bộ đám mây ngay'}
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

              <div className="rounded-xl border border-purple-100 bg-purple-50/50 px-3 py-2 text-[11px] font-semibold text-slate-600 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Mã phiên bản hiện tại</span>
                  <span className="font-mono font-bold text-violet-800">{BUILD_LABEL}</span>
                </div>
                <details className="text-[11px]">
                  <summary className="cursor-pointer font-bold text-violet-700 hover:underline">
                    Xem nhật ký cập nhật ({BUILD_CHANGELOG.length} bản gần nhất)
                  </summary>
                  <div className="mt-2 space-y-2 max-h-40 overflow-y-auto pr-1">
                    {BUILD_CHANGELOG.map((entry) => (
                      <div key={entry.version} className="rounded-lg bg-white border border-purple-100 px-2.5 py-1.5">
                        <div className="font-extrabold text-violet-950">
                          {entry.version} · {entry.title}
                        </div>
                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5 text-[10px] font-normal text-slate-600">
                          {entry.items.map((it, idx) => (
                            <li key={idx}>{it}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </details>
              </div>

              {/* Change Password (Email/Password permanent accounts only) */}
              {isPermanentAccount && hasPasswordProvider && (
                <div className="rounded-2xl border border-purple-100 bg-slate-50/70 p-3.5 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangePass((v) => !v);
                      setLocalPassError(null);
                      setCurPass('');
                      setNewPass('');
                      setConfirmPass('');
                    }}
                    className="w-full flex items-center justify-between text-xs font-extrabold text-violet-950 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="h-4 w-4 text-violet-600" />
                      Đổi mật khẩu tài khoản
                    </span>
                    <span className="text-[11px] font-bold text-violet-600">
                      {showChangePass ? 'Ẩn' : 'Mở'}
                    </span>
                  </button>

                  {showChangePass && (
                    <form onSubmit={handleSubmitChangePassword} className="space-y-2 pt-1">
                      <input
                        type="password"
                        autoComplete="current-password"
                        required
                        value={curPass}
                        onChange={(e) => setCurPass(e.target.value)}
                        placeholder="Mật khẩu hiện tại"
                        className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                      />
                      <input
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                        placeholder="Mật khẩu mới (ít nhất 6 ký tự)"
                        className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                      />
                      <input
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={confirmPass}
                        onChange={(e) => setConfirmPass(e.target.value)}
                        placeholder="Nhập lại mật khẩu mới"
                        className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                      />
                      {localPassError && (
                        <p className="text-[11px] font-semibold text-rose-700">{localPassError}</p>
                      )}
                      {renderAuthError()}
                      <button
                        type="submit"
                        disabled={isCloudBusy}
                        className="w-full rounded-full bg-violet-700 py-2 text-xs font-bold text-white hover:bg-violet-800 cursor-pointer disabled:opacity-60"
                      >
                        Cập nhật mật khẩu
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Sign-in / Register / Upgrade Box for Guests */}
              {!isPermanentAccount && (
                <div className="space-y-3 rounded-2xl border border-purple-100 bg-slate-50/80 p-4">
                  <div>
                    <div className="text-xs font-extrabold text-violet-950">
                      {isAnonymous
                        ? 'Nâng cấp tài khoản chính thức (giữ nguyên Coin & kho đồ hiện có!)'
                        : 'Đăng nhập để lưu tiến trình & lên Bảng vinh danh'}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      Chơi khách chỉ để thử vui. Đăng nhập bằng Google hoặc Email sẽ lưu giữ Coin, kho đồ, cấp độ, lịch sử và tham gia Bảng vinh danh trên mọi thiết bị.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isCloudBusy}
                    onClick={onGoogleSignIn}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
                  >
                    {isCloudBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {isCloudBusy ? 'Đang mở đăng nhập Google...' : 'Đăng nhập nhanh bằng Google'}
                  </button>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span>hoặc Email / Mật khẩu</span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  <div className="flex gap-1 rounded-full bg-white p-1 border border-purple-100">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setResetSentEmail(null);
                      }}
                      className={`flex-1 rounded-full py-1 text-[11px] font-bold cursor-pointer ${
                        authMode === 'login' ? 'bg-violet-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Đăng nhập
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setResetSentEmail(null);
                      }}
                      className={`flex-1 rounded-full py-1 text-[11px] font-bold cursor-pointer ${
                        authMode === 'register' ? 'bg-violet-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Đăng ký mới
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('reset');
                        setResetSentEmail(null);
                      }}
                      className={`flex-1 rounded-full py-1 text-[11px] font-bold cursor-pointer ${
                        authMode === 'reset' ? 'bg-violet-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Quên MK
                    </button>
                  </div>

                  <form onSubmit={handleSubmitAuth} className="space-y-2">
                    {authMode === 'register' && (
                      <input
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        maxLength={28}
                        placeholder="Tên hiển thị dễ thương của bạn"
                        className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                      />
                    )}
                    <input
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email (ví dụ: tenban@email.com)"
                      className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                    />
                    {authMode !== 'reset' && (
                      <input
                        type="password"
                        autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mật khẩu (tối thiểu 6 ký tự)"
                        className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-400"
                      />
                    )}
                    {authMode === 'register' && (
                      <p className="text-[11px] text-slate-500 leading-snug">
                        Sau khi tạo tài khoản, chúng mình sẽ gửi 1 email xác minh để bảo vệ hồ sơ của bạn nhé.
                      </p>
                    )}
                    {authMode === 'reset' && resetSentEmail && (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800">
                        Đã gửi email đặt lại mật khẩu tới <strong>{resetSentEmail}</strong>. Bạn kiểm tra hộp thư đến và cả mục Spam/Rác nhé!
                      </p>
                    )}
                    {renderAuthError()}
                    <button
                      type="submit"
                      disabled={isCloudBusy}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-violet-700 py-2 text-xs font-bold text-white hover:bg-violet-800 cursor-pointer disabled:opacity-60"
                    >
                      {isCloudBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {isCloudBusy
                        ? 'Đang xử lý...'
                        : authMode === 'login'
                          ? 'Đăng nhập bằng Email'
                          : authMode === 'register'
                            ? 'Tạo tài khoản & Gửi xác minh'
                            : 'Gửi email đặt lại mật khẩu'}
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full rounded-full border border-purple-200 bg-white py-2 text-xs font-semibold text-slate-600 hover:bg-purple-50 cursor-pointer"
                  >
                    Để sau · Tiếp tục chơi khách
                  </button>
                </div>
              )}

              {/* Friendly notice for permanent accounts with errors (e.g. resend/change pass) */}
              {isPermanentAccount && !showChangePass && renderAuthError()}
            </>
          )}

          {tab === 'history' && (() => {
            const totalEarned = safeTransactions
              .filter((t) => safeInt(t.amount) > 0)
              .reduce((sum, t) => sum + safeInt(t.amount), 0);
            const totalSpent = safeTransactions
              .filter((t) => safeInt(t.amount) < 0)
              .reduce((sum, t) => sum + Math.abs(safeInt(t.amount)), 0);

            const typeBadge = (tx: CoinTransaction) => {
              if (tx.type === 'market_buy') return { label: 'Mua Chợ', cls: 'bg-sky-100 text-sky-800' };
              if (tx.type === 'market_sell') return { label: 'Bán Chợ', cls: 'bg-emerald-100 text-emerald-800' };
              if (tx.type === 'multiplayer') return { label: 'Chơi cùng bạn', cls: 'bg-pink-100 text-pink-800' };
              if (safeInt(tx.amount) < 0 || tx.type === 'spend') return { label: 'Chi tiêu', cls: 'bg-rose-100 text-rose-800' };
              return { label: 'Nhận Coin', cls: 'bg-amber-100 text-amber-900' };
            };

            return (
              <div className="space-y-3">
                <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-3 flex items-start gap-2 text-xs text-amber-950">
                  <PiggyBank className="h-4.5 w-4.5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-extrabold">Sổ tiết kiệm Coin của bạn</div>
                    <div className="text-[11px] text-amber-800 mt-0.5">{COIN_DISCLAIMER}</div>
                  </div>
                </div>

                {/* Friendly earn / spend / balance summary */}
                <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                    <div className="text-[10px] font-bold text-emerald-800">Tổng thu (+)</div>
                    <div className="text-sm font-black text-emerald-700 mt-0.5">
                      +{safeFmt(totalEarned)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5">
                    <div className="text-[10px] font-bold text-rose-800">Tổng chi (−)</div>
                    <div className="text-sm font-black text-rose-700 mt-0.5">
                      −{safeFmt(totalSpent)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                    <div className="text-[10px] font-bold text-amber-900">Số dư hiện tại</div>
                    <div className="text-sm font-black text-amber-800 mt-0.5">
                      {safeFmt(safeCoins)}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  Hiển thị 30 giao dịch gần nhất {isPermanentAccount ? 'trên tài khoản đám mây' : userUid ? '(phiên khách Online)' : '(chế độ khách trên thiết bị)'}.
                </p>

                {safeTransactions.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-purple-200 p-6 text-center text-xs text-slate-500">
                    Sổ tiết kiệm chưa có ghi chép nào. Hoàn thành 1 buổi Spa để nhận những đồng Coin đầu tiên nhé!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {safeTransactions.map((tx, idx) => {
                      const amt = safeInt(tx.amount);
                      const pos = amt >= 0;
                      const badge = typeBadge(tx);
                      return (
                        <div
                          key={safeStr(tx.id, `tx_${idx}`)}
                          className="flex items-center justify-between gap-3 rounded-xl border border-purple-100 bg-purple-50/40 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              <span className="text-xs font-bold text-violet-950 truncate">{safeStr(tx.reason, 'Giao dịch Coin')}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              {safeDateStr(tx.createdAt)} · Số dư{' '}
                              {safeFmt(tx.balanceAfter)} Coin
                            </div>
                          </div>
                          <span
                            className={`text-xs font-extrabold tabular-nums shrink-0 ${
                              pos ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {pos ? `+${amt}` : `${amt}`} Coin
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {tab === 'badges' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = safeAchievements.includes(ach.id);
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
        </ErrorBoundary>
      </div>
    </div>
  );
};
