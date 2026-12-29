import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onIdTokenChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import { CHARACTERS, DAILY_REWARDS, SHOP_ITEMS } from './data/gameData';
import {
  findNewlyEarnedCharacters,
  getCharacterUnlockProgress,
} from './data/characterUnlock';
import { filterSafeDisplayName } from './data/education';
import { audioEngine } from './lib/audioEngine';
import { mapAuthErrorVi, MappedAuthError, sanitizeUserError, UpgradeConflictNotice } from './lib/authHelpers';
import {
  ensureCloudSaveExists,
  loadCloudSave,
  runSaveMutation,
  subscribeCloudSave,
  subscribeCloudTransactions,
  syncQuestTouchesDelta,
  updateCloudPreferences,
} from './lib/cloudSync';
import { auth, googleProvider } from './lib/firebase';
import {
  computeBuyShopItemMutation,
  computeClaimDailyMissionMutation,
  computeCompleteDailyMissionMutation,
  computeDailyRewardMutation,
  computeMultiplayerRewardMutation,
  computePiggyDepositMutation,
  computePiggySetGoalMutation,
  computePiggyWithdrawMutation,
  computeQuestClaimMutation,
  computeSoloCompleteMutation,
  computeToggleEquipMutation,
  computeUnlockCharMutation,
  evaluateAchievements,
} from './lib/saveMutations';
import {
  deleteGuestLeaderboardEntry,
  fetchCloudTransactions,
  syncLeaderboardEntry,
} from './lib/socialService';
import {
  appendLocalTransaction,
  DEFAULT_STATE,
  getTodayKey,
  loadLocalTransactions,
  loadState,
  saveState,
} from './lib/storage';
import {
  CharacterStyle,
  CharacterViewAngle,
  CoinTransaction,
  DailyMissionId,
  GameState,
  LightingPresetId,
  MultiplayerRewardSummary,
  QuestDef,
  ScreenId,
  SessionReward,
} from './types/game';
import { makeIdempotentMatchTxId } from './lib/multiplayerRewards';
import { AmbientOrbs } from './components/AmbientOrbs';
import { TopBar } from './components/TopBar';
import { HomeScreen } from './components/HomeScreen';
import { ErrorBoundary } from './components/ErrorBoundary';

const RulesScreen = lazy(() =>
  import('./components/RulesScreen').then((m) => ({ default: m.RulesScreen }))
);
const CharsScreen = lazy(() =>
  import('./components/CharsScreen').then((m) => ({ default: m.CharsScreen }))
);
const ShopScreen = lazy(() =>
  import('./components/ShopScreen').then((m) => ({ default: m.ShopScreen }))
);
const GameStage = lazy(() =>
  import('./components/GameStage').then((m) => ({ default: m.GameStage }))
);
const AccountModal = lazy(() =>
  import('./components/AccountModal').then((m) => ({ default: m.AccountModal }))
);
const LeaderboardScreen = lazy(() =>
  import('./components/LeaderboardScreen').then((m) => ({ default: m.LeaderboardScreen }))
);
const MultiplayerScreen = lazy(() =>
  import('./components/MultiplayerScreen').then((m) => ({ default: m.MultiplayerScreen }))
);
const MarketScreen = lazy(() =>
  import('./components/MarketScreen').then((m) => ({ default: m.MarketScreen }))
);

function ScreenLoadingFallback() {
  return (
    <div className="flex-1 flex items-center justify-center p-6 text-center">
      <div className="rounded-3xl bg-white/90 border border-purple-100 px-6 py-4 shadow-sm text-sm font-bold text-violet-900">
        Đang mở không gian Spa...
      </div>
    </div>
  );
}

function hasMeaningfulGuestProgress(s: GameState): boolean {
  return (
    s.sessionsCompleted > 0 ||
    s.matchesPlayed > 0 ||
    s.ownedItems.length > 0 ||
    s.coins !== DEFAULT_STATE.coins ||
    s.unlockedChars.length > DEFAULT_STATE.unlockedChars.length ||
    s.exp > 0 ||
    s.level > 1
  );
}

const INVITE_DISMISSED_KEY = 'asmr_spa_signin_invite_dismissed';

/**
 * Determines reliably whether a Firebase User is a permanent/official account
 * (Google or Email/Password), even immediately after linkWithPopup / linkWithCredential
 * before a reload occurs.
 */
function isOfficialFirebaseUser(u: User | null | undefined): boolean {
  if (!u) return false;
  if (!u.isAnonymous) return true;
  if (typeof u.email === 'string' && u.email.trim().length > 0) return true;
  if (
    Array.isArray(u.providerData) &&
    u.providerData.some((p) => p.providerId === 'google.com' || p.providerId === 'password')
  ) {
    return true;
  }
  return false;
}

export default function App() {
  const [state, setState] = useState<GameState>(() => loadState());
  const [screen, setScreen] = useState<ScreenId>('home');
  const [isMuted, setIsMuted] = useState(false);
  const [isRainOn, setIsRainOn] = useState(false);
  const [isPadOn, setIsPadOn] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const localRewardedMapRef = useRef<Map<string, MultiplayerRewardSummary>>(new Map());

  const [accountOpen, setAccountOpen] = useState(false);
  const [initialAuthMode, setInitialAuthMode] = useState<'login' | 'register' | 'reset'>('login');
  const [authError, setAuthError] = useState<MappedAuthError | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<UpgradeConflictNotice | null>(null);
  const [emailVerifiedFlag, setEmailVerifiedFlag] = useState(false);
  const [inviteDismissed, setInviteDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(INVITE_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [transactions, setTransactions] = useState<CoinTransaction[]>(() =>
    loadLocalTransactions()
  );

  const [user, setUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [initialProfileReady, setInitialProfileReady] = useState(false);
  const [authTick, setAuthTick] = useState(0);
  const [initialJoinCode, setInitialJoinCode] = useState<string | null>(null);
  const [initialRoomCodeError, setInitialRoomCodeError] = useState<string | null>(null);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const [claimingQuestKey, setClaimingQuestKey] = useState<string | null>(null);
  const claimingQuestRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  const userRef = useRef<User | null>(null);
  const authGenRef = useRef(0);
  const anonSignInPromiseRef = useRef<Promise<User> | null>(null);
  const isUpgradingRef = useRef(false);
  const pendingTouchesRef = useRef(0);
  const touchesFlushTimerRef = useRef<number | null>(null);
  const saveUnsubRef = useRef<(() => void) | null>(null);
  const txUnsubRef = useRef<(() => void) | null>(null);
  const seenRemoteSaveRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
    // UID-scoped local cache only — isolates accounts on shared devices!
    saveState(state, userRef.current?.uid || null);
  }, [state]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const flushTouchesDelta = useCallback(async () => {
    const activeUser = userRef.current;
    const delta = pendingTouchesRef.current;
    if (!activeUser || delta <= 0) return;
    pendingTouchesRef.current = 0;
    try {
      await syncQuestTouchesDelta(activeUser.uid, stateRef.current, delta);
    } catch {
      pendingTouchesRef.current += delta;
    }
  }, []);

  const refreshTransactions = useCallback(async (uid?: string | null) => {
    try {
      const targetUid = uid === undefined ? userRef.current?.uid : uid;
      if (targetUid) {
        const list = await fetchCloudTransactions(targetUid);
        setTransactions(list);
      } else {
        setTransactions(loadLocalTransactions(null));
      }
    } catch {
      setTransactions(loadLocalTransactions(userRef.current?.uid || null));
    }
  }, []);

  const recordLocalOnlyTx = useCallback(
    (
      type: CoinTransaction['type'],
      amount: number,
      balanceAfter: number,
      reason: string
    ) => {
      const tx: CoinTransaction = {
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type,
        amount: Math.round(amount),
        balanceAfter: Math.max(0, Math.round(balanceAfter)),
        reason,
        createdAt: Date.now(),
      };
      const localNext = appendLocalTransaction(tx, userRef.current?.uid || null);
      setTransactions(localNext);
    },
    []
  );

  // Parse ?room=CODE invite link once on load (pre-fills join screen; NEVER auto-joins!)
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const rawRoom = url.searchParams.get('room');
      if (rawRoom !== null) {
        const cleaned = rawRoom.trim().toUpperCase();
        if (/^[A-Z0-9]{4,8}$/.test(cleaned)) {
          setInitialJoinCode(cleaned);
          setInitialRoomCodeError(null);
        } else {
          setInitialJoinCode(null);
          setInitialRoomCodeError(
            'Link mời có mã phòng không hợp lệ hoặc đã hết hạn. Vui lòng kiểm tra lại mã phòng từ bạn bè nhé!'
          );
        }
        setScreen('multiplayer');
        url.searchParams.delete('room');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore malformed URLs safely
    }
  }, []);

  // Subscribe to Firebase Auth ID-token/provider updates (fires on sign-in AND linkWithPopup/Credential!)
  useEffect(() => {
    const detachListeners = () => {
      saveUnsubRef.current?.();
      saveUnsubRef.current = null;
      txUnsubRef.current?.();
      txUnsubRef.current = null;
      seenRemoteSaveRef.current = false;
    };

    // Safety net: if network/auth callback hangs completely offline, unblock UI after 8s
    const authBootTimer = window.setTimeout(() => {
      setAuthResolved(true);
      setInitialProfileReady(true);
    }, 8000);

    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      window.clearTimeout(authBootTimer);
      const gen = ++authGenRef.current;
      detachListeners();
      setUser(nextUser);
      setAuthResolved(true);
      setAuthTick((n) => n + 1);
      userRef.current = nextUser;
      setEmailVerifiedFlag(Boolean(nextUser?.emailVerified));
      pendingTouchesRef.current = 0;

      if (!nextUser) {
        const guestSave = loadState(null);
        stateRef.current = guestSave;
        setState(guestSave);
        setTransactions(loadLocalTransactions(null));
        setInitialProfileReady(true);
        return;
      }

      setIsCloudBusy(true);
      try {
        // When an explicit sign-in/upgrade flow is running, let it inspect/resolve guest conflicts first
        // before seeding a brand-new save document, then attach real-time listeners cleanly.
        const shouldSkipSeed = isUpgradingRef.current;

        const scopedLocal = loadState(nextUser.uid);
        const localPreferredName =
          scopedLocal.displayName && scopedLocal.displayName !== 'Khách Spa'
            ? scopedLocal.displayName.trim().slice(0, 32)
            : '';
        const seedName = localPreferredName
          ? filterSafeDisplayName(localPreferredName, 'Bạn Nhỏ Spa').name
          : 'Bạn Nhỏ Spa';

        if (!shouldSkipSeed) {
          const seedState: GameState = { ...scopedLocal, displayName: seedName };
          const authoritative = await ensureCloudSaveExists(nextUser.uid, seedState);
          if (authGenRef.current !== gen) return;
          stateRef.current = authoritative;
          setState(authoritative);
          seenRemoteSaveRef.current = true;

          const authName = authoritative.displayName?.trim() || '';
          const isDefaultAuthName =
            !authName || authName === 'Khách Spa' || authName === 'Người chơi Spa';
          const betterName = localPreferredName
            ? filterSafeDisplayName(localPreferredName, 'Bạn Nhỏ Spa').name
            : 'Bạn Nhỏ Spa';
          if (isDefaultAuthName) {
            void updateCloudPreferences(nextUser.uid, { displayName: betterName });
          }

          // Only signed-in (non-anonymous) accounts publish to the public honor board.
          // Never expose Google displayName, email, or photoURL publicly!
          if (!isOfficialFirebaseUser(nextUser)) {
            void deleteGuestLeaderboardEntry(nextUser.uid);
          } else {
            const publicNick = filterSafeDisplayName(
              !isDefaultAuthName ? authName : betterName,
              'Bạn Nhỏ Spa'
            ).name;
            void syncLeaderboardEntry(nextUser.uid, authoritative, publicNick, '');
          }
        }

        if (authGenRef.current !== gen) return;
        // Attach real-time listeners so multiple tabs/devices stay immediately synchronized
        saveUnsubRef.current = subscribeCloudSave(nextUser.uid, (remote) => {
          if (!remote || authGenRef.current !== gen) return;
          stateRef.current = remote;
          setState(remote);
          seenRemoteSaveRef.current = true;
        });

        txUnsubRef.current = subscribeCloudTransactions(nextUser.uid, (list) => {
          if (authGenRef.current !== gen) return;
          setTransactions(list);
        });
      } catch {
        // Error handled safely; local UID-scoped cache remains readable
      } finally {
        if (authGenRef.current === gen) {
          setIsCloudBusy(false);
          setInitialProfileReady(true);
        }
      }
    });

    return () => {
      window.clearTimeout(authBootTimer);
      unsubscribe();
      detachListeners();
      if (touchesFlushTimerRef.current !== null) {
        window.clearTimeout(touchesFlushTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      audioEngine.stopRain();
      audioEngine.stopPad();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  const selectedChar = useMemo(() => {
    return CHARACTERS.find((c) => c.id === state.selectedChar) || CHARACTERS[0];
  }, [state.selectedChar]);

  const quests: QuestDef[] = useMemo(
    () => [
      {
        idx: 0,
        title: 'Chăm sóc cẩn thận 1 buổi Spa',
        prog: state.quests.sessions,
        target: 1,
        reward: 80,
      },
      {
        idx: 1,
        title: 'Gửi 20 lượt chạm nhẹ nhàng',
        prog: state.quests.touches,
        target: 20,
        reward: 60,
      },
      {
        idx: 2,
        title: 'Tiết kiệm & sở hữu 1 phụ kiện',
        prog: state.ownedItems.length,
        target: 1,
        reward: 100,
      },
    ],
    [state.quests.sessions, state.quests.touches, state.ownedItems.length]
  );

  const handleNavigate = useCallback((next: ScreenId) => {
    audioEngine.playChime('click');
    setScreen(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      audioEngine.setMuted(next);
      if (next) {
        setIsRainOn(false);
        setIsPadOn(false);
      }
      return next;
    });
  }, []);

  const handleToggleRain = useCallback(() => {
    const deep = state.equipped.decor.includes('dec_rain');
    const active = audioEngine.toggleRain(deep);
    setIsRainOn(active);
    if (active) setIsMuted(false);
  }, [state.equipped.decor]);

  const handleTogglePad = useCallback(() => {
    const active = audioEngine.togglePad();
    setIsPadOn(active);
    if (active) setIsMuted(false);
  }, []);

  const handleChangeLighting = useCallback((preset: LightingPresetId) => {
    setState((prev) => ({ ...prev, lighting: preset }));
    const activeUser = userRef.current;
    if (activeUser) {
      void updateCloudPreferences(activeUser.uid, { lighting: preset });
    }
  }, []);

  const handleChangeCharacterStyle = useCallback(
    (style: CharacterStyle) => {
      audioEngine.playChime('click');
      const nextStateSnapshot: GameState = {
        ...stateRef.current,
        characterStyle: style,
      };
      const nextAchievements = evaluateAchievements(nextStateSnapshot);
      const mergedState: GameState = { ...nextStateSnapshot, achievements: nextAchievements };
      stateRef.current = mergedState;
      setState(mergedState);
      const activeUser = userRef.current;
      if (activeUser) {
        void updateCloudPreferences(activeUser.uid, {
          characterStyle: style,
          achievements: nextAchievements,
        });
        if (isOfficialFirebaseUser(activeUser)) {
          void syncLeaderboardEntry(
            activeUser.uid,
            mergedState,
            filterSafeDisplayName(mergedState.displayName || '', 'Bạn Nhỏ Spa').name,
            ''
          );
        }
      }
      const labels: Record<CharacterStyle, string> = {
        realistic: 'Đã chuyển sang Người thật!',
        anime2d: 'Đã chuyển sang Anime Nhật!',
        pixar3d: 'Đã chuyển sang Pixar 3D!',
      };
      showToast(labels[style]);
    },
    [showToast]
  );

  const handleChangeViewAngle = useCallback((angle: CharacterViewAngle) => {
    audioEngine.playChime('click');
    const mergedState: GameState = { ...stateRef.current, viewAngle: angle };
    stateRef.current = mergedState;
    setState(mergedState);
    const activeUser = userRef.current;
    if (activeUser) {
      void updateCloudPreferences(activeUser.uid, { viewAngle: angle });
      if (isOfficialFirebaseUser(activeUser)) {
        void syncLeaderboardEntry(
          activeUser.uid,
          mergedState,
          filterSafeDisplayName(mergedState.displayName || '', 'Bạn Nhỏ Spa').name,
          ''
        );
      }
    }
  }, []);

  /**
   * Single atomic update for (charId, charStyle, viewAngle) so rapid changes or
   * Random Look never fire 3 out-of-order Firestore writes that revert/cycle TopBar style.
   */
  const handleApplyLook = useCallback(
    (charId: string, style: CharacterStyle, angle: CharacterViewAngle) => {
      const char = CHARACTERS.find((c) => c.id === charId);
      const safeCharId =
        char && stateRef.current.unlockedChars.includes(char.id)
          ? char.id
          : stateRef.current.selectedChar;
      const nextStateSnapshot: GameState = {
        ...stateRef.current,
        selectedChar: safeCharId,
        characterStyle: style,
        viewAngle: angle,
      };
      const nextAchievements = evaluateAchievements(nextStateSnapshot);
      const mergedState: GameState = { ...nextStateSnapshot, achievements: nextAchievements };
      stateRef.current = mergedState;
      setState(mergedState);
      const activeUser = userRef.current;
      if (activeUser) {
        void updateCloudPreferences(activeUser.uid, {
          selectedChar: safeCharId,
          characterStyle: style,
          viewAngle: angle,
          achievements: nextAchievements,
        });
        if (isOfficialFirebaseUser(activeUser)) {
          void syncLeaderboardEntry(
            activeUser.uid,
            mergedState,
            filterSafeDisplayName(mergedState.displayName || '', 'Bạn Nhỏ Spa').name,
            ''
          );
        }
      }
    },
    []
  );

  const syncSignedInLeaderboard = useCallback(
    async (targetUser: User | null, save: GameState, nameOverride?: string) => {
      if (!targetUser || targetUser.isAnonymous) return;
      const publicNick = filterSafeDisplayName(
        nameOverride || save.displayName || 'Bạn Nhỏ Spa',
        'Bạn Nhỏ Spa'
      ).name;
      await syncLeaderboardEntry(targetUser.uid, save, publicNick, '');
    },
    []
  );

  const finalizeTargetAccountSave = useCallback(
    async (
      targetUser: User,
      guestSnapshot: GameState,
      providerLabel: string,
      preferredName?: string
    ) => {
      const existing = await loadCloudSave(targetUser.uid);
      if (existing) {
        stateRef.current = existing;
        setState(existing);
        void syncSignedInLeaderboard(targetUser, existing);
        if (hasMeaningfulGuestProgress(guestSnapshot)) {
          setConflictNotice({
            providerLabel,
            keptCoins: existing.coins,
            keptLevel: existing.level,
            keptItemsCount: existing.ownedItems.length,
            guestCoins: guestSnapshot.coins,
            guestLevel: guestSnapshot.level,
            guestItemsCount: guestSnapshot.ownedItems.length,
          });
          setAccountOpen(true);
          showToast(`Đã đăng nhập ${providerLabel} — giữ nguyên hồ sơ có sẵn của tài khoản.`);
          return true;
        }
        return false;
      }

      const safeName = filterSafeDisplayName(
        preferredName || guestSnapshot.displayName || 'Bạn Nhỏ Spa',
        'Bạn Nhỏ Spa'
      ).name;
      const seeded = await ensureCloudSaveExists(targetUser.uid, {
        ...guestSnapshot,
        displayName: safeName,
      });
      stateRef.current = seeded;
      setState(seeded);
      void syncSignedInLeaderboard(targetUser, seeded, safeName);
      return false;
    },
    [showToast, syncSignedInLeaderboard]
  );

  const handleDismissSignInInvite = useCallback(() => {
    setInviteDismissed(true);
    try {
      window.sessionStorage.setItem(INVITE_DISMISSED_KEY, '1');
    } catch {
      // ignore storage failure
    }
  }, []);

  const handleOpenEmailAuth = useCallback((mode: 'login' | 'register' = 'login') => {
    setAuthError(null);
    setAuthNotice(null);
    setInitialAuthMode(mode);
    setAccountOpen(true);
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    setConflictNotice(null);
    setIsCloudBusy(true);
    isUpgradingRef.current = true;
    const guestSnapshot: GameState = { ...stateRef.current };
    const prevUser = auth.currentUser || userRef.current;

    try {
      if (prevUser?.isAnonymous) {
        try {
          // Preferred zero-loss upgrade: attach Google credential directly to the anonymous uid!
          const linked = await linkWithPopup(prevUser, googleProvider);
          await linked.user.reload().catch(() => {});
          setUser(linked.user);
          setAuthTick((n) => n + 1);
          userRef.current = linked.user;
          setEmailVerifiedFlag(Boolean(linked.user.emailVerified));
          const latest = await ensureCloudSaveExists(linked.user.uid, guestSnapshot);
          stateRef.current = latest;
          setState(latest);
          const safeName = filterSafeDisplayName(
            latest.displayName && latest.displayName !== 'Khách Spa'
              ? latest.displayName
              : 'Bạn Nhỏ Spa',
            'Bạn Nhỏ Spa'
          ).name;
          if (latest.displayName === 'Khách Spa' || latest.displayName === 'Người chơi Spa') {
            void updateCloudPreferences(linked.user.uid, { displayName: safeName });
          }
          await syncSignedInLeaderboard(linked.user, { ...latest, displayName: safeName }, safeName);
          showToast('Đã liên kết Google! Giữ nguyên toàn bộ Coin, kho đồ & tiến trình.');
          setAccountOpen(false);
          return;
        } catch (linkErr) {
          const linkCode = (linkErr as { code?: string })?.code;
          if (linkCode !== 'auth/credential-already-in-use') {
            throw linkErr;
          }
          // Best-effort cleanup so the temporary anonymous session never lingers on leaderboard
          void deleteGuestLeaderboardEntry(prevUser.uid);
          // Target Google account already exists — switch cleanly without silent overwrite/double-merge!
          const existingCred = GoogleAuthProvider.credentialFromError(
            linkErr as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]
          );
          const switched = existingCred
            ? await signInWithCredential(auth, existingCred)
            : await signInWithPopup(auth, googleProvider);
          setUser(switched.user);
          setAuthTick((n) => n + 1);
          userRef.current = switched.user;
          setEmailVerifiedFlag(Boolean(switched.user.emailVerified));
          const hadConflict = await finalizeTargetAccountSave(
            switched.user,
            guestSnapshot,
            'Google'
          );
          if (!hadConflict) {
            showToast('Đã đăng nhập Google và chuyển tiến trình khách sang tài khoản!');
            setAccountOpen(false);
          }
          return;
        }
      }

      const cred = await signInWithPopup(auth, googleProvider);
      setUser(cred.user);
      setAuthTick((n) => n + 1);
      userRef.current = cred.user;
      setEmailVerifiedFlag(Boolean(cred.user.emailVerified));
      const hadConflict = await finalizeTargetAccountSave(cred.user, guestSnapshot, 'Google');
      if (!hadConflict) {
        showToast('Đã đăng nhập Google và bật đồng bộ thời gian thực!');
        setAccountOpen(false);
      }
    } catch (err) {
      setAuthError(mapAuthErrorVi(err));
      setAccountOpen(true);
      showToast('Chưa thể đăng nhập Google — xem hướng dẫn chi tiết trên màn hình.');
    } finally {
      isUpgradingRef.current = false;
      setIsCloudBusy(false);
    }
  }, [finalizeTargetAccountSave, showToast, syncSignedInLeaderboard]);

  const handleEmailSignIn = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setConflictNotice(null);
      setIsCloudBusy(true);
      isUpgradingRef.current = true;
      const guestSnapshot: GameState = { ...stateRef.current };
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        setUser(cred.user);
        setAuthTick((n) => n + 1);
        userRef.current = cred.user;
        setEmailVerifiedFlag(Boolean(cred.user.emailVerified));
        const hadConflict = await finalizeTargetAccountSave(cred.user, guestSnapshot, 'Email');
        if (!hadConflict) {
          showToast('Đăng nhập thành công! Đã đồng bộ hồ sơ đám mây.');
          setAccountOpen(false);
        }
      } catch (err) {
        setAuthError(mapAuthErrorVi(err));
      } finally {
        isUpgradingRef.current = false;
        setIsCloudBusy(false);
      }
    },
    [finalizeTargetAccountSave, showToast]
  );

  const handleEmailRegister = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setConflictNotice(null);
      setIsCloudBusy(true);
      isUpgradingRef.current = true;
      const guestSnapshot: GameState = { ...stateRef.current };
      const prevUser = auth.currentUser || userRef.current;
      const cleanName = filterSafeDisplayName(displayName, 'Bạn Nhỏ Spa').name;

      try {
        let targetUser: User;
        if (prevUser?.isAnonymous) {
          // Preferred zero-loss upgrade: link email credential to existing anonymous uid!
          const emailCred = EmailAuthProvider.credential(email, password);
          const linked = await linkWithCredential(prevUser, emailCred);
          targetUser = linked.user;
          await updateProfile(targetUser, { displayName: cleanName }).catch(() => {});
          const latest = await ensureCloudSaveExists(targetUser.uid, {
            ...guestSnapshot,
            displayName: cleanName,
          });
          stateRef.current = latest;
          setState(latest);
          void updateCloudPreferences(targetUser.uid, { displayName: cleanName });
        } else {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          targetUser = cred.user;
          await updateProfile(targetUser, { displayName: cleanName }).catch(() => {});
          const seeded = await ensureCloudSaveExists(targetUser.uid, {
            ...guestSnapshot,
            displayName: cleanName,
          });
          stateRef.current = seeded;
          setState(seeded);
        }

        setUser(targetUser);
        setAuthTick((n) => n + 1);
        userRef.current = targetUser;
        setEmailVerifiedFlag(Boolean(targetUser.emailVerified));
        await sendEmailVerification(targetUser).catch(() => {});
        await syncSignedInLeaderboard(targetUser, stateRef.current, cleanName);
        setAuthNotice(
          'Tạo tài khoản thành công! Đã gửi email xác minh (bạn kiểm tra hộp thư đến và Spam/Rác nhé).'
        );
        showToast('Tạo tài khoản thành công! Đã lưu tiến trình & gửi email xác minh.');
      } catch (err) {
        setAuthError(mapAuthErrorVi(err));
      } finally {
        isUpgradingRef.current = false;
        setIsCloudBusy(false);
      }
    },
    [showToast, syncSignedInLeaderboard]
  );

  const handleSendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    setIsCloudBusy(true);
    try {
      await sendPasswordResetEmail(auth, email);
      return true;
    } catch (err) {
      setAuthError(mapAuthErrorVi(err));
      return false;
    } finally {
      setIsCloudBusy(false);
    }
  }, []);

  const handleResendVerification = useCallback(async () => {
    const activeUser = auth.currentUser || userRef.current;
    if (!activeUser || activeUser.isAnonymous) return;
    setAuthError(null);
    setAuthNotice(null);
    setIsCloudBusy(true);
    try {
      await sendEmailVerification(activeUser);
      setAuthNotice('Đã gửi lại email xác minh! Bạn kiểm tra hộp thư đến và cả mục Spam/Rác nhé.');
      showToast('Đã gửi lại email xác minh.');
    } catch (err) {
      setAuthError(mapAuthErrorVi(err));
    } finally {
      setIsCloudBusy(false);
    }
  }, [showToast]);

  const handleRefreshVerification = useCallback(async () => {
    const activeUser = auth.currentUser || userRef.current;
    if (!activeUser || activeUser.isAnonymous) return;
    setAuthError(null);
    setAuthNotice(null);
    setIsCloudBusy(true);
    try {
      await activeUser.reload();
      const verified = Boolean(auth.currentUser?.emailVerified);
      setEmailVerifiedFlag(verified);
      setAuthNotice(
        verified
          ? 'Email đã được xác minh thành công! Cảm ơn bạn.'
          : 'Email vẫn chưa được xác minh. Hãy bấm đường dẫn trong email rồi thử làm mới lại nhé.'
      );
    } catch (err) {
      setAuthError(mapAuthErrorVi(err));
    } finally {
      setIsCloudBusy(false);
    }
  }, []);

  const handleChangePassword = useCallback(
    async (currentPass: string, newPass: string): Promise<boolean> => {
      const activeUser = auth.currentUser || userRef.current;
      if (!activeUser || !activeUser.email || activeUser.isAnonymous) {
        setAuthError({
          code: null,
          message: 'Tài khoản hiện tại không hỗ trợ đổi mật khẩu bằng email.',
        });
        return false;
      }
      setAuthError(null);
      setAuthNotice(null);
      setIsCloudBusy(true);
      try {
        const cred = EmailAuthProvider.credential(activeUser.email, currentPass);
        await reauthenticateWithCredential(activeUser, cred);
        await updatePassword(activeUser, newPass);
        setAuthNotice('Đã đổi mật khẩu thành công!');
        showToast('Đã cập nhật mật khẩu tài khoản!');
        return true;
      } catch (err) {
        setAuthError(mapAuthErrorVi(err));
        return false;
      } finally {
        setIsCloudBusy(false);
      }
    },
    [showToast]
  );

  const ensureGuestSession = useCallback(async (requestedName: string) => {
    const filtered = filterSafeDisplayName(
      requestedName || stateRef.current.displayName || 'Bạn Nhỏ Spa',
      'Bạn Nhỏ Spa'
    );
    const cleanName = filtered.name;

    // Persist chosen name locally BEFORE auth so migration seeds the exact chosen name
    if (cleanName !== stateRef.current.displayName) {
      setState((prev) => ({ ...prev, displayName: cleanName }));
      stateRef.current = { ...stateRef.current, displayName: cleanName };
      saveState(stateRef.current, userRef.current?.uid || null);
    }

    // Reuse existing authenticated session (Google, Email, OR persisted Anonymous uid!)
    let activeUser = auth.currentUser || userRef.current;
    if (!activeUser) {
      if (!anonSignInPromiseRef.current) {
        anonSignInPromiseRef.current = signInAnonymously(auth)
          .then((cred) => cred.user)
          .finally(() => {
            anonSignInPromiseRef.current = null;
          });
      }
      // Do NOT catch silently — let real Firebase error code/message surface to the player
      activeUser = await anonSignInPromiseRef.current;
    }

    userRef.current = activeUser;
    setUser(activeUser);

    // Best-effort profile update so Firebase Auth stores the guest display name too
    if (activeUser.isAnonymous && activeUser.displayName !== cleanName) {
      void updateProfile(activeUser, { displayName: cleanName }).catch(() => {});
    }

    // Safely migrate/seed local guest progress into /playerSaves/{uid} without wiping existing server doc
    const authoritative = await ensureCloudSaveExists(activeUser.uid, {
      ...stateRef.current,
      displayName: cleanName,
    });
    setState(authoritative);

    if (
      activeUser.isAnonymous &&
      cleanName &&
      authoritative.displayName !== cleanName
    ) {
      void updateCloudPreferences(activeUser.uid, { displayName: cleanName });
    }

    return {
      uid: activeUser.uid,
      displayName: cleanName,
      photoUrl: '',
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    setIsCloudBusy(true);
    setAuthError(null);
    try {
      await flushTouchesDelta();
      await signOut(auth);
      setAuthTick((n) => n + 1);
      showToast('Đã đăng xuất. Tiến trình vẫn lưu trên thiết bị.');
    } catch {
      showToast('Chưa thể đăng xuất. Vui lòng thử lại.');
    } finally {
      setIsCloudBusy(false);
    }
  }, [flushTouchesDelta, showToast]);

  const handleSaveNow = useCallback(async () => {
    saveState(stateRef.current, user?.uid || null);
    if (!user) {
      showToast('Đã lưu trên thiết bị (chế độ khách). Đăng nhập để đồng bộ đám mây!');
      return;
    }
    setIsCloudBusy(true);
    try {
      // Flush any pending touch counter delta atomically, then reload latest cloud save
      await flushTouchesDelta();
      const latest = await loadCloudSave(user.uid);
      if (latest) {
        stateRef.current = latest;
        setState(latest);
        if (!user.isAnonymous) {
          await syncLeaderboardEntry(
            user.uid,
            latest,
            filterSafeDisplayName(latest.displayName || '', 'Bạn Nhỏ Spa').name,
            ''
          );
        }
      }
      showToast(
        user.isAnonymous
          ? 'Đã đồng bộ phiên khách! Đăng nhập để ghi danh Bảng vinh danh.'
          : 'Đã đồng bộ bản mới nhất từ đám mây & cập nhật Bảng vinh danh!'
      );
    } catch {
      showToast('Chưa thể đồng bộ đám mây lúc này.');
    } finally {
      setIsCloudBusy(false);
    }
  }, [user, flushTouchesDelta, showToast]);

  const handleUpdateDisplayName = useCallback(
    (name: string) => {
      const filtered = filterSafeDisplayName(name, 'Bạn Nhỏ Spa');
      const clean = filtered.name;
      setState((prev) => ({ ...prev, displayName: clean }));
      if (user) {
        void updateProfile(user, { displayName: clean }).catch(() => {});
        void updateCloudPreferences(user.uid, { displayName: clean });
        if (!user.isAnonymous) {
          void syncLeaderboardEntry(
            user.uid,
            { ...stateRef.current, displayName: clean },
            clean,
            ''
          );
        }
      }
      showToast(
        filtered.wasFiltered
          ? `Đã đổi sang tên thân thiện "${clean}" để an toàn cho mọi người!`
          : `Đã đổi tên hiển thị thành "${clean}"`
      );
    },
    [user, showToast]
  );

  const handleClaimDaily = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser) {
      const m = computeDailyRewardMutation(stateRef.current, DAILY_REWARDS, getTodayKey());
      if (m.meta?.alreadyApplied) return;
      setState(m.state);
      if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
      audioEngine.playChime('reward');
      showToast(`Quà chào mỗi ngày +${m.meta?.coinsDelta || 0} Coin!`);
      return;
    }

    try {
      const { result, alreadyApplied } = await runSaveMutation(
        activeUser.uid,
        stateRef.current,
        (server) => computeDailyRewardMutation(server, DAILY_REWARDS, getTodayKey())
      );
      setState(result.state);
      if (alreadyApplied) {
        showToast('Bạn đã nhận quà chào hôm nay rồi!');
        return;
      }
      audioEngine.playChime('reward');
      showToast(`Quà chào mỗi ngày +${result.meta?.coinsDelta || 0} Coin!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Chưa thể nhận quà hôm nay.');
    }
  }, [recordLocalOnlyTx, showToast]);

  const handleClaimQuest = useCallback(
    async (idx: number, reward: number) => {
      const claimKey = `quest_${idx}`;
      if (claimingQuestRef.current) return;
      claimingQuestRef.current = claimKey;
      setClaimingQuestKey(claimKey);
      try {
      const q = quests.find((item) => item.idx === idx);
      if (!q) return;
      const activeUser = userRef.current;

      if (!activeUser) {
        try {
          const m = computeQuestClaimMutation(
            stateRef.current,
            idx,
            q.target,
            q.prog,
            reward
          );
          if (m.meta?.alreadyApplied) return;
          setState(m.state);
          if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
          audioEngine.playChime('reward');
          showToast(`Giỏi lắm! Hoàn thành nhiệm vụ +${reward} Coin`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Chưa hoàn thành nhiệm vụ.');
        }
        return;
      }

      try {
        await flushTouchesDelta();
        const { result, alreadyApplied } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => {
            const liveProg =
              idx === 0
                ? server.quests.sessions
                : idx === 1
                  ? server.quests.touches
                  : server.ownedItems.length;
            return computeQuestClaimMutation(server, idx, q.target, liveProg, reward);
          }
        );
        setState(result.state);
        if (alreadyApplied) {
          showToast('Nhiệm vụ này bạn đã nhận Coin rồi!');
          return;
        }
        audioEngine.playChime('reward');
        showToast(`Giỏi lắm! Hoàn thành nhiệm vụ +${reward} Coin`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể nhận Coin.');
      }
      } finally {
        claimingQuestRef.current = null;
        setClaimingQuestKey(null);
      }
    },
    [quests, flushTouchesDelta, recordLocalOnlyTx, showToast]
  );

  // ================= DAILY LEARNING MISSIONS & PIGGY BANK =================
  const handleCompleteLearnMission = useCallback(async () => {
    const todayKey = getTodayKey();
    const activeUser = userRef.current;

    if (!activeUser) {
      const m = computeCompleteDailyMissionMutation(stateRef.current, 'learn', todayKey);
      if (m.meta?.alreadyApplied) {
        showToast('Bạn đã hoàn thành bài học hôm nay rồi!');
        return;
      }
      stateRef.current = m.state;
      setState(m.state);
      audioEngine.playChime('step');
      showToast(m.meta?.streakMessage || 'Giỏi lắm! Bấm Nhận Coin ở nhiệm vụ học hỏi nhé!');
      return;
    }

    try {
      const { result, alreadyApplied } = await runSaveMutation(
        activeUser.uid,
        stateRef.current,
        (server) => computeCompleteDailyMissionMutation(server, 'learn', todayKey)
      );
      stateRef.current = result.state;
      setState(result.state);
      if (alreadyApplied) {
        showToast('Bạn đã hoàn thành bài học hôm nay rồi!');
        return;
      }
      audioEngine.playChime('step');
      showToast(result.meta?.streakMessage || 'Giỏi lắm! Bấm Nhận Coin ở nhiệm vụ học hỏi nhé!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Chưa lưu được tiến độ học hôm nay.');
    }
  }, [showToast]);

  const handleClaimDailyMission = useCallback(
    async (missionId: DailyMissionId) => {
      const claimKey = `daily_${missionId}`;
      if (claimingQuestRef.current) return;
      claimingQuestRef.current = claimKey;
      setClaimingQuestKey(claimKey);
      try {
      const todayKey = getTodayKey();
      const activeUser = userRef.current;

      if (!activeUser) {
        try {
          const m = computeClaimDailyMissionMutation(stateRef.current, missionId, todayKey);
          if (m.meta?.alreadyApplied) {
            showToast('Nhiệm vụ hôm nay đã nhận Coin rồi!');
            return;
          }
          stateRef.current = m.state;
          setState(m.state);
          if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
          audioEngine.playChime('reward');
          showToast(`Tuyệt vời! Nhận +${m.meta?.coinsDelta ?? 0} Coin nhiệm vụ hôm nay!`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Chưa thể nhận Coin nhiệm vụ.');
        }
        return;
      }

      const idempotentTxId = `dm_${missionId}_${todayKey}`;
      try {
        const { result, alreadyApplied } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => computeClaimDailyMissionMutation(server, missionId, todayKey),
          idempotentTxId
        );
        stateRef.current = result.state;
        setState(result.state);
        if (alreadyApplied) {
          showToast('Nhiệm vụ hôm nay bạn đã nhận Coin rồi (chống nhận trùng).');
          return;
        }
        audioEngine.playChime('reward');
        showToast(`Tuyệt vời! Nhận +${result.meta?.coinsDelta ?? 0} Coin nhiệm vụ hôm nay!`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể nhận Coin nhiệm vụ.');
      }
      } finally {
        claimingQuestRef.current = null;
        setClaimingQuestKey(null);
      }
    },
    [recordLocalOnlyTx, showToast]
  );

  const handlePiggyDeposit = useCallback(
    async (amount: number) => {
      const todayKey = getTodayKey();
      const activeUser = userRef.current;

      if (!activeUser) {
        try {
          const m = computePiggyDepositMutation(stateRef.current, amount, todayKey);
          stateRef.current = m.state;
          setState(m.state);
          if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
          audioEngine.playChime('reward');
          showToast(
            m.meta?.streakMessage || `Đã bỏ ${amount} Coin vào Ống heo tiết kiệm!`
          );
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Chưa bỏ Coin vào Ống heo được.');
        }
        return;
      }

      try {
        const { result } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => computePiggyDepositMutation(server, amount, todayKey)
        );
        stateRef.current = result.state;
        setState(result.state);
        audioEngine.playChime('reward');
        showToast(
          result.meta?.streakMessage || `Đã bỏ ${amount} Coin vào Ống heo tiết kiệm!`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa bỏ Coin vào Ống heo được.');
      }
    },
    [recordLocalOnlyTx, showToast]
  );

  const handlePiggyWithdraw = useCallback(
    async (amount: number) => {
      const todayKey = getTodayKey();
      const activeUser = userRef.current;

      if (!activeUser) {
        try {
          const m = computePiggyWithdrawMutation(stateRef.current, amount, todayKey);
          stateRef.current = m.state;
          setState(m.state);
          if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
          audioEngine.playChime('click');
          showToast(`Đã rút ${m.meta?.coinsDelta ?? amount} Coin từ Ống heo về ví (không phí)!`);
        } catch (err) {
          showToast(sanitizeUserError(err, 'Chưa rút Coin từ Ống heo được.'));
        }
        return;
      }

      try {
        const { result } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => computePiggyWithdrawMutation(server, amount, todayKey)
        );
        stateRef.current = result.state;
        setState(result.state);
        audioEngine.playChime('click');
        showToast(`Đã rút ${result.meta?.coinsDelta ?? amount} Coin từ Ống heo về ví (không phí)!`);
      } catch (err) {
        showToast(sanitizeUserError(err, 'Chưa rút Coin từ Ống heo được.'));
      }
    },
    [recordLocalOnlyTx, showToast]
  );

  const handlePiggySetGoal = useCallback(
    async (goalCoins: number, goalLabel: string, planNote: string) => {
      const todayKey = getTodayKey();
      const activeUser = userRef.current;

      if (!activeUser) {
        const m = computePiggySetGoalMutation(
          stateRef.current,
          goalCoins,
          goalLabel,
          planNote,
          todayKey
        );
        stateRef.current = m.state;
        setState(m.state);
        audioEngine.playChime('click');
        showToast(`Đã lưu mục tiêu tiết kiệm: ${goalCoins} Coin!`);
        return;
      }

      try {
        const { result } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) =>
            computePiggySetGoalMutation(server, goalCoins, goalLabel, planNote, todayKey)
        );
        stateRef.current = result.state;
        setState(result.state);
        audioEngine.playChime('click');
        showToast(`Đã lưu mục tiêu tiết kiệm: ${goalCoins} Coin!`);
      } catch (err) {
        showToast(sanitizeUserError(err, 'Chưa lưu được mục tiêu tiết kiệm.'));
      }
    },
    [showToast]
  );

  const handleSelectChar = useCallback(
    (id: string) => {
      const char = CHARACTERS.find((c) => c.id === id);
      if (!char) return;
      if (!stateRef.current.unlockedChars.includes(id)) {
        const prog = getCharacterUnlockProgress(char, stateRef.current);
        showToast(
          prog.met
            ? `${char.name} đã sẵn sàng! Bấm "Mở miễn phí" để đồng hành ngay.`
            : `Cần hoàn thành "${prog.label}" (${prog.current}/${prog.target}) để mở miễn phí ${char.name}!`
        );
        return;
      }
      audioEngine.playChime('click');
      const mergedState: GameState = { ...stateRef.current, selectedChar: id };
      stateRef.current = mergedState;
      setState(mergedState);
      const activeUser = userRef.current;
      if (activeUser) {
        void updateCloudPreferences(activeUser.uid, { selectedChar: id });
        if (isOfficialFirebaseUser(activeUser)) {
          void syncLeaderboardEntry(
            activeUser.uid,
            mergedState,
            filterSafeDisplayName(mergedState.displayName || '', 'Bạn Nhỏ Spa').name,
            ''
          );
        }
      }
    },
    [showToast]
  );

  const handleUnlockChar = useCallback(
    async (id: string) => {
      const char = CHARACTERS.find((c) => c.id === id);
      if (!char) return;
      const prog = getCharacterUnlockProgress(char, stateRef.current);
      if (!stateRef.current.unlockedChars.includes(id) && !prog.met) {
        showToast(
          `Chưa đủ điều kiện mở ${char.name}: ${prog.label} (${prog.current}/${prog.target}). Hoàn toàn miễn phí!`
        );
        return;
      }
      const activeUser = userRef.current;

      if (!activeUser) {
        try {
          const m = computeUnlockCharMutation(stateRef.current, id, char.name, 0);
          stateRef.current = m.state;
          setState(m.state);
          audioEngine.playChime('reward');
          showToast(
            m.meta?.alreadyApplied
              ? `${char.name} đã có trong danh sách của bạn rồi!`
              : `Chúc mừng! Bạn đã mở khóa miễn phí ${char.name}!`
          );
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Chưa thể mở khóa nhân vật.');
        }
        return;
      }

      try {
        const { result, alreadyApplied } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => {
            const serverProg = getCharacterUnlockProgress(char, server);
            if (!server.unlockedChars.includes(id) && !serverProg.met) {
              throw new Error(
                `Cần hoàn thành "${serverProg.label}" (${serverProg.current}/${serverProg.target}) để mở miễn phí ${char.name}.`
              );
            }
            return computeUnlockCharMutation(server, id, char.name, 0);
          }
        );
        stateRef.current = result.state;
        setState(result.state);
        audioEngine.playChime('reward');
        showToast(
          alreadyApplied
            ? `${char.name} đã có trong danh sách của bạn rồi!`
            : `Chúc mừng! Bạn đã mở khóa miễn phí ${char.name}!`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể mở khóa nhân vật.');
      }
    },
    [showToast]
  );

  const handleBuyItem = useCallback(
    async (id: string) => {
      const item = SHOP_ITEMS.find((i) => i.id === id);
      if (!item) return;
      const activeUser = userRef.current;

      if (!activeUser) {
        try {
          const m = computeBuyShopItemMutation(stateRef.current, item);
          if (m.meta?.alreadyApplied) {
            showToast(`Bạn đã sở hữu ${item.name} rồi!`);
            return;
          }
          stateRef.current = m.state;
          setState(m.state);
          if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
          audioEngine.playChime('reward');
          showToast(`Đã mua & trang bị ${item.name} (-${item.price} Coin)!`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Chưa đủ Coin để mua món đồ này.');
        }
        return;
      }

      try {
        const { result, alreadyApplied } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => computeBuyShopItemMutation(server, item)
        );
        stateRef.current = result.state;
        setState(result.state);
        if (alreadyApplied) {
          showToast(`Bạn đã sở hữu ${item.name} rồi!`);
          return;
        }
        audioEngine.playChime('reward');
        const prevReady = findNewlyEarnedCharacters(CHARACTERS, stateRef.current).length;
        const newlyReady = findNewlyEarnedCharacters(CHARACTERS, result.state);
        showToast(
          newlyReady.length > prevReady
            ? `Đã mua ${item.name}! Bạn cũng vừa đủ điều kiện mở miễn phí ${newlyReady[newlyReady.length - 1].name}!`
            : `Đã mua & trang bị ${item.name} (-${item.price} Coin)!`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể mua món đồ này.');
      }
    },
    [recordLocalOnlyTx, showToast]
  );

  const handleSyncFromMarket = useCallback(
    (patch: Partial<GameState>, toastMsg: string) => {
      setState((prev) => {
        const next = { ...prev, ...patch };
        stateRef.current = next;
        return next;
      });
      audioEngine.playChime('reward');
      showToast(toastMsg);
      // Mark daily 'save' mission done when participating in the safe educational market
      const activeUser = userRef.current;
      const todayKey = getTodayKey();
      if (!activeUser) {
        const m = computeCompleteDailyMissionMutation(stateRef.current, 'save', todayKey);
        if (!m.meta?.alreadyApplied) {
          stateRef.current = m.state;
          setState(m.state);
        }
      } else {
        void runSaveMutation(activeUser.uid, stateRef.current, (server) =>
          computeCompleteDailyMissionMutation(server, 'save', todayKey)
        ).catch(() => {});
      }
    },
    [showToast]
  );

  const handleToggleEquip = useCallback(
    async (id: string) => {
      const item = SHOP_ITEMS.find((i) => i.id === id);
      if (!item) return;
      audioEngine.playChime('click');
      const activeUser = userRef.current;

      if (!activeUser) {
        try {
          const m = computeToggleEquipMutation(stateRef.current, item);
          setState(m.state);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Không thể trang bị.');
        }
        return;
      }

      try {
        const { result } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => computeToggleEquipMutation(server, item)
        );
        setState(result.state);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể cập nhật Kho đồ.');
      }
    },
    [showToast]
  );

  const handleTouchIncrement = useCallback(() => {
    setState((prev) => ({
      ...prev,
      quests: {
        ...prev.quests,
        touches: prev.quests.touches + 1,
      },
    }));

    if (userRef.current) {
      pendingTouchesRef.current += 1;
      if (touchesFlushTimerRef.current !== null) {
        window.clearTimeout(touchesFlushTimerRef.current);
      }
      touchesFlushTimerRef.current = window.setTimeout(() => {
        void flushTouchesDelta();
      }, 2500);
    }
  }, [flushTouchesDelta]);

  const handleCompleteSession = useCallback(
    (
      score: number,
      finalCombo: number,
      spotsCleared: number,
      usedFavTool: boolean
    ): SessionReward => {
      const char = CHARACTERS.find((c) => c.id === stateRef.current.selectedChar) || CHARACTERS[0];
      const touchesDelta = pendingTouchesRef.current;
      pendingTouchesRef.current = 0;

      const preview = computeSoloCompleteMutation(stateRef.current, {
        charName: char.name,
        charCoinMul: char.coinMul,
        charExpMul: char.expMul,
        score,
        finalCombo,
        spotsCleared,
        usedFavTool,
        touchesDelta: 0,
      });

      const activeUser = userRef.current;
      if (!activeUser) {
        setState(preview.state);
        if (preview.tx) {
          recordLocalOnlyTx(
            preview.tx.type,
            preview.tx.amount,
            preview.tx.balanceAfter,
            preview.tx.reason
          );
        }
      } else {
        void runSaveMutation(activeUser.uid, stateRef.current, (server) =>
          computeSoloCompleteMutation(server, {
            charName: char.name,
            charCoinMul: char.coinMul,
            charExpMul: char.expMul,
            score,
            finalCombo,
            spotsCleared,
            usedFavTool,
            touchesDelta,
          })
        )
          .then(({ result }) => {
            const beforeReady = new Set(
              findNewlyEarnedCharacters(CHARACTERS, stateRef.current).map((c) => c.id)
            );
            stateRef.current = result.state;
            setState(result.state);
            const fresh = findNewlyEarnedCharacters(CHARACTERS, result.state).filter(
              (c) => !beforeReady.has(c.id)
            );
            if (fresh.length > 0) {
              showToast(
                `Chúc mừng! Bạn vừa mở được điều kiện mời miễn phí ${fresh[0].name} trong Bộ sưu tập!`
              );
            }
            if (!activeUser.isAnonymous) {
              void syncLeaderboardEntry(
                activeUser.uid,
                result.state,
                filterSafeDisplayName(result.state.displayName || '', 'Bạn Nhỏ Spa').name,
                ''
              );
            }
          })
          .catch(() => {
            showToast('Chưa thể lưu thưởng màn Spa lên máy chủ. Vui lòng kiểm tra mạng.');
          });
      }

      return {
        coins: preview.meta?.coinsDelta ?? 0,
        exp: preview.meta?.expDelta ?? 0,
        tingles: preview.meta?.tinglesDelta ?? score,
        stars: preview.meta?.stars ?? 1,
        spotsCleared,
        leveledUp: Boolean(preview.meta?.leveledUp),
      };
    },
    [recordLocalOnlyTx, showToast]
  );

  const handleFinishMultiplayer = useCallback(
    async (params: {
      roomCode: string;
      rematchCount: number;
      startedAtMs: number;
      matchKey: string;
      rank: number;
      score: number;
      challengeDone: boolean;
      rankCoins: number;
      challengeCoins: number;
      totalCoins: number;
      expGained: number;
    }): Promise<MultiplayerRewardSummary> => {
      // STRICT: read exact reward values directly from the frozen Firestore finalResults entry (NO local recompute!)
      const safeRank = Math.max(1, Math.min(4, Math.round(params.rank)));
      const safeDone = Boolean(params.challengeDone);
      const safeRankCoins = Math.max(0, Math.round(params.rankCoins));
      const safeChallengeCoins = safeDone ? Math.max(0, Math.round(params.challengeCoins)) : 0;
      const safeTotalCoins = safeRankCoins + safeChallengeCoins;
      const safeExp = Math.max(0, Math.round(params.expGained));
      const activeUser = userRef.current;

      if (!activeUser) {
        const localKey = makeIdempotentMatchTxId(
          params.roomCode,
          params.rematchCount,
          params.startedAtMs,
          'local'
        );
        const existingLocal = localRewardedMapRef.current.get(localKey);
        if (existingLocal) {
          return {
            ...existingLocal,
            alreadyApplied: true,
          };
        }
        const m = computeMultiplayerRewardMutation(stateRef.current, {
          matchKey: params.matchKey,
          rank: safeRank,
          score: params.score,
          challengeDone: safeDone,
          rankCoins: safeRankCoins,
          challengeCoins: safeChallengeCoins,
          totalCoins: safeTotalCoins,
          expGained: safeExp,
        });
        stateRef.current = m.state;
        setState(m.state);
        if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
        audioEngine.playChime('reward');
        const totalCoins = m.meta?.coinsDelta ?? safeTotalCoins;
        const balanceBefore = m.meta?.balanceBefore ?? m.state.coins - totalCoins;
        showToast(`Chơi thật vui! Nhận +${totalCoins} Coin & +${safeExp} XP`);
        const summary: MultiplayerRewardSummary = {
          matchKey: params.matchKey,
          rank: safeRank,
          rankCoins: safeRankCoins,
          challengeCoins: safeChallengeCoins,
          challengeDone: safeDone,
          totalCoins,
          expGained: safeExp,
          balanceBefore,
          newCoins: m.state.coins,
          newLevel: m.state.level,
          newExp: m.state.exp,
          alreadyApplied: false,
        };
        localRewardedMapRef.current.set(localKey, summary);
        return summary;
      }

      // Server-side atomic transaction + deterministic txDocId keyed by roomCode + rematchCount + startedAtMs + uid!
      const idempotentTxId = makeIdempotentMatchTxId(
        params.roomCode,
        params.rematchCount,
        params.startedAtMs,
        activeUser.uid
      );
      try {
        const { result, alreadyApplied, existingTxData } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) =>
            computeMultiplayerRewardMutation(server, {
              matchKey: params.matchKey,
              rank: safeRank,
              score: params.score,
              challengeDone: safeDone,
              rankCoins: safeRankCoins,
              challengeCoins: safeChallengeCoins,
              totalCoins: safeTotalCoins,
              expGained: safeExp,
            }),
          idempotentTxId
        );
        // Update both ref and React state immediately so TopBar reflects the new Coin/XP right away
        stateRef.current = result.state;
        setState(result.state);

        if (alreadyApplied) {
          // Read exact values ACTUALLY credited from existing Firestore transaction doc!
          const tx = existingTxData || {};
          const creditedTotal =
            typeof tx.amount === 'number' && Number.isFinite(tx.amount)
              ? Math.max(0, Math.round(tx.amount))
              : safeTotalCoins;
          const creditedRank =
            typeof tx.rank === 'number' && Number.isFinite(tx.rank)
              ? Math.max(1, Math.min(4, Math.round(tx.rank)))
              : safeRank;
          const creditedRankCoins =
            typeof tx.rankCoins === 'number' && Number.isFinite(tx.rankCoins)
              ? Math.max(0, Math.round(tx.rankCoins))
              : safeRankCoins;
          const creditedChallengeCoins =
            typeof tx.challengeCoins === 'number' && Number.isFinite(tx.challengeCoins)
              ? Math.max(0, Math.round(tx.challengeCoins))
              : Math.max(0, creditedTotal - creditedRankCoins);
          const creditedChallengeDone =
            typeof tx.challengeDone === 'boolean'
              ? tx.challengeDone
              : creditedChallengeCoins > 0;
          const creditedExp =
            typeof tx.expGained === 'number' && Number.isFinite(tx.expGained)
              ? Math.max(0, Math.round(tx.expGained))
              : safeExp;
          const creditedAfter =
            typeof tx.balanceAfter === 'number' && Number.isFinite(tx.balanceAfter)
              ? Math.max(0, Math.round(tx.balanceAfter))
              : result.state.coins;
          const creditedBefore =
            typeof tx.balanceBefore === 'number' && Number.isFinite(tx.balanceBefore)
              ? Math.max(0, Math.round(tx.balanceBefore))
              : Math.max(0, creditedAfter - creditedTotal);

          showToast('Thưởng trận này đã được cộng trước đó (chống nhân đôi).');
          return {
            matchKey: params.matchKey,
            rank: creditedRank,
            rankCoins: creditedRankCoins,
            challengeCoins: creditedChallengeCoins,
            challengeDone: creditedChallengeDone,
            totalCoins: creditedTotal,
            expGained: creditedExp,
            balanceBefore: creditedBefore,
            newCoins: result.state.coins,
            newLevel: result.state.level,
            newExp: result.state.exp,
            alreadyApplied: true,
          };
        }

        const totalCoins = result.meta?.coinsDelta ?? safeTotalCoins;
        const balanceBefore =
          result.meta?.balanceBefore ?? Math.max(0, result.state.coins - totalCoins);
        audioEngine.playChime('reward');
        showToast(
          `Chơi thật vui! Nhận +${totalCoins} Coin & +${safeExp} XP (Số dư: ${result.state.coins.toLocaleString('vi-VN')} Coin)`
        );
        if (isOfficialFirebaseUser(activeUser)) {
          void syncLeaderboardEntry(
            activeUser.uid,
            result.state,
            filterSafeDisplayName(result.state.displayName || '', 'Bạn Nhỏ Spa').name,
            ''
          );
        }
        return {
          matchKey: params.matchKey,
          rank: safeRank,
          rankCoins: safeRankCoins,
          challengeCoins: safeChallengeCoins,
          challengeDone: safeDone,
          totalCoins,
          expGained: safeExp,
          balanceBefore,
          newCoins: result.state.coins,
          newLevel: result.state.level,
          newExp: result.state.exp,
          alreadyApplied: false,
        };
      } catch (err) {
        const errText =
          err instanceof Error
            ? err.message
            : 'Chưa thể cộng thưởng trận lên đám mây. Vui lòng kiểm tra kết nối.';
        showToast('Chưa thể cộng thưởng trận lên đám mây. Vui lòng kiểm tra kết nối.');
        return {
          matchKey: params.matchKey,
          rank: safeRank,
          rankCoins: safeRankCoins,
          challengeCoins: safeChallengeCoins,
          challengeDone: safeDone,
          totalCoins: 0,
          expGained: 0,
          balanceBefore: stateRef.current.coins,
          newCoins: stateRef.current.coins,
          newLevel: stateRef.current.level,
          newExp: stateRef.current.exp,
          alreadyApplied: false,
          error: errText,
        };
      }
    },
    [recordLocalOnlyTx, showToast]
  );

  const handleStartGame = useCallback(() => {
    audioEngine.init();
    setScreen('game');
  }, []);

  // Reactive check against both React user state AND live auth.currentUser using authTick
  const isPermanentAccount = useMemo(
    () => isOfficialFirebaseUser(user) || isOfficialFirebaseUser(auth.currentUser),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, authTick]
  );
  const isGuestSession = Boolean(user && !isPermanentAccount);
  const canShowSignInInvite = !isPermanentAccount && !inviteDismissed;
  const hasPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'password')
  );
  const playerStatsKey = `${user?.uid || 'guest'}_${state.level}_${state.totalTingles}_${state.wins}_${state.weeklyScore}`;

  const displayNameForUI = user
    ? filterSafeDisplayName(state.displayName || '', 'Bạn Nhỏ Spa').name
    : null;

  // Neutral loading state while auth & initial cloud profile resolve — NEVER flash stale guest Coin/XP/character or login prompt!
  if (!authResolved || !initialProfileReady) {
    return (
      <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-clip flex items-center justify-center p-4 bg-gradient-to-br from-[#fdf2f8] via-[#f5f3ff] to-[#e0f2fe]">
        <div
          role="status"
          aria-live="polite"
          className="w-full max-w-sm rounded-3xl bg-white/95 border border-purple-100 px-6 py-8 text-center shadow-[0_18px_48px_rgba(76,29,149,0.12)] space-y-3"
        >
          <div className="mx-auto h-10 w-10 rounded-full border-4 border-purple-200 border-t-pink-500 animate-spin" />
          <div
            className="text-lg font-extrabold text-violet-950"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            ASMR: Thư Giãn • Spa
          </div>
          <p className="text-xs font-semibold text-slate-500">
            Đang tải hồ sơ an toàn của bạn...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-clip flex items-center justify-center p-0 sm:p-3 md:p-4">
      <div className="relative flex w-full max-w-[1440px] min-w-0 h-[100dvh] sm:h-[min(940px,calc(100dvh-16px))] flex-col overflow-hidden sm:rounded-[28px] bg-gradient-to-br from-[#fdf2f8] via-[#f5f3ff] to-[#e0f2fe] sm:border-2 border-white/85 sm:shadow-[0_28px_80px_rgba(0,0,0,0.55)]">
        {screen !== 'game' && screen !== 'multiplayer' && <AmbientOrbs />}

        {/* Toast Notification */}
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed sm:absolute top-16 left-1/2 -translate-x-1/2 z-[100] max-w-[92vw] text-center rounded-full bg-violet-950 px-5 py-2 text-xs md:text-sm font-semibold text-white shadow-xl transition-all duration-200 ${
            toast ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-3'
          }`}
        >
          {toast}
        </div>

        <TopBar
          state={state}
          activeScreen={screen}
          isMuted={isMuted}
          userDisplayName={displayNameForUI}
          userPhotoUrl={null}
          isAnonymous={isGuestSession}
          isCloudBusy={isCloudBusy}
          onNavigate={handleNavigate}
          onToggleMute={handleToggleMute}
          onOpenAccount={() => {
            setAuthError(null);
            setAuthNotice(null);
            void refreshTransactions();
            setAccountOpen(true);
          }}
        />

        <ErrorBoundary
          key={screen}
          scopeName="màn hình"
          variant="panel"
          onClose={screen !== 'home' ? () => setScreen('home') : undefined}
        >
        <Suspense fallback={<ScreenLoadingFallback />}>
        {screen === 'home' && (
          <HomeScreen
            state={state}
            selectedChar={selectedChar}
            quests={quests}
            isPermanentAccount={isPermanentAccount}
            showSignInInvite={canShowSignInInvite}
            isCloudBusy={isCloudBusy}
            onGoogleSignIn={() => void handleGoogleSignIn()}
            onOpenEmailAuth={() => handleOpenEmailAuth('login')}
            onDismissSignInInvite={handleDismissSignInInvite}
            onNavigate={handleNavigate}
            onStartQuick={handleStartGame}
            onClaimDaily={handleClaimDaily}
            onClaimQuest={handleClaimQuest}
            claimingQuestKey={claimingQuestKey}
            onCompleteLearnMission={() => void handleCompleteLearnMission()}
            onClaimDailyMission={(id) => void handleClaimDailyMission(id)}
            onPiggyDeposit={(amount) => void handlePiggyDeposit(amount)}
            onPiggyWithdraw={(amount) => void handlePiggyWithdraw(amount)}
            onPiggySetGoal={(goalCoins, goalLabel, planNote) =>
              void handlePiggySetGoal(goalCoins, goalLabel, planNote)
            }
          />
        )}

        {screen === 'rules' && <RulesScreen onNavigate={handleNavigate} />}

        {screen === 'chars' && (
          <CharsScreen
            state={state}
            onSelectChar={handleSelectChar}
            onUnlockChar={handleUnlockChar}
            onChangeStyle={handleChangeCharacterStyle}
            onChangeViewAngle={handleChangeViewAngle}
            onApplyLook={handleApplyLook}
            onStartGame={handleStartGame}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'shop' && (
          <ShopScreen
            state={state}
            onBuyItem={handleBuyItem}
            onToggleEquip={handleToggleEquip}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'market' && (
          <MarketScreen
            state={state}
            userUid={user?.uid || null}
            userDisplayName={displayNameForUI || state.displayName || 'Bạn Nhỏ Spa'}
            onSyncFromMarket={handleSyncFromMarket}
            onToggleEquip={handleToggleEquip}
            onRequestAuth={() => handleOpenEmailAuth('login')}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'leaderboard' && (
          <LeaderboardScreen
            currentUserId={user?.uid || null}
            isPermanentAccount={isPermanentAccount}
            isAnonymous={isGuestSession}
            playerStatsKey={playerStatsKey}
            showSignInInvite={canShowSignInInvite}
            isCloudBusy={isCloudBusy}
            onGoogleSignIn={() => void handleGoogleSignIn()}
            onOpenEmailAuth={() => handleOpenEmailAuth('login')}
            onDismissSignInInvite={handleDismissSignInInvite}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'multiplayer' && (
          <MultiplayerScreen
            state={state}
            userUid={user?.uid || null}
            userDisplayName={displayNameForUI || state.displayName || 'Khách Spa'}
            userPhotoUrl={null}
            isPermanentAccount={isPermanentAccount}
            isAnonymous={isGuestSession}
            showSignInInvite={canShowSignInInvite}
            isCloudBusy={isCloudBusy}
            initialJoinCode={initialJoinCode}
            initialRoomCodeError={initialRoomCodeError}
            onConsumeInitialJoinCode={() => {
              setInitialJoinCode(null);
              setInitialRoomCodeError(null);
            }}
            onGoogleSignIn={() => void handleGoogleSignIn()}
            onDismissSignInInvite={handleDismissSignInInvite}
            onEnsureGuestSession={ensureGuestSession}
            onUpdateDisplayName={handleUpdateDisplayName}
            onSelectChar={handleSelectChar}
            onChangeStyle={handleChangeCharacterStyle}
            onChangeViewAngle={handleChangeViewAngle}
            onApplyLook={handleApplyLook}
            onRequestAuth={() => handleOpenEmailAuth('login')}
            onFinishMultiplayer={handleFinishMultiplayer}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'game' && (
          <GameStage
            state={state}
            character={selectedChar}
            isRainOn={isRainOn}
            isPadOn={isPadOn}
            onToggleRain={handleToggleRain}
            onTogglePad={handleTogglePad}
            onChangeLighting={handleChangeLighting}
            onChangeCharacterStyle={handleChangeCharacterStyle}
            onChangeCharacter={(id) => handleApplyLook(id, stateRef.current.characterStyle, 'front')}
            onChangeViewAngle={handleChangeViewAngle}
            onTouchIncrement={handleTouchIncrement}
            onCompleteSession={handleCompleteSession}
            onNavigate={handleNavigate}
          />
        )}
        </Suspense>
        </ErrorBoundary>

        {accountOpen && (
          <ErrorBoundary
            scopeName="Hồ sơ & Đăng nhập"
            variant="modal"
            onClose={() => setAccountOpen(false)}
          >
          <Suspense fallback={null}>
          <AccountModal
            open={accountOpen}
            initialAuthMode={initialAuthMode}
            onClose={() => setAccountOpen(false)}
            state={state}
            userUid={user?.uid || null}
            userEmail={user?.email || null}
            userDisplayName={displayNameForUI}
            userPhotoUrl={user?.photoURL || null}
            isAnonymous={isGuestSession}
            emailVerified={emailVerifiedFlag}
            hasPasswordProvider={hasPasswordProvider}
            isCloudBusy={isCloudBusy}
            transactions={transactions}
            authError={authError}
            authNotice={authNotice}
            conflictNotice={conflictNotice}
            onDismissConflict={() => setConflictNotice(null)}
            onGoogleSignIn={() => void handleGoogleSignIn()}
            onEmailSignIn={handleEmailSignIn}
            onEmailRegister={handleEmailRegister}
            onSendPasswordReset={handleSendPasswordReset}
            onResendVerification={handleResendVerification}
            onRefreshVerification={handleRefreshVerification}
            onChangePassword={handleChangePassword}
            onSignOut={() => void handleSignOut()}
            onSaveNow={() => void handleSaveNow()}
            onUpdateDisplayName={handleUpdateDisplayName}
            onRefreshTransactions={() => void refreshTransactions()}
          />
          </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </div>
  );
}
