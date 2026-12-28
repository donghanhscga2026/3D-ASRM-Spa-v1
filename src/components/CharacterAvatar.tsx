import React, { useState } from 'react';
import { CharacterData, CharacterStyle, CharacterViewAngle } from '../types/game';
import {
  getAngleLabel,
  getAvatarImageClass,
  getStyleLabel,
  normalizeCharacterStyle,
  normalizeViewAngle,
  resolveCharacterFilter,
  resolveCharacterPortraitUrl,
} from '../lib/characterStyles';

interface CharacterAvatarProps {
  character: CharacterData;
  style?: CharacterStyle;
  angle?: CharacterViewAngle;
  size?: 'thumb' | 'full';
}

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  character,
  style = 'realistic',
  angle = 'front',
  size = 'thumb',
}) => {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const safeStyle = normalizeCharacterStyle(style);
  const safeAngle = normalizeViewAngle(angle);

  const fullUrl = resolveCharacterPortraitUrl(character, safeStyle);

  const thumbUrl =
    size === 'thumb' && fullUrl.startsWith('/src/assets/images/') && !fullUrl.includes('/thumbs/')
      ? fullUrl.replace('/src/assets/images/', '/src/assets/images/thumbs/')
      : fullUrl;

  const activeUrl = failedUrls[thumbUrl] ? fullUrl : thumbUrl;
  const targetFilter = resolveCharacterFilter(character, safeStyle);

  const imgClass = getAvatarImageClass(safeStyle, safeAngle);
  const altText = `${getStyleLabel(safeStyle)} · ${character.name} (${getAngleLabel(safeAngle)})`;

  if (failedUrls[activeUrl]) {
    return (
      <div
        className="h-full w-full select-none"
        style={{
          background: `linear-gradient(135deg, ${character.towel}, ${character.skin1})`,
        }}
        role="img"
        aria-label={altText}
      />
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f7eef2]">
      <img
        key={`${character.id}_${safeStyle}_${safeAngle}_${activeUrl}`}
        src={activeUrl}
        alt={altText}
        loading={size === 'full' ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrls((prev) => (prev[activeUrl] ? prev : { ...prev, [activeUrl]: true }))}
        className={imgClass}
        style={targetFilter ? { filter: targetFilter } : undefined}
        draggable={false}
      />
    </div>
  );
};
