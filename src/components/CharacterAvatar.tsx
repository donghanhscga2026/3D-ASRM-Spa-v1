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
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const safeStyle = normalizeCharacterStyle(style);
  const safeAngle = normalizeViewAngle(angle);

  const fullUrl =
    safeStyle === 'anime2d'
      ? character.animePortraitUrl
      : safeStyle === 'pixar3d'
        ? character.pixarPortraitUrl
        : character.portraitUrl;

  const targetUrl =
    size === 'thumb' && fullUrl.startsWith('/src/assets/images/') && !fullUrl.includes('/thumbs/')
      ? fullUrl.replace('/src/assets/images/', '/src/assets/images/thumbs/')
      : fullUrl;

  const targetFilter =
    safeStyle === 'anime2d'
      ? character.animePortraitCssFilter
      : safeStyle === 'pixar3d'
        ? character.pixarPortraitCssFilter
        : character.portraitCssFilter;

  const imgClass = getAvatarImageClass(safeStyle, safeAngle);
  const altText = `${getStyleLabel(safeStyle)} · ${character.name} (${getAngleLabel(safeAngle)})`;

  if (failedUrl === targetUrl) {
    return (
      <div
        className="flex h-full w-full items-center justify-center text-lg font-extrabold text-violet-900 select-none"
        style={{
          background: `linear-gradient(135deg, ${character.towel}, ${character.skin1})`,
        }}
        aria-label={character.name}
      >
        {character.name.charAt(0)}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f7eef2]">
      <img
        src={targetUrl}
        alt={altText}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(targetUrl)}
        className={imgClass}
        style={targetFilter ? { filter: targetFilter } : undefined}
        draggable={false}
      />
    </div>
  );
};
