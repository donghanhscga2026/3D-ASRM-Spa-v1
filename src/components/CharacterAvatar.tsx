import React, { useState } from 'react';
import { CharacterData } from '../types/game';

interface CharacterAvatarProps {
  character: CharacterData;
}

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({ character }) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showFallback = failedUrl === character.portraitUrl;

  if (showFallback) {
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
        src={character.portraitUrl}
        alt={`Chân dung ${character.name}`}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(character.portraitUrl)}
        className="h-full w-full object-cover object-[50%_42%] scale-[1.48]"
        style={
          character.portraitCssFilter
            ? { filter: character.portraitCssFilter }
            : undefined
        }
        draggable={false}
      />
    </div>
  );
};
