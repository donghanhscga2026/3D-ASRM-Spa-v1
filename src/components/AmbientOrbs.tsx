import React, { useMemo } from 'react';

export const AmbientOrbs: React.FC = () => {
  const orbs = useMemo(() => {
    return Array.from({ length: 16 }, (_, i) => ({
      id: i,
      size: 20 + ((i * 19) % 48),
      left: `${(i * 29 + 7) % 96}%`,
      top: `${(i * 23 + 11) % 92}%`,
      duration: `${8 + (i % 7) * 1.4}s`,
      delay: `${(i % 6) * 0.9}s`,
    }));
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-[1]">
      {orbs.map((orb) => (
        <div
          key={orb.id}
          className="ambient-orb absolute rounded-full opacity-50"
          style={{
            width: `${orb.size}px`,
            height: `${orb.size}px`,
            left: orb.left,
            top: orb.top,
            background:
              'radial-gradient(circle, rgba(255,255,255,0.88), rgba(255,255,255,0))',
            animationDuration: orb.duration,
            animationDelay: orb.delay,
          }}
        />
      ))}
    </div>
  );
};
