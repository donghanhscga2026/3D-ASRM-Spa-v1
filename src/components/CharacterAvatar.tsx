import React, { useState } from 'react';
import { CharacterData, CharacterStyle } from '../types/game';

interface CharacterAvatarProps {
  character: CharacterData;
  style?: CharacterStyle;
}

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  character,
  style = 'realistic',
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const targetUrl =
    style === 'anime2d'
      ? character.animePortraitUrl
      : style === 'pixar3d'
        ? character.pixarPortraitUrl
        : character.portraitUrl;

  const targetFilter =
    style === 'anime2d'
      ? character.animePortraitCssFilter
      : style === 'pixar3d'
        ? character.pixarPortraitCssFilter
        : character.portraitCssFilter;

  const imgClass =
    style === 'anime2d'
      ? 'h-full w-full object-cover object-[50%_40%] scale-[1.12]'
      : style === 'pixar3d'
        ? 'h-full w-full object-cover object-[50%_40%] scale-[1.12]'
        : 'h-full w-full object-cover object-center scale-[1.06]';

  const altText =
    style === 'anime2d'
      ? `${character.animeRoleLabel} ${character.name}`
      : style === 'pixar3d'
        ? `Hoạt hình 3D Pixar ${character.name}`
        : `Minh họa truyện tranh ${character.name}`;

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
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(targetUrl)}
        className={imgClass}
        style={targetFilter ? { filter: targetFilter } : undefined}
        draggable={false}
      />
    </div>
  );
};
