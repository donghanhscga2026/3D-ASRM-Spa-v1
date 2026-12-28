import React, { useState } from 'react';
import {
  ArrowLeft,
  Lock,
  Play,
  Check,
  Sparkles,
  Volume2,
  BookOpen,
  Gift,
  Star,
  Target,
  Shuffle,
  ShieldCheck,
} from 'lucide-react';
import { CHARACTERS, SHOP_ITEM_MAP } from '../data/gameData';
import { CHARACTER_SAFETY_CHECKLIST } from '../data/education';
import {
  getCharacterUnlockProgress,
  getNextLockedCharacter,
} from '../data/characterUnlock';
import {
  CHARACTER_STYLE_LIST,
  CHARACTER_STYLE_META,
  CHARACTER_VIEW_ANGLES,
  normalizeViewAngle,
  pickRandomCharacterLook,
} from '../lib/characterStyles';
import { audioEngine } from '../lib/audioEngine';
import {
  CharacterData,
  CharacterStyle,
  CharacterViewAngle,
  GameState,
  ScreenId,
} from '../types/game';
import { CharacterAvatar } from './CharacterAvatar';

interface CharsScreenProps {
  state: GameState;
  onSelectChar: (id: string) => void;
  onUnlockChar: (id: string) => void;
  onChangeStyle: (style: CharacterStyle) => void;
  onChangeViewAngle?: (angle: CharacterViewAngle) => void;
  onApplyLook?: (charId: string, style: CharacterStyle, angle: CharacterViewAngle) => void;
  onStartGame: () => void;
  onNavigate: (screen: ScreenId) => void;
}

const DIFFICULTY_BADGE: Record<CharacterData['challengeDifficulty'], { label: string; cls: string }> = {
  'Dễ': { label: 'Chơi đơn: Dễ (×1.0)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  'Vừa': { label: 'Chơi đơn: Vừa (×1.1)', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  'Nâng cao': { label: 'Chơi đơn: Nâng cao (×1.2)', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
};

export const CharsScreen: React.FC<CharsScreenProps> = ({
  state,
  onSelectChar,
  onUnlockChar,
  onChangeStyle,
  onChangeViewAngle,
  onApplyLook,
  onStartGame,
  onNavigate,
}) => {
  const [inspectId, setInspectId] = useState<string>(state.selectedChar);
  const currentAngle = normalizeViewAngle(state.viewAngle);
  const inspectedChar =
    CHARACTERS.find((c) => c.id === inspectId) ||
    CHARACTERS.find((c) => c.id === state.selectedChar) ||
    CHARACTERS[0];

  const inspectedUnlocked = state.unlockedChars.includes(inspectedChar.id);
  const inspectedProgress = getCharacterUnlockProgress(inspectedChar, state);
  const inspectedCollectible = SHOP_ITEM_MAP[inspectedChar.collectibleItemId];
  const nextLocked = getNextLockedCharacter(CHARACTERS, state);
  const diffMeta = DIFFICULTY_BADGE[inspectedChar.challengeDifficulty];

  const handleCardClick = (char: CharacterData) => {
    setInspectId(char.id);
    if (state.unlockedChars.includes(char.id)) {
      onSelectChar(char.id);
    }
  };

  const handlePreviewAsmr = (char: CharacterData) => {
    audioEngine.init();
    audioEngine.playCharacterAsmr(char.asmrProfile);
  };

  return (
    <section className="animate-screen-reveal relative z-10 flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-clip px-3.5 py-5 md:px-8 flex flex-col items-center">
      <div className="w-full max-w-[1060px]">
        <div className="text-center mb-4">
          <h2
            className="text-3xl font-bold text-violet-950 mb-1"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Bộ sưu tập bạn Spa
          </h2>
          <p className="text-sm text-slate-600 mb-3">
            10 nhân vật hư cấu khác biệt hoàn toàn · Mở khóa miễn phí bằng hành trình học hỏi &amp; hoàn thành nhiệm vụ
          </p>

          {/* Character Style Toggle (3 Wholesome Illustrated Styles) */}
          <div className="inline-flex flex-wrap items-center justify-center gap-1 rounded-full bg-white/90 border border-purple-200/80 p-1 shadow-sm">
            {CHARACTER_STYLE_LIST.map((stId) => {
              const meta = CHARACTER_STYLE_META[stId];
              const active = state.characterStyle === stId;
              const activeCls =
                stId === 'anime2d'
                  ? 'bg-gradient-to-r from-rose-400 to-fuchsia-500 text-white shadow-sm'
                  : stId === 'pixar3d'
                    ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-sm'
                    : 'bg-gradient-to-r from-pink-500 to-violet-500 text-white shadow-sm';
              return (
                <button
                  key={stId}
                  type="button"
                  onClick={() => onChangeStyle(stId)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    active ? activeCls : 'text-slate-600 hover:text-violet-900'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>

          <p className="mt-1.5 text-[11px] text-slate-500 max-w-2xl mx-auto">
            {CHARACTER_STYLE_META[state.characterStyle]?.desc} · Không xếp hạng hay thưởng theo ngoại hình hay độ tuổi.
          </p>

          <div className="mt-2.5 mx-auto max-w-2xl rounded-2xl border border-emerald-200/80 bg-emerald-50/75 px-3.5 py-2 text-left">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-900 mb-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              Cam kết an toàn chung cho cả 3 phong cách (nhân vật hư cấu 10–18 tuổi)
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-emerald-900/90 list-disc pl-4">
              {CHARACTER_SAFETY_CHECKLIST.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>

          {/* Viewing Angle Picker + Random Variety Button */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-[11px] font-bold text-violet-800 mr-0.5">Góc nhìn:</span>
            {CHARACTER_VIEW_ANGLES.map((ang) => (
              <button
                key={ang.id}
                type="button"
                onClick={() => onChangeViewAngle?.(ang.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                  currentAngle === ang.id
                    ? 'border-violet-500 bg-violet-600 text-white'
                    : 'border-purple-200 bg-white text-violet-900 hover:bg-purple-50'
                }`}
              >
                {ang.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                const pick = pickRandomCharacterLook(state.unlockedChars, {
                  currentCharId: state.selectedChar,
                  currentStyle: state.characterStyle,
                  currentAngle,
                });
                if (onApplyLook) {
                  onApplyLook(pick.charId, pick.charStyle, pick.viewAngle);
                } else {
                  onChangeStyle(pick.charStyle);
                  onChangeViewAngle?.(pick.viewAngle);
                  onSelectChar(pick.charId);
                }
                setInspectId(pick.charId);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Chọn ngẫu nhiên
            </button>
          </div>
        </div>

        {/* Next Character Mission Progress Banner */}
        {nextLocked ? (
          <div className="mb-4 rounded-2xl bg-gradient-to-r from-amber-50 via-rose-50 to-violet-50 border border-amber-200/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 border-white shadow-sm">
                <CharacterAvatar
                  character={nextLocked.char}
                  style={state.characterStyle}
                  angle={currentAngle}
                />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wide text-amber-800 flex items-center gap-1">
                  <Target className="h-3.5 w-3.5" />
                  Nhân vật tiếp theo (Mở miễn phí)
                </div>
                <div className="text-sm font-extrabold text-violet-950 truncate">
                  {nextLocked.char.name} — {nextLocked.progress.label}
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-2 w-full max-w-[224px] overflow-hidden rounded-full bg-white/90 border border-amber-200">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-pink-500 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((nextLocked.progress.current / Math.max(1, nextLocked.progress.target)) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="text-xs font-bold text-amber-900 tabular-nums">
                    {nextLocked.progress.current}/{nextLocked.progress.target}
                  </span>
                </div>
              </div>
            </div>
            {nextLocked.progress.met ? (
              <button
                type="button"
                onClick={() => {
                  setInspectId(nextLocked.char.id);
                  onUnlockChar(nextLocked.char.id);
                }}
                className="rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-105 cursor-pointer whitespace-nowrap"
              >
                Mở khóa miễn phí!
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setInspectId(nextLocked.char.id)}
                className="rounded-full border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50 cursor-pointer whitespace-nowrap"
              >
                Xem câu chuyện
              </button>
            )}
          </div>
        ) : (
          <div className="mb-4 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-center text-xs font-bold text-emerald-800">
            Tuyệt vời! Bạn đã mở khóa miễn phí cả 10 nhân vật bạn Spa rồi! 🌟
          </div>
        )}

        {/* 10 Distinct Character Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-5">
          {CHARACTERS.map((char) => {
            const unlocked = state.unlockedChars.includes(char.id);
            const selected = state.selectedChar === char.id;
            const inspected = inspectedChar.id === char.id;
            const prog = getCharacterUnlockProgress(char, state);
            const pct = Math.min(100, Math.round((prog.current / Math.max(1, prog.target)) * 100));

            return (
              <div
                key={char.id}
                role="button"
                tabIndex={0}
                onClick={() => handleCardClick(char)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleCardClick(char);
                  }
                }}
                className={`relative flex flex-col items-center rounded-2xl p-3 text-center transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 ${
                  selected
                    ? 'bg-gradient-to-b from-white to-rose-50 border-2 border-pink-400 shadow-[0_10px_24px_rgba(244,114,182,0.26)] -translate-y-0.5'
                    : inspected
                      ? 'bg-violet-50/90 border-2 border-violet-400 shadow-md -translate-y-0.5'
                      : unlocked
                        ? 'bg-white/92 border-2 border-white shadow-[0_6px_16px_rgba(76,29,149,0.08)] hover:-translate-y-1'
                        : 'bg-slate-100/90 border-2 border-slate-200/80 opacity-95 hover:-translate-y-0.5'
                }`}
              >
                {/* Status line */}
                <div className="h-4 mb-1 flex items-center justify-center text-[10px] font-bold">
                  {selected ? (
                    <span className="inline-flex items-center gap-0.5 text-pink-600">
                      <Check className="h-3 w-3" /> Đang chọn
                    </span>
                  ) : !unlocked ? (
                    prog.met ? (
                      <span className="inline-flex items-center gap-0.5 text-emerald-700">
                        <Sparkles className="h-3 w-3" /> Sẵn sàng mở!
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-600 tabular-nums">
                        <Lock className="h-3 w-3" /> {prog.current}/{prog.target}
                      </span>
                    )
                  ) : (
                    <span className="text-violet-700">{char.bonusText}</span>
                  )}
                </div>

                {/* Avatar */}
                <div
                  className={`h-[78px] w-[78px] overflow-hidden border-2 border-white shadow-sm mb-2 ${
                    state.characterStyle === 'realistic' ? 'rounded-2xl' : 'rounded-2xl'
                  } ${!unlocked && !prog.met ? 'grayscale-[0.45] brightness-95' : ''}`}
                >
                  <CharacterAvatar character={char} style={state.characterStyle} angle={currentAngle} />
                </div>

                <div className="text-[13px] font-extrabold text-violet-950 tracking-wide">
                  {char.name}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 mt-0.5 line-clamp-1">
                  {state.characterStyle === 'anime2d' && char.animeRoleLabel
                    ? char.animeRoleLabel
                    : char.trait}
                </div>

                {!unlocked ? (
                  <div className="mt-2 w-full space-y-1.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${prog.met ? 'bg-emerald-500' : 'bg-amber-400'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {prog.met ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUnlockChar(char.id);
                        }}
                        className="w-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 py-1.5 text-[11px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
                      >
                        Mở miễn phí
                      </button>
                    ) : (
                      <div className="text-[10px] font-semibold text-slate-600 leading-tight line-clamp-2">
                        {prog.label}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-1.5 text-[10px] font-medium text-violet-700 leading-snug line-clamp-2">
                    {char.supportSkillName}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Distinct Character Detail Profile Panel */}
        <div className="mb-6 rounded-3xl bg-white/95 border border-purple-100 shadow-[0_12px_32px_rgba(76,29,149,0.1)] p-5 md:p-6">
          <div className="flex flex-col md:flex-row gap-5 items-start">
            <div className="flex flex-col items-center shrink-0 mx-auto md:mx-0">
              <div className="h-28 w-28 md:h-32 md:w-32 overflow-hidden rounded-3xl border-4 border-pink-100 shadow-md mb-2.5">
                <CharacterAvatar
                  character={inspectedChar}
                  style={state.characterStyle}
                  angle={currentAngle}
                  size="full"
                />
              </div>
              <button
                type="button"
                onClick={() => handlePreviewAsmr(inspectedChar)}
                className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 border border-sky-200 px-3.5 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100 cursor-pointer whitespace-nowrap"
              >
                <Volume2 className="h-3.5 w-3.5 text-sky-600" />
                Nghe thử ASMR
              </button>
              <span className="mt-1 text-[10px] font-semibold text-slate-500 text-center max-w-[140px]">
                {inspectedChar.asmrEffectName}
              </span>
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xl font-extrabold text-violet-950">
                    {inspectedChar.name}{' '}
                    <span className="text-sm font-semibold text-pink-600">
                      · {inspectedChar.trait}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {inspectedChar.ageBand} · Tính cách: {inspectedChar.personality} · Sở thích: {inspectedChar.interests}
                  </p>
                </div>
                <span className={`rounded-full border px-3 py-1 text-[11px] font-bold ${diffMeta.cls}`}>
                  {diffMeta.label}
                </span>
              </div>

              <p className="text-xs md:text-sm text-slate-700 leading-relaxed bg-purple-50/70 border border-purple-100 rounded-2xl px-3.5 py-2.5">
                {inspectedChar.story}
              </p>

              {/* Distinct traits & gameplay kit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-2xl border border-rose-100 bg-rose-50/60 p-3">
                  <div className="font-bold text-rose-900 flex items-center gap-1 mb-1">
                    <Sparkles className="h-3.5 w-3.5 text-rose-500" />
                    Kỹ năng hỗ trợ riêng
                  </div>
                  <div className="font-extrabold text-violet-950">{inspectedChar.supportSkillName}</div>
                  <div className="text-slate-600 mt-0.5">{inspectedChar.supportSkillDesc}</div>
                </div>

                <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-3">
                  <div className="font-bold text-amber-900 flex items-center gap-1 mb-1">
                    <Star className="h-3.5 w-3.5 text-amber-500" />
                    Thử thách đặc trưng
                  </div>
                  <div className="font-extrabold text-violet-950">{inspectedChar.challengeTitle}</div>
                  <div className="text-slate-600 mt-0.5">{inspectedChar.challengeDesc}</div>
                </div>

                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-3">
                  <div className="font-bold text-emerald-900 flex items-center gap-1 mb-1">
                    <BookOpen className="h-3.5 w-3.5 text-emerald-600" />
                    Thẻ kiến thức: {inspectedChar.knowledgeCardTitle}
                  </div>
                  <div className="text-slate-600 leading-relaxed">{inspectedChar.knowledgeCardBody}</div>
                </div>

                <div className="rounded-2xl border border-sky-100 bg-sky-50/60 p-3">
                  <div className="font-bold text-sky-900 flex items-center gap-1 mb-1">
                    <Gift className="h-3.5 w-3.5 text-sky-600" />
                    Nét riêng &amp; phụ kiện gợi ý
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    {inspectedChar.hairDesc} · {inspectedChar.outfitDesc}
                  </div>
                  {inspectedCollectible && (
                    <div className="mt-1 font-bold text-sky-800">
                      Phụ kiện đồng bộ: {inspectedCollectible.name}
                    </div>
                  )}
                </div>
              </div>

              {/* Per-character safety checklist consistent across all 3 styles */}
              <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold text-emerald-900 mb-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  Hồ sơ an toàn của {inspectedChar.name} ({inspectedChar.ageBand} — áp dụng chung cả 3 phong cách)
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-emerald-900/90 list-disc pl-4">
                  {inspectedChar.safetyChecklist.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>

              {!inspectedUnlocked && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-amber-950">Điều kiện mở khóa miễn phí: </span>
                    <span className="text-amber-900">
                      {inspectedProgress.label} ({inspectedProgress.current}/{inspectedProgress.target})
                    </span>
                  </div>
                  {inspectedProgress.met && (
                    <button
                      type="button"
                      onClick={() => onUnlockChar(inspectedChar.id)}
                      className="rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-1.5 font-bold text-white shadow-sm cursor-pointer"
                    >
                      Mở khóa miễn phí ngay!
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 pb-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-5 py-2.5 text-sm font-semibold text-violet-900 shadow-sm hover:bg-purple-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </button>
          <button
            type="button"
            onClick={onStartGame}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-500 px-7 py-2.5 text-sm font-bold text-white shadow-[0_8px_22px_rgba(139,92,246,0.32)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            Vào Spa cùng {CHARACTERS.find((c) => c.id === state.selectedChar)?.name || inspectedChar.name}
          </button>
        </div>
      </div>
    </section>
  );
};
