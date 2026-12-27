import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { CHARACTERS, DAILY_REWARDS, SHOP_ITEMS } from './data/gameData';
import { canUnlockByPlaying, filterSafeDisplayName, getItemUnlockRequirement } from './data/education';
import { audioEngine } from './lib/audioEngine';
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
  computeDailyRewardMutation,
  computeMultiplayerRewardMutation,
  computeQuestClaimMutation,
  computeSoloCompleteMutation,
  computeToggleEquipMutation,
  computeUnlockCharMutation,
  computeUnlockCollectionItemMutation,
  evaluateAchievements,
} from './lib/saveMutations';
import { fetchCloudTransactions, syncLeaderboardEntry } from './lib/socialService';
import {
  appendLocalTransaction,
  getTodayKey,
  loadLocalTransactions,
  loadState,
  saveState,
} from './lib/storage';
import {
  CharacterStyle,
  CoinTransaction,
  GameState,
  LightingPresetId,
  MultiplayerRewardSummary,
  QuestDef,
  ScreenId,
  SessionReward,
} from './types/game';
import { AmbientOrbs } from './components/AmbientOrbs';
import { TopBar } from './components/TopBar';
import { HomeScreen } from './components/HomeScreen';
import { RulesScreen } from './components/RulesScreen';
import { CharsScreen } from './components/CharsScreen';
import { ShopScreen } from './components/ShopScreen';
import { GameStage } from './components/GameStage';
import { AccountModal } from './components/AccountModal';
import { LeaderboardScreen } from './components/LeaderboardScreen';
import { MultiplayerScreen } from './components/MultiplayerScreen';

function mapAuthErrorVi(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Đăng nhập Email/Mật khẩu chưa được bật trong Firebase Console (Authentication → Sign-in method → Email/Password). Bạn vẫn có thể đăng nhập bằng Google hoặc chơi Khách ngay lúc này.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Email hoặc mật khẩu chưa chính xác.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.';
  }
  if (code === 'auth/weak-password') {
    return 'Mật khẩu quá yếu (cần ít nhất 6 ký tự).';
  }
  if (code === 'auth/invalid-email') {
    return 'Định dạng email chưa hợp lệ.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Bạn đã đóng cửa sổ đăng nhập Google.';
  }
  return 'Chưa thể hoàn tất đăng nhập. Vui lòng thử lại.';
}

const MULTI_RANK_REWARDS: Record<number, { coins: number; exp: number }> = {
  1: { coins: 180, exp: 110 },
  2: { coins: 120, exp: 80 },
  3: { coins: 80, exp: 55 },
  4: { coins: 50, exp: 40 },
};

export default function App() {
  const [state, setState] = useState<GameState>(() => loadState());
  const [screen, setScreen] = useState<ScreenId>('home');
  const [isMuted, setIsMuted] = useState(false);
  const [isRainOn, setIsRainOn] = useState(false);
  const [isPadOn, setIsPadOn] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [accountOpen, setAccountOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<CoinTransaction[]>(() =>
    loadLocalTransactions()
  );

  const [user, setUser] = useState<User | null>(null);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const stateRef = useRef(state);
  const userRef = useRef<User | null>(null);
  const anonSignInPromiseRef = useRef<Promise<User> | null>(null);
  const pendingTouchesRef = useRef(0);
  const touchesFlushTimerRef = useRef<number | null>(null);
  const saveUnsubRef = useRef<(() => void) | null>(null);
  const txUnsubRef = useRef<(() => void) | null>(null);
  const seenRemoteSaveRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
    // Local cache only — NEVER blindly pushed back over the cloud save!
    saveState(state);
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
    const targetUid = uid === undefined ? userRef.current?.uid : uid;
    if (targetUid) {
      const list = await fetchCloudTransactions(targetUid);
      setTransactions(list);
    } else {
      setTransactions(loadLocalTransactions());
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
      const localNext = appendLocalTransaction(tx);
      setTransactions(localNext);
    },
    []
  );

  // Subscribe to Firebase Auth readiness & REAL-TIME cloud save + ledger listeners
  useEffect(() => {
    const detachListeners = () => {
      saveUnsubRef.current?.();
      saveUnsubRef.current = null;
      txUnsubRef.current?.();
      txUnsubRef.current = null;
      seenRemoteSaveRef.current = false;
    };

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      detachListeners();
      setUser(nextUser);
      userRef.current = nextUser;
      pendingTouchesRef.current = 0;

      if (!nextUser) {
        setTransactions(loadLocalTransactions());
        return;
      }

      setIsCloudBusy(true);
      try {
        // Preserve chosen guest name or existing server name cleanly
        const localPreferredName =
          stateRef.current.displayName && stateRef.current.displayName !== 'Khách Spa'
            ? stateRef.current.displayName.trim().slice(0, 32)
            : '';
        const seedName =
          localPreferredName || nextUser.displayName || 'Khách Spa';
        const seedState: GameState = { ...stateRef.current, displayName: seedName };
        const authoritative = await ensureCloudSaveExists(nextUser.uid, seedState);
        setState(authoritative);
        seenRemoteSaveRef.current = true;

        // Attach real-time listeners so multiple tabs/devices stay immediately synchronized
        saveUnsubRef.current = subscribeCloudSave(nextUser.uid, (remote) => {
          if (!remote) return;
          setState(remote);
          seenRemoteSaveRef.current = true;
        });

        txUnsubRef.current = subscribeCloudTransactions(nextUser.uid, (list) => {
          setTransactions(list);
        });

        // Update displayName only if missing/default on server and we have a better name
        const authName = authoritative.displayName?.trim() || '';
        const isDefaultAuthName =
          !authName || authName === 'Khách Spa' || authName === 'Người chơi Spa';
        const betterName =
          (nextUser.isAnonymous ? localPreferredName : '') ||
          nextUser.displayName ||
          localPreferredName;
        if (isDefaultAuthName && betterName) {
          void updateCloudPreferences(nextUser.uid, { displayName: betterName });
        }

        void syncLeaderboardEntry(
          nextUser.uid,
          authoritative,
          (!isDefaultAuthName ? authName : betterName) || 'Khách Spa',
          nextUser.photoURL || ''
        );
      } catch {
        // Error logged by handleFirestoreError; local cache remains readable
      } finally {
        setIsCloudBusy(false);
      }
    });

    return () => {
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
        title: 'Mở 1 món trong Tủ đồ sưu tập',
        prog: state.ownedItems.length,
        target: 1,
        reward: 100,
      },
    ],
    [state.quests.sessions, state.quests.touches, state.ownedItems.length]
  );

  const handleNavigate = useCallback((next: ScreenId) => {
    audioEngine.playChime('click');
    setScreen(next === 'market' ? 'shop' : next);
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
      const nextAchievements = evaluateAchievements({
        ...stateRef.current,
        characterStyle: style,
      });
      setState((prev) => ({
        ...prev,
        characterStyle: style,
        achievements: nextAchievements,
      }));
      const activeUser = userRef.current;
      if (activeUser) {
        void updateCloudPreferences(activeUser.uid, {
          characterStyle: style,
          achievements: nextAchievements,
        });
      }
      const labels: Record<CharacterStyle, string> = {
        realistic: 'Đã chuyển sang Chân dung người thật!',
        anime2d: 'Đã chuyển sang Công chúa Anime 2D Nhật Bản!',
        pixar3d: 'Đã chuyển sang Hoạt hình 3D Pixar!',
      };
      showToast(labels[style]);
    },
    [showToast]
  );

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setIsCloudBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Đã đăng nhập Google và bật đồng bộ thời gian thực!');
      setAccountOpen(false);
    } catch (err) {
      const msg = mapAuthErrorVi(err);
      setAuthError(msg);
      showToast('Chưa thể đăng nhập Google.');
    } finally {
      setIsCloudBusy(false);
    }
  }, [showToast]);

  const handleEmailSignIn = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      setIsCloudBusy(true);
      try {
        await signInWithEmailAndPassword(auth, email, password);
        showToast('Đăng nhập thành công! Đã đồng bộ hồ sơ đám mây.');
        setAccountOpen(false);
      } catch (err) {
        setAuthError(mapAuthErrorVi(err));
      } finally {
        setIsCloudBusy(false);
      }
    },
    [showToast]
  );

  const handleEmailRegister = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthError(null);
      setIsCloudBusy(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        const filtered = filterSafeDisplayName(displayName, 'Bạn Nhỏ Spa');
        const cleanName = filtered.name;
        await updateProfile(cred.user, { displayName: cleanName });
        const seedState = { ...stateRef.current, displayName: cleanName };
        const authoritative = await ensureCloudSaveExists(cred.user.uid, seedState);
        setState(authoritative);
        void syncLeaderboardEntry(cred.user.uid, authoritative, cleanName, '');
        showToast('Tạo tài khoản thành công và đã đồng bộ đám mây!');
        setAccountOpen(false);
      } catch (err) {
        setAuthError(mapAuthErrorVi(err));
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
      saveState(stateRef.current);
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
      photoUrl: activeUser.photoURL || '',
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    setIsCloudBusy(true);
    setAuthError(null);
    try {
      await flushTouchesDelta();
      await signOut(auth);
      showToast('Đã đăng xuất. Tiến trình vẫn lưu trên thiết bị.');
    } catch {
      showToast('Chưa thể đăng xuất. Vui lòng thử lại.');
    } finally {
      setIsCloudBusy(false);
    }
  }, [flushTouchesDelta, showToast]);

  const handleSaveNow = useCallback(async () => {
    saveState(stateRef.current);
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
        setState(latest);
        await syncLeaderboardEntry(
          user.uid,
          latest,
          latest.displayName || user.displayName || 'Người chơi Spa',
          user.photoURL || ''
        );
      }
      showToast('Đã đồng bộ bản mới nhất từ đám mây & cập nhật Bảng vinh danh!');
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
        void syncLeaderboardEntry(
          user.uid,
          { ...stateRef.current, displayName: clean },
          clean,
          user.photoURL || ''
        );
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
      showToast(`Quà chào mỗi ngày +${m.meta?.coinsDelta || 0} Sao thưởng!`);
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
      showToast(`Quà chào mỗi ngày +${result.meta?.coinsDelta || 0} Sao thưởng!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Chưa thể nhận quà hôm nay.');
    }
  }, [recordLocalOnlyTx, showToast]);

  const handleClaimQuest = useCallback(
    async (idx: number, reward: number) => {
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
          showToast(`Giỏi lắm! Hoàn thành nhiệm vụ +${reward} Sao thưởng`);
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
          showToast('Nhiệm vụ này bạn đã nhận Sao thưởng rồi!');
          return;
        }
        audioEngine.playChime('reward');
        showToast(`Giỏi lắm! Hoàn thành nhiệm vụ +${reward} Sao thưởng`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể nhận Sao thưởng.');
      }
    },
    [quests, flushTouchesDelta, recordLocalOnlyTx, showToast]
  );

  const handleSelectChar = useCallback(
    (id: string) => {
      const char = CHARACTERS.find((c) => c.id === id);
      if (!char) return;
      if (!stateRef.current.unlockedChars.includes(id)) {
        const req = getItemUnlockRequirement(char.reqLevel);
        showToast(`Chơi thêm để mở miễn phí ${char.name} (${req.label})`);
        return;
      }
      audioEngine.playChime('click');
      setState((prev) => ({ ...prev, selectedChar: id }));
      const activeUser = userRef.current;
      if (activeUser) {
        void updateCloudPreferences(activeUser.uid, { selectedChar: id });
      }
    },
    [showToast]
  );

  const handleUnlockChar = useCallback(
    async (id: string) => {
      const char = CHARACTERS.find((c) => c.id === id);
      if (!char) return;
      if (!canUnlockByPlaying(char.reqLevel, stateRef.current.level, stateRef.current.sessionsCompleted)) {
        const req = getItemUnlockRequirement(char.reqLevel);
        showToast(`Chơi thêm chút nữa để mở miễn phí ${char.name} (${req.label}) nhé!`);
        return;
      }
      const activeUser = userRef.current;

      if (!activeUser) {
        const m = computeUnlockCharMutation(stateRef.current, id, char.name, 0);
        setState(m.state);
        audioEngine.playChime('reward');
        showToast(`Tuyệt vời! Đã mở khóa miễn phí ${char.name}!`);
        return;
      }

      try {
        const { result, alreadyApplied } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => computeUnlockCharMutation(server, id, char.name, 0)
        );
        setState(result.state);
        audioEngine.playChime('reward');
        showToast(
          alreadyApplied
            ? `${char.name} đã có trong danh sách của bạn rồi!`
            : `Tuyệt vời! Đã mở khóa miễn phí ${char.name}!`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể mở khóa nhân vật.');
      }
    },
    [showToast]
  );

  const handleUnlockItem = useCallback(
    async (id: string) => {
      const item = SHOP_ITEMS.find((i) => i.id === id);
      if (!item) return;
      if (!canUnlockByPlaying(item.reqLevel, stateRef.current.level, stateRef.current.sessionsCompleted)) {
        const req = getItemUnlockRequirement(item.reqLevel);
        showToast(`Chơi thêm để mở miễn phí ${item.name} (${req.label}) nhé!`);
        return;
      }
      const activeUser = userRef.current;

      if (!activeUser) {
        const m = computeUnlockCollectionItemMutation(stateRef.current, item);
        if (m.meta?.alreadyApplied) return;
        setState(m.state);
        audioEngine.playChime('reward');
        showToast(`Đã thêm ${item.name} vào Tủ đồ sưu tập!`);
        return;
      }

      try {
        const { result, alreadyApplied } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) => computeUnlockCollectionItemMutation(server, item)
        );
        setState(result.state);
        if (alreadyApplied) {
          showToast(`Bạn đã có ${item.name} trong Tủ đồ sưu tập rồi!`);
          return;
        }
        audioEngine.playChime('reward');
        showToast(`Đã mở miễn phí & mặc thử ${item.name}!`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chưa thể mở món đồ này.');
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
        showToast(err instanceof Error ? err.message : 'Chưa thể cập nhật Tủ đồ.');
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
            setState(result.state);
            void syncLeaderboardEntry(
              activeUser.uid,
              result.state,
              result.state.displayName || activeUser.displayName || 'Người chơi Spa',
              activeUser.photoURL || ''
            );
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
    async (
      matchId: string,
      rank: number,
      score: number,
      challengeBonus: number
    ): Promise<MultiplayerRewardSummary> => {
      const rw = MULTI_RANK_REWARDS[rank] || MULTI_RANK_REWARDS[4];
      const activeUser = userRef.current;

      if (!activeUser) {
        const m = computeMultiplayerRewardMutation(stateRef.current, {
          rank,
          score,
          rankCoins: rw.coins,
          challengeBonus,
          expReward: rw.exp,
        });
        stateRef.current = m.state;
        setState(m.state);
        if (m.tx) recordLocalOnlyTx(m.tx.type, m.tx.amount, m.tx.balanceAfter, m.tx.reason);
        audioEngine.playChime('reward');
        const totalCoins = m.meta?.coinsDelta ?? rw.coins + challengeBonus;
        showToast(`Chơi thật vui! Nhận +${totalCoins} Sao thưởng & +${rw.exp} XP`);
        return {
          rank,
          rankCoins: rw.coins,
          challengeCoins: challengeBonus,
          totalCoins,
          expGained: rw.exp,
          newCoins: m.state.coins,
          newLevel: m.state.level,
          newExp: m.state.exp,
          alreadyApplied: false,
        };
      }

      // Server-side atomic transaction + deterministic txDocId for idempotency!
      const idempotentTxId = `mp_${matchId}`;
      try {
        const { result, alreadyApplied } = await runSaveMutation(
          activeUser.uid,
          stateRef.current,
          (server) =>
            computeMultiplayerRewardMutation(server, {
              rank,
              score,
              rankCoins: rw.coins,
              challengeBonus,
              expReward: rw.exp,
            }),
          idempotentTxId
        );
        // Update both ref and React state immediately so TopBar reflects the new Coin/XP right away
        stateRef.current = result.state;
        setState(result.state);

        if (alreadyApplied) {
          showToast('Thưởng trận này đã được cộng trước đó (chống nhân đôi).');
          return {
            rank,
            rankCoins: rw.coins,
            challengeCoins: challengeBonus,
            totalCoins: rw.coins + challengeBonus,
            expGained: rw.exp,
            newCoins: result.state.coins,
            newLevel: result.state.level,
            newExp: result.state.exp,
            alreadyApplied: true,
          };
        }
        const totalCoins = result.meta?.coinsDelta ?? rw.coins + challengeBonus;
        audioEngine.playChime('reward');
        showToast(
          `Chơi thật vui! Nhận +${totalCoins} Sao thưởng & +${rw.exp} XP (Tổng: ${result.state.coins.toLocaleString('vi-VN')})`
        );
        void syncLeaderboardEntry(
          activeUser.uid,
          result.state,
          result.state.displayName || activeUser.displayName || 'Người chơi Spa',
          activeUser.photoURL || ''
        );
        return {
          rank,
          rankCoins: rw.coins,
          challengeCoins: challengeBonus,
          totalCoins,
          expGained: rw.exp,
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
          rank,
          rankCoins: rw.coins,
          challengeCoins: challengeBonus,
          totalCoins: rw.coins + challengeBonus,
          expGained: rw.exp,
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

  const displayNameForUI = user
    ? state.displayName || user.displayName || user.email || 'Người chơi Spa'
    : null;

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-0 sm:p-3 md:p-4">
      <div className="relative flex w-full max-w-[1260px] h-[100dvh] sm:h-[min(760px,calc(100dvh-24px))] flex-col overflow-hidden sm:rounded-[28px] bg-gradient-to-br from-[#fdf2f8] via-[#f5f3ff] to-[#e0f2fe] sm:border-2 border-white/85 sm:shadow-[0_28px_80px_rgba(0,0,0,0.55)]">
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
          userPhotoUrl={user?.photoURL || null}
          isAnonymous={Boolean(user?.isAnonymous)}
          isCloudBusy={isCloudBusy}
          onNavigate={handleNavigate}
          onToggleMute={handleToggleMute}
          onOpenAccount={() => {
            setAuthError(null);
            void refreshTransactions();
            setAccountOpen(true);
          }}
        />

        {screen === 'home' && (
          <HomeScreen
            state={state}
            selectedChar={selectedChar}
            quests={quests}
            onNavigate={handleNavigate}
            onStartQuick={handleStartGame}
            onClaimDaily={handleClaimDaily}
            onClaimQuest={handleClaimQuest}
          />
        )}

        {screen === 'rules' && <RulesScreen onNavigate={handleNavigate} />}

        {screen === 'chars' && (
          <CharsScreen
            state={state}
            onSelectChar={handleSelectChar}
            onUnlockChar={handleUnlockChar}
            onChangeStyle={handleChangeCharacterStyle}
            onStartGame={handleStartGame}
            onNavigate={handleNavigate}
          />
        )}

        {(screen === 'shop' || screen === 'market') && (
          <ShopScreen
            state={state}
            onUnlockItem={handleUnlockItem}
            onToggleEquip={handleToggleEquip}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'leaderboard' && (
          <LeaderboardScreen
            currentUserId={user?.uid || null}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'multiplayer' && (
          <MultiplayerScreen
            state={state}
            userUid={user?.uid || null}
            userDisplayName={displayNameForUI || state.displayName || 'Khách Spa'}
            userPhotoUrl={user?.photoURL || null}
            isAnonymous={Boolean(user?.isAnonymous)}
            onEnsureGuestSession={ensureGuestSession}
            onUpdateDisplayName={handleUpdateDisplayName}
            onRequestAuth={() => {
              setAuthError(null);
              setAccountOpen(true);
            }}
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
            onTouchIncrement={handleTouchIncrement}
            onCompleteSession={handleCompleteSession}
            onNavigate={handleNavigate}
          />
        )}

        <AccountModal
          open={accountOpen}
          onClose={() => setAccountOpen(false)}
          state={state}
          userUid={user?.uid || null}
          userEmail={user?.email || null}
          userDisplayName={displayNameForUI}
          userPhotoUrl={user?.photoURL || null}
          isAnonymous={Boolean(user?.isAnonymous)}
          isCloudBusy={isCloudBusy}
          transactions={transactions}
          authError={authError}
          onGoogleSignIn={handleGoogleSignIn}
          onEmailSignIn={handleEmailSignIn}
          onEmailRegister={handleEmailRegister}
          onSignOut={handleSignOut}
          onSaveNow={handleSaveNow}
          onUpdateDisplayName={handleUpdateDisplayName}
          onRefreshTransactions={() => void refreshTransactions()}
        />
      </div>
    </div>
  );
}
