import React, { useState } from 'react';
import { CharacterData, CharacterStyle, CharacterViewAngle } from '../types/game';
import {
  getAngleLabel,
  getAvatarImageClass,
  getStyleLabel,
  normalizeCharacterStyle,
  normalizeViewAngle,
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

  const fullUrl =
    safeStyle === 'anime2d'
      ? character.animePortraitUrl
      : safeStyle === 'pixar3d'
        ? character.pixarPortraitUrl
        : character.portraitUrl;

  const thumbUrl =
    size === 'thumb' && fullUrl.startsWith('/src/assets/images/') && !fullUrl.includes('/thumbs/')
      ? fullUrl.replace('/src/assets/images/', '/src/assets/images/thumbs/')
      : fullUrl;

  const activeUrl = failedUrls[thumbUrl] ? fullUrl : thumbUrl;

  const targetFilter =
    safeStyle === 'anime2d'
      ? character.animePortraitCssFilter
      : safeStyle === 'pixar3d'
        ? character.pixarPortraitCssFilter
        : character.portraitCssFilter;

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
        src={activeUrl}
        alt={altText}
        loading="lazy"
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
