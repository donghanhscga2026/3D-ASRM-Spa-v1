import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHARACTERS, DAILY_REWARDS, SHOP_ITEMS } from './data/gameData';
import { audioEngine } from './lib/audioEngine';
import { expNeededFor, getTodayKey, loadState, saveState } from './lib/storage';
import { GameState, LightingPresetId, QuestDef, ScreenId, SessionReward } from './types/game';
import { AmbientOrbs } from './components/AmbientOrbs';
import { TopBar } from './components/TopBar';
import { HomeScreen } from './components/HomeScreen';
import { RulesScreen } from './components/RulesScreen';
import { CharsScreen } from './components/CharsScreen';
import { ShopScreen } from './components/ShopScreen';
import { GameStage } from './components/GameStage';

export default function App() {
  const [state, setState] = useState<GameState>(() => loadState());
  const [screen, setScreen] = useState<ScreenId>('home');
  const [isMuted, setIsMuted] = useState(false);
  const [isRainOn, setIsRainOn] = useState(false);
  const [isPadOn, setIsPadOn] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveState(state);
  }, [state]);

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
    }, 2300);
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

  const handleClaimDaily = useCallback(() => {
    if (state.dailyClaimed) return;
    const reward = DAILY_REWARDS[(state.dailyDay - 1) % DAILY_REWARDS.length];
    setState((prev) => ({
      ...prev,
      coins: prev.coins + reward,
      dailyClaimed: true,
      lastDailyDate: getTodayKey(),
    }));
    audioEngine.playChime('reward');
    showToast(`Nhận thưởng điểm danh +${reward} Xu!`);
  }, [state.dailyClaimed, state.dailyDay, showToast]);

  const handleClaimQuest = useCallback(
    (idx: number, reward: number) => {
      if (state.quests.claimed[idx]) return;
      setState((prev) => {
        const nextClaimed = [...prev.quests.claimed];
        nextClaimed[idx] = true;
        return {
          ...prev,
          coins: prev.coins + reward,
          quests: {
            ...prev.quests,
            claimed: nextClaimed,
          },
        };
      });
      audioEngine.playChime('reward');
      showToast(`Hoàn thành nhiệm vụ! +${reward} Xu`);
    },
    [state.quests.claimed, showToast]
  );

  const handleSelectChar = useCallback(
    (id: string) => {
      const char = CHARACTERS.find((c) => c.id === id);
      if (!char) return;
      if (!state.unlockedChars.includes(id)) {
        showToast(`Cần mở khóa ${char.name} (${char.price} Xu)`);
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
        showToast(`Chưa đủ Xu! Cần ${char.price} Xu.`);
        return;
      }
      setState((prev) => ({
        ...prev,
        coins: prev.coins - char.price,
        unlockedChars: prev.unlockedChars.includes(id)
          ? prev.unlockedChars
          : [...prev.unlockedChars, id],
        selectedChar: id,
      }));
      audioEngine.playChime('reward');
      showToast(`Đã mở khóa ${char.name}!`);
    },
    [state.coins, showToast]
  );

  const handleBuyItem = useCallback(
    (id: string) => {
      const item = SHOP_ITEMS.find((i) => i.id === id);
      if (!item || state.ownedItems.includes(id)) return;
      if (state.coins < item.price) {
        showToast(`Chưa đủ Xu! Cần ${item.price} Xu.`);
        return;
      }
      setState((prev) => {
        const nextEquipped = {
          head: item.cat === 'head' ? id : prev.equipped.head,
          skin: item.cat === 'skin' ? id : prev.equipped.skin,
          decor:
            item.cat === 'decor' && !prev.equipped.decor.includes(id)
              ? [...prev.equipped.decor, id]
              : prev.equipped.decor,
        };
        return {
          ...prev,
          coins: prev.coins - item.price,
          ownedItems: [...prev.ownedItems, id],
          equipped: nextEquipped,
        };
      });
      audioEngine.playChime('reward');
      showToast(`Đã mua & trang bị ${item.name}!`);
    },
    [state.coins, state.ownedItems, showToast]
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
      const starBonus = (spotsCleared >= 4 ? 1 : 0) + (usedFavTool ? 1 : 0);
      const stars = Math.min(3, 1 + starBonus);
      const rwCoins = Math.round(
        (95 + state.level * 15 + spotsCleared * 12) * char.coinMul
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

      setState((prev) => ({
        ...prev,
        coins: prev.coins + rwCoins,
        exp: nextExp,
        level: nextLevel,
        totalTingles: prev.totalTingles + score,
        sessionsCompleted: prev.sessionsCompleted + 1,
        bestStars: Math.max(prev.bestStars, stars),
        quests: {
          ...prev.quests,
          sessions: prev.quests.sessions + 1,
        },
      }));

      return { coins: rwCoins, exp: rwExp, tingles: score, stars, spotsCleared, leveledUp };
    },
    [state.exp, state.level, state.selectedChar]
  );

  const handleStartGame = useCallback(() => {
    audioEngine.init();
    setScreen('game');
  }, []);

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-0 sm:p-3 md:p-4">
      <div className="relative flex w-full max-w-[1260px] h-[100dvh] sm:h-[min(760px,calc(100dvh-24px))] flex-col overflow-hidden sm:rounded-[28px] bg-gradient-to-br from-[#fdf2f8] via-[#f5f3ff] to-[#e0f2fe] sm:border-2 border-white/85 sm:shadow-[0_28px_80px_rgba(0,0,0,0.55)]">
        {screen !== 'game' && <AmbientOrbs />}

        {/* Toast Notification */}
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed sm:absolute top-16 left-1/2 -translate-x-1/2 z-[100] rounded-full bg-violet-950 px-5 py-2 text-xs md:text-sm font-semibold text-white shadow-xl transition-all duration-200 whitespace-nowrap ${
            toast ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-3'
          }`}
        >
          {toast}
        </div>

        <TopBar
          state={state}
          activeScreen={screen}
          isMuted={isMuted}
          onNavigate={handleNavigate}
          onToggleMute={handleToggleMute}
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

        {screen === 'game' && (
          <GameStage
            state={state}
            character={selectedChar}
            isRainOn={isRainOn}
            isPadOn={isPadOn}
            onToggleRain={handleToggleRain}
            onTogglePad={handleTogglePad}
            onChangeLighting={handleChangeLighting}
            onTouchIncrement={handleTouchIncrement}
            onCompleteSession={handleCompleteSession}
            onNavigate={handleNavigate}
          />
        )}
      </div>
    </div>
  );
}
