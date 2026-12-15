interface WindCompassProps {
  shipYaw: number;
  headingDeg: number;
  windAngleRad: number;
  windStrength: number;
  pointOfSailFactor: number;
}

const TICKS_32 = Array.from({ length: 32 }, (_, i) => i * 11.25);
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

function getCardinal(deg: number): string {
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return CARDINALS[idx];
}

export function WindCompass({
  shipYaw,
  headingDeg,
  windAngleRad,
  windStrength,
  pointOfSailFactor,
}: WindCompassProps) {
  const shipDeg = -(shipYaw * 180) / Math.PI;
  const windDeg = -(windAngleRad * 180) / Math.PI;
  const windDisplayDeg = Math.round(((windDeg % 360) + 360) % 360);
  const effPct = Math.round(pointOfSailFactor * 100);
  const roundedHeading = Math.round(headingDeg) % 360;
  const knotsWind = (windStrength * 14).toFixed(0);

  const sailLabel =
    effPct < 45
      ? 'In Irons'
      : effPct < 85
        ? 'Close-Hauled'
        : effPct <= 102
          ? 'Beam Reach'
          : 'Tailwind';

  const effColor =
    effPct < 55
      ? 'text-[#913F38]'
      : effPct > 102
        ? 'text-[#2B594F]'
        : 'text-[#5C411C]';

  return (
    <div className="flex items-center gap-2.5">
      {/* Left Brass Label: Ship Heading */}
      <div className="bt-brass-plate hidden px-2.5 py-1 text-right text-[10px] tabular-nums sm:block">
        <div className="font-bold uppercase tracking-wider text-[#4A3214]">Heading</div>
        <div className="font-pirate text-xs font-extrabold text-[#1B1208]">
          {String(roundedHeading).padStart(3, '0')}° {getCardinal(roundedHeading)}
        </div>
      </div>

      {/* Central Antique Brass & Aged Ivory Dial Instrument */}
      <div className="bt-brass-bezel relative h-[86px] w-[86px] shrink-0 p-1.5">
        {/* 4 Slotted Brass Mounting Screws */}
        <span className="absolute left-2 top-2 h-1.5 w-1.5 rounded-full bg-[#3D290F]" />
        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#3D290F]" />
        <span className="absolute bottom-2 left-2 h-1.5 w-1.5 rounded-full bg-[#3D290F]" />
        <span className="absolute bottom-2 right-2 h-1.5 w-1.5 rounded-full bg-[#3D290F]" />

        <svg viewBox="0 0 120 120" className="h-full w-full" aria-label="Antique Maritime Compass">
          {/* Aged Ivory Dial */}
          <circle cx="60" cy="60" r="55" fill="#E6D8B8" stroke="#6E4E21" strokeWidth="2.2" />
          <circle cx="60" cy="60" r="46" fill="none" stroke="#8A6430" strokeWidth="0.9" strokeOpacity="0.6" />
          <circle cx="60" cy="60" r="30" fill="none" stroke="#8A6430" strokeWidth="0.7" strokeDasharray="2 2" />

          {/* 32 Mariner Compass Ticks */}
          {TICKS_32.map((deg, idx) => (
            <line
              key={deg}
              x1="60"
              y1="6"
              x2="60"
              y2={idx % 4 === 0 ? '13' : idx % 2 === 0 ? '11' : '9'}
              stroke={idx % 4 === 0 ? '#2B1D10' : '#7A5B31'}
              strokeWidth={idx % 4 === 0 ? '1.8' : '0.9'}
              transform={`rotate(${deg} 60 60)`}
            />
          ))}

          {/* Engraved 8-point Directions */}
          <text x="60" y="22" textAnchor="middle" fill="#8B2620" fontSize="9.5" fontWeight="800" fontFamily="Cinzel, serif">N</text>
          <text x="86" y="34" textAnchor="middle" fill="#4A3316" fontSize="6.5" fontWeight="700">NE</text>
          <text x="100" y="63" textAnchor="middle" fill="#2B1D10" fontSize="8.5" fontWeight="700" fontFamily="Cinzel, serif">E</text>
          <text x="86" y="90" textAnchor="middle" fill="#4A3316" fontSize="6.5" fontWeight="700">SE</text>
          <text x="60" y="104" textAnchor="middle" fill="#2B1D10" fontSize="8.5" fontWeight="700" fontFamily="Cinzel, serif">S</text>
          <text x="34" y="90" textAnchor="middle" fill="#4A3316" fontSize="6.5" fontWeight="700">SW</text>
          <text x="20" y="63" textAnchor="middle" fill="#2B1D10" fontSize="8.5" fontWeight="700" fontFamily="Cinzel, serif">W</text>
          <text x="34" y="34" textAnchor="middle" fill="#4A3316" fontSize="6.5" fontWeight="700">NW</text>

          {/* Subtle Central Rose Star */}
          {[0, 90, 180, 270].map((deg) => (
            <polygon
              key={deg}
              points="60,36 64,56 60,60 56,56"
              fill="#B99C6B"
              transform={`rotate(${deg} 60 60)`}
            />
          ))}

          {/* Wind Direction Vane (Sea-green / Teal Pennant on Outer Track) */}
          <g style={{ transform: `rotate(${windDeg}deg)`, transformOrigin: '60px 60px' }}>
            <line x1="60" y1="92" x2="60" y2="25" stroke="#2D6A5E" strokeWidth="2.4" strokeLinecap="round" />
            <polygon points="60,15 53,28 60,25 67,28" fill="#2D6A5E" stroke="#16352F" strokeWidth="1" />
          </g>

          {/* Ship Heading Needle (Blued-Iron & Crimson North Tip) */}
          <g style={{ transform: `rotate(${shipDeg}deg)`, transformOrigin: '60px 60px' }}>
            <polygon points="60,24 55,60 65,60" fill="#8B2620" stroke="#1E150F" strokeWidth="1" />
            <polygon points="60,92 55,60 65,60" fill="#26343A" stroke="#1E150F" strokeWidth="1" />
          </g>

          <circle cx="60" cy="60" r="5" fill="#A77B3C" stroke="#2B1D10" strokeWidth="1.5" />
          <circle cx="60" cy="60" r="1.8" fill="#E6D8B8" />
        </svg>
      </div>

      {/* Right Parchment Tag: Wind & Point-of-Sail */}
      <div className="bt-parchment-sheet hidden px-2.5 py-1 text-[10px] tabular-nums sm:block">
        <div className="font-bold uppercase tracking-wider text-[#5C4630]">
          Wind {getCardinal(windDisplayDeg)} • {knotsWind} kt
        </div>
        <div className={`font-pirate text-[11px] font-bold ${effColor}`}>
          {sailLabel} ({effPct}%)
        </div>
      </div>
    </div>
  );
}
