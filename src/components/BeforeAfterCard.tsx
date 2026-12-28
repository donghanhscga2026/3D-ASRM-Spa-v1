import React, { useState } from 'react';
import { BookOpen, Download, Share2, Loader2, ShieldCheck } from 'lucide-react';
import { DailyLesson, PARENT_SHARE_WARNING_TEXT } from '../data/education';
import { sanitizeUserError } from '../lib/authHelpers';
import {
  generateBeforeAfterCardBlob,
  shareBeforeAfterCard,
  triggerBlobDownload,
} from '../lib/beforeAfterImage';
import { CharacterData, CharacterStyle, CharacterViewAngle } from '../types/game';
import {
  getAngleShortLabel,
  getStyleShortLabel,
  normalizeCharacterStyle,
  normalizeViewAngle,
  resolveCharacterFilter,
  resolveCharacterPortraitUrl,
} from '../lib/characterStyles';
import { CharacterAvatar } from './CharacterAvatar';
import { SpaBedScene } from './SpaBedScene';

interface BeforeAfterCardProps {
  character: CharacterData;
  characterStyle: CharacterStyle;
  viewAngle?: CharacterViewAngle;
  modeLabel: string;
  score: number;
  progressPct?: number;
  stars?: number;
  lesson: DailyLesson;
  beforeSnapshot?: string | null;
  afterSnapshot?: string | null;
  compact?: boolean;
}


/**
 * Privacy-safe Before/After card shown on single-player and multiplayer result screens.
 * Strictly excludes player name, email, uid, and room code!
 */
export const BeforeAfterCard: React.FC<BeforeAfterCardProps> = ({
  character,
  characterStyle,
  viewAngle = 'front',
  modeLabel,
  score,
  progressPct,
  stars,
  lesson,
  beforeSnapshot = null,
  afterSnapshot = null,
  compact = false,
}) => {
  const [slider, setSlider] = useState(50);
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmShareOpen, setConfirmShareOpen] = useState(false);

  const safeStyle = normalizeCharacterStyle(characterStyle);
  const safeAngle = normalizeViewAngle(viewAngle);
  const portraitSrc = resolveCharacterPortraitUrl(character, safeStyle);
  const styleFilter = resolveCharacterFilter(character, safeStyle);
  const effectiveBefore = beforeSnapshot || portraitSrc;
  const effectiveAfter = afterSnapshot || portraitSrc;

  const buildInput = () => ({
    characterName: character.name,
    characterStyle: safeStyle,
    styleLabel: `${getStyleShortLabel(safeStyle)} (${getAngleShortLabel(safeAngle)})`,
    styleFilter,
    viewAngle: safeAngle,
    modeLabel,
    score,
    progressPct,
    stars,
    lesson,
    beforeSrc: effectiveBefore,
    afterSrc: effectiveAfter,
  });

  const handleDownload = async () => {
    setBusyAction('download');
    setNotice(null);
    try {
      const blob = await generateBeforeAfterCardBlob(buildInput());
      triggerBlobDownload(blob);
      setNotice('Đã tải ảnh thẻ Trước / Sau!');
    } catch (err) {
      setNotice(sanitizeUserError(err, 'Chưa tải được ảnh lúc này.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareConfirmed = async () => {
    setConfirmShareOpen(false);
    setBusyAction('share');
    setNotice(null);
    try {
      const blob = await generateBeforeAfterCardBlob(buildInput());
      const res = await shareBeforeAfterCard(blob, buildInput());
      setNotice(res.message);
    } catch (err) {
      setNotice(sanitizeUserError(err, 'Chưa chia sẻ được ảnh lúc này.'));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="rounded-2xl border border-pink-200 bg-gradient-to-br from-pink-50/70 via-white to-sky-50/70 p-3.5 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <span className="text-xs font-extrabold text-violet-950 truncate">
          Trước / Sau · {character.name}{' '}
          <span className="font-semibold text-pink-700">
            ({getStyleShortLabel(safeStyle)} · {getAngleShortLabel(safeAngle)})
          </span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0">
          <ShieldCheck className="h-3 w-3" />
          Không thông tin cá nhân
        </span>
      </div>

      {/* Visual Before / After — cozy spa bed scene (no picture-frame border) */}
      {beforeSnapshot && afterSnapshot ? (
        <SpaBedScene
          variant="beforeAfter"
          className={`mx-auto mb-2.5 w-full select-none ${compact ? 'h-32' : 'h-40'}`}
        >
          <img
            src={afterSnapshot}
            alt={`Sau khi chăm sóc ${character.name}`}
            className="h-full w-full object-cover"
            draggable={false}
          />
          <img
            src={beforeSnapshot}
            alt={`Trước khi chăm sóc ${character.name}`}
            className="absolute inset-0 h-full w-full object-cover"
            style={{
              clipPath: `inset(0 ${100 - slider}% 0 0)`,
              filter: 'saturate(0.75) contrast(0.94)',
            }}
            draggable={false}
          />
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.4)]"
            style={{ left: `${slider}%` }}
          />
          <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-bold text-white">
            Trước
          </span>
          <span className="pointer-events-none absolute top-2 right-2 rounded-full bg-pink-600/85 px-2 py-0.5 text-[10px] font-bold text-white">
            Sau
          </span>
          <input
            type="range"
            min={5}
            max={95}
            value={slider}
            onChange={(e) => setSlider(Number(e.target.value))}
            aria-label="So sánh trước và sau"
            className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
          />
        </SpaBedScene>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 mb-2.5">
          <SpaBedScene variant="beforeAfter" className="aspect-[4/3]">
            <div className="h-full w-full aspect-square opacity-85 grayscale-[0.26] contrast-95">
              <CharacterAvatar
                character={character}
                style={safeStyle}
                angle={safeAngle}
                size="full"
                softEdge
              />
            </div>
            <span className="absolute top-1.5 left-1.5 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-bold text-white">
              Trước
            </span>
          </SpaBedScene>
          <SpaBedScene variant="beforeAfter" className="aspect-[4/3] shadow-sm">
            <div className="h-full w-full aspect-square brightness-105 saturate-110">
              <CharacterAvatar
                character={character}
                style={safeStyle}
                angle={safeAngle}
                size="full"
                softEdge
              />
            </div>
            <span className="absolute top-1.5 left-1.5 rounded-full bg-pink-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
              Sau
            </span>
          </SpaBedScene>
        </div>
      )}

      {/* Score & Lesson summary */}
      <div className="rounded-xl bg-amber-50/90 border border-amber-200 px-3 py-1.5 mb-2 flex items-center justify-between gap-2 text-xs font-extrabold text-amber-900">
        <span>{modeLabel}</span>
        <span className="tabular-nums">
          {score.toLocaleString('vi-VN')} điểm
          {typeof progressPct === 'number' ? ` · ${Math.round(progressPct)}%` : ''}
        </span>
      </div>

      <div className="rounded-xl bg-sky-50/90 border border-sky-200 px-3 py-2 mb-2.5">
        <div className="flex items-center gap-1 text-[10px] font-extrabold text-sky-900">
          <BookOpen className="h-3.5 w-3.5 text-sky-600 shrink-0" />
          <span>Điều hay hôm nay · {lesson.category}</span>
        </div>
        <div className="text-[11px] font-bold text-violet-950 mt-0.5">
          {lesson.icon} {lesson.title}
        </div>
        <p className="text-[11px] leading-snug text-slate-700 mt-0.5">{lesson.content}</p>
      </div>

      {/* Safe Download & Share actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void handleDownload()}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-700 cursor-pointer disabled:opacity-60"
        >
          {busyAction === 'download' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          Tải ảnh
        </button>
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => setConfirmShareOpen(true)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-pink-300 bg-white px-3.5 py-2 text-xs font-bold text-pink-800 hover:bg-pink-50 cursor-pointer disabled:opacity-60"
        >
          {busyAction === 'share' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Share2 className="h-3.5 w-3.5" />
          )}
          Chia sẻ
        </button>
      </div>
      {confirmShareOpen && (
        <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950 space-y-2">
          <p className="leading-snug font-semibold">{PARENT_SHARE_WARNING_TEXT}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmShareOpen(false)}
              className="flex-1 rounded-full border border-slate-300 bg-white py-1.5 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleShareConfirmed()}
              className="flex-1 rounded-full bg-amber-500 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-600 cursor-pointer"
            >
              Đã hiểu &amp; Chia sẻ
            </button>
          </div>
        </div>
      )}
      {notice && (
        <div className="mt-2 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-900">
          {notice}
        </div>
      )}
    </div>
  );
};
