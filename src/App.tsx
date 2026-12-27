import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { CHARACTERS, DAILY_REWARDS, SHOP_ITEMS } from './data/gameData';
import { audioEngine } from './lib/audioEngine';
import { loadCloudSave, saveCloudProgress } from './lib/cloudSync';
import { auth, googleProvider } from './lib/firebase';
import {
  fetchCloudTransactions,
  recordCloudTransaction,
  syncLeaderboardEntry,
} from './lib/socialService';
import {
  appendLocalTransaction,
  expNeededFor,
  getCurrentWeekKey,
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
import { MarketScreen } from './components/MarketScreen';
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

function evaluateAchievements(next: GameState): string[] {
  const set = new Set(next.achievements || []);
  if (next.sessionsCompleted >= 1) set.add('first_spa');
  if (next.sessionsCompleted >= 5) set.add('spa_5');
  if (next.coins >= 500) set.add('rich_500');
  if (next.ownedItems.length >= 3) set.add('collector_3');
  if (next.wins >= 1) set.add('first_win');
  if (next.characterStyle === 'anime2d') set.add('anime_fan');
  return Array.from(set);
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
  const [authReady, setAuthReady] = useState(false);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const cloudDocExistsRef = useRef(false);
  const skipNextCloudSaveRef = useRef(false);
  const cloudSaveTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    stateRef.current = state;
    saveState(state);
  }, [state]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const refreshTransactions = useCallback(async (uid?: string | null) => {
    const targetUid = uid === undefined ? userRef.current?.uid : uid;
    if (targetUid) {
      const list = await fetchCloudTransactions(targetUid);
      setTransactions(list);
    } else {
      setTransactions(loadLocalTransactions());
    }
  }, []);

  const logCoinTx = useCallback(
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
      setTransactions((prev) => [tx, ...prev].slice(0, 35));
      const activeUser = userRef.current;
      if (activeUser) {
        void recordCloudTransaction(activeUser.uid, {
          type: tx.type,
          amount: tx.amount,
          balanceAfter: tx.balanceAfter,
          reason: tx.reason,
        });
      } else {
        setTransactions(localNext);
      }
    },
    []
  );

  // Subscribe to Firebase Auth readiness & initial cloud save load
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      userRef.current = nextUser;
      setAuthReady(true);
      if (!nextUser) {
        cloudDocExistsRef.current = false;
        setTransactions(loadLocalTransactions());
        return;
      }

      setIsCloudBusy(true);
      try {
        const remote = await loadCloudSave(nextUser.uid);
        if (remote) {
          cloudDocExistsRef.current = true;
          skipNextCloudSaveRef.current = true;
          const mergedDisplayName =
            remote.displayName && remote.displayName !== 'Khách Spa'
              ? remote.displayName
              : nextUser.displayName || 'Người chơi Spa';
          const normalized = { ...remote, displayName: mergedDisplayName };
          setState(normalized);
          void syncLeaderboardEntry(
            nextUser.uid,
            normalized,
            mergedDisplayName,
            nextUser.photoURL || ''
          );
        } else {
          cloudDocExistsRef.current = false;
          const seedName = nextUser.displayName || stateRef.current.displayName || 'Người chơi Spa';
          const seedState = { ...stateRef.current, displayName: seedName };
          setState(seedState);
          await saveCloudProgress(nextUser.uid, seedState, false);
          cloudDocExistsRef.current = true;
          void syncLeaderboardEntry(
            nextUser.uid,
            seedState,
            seedName,
            nextUser.photoURL || ''
          );
        }
        const txList = await fetchCloudTransactions(nextUser.uid);
        setTransactions(txList);
      } catch {
        // Error logged by handleFirestoreError; local progress remains safe
      } finally {
        setIsCloudBusy(false);
      }
    });
    return () => {
      unsubscribe();
      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
      }
    };
  }, []);

  // Debounced cloud sync (>= 1.5s) while authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }
    if (cloudSaveTimerRef.current !== null) {
      window.clearTimeout(cloudSaveTimerRef.current);
    }
    cloudSaveTimerRef.current = window.setTimeout(async () => {
      try {
        await saveCloudProgress(user.uid, stateRef.current, cloudDocExistsRef.current);
        cloudDocExistsRef.current = true;
      } catch {
        // Error logged by handleFirestoreError
      }
    }, 1500);
    return () => {
      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
      }
    };
  }, [authReady, user, state]);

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
    }, 2600);
  }, []);

  const selectedChar = useMemo(() => {
    return CHARACTERS.find((c) => c.id === state.selectedChar) || CHARACTERS[0];
  }, [state.selectedChar]);

  const quests: QuestDef[] = useMemo(
    () => [
      {
        idx: 0,
        title: 'Hoàn thành 1 màn Spa 3D',
        prog: state.quests.sessions,
        target: 1,
        reward: 80,
      },
      {
        idx: 1,
        title: 'Chạm vuốt 20 lần',
        prog: state.quests.touches,
        target: 20,
        reward: 60,
      },
      {
        idx: 2,
        title: 'Sở hữu 1 phụ kiện 3D',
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
  }, []);

  const handleChangeCharacterStyle = useCallback(
    (style: CharacterStyle) => {
      audioEngine.playChime('click');
      setState((prev) => {
        const next: GameState = { ...prev, characterStyle: style };
        return { ...next, achievements: evaluateAchievements(next) };
      });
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
      showToast('Đã đăng nhập Google và đồng bộ dữ liệu!');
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
        showToast('Đăng nhập thành công! Đã tải tiến trình đám mây.');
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
        const cleanName = displayName.trim().slice(0, 32) || 'Người chơi Spa';
        await updateProfile(cred.user, { displayName: cleanName });
        const nextState = { ...stateRef.current, displayName: cleanName };
        setState(nextState);
        await saveCloudProgress(cred.user.uid, nextState, false);
        cloudDocExistsRef.current = true;
        void syncLeaderboardEntry(cred.user.uid, nextState, cleanName, '');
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

  const handleSignOut = useCallback(async () => {
    setIsCloudBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      showToast('Đã đăng xuất. Tiến trình vẫn lưu trên thiết bị.');
    } catch {
      showToast('Chưa thể đăng xuất. Vui lòng thử lại.');
    } finally {
      setIsCloudBusy(false);
    }
  }, [showToast]);

  const handleSaveNow = useCallback(async () => {
    saveState(stateRef.current);
    if (!user) {
      showToast('Đã lưu trên thiết bị (chế độ khách). Đăng nhập để lưu đám mây!');
      return;
    }
    setIsCloudBusy(true);
    try {
      await saveCloudProgress(user.uid, stateRef.current, cloudDocExistsRef.current);
      cloudDocExistsRef.current = true;
      await syncLeaderboardEntry(
        user.uid,
        stateRef.current,
        stateRef.current.displayName || user.displayName || 'Người chơi Spa',
        user.photoURL || ''
      );
      showToast('Đã lưu đám mây & cập nhật bảng đua top!');
    } catch {
      showToast('Chưa thể lưu đám mây lúc này. Dữ liệu vẫn an toàn trên máy.');
    } finally {
      setIsCloudBusy(false);
    }
  }, [user, showToast]);

  const handleUpdateDisplayName = useCallback(
    (name: string) => {
      const clean = name.trim().slice(0, 32);
      if (!clean) return;
      setState((prev) => ({ ...prev, displayName: clean }));
      if (user) {
        void updateProfile(user, { displayName: clean }).catch(() => {});
        void syncLeaderboardEntry(
          user.uid,
          { ...stateRef.current, displayName: clean },
          clean,
          user.photoURL || ''
        );
      }
      showToast(`Đã đổi tên hiển thị thành "${clean}"`);
    },
    [user, showToast]
  );

  const handleClaimDaily = useCallback(() => {
    if (state.dailyClaimed) return;
    const reward = DAILY_REWARDS[(state.dailyDay - 1) % DAILY_REWARDS.length];
    const nextCoins = state.coins + reward;
    setState((prev) => {
      const next: GameState = {
        ...prev,
        coins: prev.coins + reward,
        dailyClaimed: true,
        lastDailyDate: getTodayKey(),
      };
      return { ...next, achievements: evaluateAchievements(next) };
    });
    logCoinTx('earn', reward, nextCoins, `Điểm danh ngày ${state.dailyDay}`);
    audioEngine.playChime('reward');
    showToast(`Nhận thưởng điểm danh +${reward} Coin!`);
  }, [state.dailyClaimed, state.dailyDay, state.coins, logCoinTx, showToast]);

  const handleClaimQuest = useCallback(
    (idx: number, reward: number) => {
      if (state.quests.claimed[idx]) return;
      const nextCoins = state.coins + reward;
      setState((prev) => {
        const nextClaimed = [...prev.quests.claimed];
        nextClaimed[idx] = true;
        const next: GameState = {
          ...prev,
          coins: prev.coins + reward,
          quests: {
            ...prev.quests,
            claimed: nextClaimed,
          },
        };
        return { ...next, achievements: evaluateAchievements(next) };
      });
      logCoinTx('earn', reward, nextCoins, `Hoàn thành nhiệm vụ #${idx + 1}`);
      audioEngine.playChime('reward');
      showToast(`Hoàn thành nhiệm vụ! +${reward} Coin`);
    },
    [state.quests.claimed, state.coins, logCoinTx, showToast]
  );

  const handleSelectChar = useCallback(
    (id: string) => {
      const char = CHARACTERS.find((c) => c.id === id);
      if (!char) return;
      if (!state.unlockedChars.includes(id)) {
        showToast(`Cần mở khóa ${char.name} (${char.price} Coin)`);
        return;
      }
      audioEngine.playChime('click');
      setState((prev) => ({ ...prev, selectedChar: id }));
    },
    [state.unlockedChars, showToast]
  );

  const handleUnlockChar = useCallback(
    (id: string) => {
      const char = CHARACTERS.find((c) => c.id === id);
      if (!char) return;
      if (state.coins < char.price) {
        showToast(`Chưa đủ Coin! Cần ${char.price} Coin.`);
        return;
      }
      const nextCoins = Math.max(0, state.coins - char.price);
      setState((prev) => ({
        ...prev,
        coins: Math.max(0, prev.coins - char.price),
        unlockedChars: prev.unlockedChars.includes(id)
          ? prev.unlockedChars
          : [...prev.unlockedChars, id],
        selectedChar: id,
      }));
      logCoinTx('spend', -char.price, nextCoins, `Mở khóa nhân vật ${char.name}`);
      audioEngine.playChime('reward');
      showToast(`Đã mở khóa ${char.name}!`);
    },
    [state.coins, logCoinTx, showToast]
  );

  const handleBuyItem = useCallback(
    (id: string) => {
      const item = SHOP_ITEMS.find((i) => i.id === id);
      if (!item || state.ownedItems.includes(id)) return;
      if (state.coins < item.price) {
        showToast(`Chưa đủ Coin! Cần ${item.price} Coin.`);
        return;
      }
      const nextCoins = Math.max(0, state.coins - item.price);
      setState((prev) => {
        const nextEquipped = {
          head: item.cat === 'head' ? id : prev.equipped.head,
          skin: item.cat === 'skin' ? id : prev.equipped.skin,
          costume: item.cat === 'costume' ? id : prev.equipped.costume,
          skill: item.cat === 'skill' ? (item.skillId ?? null) : prev.equipped.skill,
          decor:
            item.cat === 'decor' && !prev.equipped.decor.includes(id)
              ? [...prev.equipped.decor, id]
              : prev.equipped.decor,
        };
        const next: GameState = {
          ...prev,
          coins: Math.max(0, prev.coins - item.price),
          ownedItems: [...prev.ownedItems, id],
          equipped: nextEquipped,
        };
        return { ...next, achievements: evaluateAchievements(next) };
      });
      logCoinTx('spend', -item.price, nextCoins, `Mua ${item.name}`);
      audioEngine.playChime('reward');
      showToast(`Đã mua & trang bị ${item.name}!`);
    },
    [state.coins, state.ownedItems, logCoinTx, showToast]
  );

  const handleToggleEquip = useCallback((id: string) => {
    const item = SHOP_ITEMS.find((i) => i.id === id);
    if (!item) return;
    audioEngine.playChime('click');
    setState((prev) => {
      if (item.cat === 'head') {
        return {
          ...prev,
          equipped: {
            ...prev.equipped,
            head: prev.equipped.head === id ? null : id,
          },
        };
      }
      if (item.cat === 'skin') {
        return {
          ...prev,
          equipped: {
            ...prev.equipped,
            skin: prev.equipped.skin === id ? null : id,
          },
        };
      }
      if (item.cat === 'costume') {
        return {
          ...prev,
          equipped: {
            ...prev.equipped,
            costume: prev.equipped.costume === id ? null : id,
          },
        };
      }
      if (item.cat === 'skill') {
        const sid = item.skillId ?? null;
        return {
          ...prev,
          equipped: {
            ...prev.equipped,
            skill: prev.equipped.skill === sid ? null : sid,
          },
        };
      }
      const exists = prev.equipped.decor.includes(id);
      return {
        ...prev,
        equipped: {
          ...prev.equipped,
          decor: exists
            ? prev.equipped.decor.filter((x) => x !== id)
            : [...prev.equipped.decor, id],
        },
      };
    });
  }, []);

  const handleSyncFromMarket = useCallback(
    (patch: Partial<GameState>, toastMsg: string) => {
      skipNextCloudSaveRef.current = true;
      setState((prev) => {
        const next: GameState = { ...prev, ...patch };
        return { ...next, achievements: evaluateAchievements(next) };
      });
      if (userRef.current) {
        void refreshTransactions(userRef.current.uid);
      }
      audioEngine.playChime('reward');
      showToast(toastMsg);
    },
    [refreshTransactions, showToast]
  );

  const handleTouchIncrement = useCallback(() => {
    setState((prev) => ({
      ...prev,
      quests: {
        ...prev.quests,
        touches: prev.quests.touches + 1,
      },
    }));
  }, []);

  const handleCompleteSession = useCallback(
    (
      score: number,
      finalCombo: number,
      spotsCleared: number,
      usedFavTool: boolean
    ): SessionReward => {
      const char = CHARACTERS.find((c) => c.id === state.selectedChar) || CHARACTERS[0];
      const costumeScoreMul = state.equipped.costume === 'cos_sakura' ? 1.1 : 1;
      const costumeCoinMul = state.equipped.costume === 'cos_star' ? 1.15 : 1;
      const boostedScore = Math.round(score * costumeScoreMul);

      const starBonus = (spotsCleared >= 4 ? 1 : 0) + (usedFavTool ? 1 : 0);
      const stars = Math.min(3, 1 + starBonus);
      const rwCoins = Math.round(
        (95 + state.level * 15 + spotsCleared * 12) * char.coinMul * costumeCoinMul
      );
      const rwExp = Math.round((65 + finalCombo * 5 + stars * 12) * char.expMul);

      let nextExp = state.exp + rwExp;
      let nextLevel = state.level;
      let leveledUp = false;
      while (nextExp >= expNeededFor(nextLevel)) {
        nextExp -= expNeededFor(nextLevel);
        nextLevel += 1;
        leveledUp = true;
      }

      const currentWeek = getCurrentWeekKey();
      const nextCoins = state.coins + rwCoins;
      const updatedState: GameState = {
        ...state,
        coins: nextCoins,
        exp: nextExp,
        level: nextLevel,
        totalTingles: state.totalTingles + boostedScore,
        weeklyScore: (state.weeklyKey === currentWeek ? state.weeklyScore : 0) + boostedScore,
        weeklyKey: currentWeek,
        sessionsCompleted: state.sessionsCompleted + 1,
        bestStars: Math.max(state.bestStars, stars),
        quests: {
          ...state.quests,
          sessions: state.quests.sessions + 1,
        },
      };
      updatedState.achievements = evaluateAchievements(updatedState);

      setState(updatedState);
      logCoinTx('earn', rwCoins, nextCoins, `Hoàn thành màn Spa (${char.name}, ${stars}★)`);
      if (userRef.current) {
        void syncLeaderboardEntry(
          userRef.current.uid,
          updatedState,
          updatedState.displayName || userRef.current.displayName || 'Người chơi Spa',
          userRef.current.photoURL || ''
        );
      }

      return { coins: rwCoins, exp: rwExp, tingles: boostedScore, stars, spotsCleared, leveledUp };
    },
    [state, logCoinTx]
  );

  const handleFinishMultiplayer = useCallback(
    (rank: number, score: number, challengeBonus: number) => {
      const rw = MULTI_RANK_REWARDS[rank] || MULTI_RANK_REWARDS[4];
      const totalCoins = rw.coins + challengeBonus;
      const totalExp = rw.exp;
      const cur = stateRef.current;

      let nextExp = cur.exp + totalExp;
      let nextLevel = cur.level;
      while (nextExp >= expNeededFor(nextLevel)) {
        nextExp -= expNeededFor(nextLevel);
        nextLevel += 1;
      }

      const currentWeek = getCurrentWeekKey();
      const nextCoins = cur.coins + totalCoins;
      const updated: GameState = {
        ...cur,
        coins: nextCoins,
        exp: nextExp,
        level: nextLevel,
        totalTingles: cur.totalTingles + score,
        weeklyScore: (cur.weeklyKey === currentWeek ? cur.weeklyScore : 0) + score,
        weeklyKey: currentWeek,
        matchesPlayed: cur.matchesPlayed + 1,
        wins: cur.wins + (rank === 1 ? 1 : 0),
      };
      updated.achievements = evaluateAchievements(updated);

      setState(updated);
      logCoinTx('multiplayer', totalCoins, nextCoins, `Đấu 4 người — Hạng #${rank}`);
      audioEngine.playChime('reward');
      showToast(`Hạng #${rank}! Nhận +${totalCoins} Coin & +${totalExp} XP`);
      if (userRef.current) {
        void syncLeaderboardEntry(
          userRef.current.uid,
          updated,
          updated.displayName || userRef.current.displayName || 'Người chơi Spa',
          userRef.current.photoURL || ''
        );
      }
    },
    [logCoinTx, showToast]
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

        {screen === 'shop' && (
          <ShopScreen
            state={state}
            onBuyItem={handleBuyItem}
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

        {screen === 'market' && (
          <MarketScreen
            state={state}
            userUid={user?.uid || null}
            userDisplayName={displayNameForUI || state.displayName || 'Người chơi Spa'}
            onSyncFromMarket={handleSyncFromMarket}
            onToggleEquip={handleToggleEquip}
            onRequestAuth={() => {
              setAuthError(null);
              setAccountOpen(true);
            }}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'multiplayer' && (
          <MultiplayerScreen
            state={state}
            userUid={user?.uid || null}
            userDisplayName={displayNameForUI || state.displayName || 'Người chơi Spa'}
            userPhotoUrl={user?.photoURL || null}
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
