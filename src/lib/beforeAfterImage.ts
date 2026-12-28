import { DailyLesson } from '../data/education';
import { CharacterStyle, CharacterViewAngle } from '../types/game';
import { getAvatarFramingSpec, normalizeCharacterStyle } from './characterStyles';

export interface BeforeAfterExportInput {
  characterName: string;
  characterStyle?: CharacterStyle;
  styleLabel?: string;
  styleFilter?: string;
  viewAngle?: CharacterViewAngle;
  modeLabel: string;
  score: number;
  progressPct?: number;
  stars?: number;
  lesson: DailyLesson;
  beforeSrc: string | null;
  afterSrc: string | null;
}

function loadImageAttempt(
  src: string,
  crossOriginMode: 'none' | 'anonymous'
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    if (crossOriginMode === 'anonymous') {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  let sameOrigin = true;
  if (!src.startsWith('data:') && !src.startsWith('blob:') && typeof window !== 'undefined') {
    try {
      sameOrigin = new URL(src, window.location.href).origin === window.location.origin;
    } catch {
      sameOrigin = true;
    }
  }
  if (sameOrigin) {
    return loadImageAttempt(src, 'none').then(
      (img) => img || loadImageAttempt(src, 'anonymous')
    );
  }
  return loadImageAttempt(src, 'anonymous').then(
    (img) => img || loadImageAttempt(src, 'none')
  );
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  filter?: string,
  viewAngle: CharacterViewAngle = 'front',
  characterStyle: CharacterStyle = 'realistic'
) {
  const spec = getAvatarFramingSpec(normalizeCharacterStyle(characterStyle), viewAngle);
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.clip();
  if (filter && 'filter' in ctx) {
    ctx.filter = filter;
  }
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let dw = w;
  let dh = h;
  if (imgRatio > boxRatio) {
    dh = h * spec.scale;
    dw = dh * imgRatio;
  } else {
    dw = w * spec.scale;
    dh = dw / imgRatio;
  }
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.translate(cx + (spec.translateXPct / 100) * w, cy);
  if (spec.rotateDeg !== 0) {
    ctx.rotate((spec.rotateDeg * Math.PI) / 180);
  }
  const dx = -dw * (spec.objectPosX / 100);
  const dy = -dh * (spec.objectPosY / 100);
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const words = text.split(' ');
  let line = '';
  let linesDrawn = 0;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      linesDrawn += 1;
      if (linesDrawn >= maxLines) {
        ctx.fillText(`${line.trim()}…`, x, y);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

/**
 * Generates a privacy-safe PNG card containing ONLY:
 * character before/after visuals, score (and optional %/stars), today's good lesson,
 * and game title. NEVER includes player name, email, uid, or room code!
 */
export async function generateBeforeAfterCardBlob(
  input: BeforeAfterExportInput
): Promise<Blob> {
  const width = 900;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Thiết bị chưa hỗ trợ tạo ảnh.');
  }

  // Soft pastel background gradient
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#fdf2f8');
  bg.addColorStop(0.5, '#f5f3ff');
  bg.addColorStop(1, '#e0f2fe');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 36);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#f9a8d4';
  ctx.stroke();

  // Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7e22ce';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('ASMR: Thư Giãn • Spa', width / 2, 100);

  ctx.fillStyle = '#2e1065';
  ctx.font = '800 40px system-ui, -apple-system, sans-serif';
  ctx.fillText('Trước / Sau Chăm Sóc', width / 2, 152);

  ctx.fillStyle = '#64748b';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  const styleSuffix = input.styleLabel ? ` · ${input.styleLabel}` : '';
  ctx.fillText(`${input.modeLabel} · ${input.characterName}${styleSuffix}`, width / 2, 190);

  // Before / After image boxes
  const boxW = 368;
  const boxH = 390;
  const leftX = 70;
  const rightX = width - 70 - boxW;
  const imgY = 224;

  const [beforeImg, afterImg] = await Promise.all([
    loadImage(input.beforeSrc || ''),
    loadImage(input.afterSrc || ''),
  ]);

  // Draw soft spa-bed pillow & blanket panels (no rigid picture-frame border)
  for (const [bx, label, badgeBg] of [
    [leftX, 'TRƯỚC', '#475569'],
    [rightX, 'SAU', '#db2777'],
  ] as const) {
    ctx.save();
    drawRoundedRect(ctx, bx, imgY, boxW, boxH, 24);
    ctx.clip();
    const wallGrad = ctx.createLinearGradient(bx, imgY, bx, imgY + boxH);
    wallGrad.addColorStop(0, '#f8edf4');
    wallGrad.addColorStop(0.55, '#f6e8f1');
    wallGrad.addColorStop(1, '#ecdbe5');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(bx, imgY, boxW, boxH);

    // Subtle arched headboard + plush pillow halo behind portrait
    ctx.fillStyle = 'rgba(246, 231, 220, 0.72)';
    ctx.beginPath();
    ctx.ellipse(bx + boxW / 2, imgY + boxH * 0.62, boxW * 0.44, boxH * 0.56, 0, Math.PI, 0, false);
    ctx.lineTo(bx + boxW * 0.94, imgY + boxH);
    ctx.lineTo(bx + boxW * 0.06, imgY + boxH);
    ctx.closePath();
    ctx.fill();

    const targetImg = bx === leftX ? beforeImg : afterImg;
    if (targetImg) {
      const baseFilter =
        bx === leftX ? 'saturate(0.72) contrast(0.92)' : 'saturate(1.08) brightness(1.03)';
      const combinedFilter = input.styleFilter ? `${input.styleFilter} ${baseFilter}` : baseFilter;
      drawCoverImage(
        ctx,
        targetImg,
        bx,
        imgY,
        boxW,
        boxH,
        combinedFilter,
        input.viewAngle || 'front',
        input.characterStyle || 'realistic'
      );
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, bx + boxW / 2, imgY + boxH / 2);
    }

    // Soft draped pastel spa blanket cuff along bottom edge
    const bGrad = ctx.createLinearGradient(bx, imgY + boxH - 46, bx, imgY + boxH);
    bGrad.addColorStop(0, 'rgba(255,250,246,0.92)');
    bGrad.addColorStop(0.32, 'rgba(247,219,232,0.96)');
    bGrad.addColorStop(1, 'rgba(239,190,214,0.98)');
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.ellipse(bx + boxW / 2, imgY + boxH + 14, boxW * 0.62, 54, 0, Math.PI, 0, false);
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, bx + 16, imgY + 16, 114, 40, 20);
    ctx.fillStyle = badgeBg;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, bx + 73, imgY + 43);
  }

  // Score strip (no personal identifiers!)
  const scoreY = 648;
  drawRoundedRect(ctx, 70, scoreY, width - 140, 108, 24);
  ctx.fillStyle = '#fef3c7';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fcd34d';
  ctx.stroke();

  const scoreLabel =
    typeof input.progressPct === 'number'
      ? `${input.score.toLocaleString('vi-VN')} điểm · ${Math.round(input.progressPct)}% hoàn thành`
      : `${input.score.toLocaleString('vi-VN')} điểm thư giãn`;
  ctx.fillStyle = '#92400e';
  ctx.font = '800 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(scoreLabel, width / 2, scoreY + 52);

  if (typeof input.stars === 'number' && input.stars > 0) {
    const starsStr = '★'.repeat(Math.min(3, input.stars)) + '☆'.repeat(Math.max(0, 3 - input.stars));
    ctx.fillStyle = '#d97706';
    ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(starsStr, width / 2, scoreY + 90);
  } else {
    ctx.fillStyle = '#b45309';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText('Chăm sóc nhẹ nhàng · Kiên nhẫn thật đáng khen!', width / 2, scoreY + 88);
  }

  // Today's good lesson box
  const lessonY = 786;
  drawRoundedRect(ctx, 70, lessonY, width - 140, 196, 24);
  ctx.fillStyle = '#e0f2fe';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#7dd3fc';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0369a1';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Điều hay hôm nay · ${input.lesson.category}`, 102, lessonY + 46);

  ctx.fillStyle = '#2e1065';
  ctx.font = '800 25px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${input.lesson.icon} ${input.lesson.title}`, 102, lessonY + 86);

  ctx.fillStyle = '#334155';
  ctx.font = '500 21px system-ui, -apple-system, sans-serif';
  wrapText(ctx, input.lesson.content, 102, lessonY + 124, width - 204, 29, 3);

  // Privacy-safe footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('An toàn cho bạn nhỏ · Không chứa thông tin cá nhân · Chơi miễn phí', width / 2, 1018);

  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Không xuất được file ảnh trên trình duyệt này.'));
        }
      }, 'image/png');
    } catch {
      reject(new Error('Không thể xuất ảnh vì hạn chế bảo mật hình ảnh.'));
    }
  });
}

export function triggerBlobDownload(blob: Blob, filename = 'truoc-sau-asmr-spa.png'): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyTextFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function shareBeforeAfterCard(
  blob: Blob,
  input: BeforeAfterExportInput
): Promise<{ status: 'shared' | 'fallback_downloaded'; message: string }> {
  const file = new File([blob], 'truoc-sau-asmr-spa.png', { type: 'image/png' });
  const shareText = `ASMR: Thư Giãn • Spa — Trước / Sau (${input.score.toLocaleString(
    'vi-VN'
  )} điểm). Điều hay hôm nay: ${input.lesson.title}!`;

  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: 'ASMR: Thư Giãn • Spa — Trước / Sau',
        text: shareText,
        files: [file],
      });
      return { status: 'shared', message: 'Đã mở chia sẻ thẻ Trước / Sau!' };
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: 'ASMR: Thư Giãn • Spa — Trước / Sau',
        text: shareText,
      });
      return { status: 'shared', message: 'Đã chia sẻ lời nhắn Trước / Sau!' };
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'shared', message: 'Đã hủy chia sẻ.' };
    }
    // fall through to graceful fallback
  }

  triggerBlobDownload(blob);
  await copyTextFallback(shareText);
  return {
    status: 'fallback_downloaded',
    message: 'Thiết bị chưa hỗ trợ chia sẻ trực tiếp — đã tải ảnh và chép nội dung!',
  };
}
