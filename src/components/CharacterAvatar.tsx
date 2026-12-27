import React, { useState } from 'react';
import { CharacterData, CharacterStyle } from '../types/game';

interface CharacterAvatarProps {
  character: CharacterData;
  style?: CharacterStyle;
}

const Anime2DAvatar: React.FC<{ character: CharacterData }> = ({ character }) => {
  const uid = `anime-${character.id}`;
  return (
    <svg
      viewBox="0 0 120 120"
      className="h-full w-full"
      aria-label={`Hoạt hình 2D Nhật Bản ${character.name}`}
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fdf4f9" />
          <stop offset="100%" stopColor={character.towel} />
        </linearGradient>
        <linearGradient id={`${uid}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={character.hairHighlight} />
          <stop offset="45%" stopColor={character.hair} />
          <stop offset="100%" stopColor={character.hair} />
        </linearGradient>
        <radialGradient id={`${uid}-eye`} cx="50%" cy="40%" r="55%">
          <stop offset="0%" stopColor="#1e1320" />
          <stop offset="55%" stopColor={character.eyeColor} />
          <stop offset="100%" stopColor={character.hairHighlight} />
        </radialGradient>
      </defs>

      {/* Background */}
      <rect width="120" height="120" fill={`url(#${uid}-bg)`} />
      <circle cx="22" cy="24" r="5" fill="#ffffff" opacity="0.7" />
      <circle cx="98" cy="30" r="4" fill="#ffffff" opacity="0.6" />

      {/* Back Hair Silhouette */}
      {character.hairStyle === 'twin' && (
        <>
          <path d="M26 42 C10 56 12 88 26 106 L36 92 C28 74 30 58 36 46 Z" fill={character.hair} />
          <path d="M94 42 C110 56 108 88 94 106 L84 92 C92 74 90 58 84 46 Z" fill={character.hair} />
          <circle cx="27" cy="44" r="5.5" fill={character.towelBorder} />
          <circle cx="93" cy="44" r="5.5" fill={character.towelBorder} />
        </>
      )}
      <path
        d={
          character.hairStyle === 'bob'
            ? 'M22 52 C20 20 100 20 98 52 L98 92 C90 98 30 98 22 92 Z'
            : 'M20 52 C18 18 102 18 100 52 L104 114 L16 114 Z'
        }
        fill={`url(#${uid}-hair)`}
        stroke="#4a2e39"
        strokeWidth="2.2"
      />

      {/* Spa Towel Shoulders */}
      <path
        d="M20 120 C24 96 42 90 60 90 C78 90 96 96 100 120 Z"
        fill="#fffafd"
        stroke={character.towelBorder}
        strokeWidth="2.4"
      />
      <path
        d="M36 96 Q60 108 84 96"
        fill="none"
        stroke={character.towelBorder}
        strokeWidth="4.5"
        strokeLinecap="round"
      />

      {/* Neck & Chin */}
      <rect x="52" y="80" width="16" height="18" rx="6" fill={character.skin2} />
      <path
        d="M32 50 C32 28 88 28 88 50 C88 74 75 88 60 90 C45 88 32 74 32 50 Z"
        fill={character.skin1}
        stroke="#734d56"
        strokeWidth="2"
      />

      {/* Soft anime blush + diagonal hatches */}
      <ellipse cx="42" cy="68" rx="9" ry="5.2" fill="#fb7185" opacity="0.32" />
      <ellipse cx="78" cy="68" rx="9" ry="5.2" fill="#fb7185" opacity="0.32" />
      <g stroke="#f43f5e" strokeWidth="1.2" strokeLinecap="round" opacity="0.55">
        <line x1="38" y1="70" x2="40" y2="66" />
        <line x1="42" y1="70" x2="44" y2="66" />
        <line x1="75" y1="70" x2="77" y2="66" />
        <line x1="79" y1="70" x2="81" y2="66" />
      </g>

      {/* Big sparkling 2D Anime Eyes */}
      {[44, 76].map((ex, i) => (
        <g key={i}>
          <ellipse cx={ex} cy="58" rx="8.5" ry="9.5" fill="#ffffff" />
          <ellipse cx={ex} cy="58.5" rx="6.6" ry="7.8" fill={`url(#${uid}-eye)`} />
          <circle cx={ex} cy="58.5" r="3" fill="#180e16" />
          <circle cx={ex - 2.6} cy="54.2" r="2.6" fill="#ffffff" />
          <circle cx={ex + 2.8} cy="62.2" r="1.3" fill="#ffffff" />
          <path
            d={`M${ex - 9} 52 Q${ex} 45 ${ex + 9} 52`}
            fill="none"
            stroke="#2f1c24"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </g>
      ))}

      {/* Subtle eyebrows, nose dot & cute smile */}
      <path d="M36 45 Q44 42 50 45" fill="none" stroke={character.hair} strokeWidth="2" strokeLinecap="round" />
      <path d="M70 45 Q76 42 84 45" fill="none" stroke={character.hair} strokeWidth="2" strokeLinecap="round" />
      <circle cx="60" cy="66" r="1.1" fill={character.skin2} />
      <path
        d="M54 74 Q60 79 66 74"
        fill="none"
        stroke={character.lipColor}
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Swept Cel-Shaded Bangs */}
      <path
        d={
          character.hairStyle === 'side'
            ? 'M26 48 C28 18 92 18 94 48 L88 48 C82 32 62 28 42 46 L34 52 Z'
            : 'M26 48 C28 16 92 16 94 48 L86 44 C82 34 74 36 69 47 L64 38 C59 48 53 46 49 36 L42 47 L34 44 Z'
        }
        fill={`url(#${uid}-hair)`}
        stroke="#4a2e39"
        strokeWidth="1.8"
      />
      {/* Crisp Anime Halo Highlight */}
      <path
        d="M36 32 Q60 22 84 32"
        fill="none"
        stroke="#ffffff"
        strokeWidth="4.2"
        strokeLinecap="round"
        opacity="0.45"
      />
    </svg>
  );
};

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  character,
  style = 'realistic',
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (style === 'anime2d') {
    return <Anime2DAvatar character={character} />;
  }

  const targetUrl =
    style === 'pixar3d' ? character.pixarPortraitUrl : character.portraitUrl;
  const targetFilter =
    style === 'pixar3d'
      ? character.pixarPortraitCssFilter
      : character.portraitCssFilter;
  const imgClass =
    style === 'pixar3d'
      ? 'h-full w-full object-cover object-[50%_40%] scale-[1.35]'
      : 'h-full w-full object-cover object-[50%_42%] scale-[1.48]';

  const showFallback = failedUrl === targetUrl;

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
        src={targetUrl}
        alt={
          style === 'pixar3d'
            ? `Hoạt hình 3D Pixar ${character.name}`
            : `Chân dung ${character.name}`
        }
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(targetUrl)}
        className={imgClass}
        style={targetFilter ? { filter: targetFilter } : undefined}
        draggable={false}
      />
    </div>
  );
};
