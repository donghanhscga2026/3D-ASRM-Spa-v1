import React, { useState } from 'react';
import { CharacterData, CharacterStyle } from '../types/game';

interface CharacterAvatarProps {
  character: CharacterData;
  style?: CharacterStyle;
}

const VoxelAvatar: React.FC<{ character: CharacterData }> = ({ character }) => {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-full w-full"
      shapeRendering="crispEdges"
      aria-label={`Nhân vật 3D Pixel ${character.name}`}
    >
      {/* Background */}
      <rect width="16" height="16" fill={character.towel} />
      <rect x="0" y="0" width="16" height="1" fill="#ffffff" opacity="0.55" />

      {/* Back hair block */}
      <rect x="2" y="2" width="12" height="9" fill={character.hair} />
      {character.hairStyle === 'twin' && (
        <>
          <rect x="0" y="5" width="2" height="5" fill={character.hair} />
          <rect x="14" y="5" width="2" height="5" fill={character.hair} />
          <rect x="1" y="4" width="1" height="1" fill={character.towelBorder} />
          <rect x="14" y="4" width="1" height="1" fill={character.towelBorder} />
        </>
      )}
      {character.hairStyle === 'wave' && (
        <>
          <rect x="1" y="7" width="1" height="4" fill={character.hair} />
          <rect x="14" y="7" width="1" height="4" fill={character.hair} />
        </>
      )}

      {/* Shoulders towel robe */}
      <rect x="2" y="13" width="12" height="3" fill={character.towelBorder} />
      <rect x="3" y="14" width="10" height="2" fill="#ffffff" opacity="0.88" />

      {/* Neck & Face */}
      <rect x="6" y="11" width="4" height="2" fill={character.skin2} />
      <rect x="4" y="4" width="8" height="7" fill={character.skin1} />
      <rect x="3" y="5" width="1" height="5" fill={character.skin1} />
      <rect x="12" y="5" width="1" height="5" fill={character.skin1} />

      {/* Ears */}
      <rect x="2" y="7" width="1" height="2" fill={character.skin2} />
      <rect x="13" y="7" width="1" height="2" fill={character.skin2} />

      {/* Bangs */}
      {character.hairStyle === 'side' ? (
        <>
          <rect x="3" y="3" width="10" height="2" fill={character.hair} />
          <rect x="3" y="5" width="5" height="1" fill={character.hair} />
        </>
      ) : (
        <>
          <rect x="3" y="3" width="10" height="2" fill={character.hair} />
          <rect x="4" y="5" width="2" height="1" fill={character.hair} />
          <rect x="10" y="5" width="2" height="1" fill={character.hair} />
        </>
      )}

      {/* Hair shine pixel */}
      <rect x="4" y="2" width="3" height="1" fill={character.hairHighlight} />
      <rect x="9" y="2" width="2" height="1" fill={character.hairHighlight} />

      {/* Calm closed pixel eyes + rosy blush + smile */}
      <rect x="5" y="7" width="2" height="1" fill={character.eyeColor} />
      <rect x="9" y="7" width="2" height="1" fill={character.eyeColor} />
      <rect x="4" y="8" width="2" height="1" fill="#fb7185" opacity="0.58" />
      <rect x="10" y="8" width="2" height="1" fill="#fb7185" opacity="0.58" />
      <rect x="7" y="9" width="2" height="1" fill={character.lipColor} />
    </svg>
  );
};

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  character,
  style = 'realistic',
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (style === 'voxel') {
    return <VoxelAvatar character={character} />;
  }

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
