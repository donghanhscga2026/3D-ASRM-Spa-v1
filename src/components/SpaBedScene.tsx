import React from 'react';

interface SpaBedSceneProps {
  /** 'arena' = full cozy spa room + side trays, 'lobby' = compact bed vignette, 'beforeAfter' = calm spa pillow scene */
  variant?: 'arena' | 'lobby' | 'beforeAfter';
  /** Highlights bed softly when calm-pace boost/effect is active */
  highlight?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Lightweight 2D spa-bed composition (no heavy assets, no picture-frame border).
 * Frames the character reclining on a plush spa pillow with warm lighting, headboard arch,
 * soft pastel folded blanket covering only the very bottom edge (never blocking face or dots),
 * and subtle side-tray props in arena mode.
 */
export const SpaBedScene: React.FC<SpaBedSceneProps> = ({
  variant = 'arena',
  highlight = false,
  className = '',
  children,
}) => {
  if (variant === 'lobby') {
    return (
      <div
        className={`relative w-full h-24 rounded-2xl overflow-hidden bg-gradient-to-b from-[#f8edf3] via-[#f6e8f1] to-[#eedce8] flex items-center justify-center ${className}`}
      >
        {/* Soft warm top lamp glow */}
        <div
          className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 h-14 w-28 rounded-full opacity-75"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255,244,224,0.95) 0%, rgba(255,232,240,0) 72%)',
          }}
        />
        {/* Curved oak headboard arch hint */}
        <div className="pointer-events-none absolute inset-x-3 top-2 bottom-2 rounded-t-[999px] bg-[#f4e2d3]/65" />
        {/* Plush cream spa pillow */}
        <div className="pointer-events-none absolute top-3.5 left-1/2 -translate-x-1/2 w-[78%] h-12 rounded-full bg-white/90 shadow-sm" />
        {/* Character nestled directly on pillow */}
        <div className="relative z-10 h-20 w-20 mt-1">{children}</div>
        {/* Soft pastel blanket cuff covering lower edge */}
        <div className="pointer-events-none absolute z-20 inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#f2cbe0] via-[#f7dce9] to-[#fffaf6]/95 rounded-t-[18px] shadow-[0_-2px_6px_rgba(180,120,150,0.12)]" />
      </div>
    );
  }

  if (variant === 'beforeAfter') {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#f8edf4] via-[#f6e9f2] to-[#ecdde8] ${className}`}
      >
        <div
          className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 h-16 w-36 rounded-full"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255,245,226,0.9) 0%, rgba(255,232,240,0) 72%)',
          }}
        />
        <div className="pointer-events-none absolute inset-x-2 top-2 bottom-0 rounded-t-[999px] bg-[#f6e7dc]/70" />
        <div className="pointer-events-none absolute top-[12%] left-1/2 -translate-x-1/2 w-[82%] h-[42%] rounded-full bg-white/85 shadow-sm" />
        <div className="relative z-10 h-full w-full flex items-center justify-center">
          {children}
        </div>
        <div className="pointer-events-none absolute z-20 inset-x-0 bottom-0 h-[12%] bg-gradient-to-t from-[#f2c8df] via-[#f7dbe8] to-[#fffaf6]/95 rounded-t-[50%]" />
      </div>
    );
  }

  // Default: 'arena' full cozy spa bed room composition
  return (
    <div
      className={`relative h-full w-full max-h-full max-w-full flex items-center justify-center overflow-hidden rounded-3xl transition-shadow ${
        highlight ? 'ring-4 ring-sky-200' : ''
      } ${className}`}
      style={{
        background:
          'linear-gradient(180deg, #f5e6ef 0%, #f9eff4 46%, #ecdbe5 82%, #e3cfd9 100%)',
      }}
    >
      {/* Warm arched spa wall cove + overhead lamp light */}
      <div
        className="pointer-events-none absolute inset-x-[10%] top-[3%] bottom-0 rounded-t-[999px]"
        style={{
          background:
            'radial-gradient(ellipse 72% 48% at 50% 14%, rgba(255,246,230,0.96) 0%, rgba(255,236,243,0.78) 54%, rgba(244,224,234,0.3) 100%)',
        }}
      />

      {/* Subtle pleated cream curtains at left & right edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[13%] opacity-65"
        style={{
          background:
            'repeating-linear-gradient(90deg, rgba(255,248,250,0.9) 0px, rgba(235,214,224,0.45) 14px, rgba(255,248,250,0.88) 28px)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-[13%] opacity-65"
        style={{
          background:
            'repeating-linear-gradient(90deg, rgba(255,248,250,0.88) 0px, rgba(235,214,224,0.45) 14px, rgba(255,248,250,0.9) 28px)',
        }}
      />

      {/* Oak spa headboard arch behind the bed */}
      <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[82%] max-w-[430px] h-[86%] rounded-t-[999px] bg-gradient-to-b from-[#ebd5bf] via-[#f6e8d9] to-[#efe0d2] shadow-inner" />

      {/* Side tray hints (serum bottle & rolled towel left, spa bowl & leaf right) — visible when room has width */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden sm:flex absolute left-2.5 bottom-[12%] flex-col items-center gap-1 opacity-85"
      >
        <div className="flex items-end gap-1">
          <div className="flex flex-col items-center">
            <div className="h-2 w-2 rounded-t bg-amber-300" />
            <div className="h-6 w-4 rounded-md bg-pink-200 border border-white/70 shadow-sm" />
          </div>
          <div className="h-3 w-7 rounded-full bg-[#fffaf6] shadow-sm" />
        </div>
        <div className="h-2 w-14 rounded-full bg-[#d8b89a]" />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none hidden sm:flex absolute right-2.5 bottom-[12%] flex-col items-center gap-1 opacity-85"
      >
        <div className="flex items-end gap-1">
          <div className="h-3.5 w-6 rounded-b-full bg-[#fffaf6] border-t-2 border-sky-200 shadow-sm" />
          <div className="h-7 w-4 rounded-t-full bg-emerald-400/75 -rotate-6" />
        </div>
        <div className="h-2 w-14 rounded-full bg-[#d8b89a]" />
      </div>

      {/* Plush cream spa pillow directly cradling behind the character */}
      <div className="pointer-events-none absolute top-[12%] left-1/2 -translate-x-1/2 w-[78%] max-w-[390px] h-[36%] rounded-[50%] bg-gradient-to-b from-white via-[#fff9fc] to-[#f4e8ef] shadow-[0_6px_18px_rgba(140,95,120,0.12)]" />

      {/* Unobstructed square character bed slot (children contain CharacterAvatar + canvas + dots) */}
      <div className="relative z-10 h-full max-h-full aspect-square flex items-center justify-center">
        {children}
      </div>

      {/* Soft folded pastel spa blanket draped across the very bottom edge (<= 11% height, never blocks dots) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-20 inset-x-[6%] bottom-0 h-[10.5%] rounded-t-[48%] bg-gradient-to-b from-[#fffaf6] via-[#f9dce9] to-[#efbed6] shadow-[0_-4px_12px_rgba(165,105,135,0.16)]"
      >
        <div className="mx-auto mt-1 h-1.5 w-[72%] rounded-full bg-white/80" />
      </div>
    </div>
  );
};
