import type { ShipClassId } from '../../sim/constants/ShipSpecs';

export function BrassRivetsOverlay() {
  return (
    <>
      <span className="pointer-events-none absolute left-1.5 top-1.5 h-2 w-2 rounded-full border border-[#4A3316] bg-[#C89C56]" />
      <span className="pointer-events-none absolute right-1.5 top-1.5 h-2 w-2 rounded-full border border-[#4A3316] bg-[#C89C56]" />
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-2 w-2 rounded-full border border-[#4A3316] bg-[#C89C56]" />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 h-2 w-2 rounded-full border border-[#4A3316] bg-[#C89C56]" />
    </>
  );
}

export function RopeHangerSvg({ className = 'h-4 w-24' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 22" className={className} aria-hidden="true">
      <line x1="60" y1="2" x2="18" y2="20" stroke="#9A723A" strokeWidth="2.4" strokeDasharray="4 2" />
      <line x1="60" y1="2" x2="102" y2="20" stroke="#9A723A" strokeWidth="2.4" strokeDasharray="4 2" />
      <circle cx="60" cy="4" r="3.5" fill="#C7984E" stroke="#3B2711" strokeWidth="1.5" />
    </svg>
  );
}

export function PirateCrestSvg({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {/* Ship wheel outer ring & spokes */}
      <circle cx="32" cy="32" r="21" fill="none" stroke="#A77B3C" strokeWidth="3.2" />
      <circle cx="32" cy="32" r="14" fill="#172832" stroke="#D8A95A" strokeWidth="1.4" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <line
          key={deg}
          x1="32"
          y1="6"
          x2="32"
          y2="18"
          stroke="#C89C56"
          strokeWidth="2.4"
          strokeLinecap="round"
          transform={`rotate(${deg} 32 32)`}
        />
      ))}
      {/* Anchor center */}
      <line x1="32" y1="22" x2="32" y2="41" stroke="#E5D8BD" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="26" y1="27" x2="38" y2="27" stroke="#E5D8BD" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M24 35 C24 41, 40 41, 40 35"
        fill="none"
        stroke="#E5D8BD"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="32" cy="21" r="2.2" fill="none" stroke="#E5D8BD" strokeWidth="1.8" />
    </svg>
  );
}

export function WaxSealSvg({
  variant = 'crimson',
  className = 'h-9 w-9',
}: {
  variant?: 'crimson' | 'gold';
  className?: string;
}) {
  const fill = variant === 'crimson' ? '#8B2620' : '#A97831';
  const inner = variant === 'crimson' ? '#631712' : '#7A531C';
  const rim = variant === 'crimson' ? '#B9463E' : '#DFB874';
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path
        d="M24 3 L29 6 L35 5 L38 10 L44 13 L42 19 L45 25 L41 30 L42 36 L36 39 L33 44 L27 42 L21 45 L16 41 L10 42 L8 36 L3 32 L6 26 L3 20 L8 15 L9 9 L15 8 L19 3 Z"
        fill={fill}
        stroke={rim}
        strokeWidth="1.2"
      />
      <circle cx="24" cy="24" r="12" fill={inner} stroke={rim} strokeWidth="1.2" />
      <path
        d="M24 15 L26.5 22 L33 24 L26.5 26 L24 33 L21.5 26 L15 24 L21.5 22 Z"
        fill={rim}
      />
    </svg>
  );
}

export function ShipSilhouetteSvg({
  shipClass,
  className = 'h-16 w-28',
}: {
  shipClass: ShipClassId;
  className?: string;
}) {
  if (shipClass === 'sloop') {
    return (
      <svg viewBox="0 0 140 80" className={className} aria-hidden="true">
        {/* Waterline */}
        <path d="M12 66 Q40 62 70 66 T128 66" fill="none" stroke="#557B72" strokeWidth="1.6" />
        {/* Hull & Bowsprit */}
        <path d="M28 52 L102 52 L116 44 L102 64 L34 64 L24 55 Z" fill="#2A1B10" stroke="#A77B3C" strokeWidth="1.4" />
        <line x1="104" y1="50" x2="132" y2="41" stroke="#A77B3C" strokeWidth="2.2" />
        {/* Gunports */}
        <rect x="52" y="55" width="4" height="3.5" fill="#D8A95A" />
        <rect x="74" y="55" width="4" height="3.5" fill="#D8A95A" />
        {/* Single Main Mast + Gaff Sail + Jib */}
        <line x1="66" y1="52" x2="66" y2="10" stroke="#8A6430" strokeWidth="2.6" />
        <path d="M66 14 L96 42 L66 47 Z" fill="#D8C49B" stroke="#7A5B31" strokeWidth="1.2" />
        <path d="M69 20 L124 42 L72 47 Z" fill="#E6D6B5" fillOpacity="0.88" stroke="#7A5B31" strokeWidth="1.1" />
        {/* Pennant */}
        <path d="M66 10 L54 13 L66 16 Z" fill="#913F38" />
      </svg>
    );
  }

  if (shipClass === 'brigantine') {
    return (
      <svg viewBox="0 0 140 80" className={className} aria-hidden="true">
        <path d="M8 66 Q40 62 70 66 T132 66" fill="none" stroke="#557B72" strokeWidth="1.6" />
        <path d="M18 49 L32 49 L36 53 L106 53 L120 44 L105 64 L26 64 L16 54 Z" fill="#2A1B10" stroke="#A77B3C" strokeWidth="1.4" />
        <line x1="108" y1="50" x2="136" y2="39" stroke="#A77B3C" strokeWidth="2.2" />
        {[44, 58, 72, 86].map((x) => (
          <rect key={x} x={x} y="56" width="4" height="3.5" fill="#D8A95A" />
        ))}
        {/* Foremast (square rigged) */}
        <line x1="88" y1="53" x2="88" y2="11" stroke="#8A6430" strokeWidth="2.5" />
        <path d="M74 19 Q88 16 102 19 L100 32 Q88 30 76 32 Z" fill="#E6D6B5" stroke="#7A5B31" strokeWidth="1.1" />
        <path d="M72 35 Q88 32 104 35 L102 48 Q88 46 74 48 Z" fill="#D8C49B" stroke="#7A5B31" strokeWidth="1.1" />
        {/* Mainmast (gaff + topsail) */}
        <line x1="52" y1="53" x2="52" y2="8" stroke="#8A6430" strokeWidth="2.6" />
        <path d="M52 13 L30 28 L52 31 Z" fill="#D8C49B" stroke="#7A5B31" strokeWidth="1.1" />
        <path d="M52 32 L26 48 L52 50 Z" fill="#E6D6B5" stroke="#7A5B31" strokeWidth="1.1" />
        <path d="M90 15 L130 39 L92 47 Z" fill="#E6D6B5" fillOpacity="0.82" stroke="#7A5B31" strokeWidth="1" />
      </svg>
    );
  }

  // Galleon (three-masted flagship with high quarterdeck)
  return (
    <svg viewBox="0 0 140 80" className={className} aria-hidden="true">
      <path d="M6 67 Q40 63 70 67 T134 67" fill="none" stroke="#557B72" strokeWidth="1.6" />
      <path d="M12 42 L34 42 L40 52 L108 52 L124 42 L110 65 L20 65 L10 52 Z" fill="#2A1B10" stroke="#A77B3C" strokeWidth="1.4" />
      <line x1="110" y1="49" x2="137" y2="37" stroke="#A77B3C" strokeWidth="2.2" />
      {[40, 51, 62, 73, 84, 95].map((x) => (
        <rect key={x} x={x} y="56" width="3.8" height="3.5" fill="#D8A95A" />
      ))}
      {/* Mizzen, Main, Fore masts */}
      <line x1="34" y1="46" x2="34" y2="16" stroke="#8A6430" strokeWidth="2.2" />
      <path d="M34 19 L16 34 L34 38 Z" fill="#D8C49B" stroke="#7A5B31" strokeWidth="1.1" />

      <line x1="66" y1="52" x2="66" y2="6" stroke="#8A6430" strokeWidth="2.8" />
      <path d="M54 11 Q66 9 78 11 L77 22 Q66 20 55 22 Z" fill="#E6D6B5" stroke="#7A5B31" strokeWidth="1" />
      <path d="M50 25 Q66 22 82 25 L80 37 Q66 35 52 37 Z" fill="#D8C49B" stroke="#7A5B31" strokeWidth="1" />
      <path d="M48 39 Q66 36 84 39 L82 50 Q66 48 50 50 Z" fill="#E6D6B5" stroke="#7A5B31" strokeWidth="1" />

      <line x1="96" y1="52" x2="96" y2="12" stroke="#8A6430" strokeWidth="2.4" />
      <path d="M84 18 Q96 16 108 18 L106 31 Q96 29 86 31 Z" fill="#D8C49B" stroke="#7A5B31" strokeWidth="1" />
      <path d="M82 34 Q96 31 110 34 L108 48 Q96 46 84 48 Z" fill="#E6D6B5" stroke="#7A5B31" strokeWidth="1" />
      <path d="M98 16 L132 37 L100 46 Z" fill="#E6D6B5" fillOpacity="0.82" stroke="#7A5B31" strokeWidth="1" />
      <path d="M66 6 L52 9 L66 12 Z" fill="#913F38" />
    </svg>
  );
}

export function CannonIconSvg({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M3 10 L17 7 L19 12 L5 15 Z" fill="currentColor" />
      <circle cx="8" cy="17" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="19" cy="9" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function AnchorIconSvg({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="5" r="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <line x1="12" y1="7" x2="12" y2="19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <line x1="8" y1="10" x2="16" y2="10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M6 14 C6 20, 18 20, 18 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function CrateIconSvg({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="4" y="5" width="24" height="22" fill="#3B2616" stroke="#A77B3C" strokeWidth="1.8" />
      <line x1="4" y1="12" x2="28" y2="12" stroke="#7A5528" strokeWidth="1.5" />
      <line x1="4" y1="20" x2="28" y2="20" stroke="#7A5528" strokeWidth="1.5" />
      <line x1="6" y1="7" x2="26" y2="25" stroke="#5A3D1C" strokeWidth="2.2" />
      <rect x="13" y="10" width="6" height="4" fill="#D8A95A" />
    </svg>
  );
}

export function DoubloonIconSvg({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="#C7974F" stroke="#5A3F16" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="6" fill="none" stroke="#E8CB8B" strokeWidth="1.1" />
      <path d="M12 8 L13.5 11.5 L17 12 L13.5 12.5 L12 16 L10.5 12.5 L7 12 L10.5 11.5 Z" fill="#5A3F16" />
    </svg>
  );
}

export function CompassRoseSvg({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <circle cx="50" cy="50" r="44" fill="none" stroke="#6E4E21" strokeWidth="1.4" strokeDasharray="3 3" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <polygon
          key={deg}
          points="50,8 55,44 50,50 45,44"
          fill={deg % 90 === 0 ? '#6E4E21' : '#8E6B38'}
          transform={`rotate(${deg} 50 50)`}
        />
      ))}
      <circle cx="50" cy="50" r="6" fill="#D8C49B" stroke="#4A3316" strokeWidth="1.6" />
    </svg>
  );
}
