import React from 'react';

interface VisualCell {
  question?: boolean;
  shape?: 'circle' | 'square' | 'triangle' | 'diamond' | 'dots' | 'lshape';
  rotation?: number;
  flipX?: boolean;
  fill?: 'solid' | 'outline' | 'striped';
  color?: 'navy' | 'violet';
  count?: number;
}

export interface VisualData {
  type: 'matrix3x3' | 'sequence' | 'clock' | 'cube3x3';
  cells?: VisualCell[];
  hour?: number;
  minute?: number;
}

function renderCellSvg(cell: VisualCell, idx: number) {
  if (cell.question) {
    return (
      <div
        key={idx}
        className="flex aspect-square items-center justify-center rounded-xl border-2 border-dashed border-violet-400 bg-violet-50/70 text-2xl font-extrabold text-violet-700"
      >
        ?
      </div>
    );
  }

  const strokeColor = cell.color === 'navy' ? '#0F172A' : '#7C3AED';
  const fillVal =
    cell.fill === 'outline'
      ? 'none'
      : cell.fill === 'striped'
      ? `url(#stripe-${idx})`
      : strokeColor;

  if (cell.shape === 'dots') {
    const count = cell.count || 1;
    const positions: Record<number, Array<[number, number]>> = {
      1: [[50, 50]],
      2: [[32, 50], [68, 50]],
      3: [[50, 28], [30, 68], [70, 68]],
      4: [[32, 32], [68, 32], [32, 68], [68, 68]],
      5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    };
    const pts = positions[count] || positions[1];
    return (
      <div
        key={idx}
        className="flex aspect-square items-center justify-center rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
      >
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {pts.map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r="10.5" fill={strokeColor} />
          ))}
        </svg>
      </div>
    );
  }

  const transforms: string[] = [];
  if (cell.rotation) transforms.push(`rotate(${cell.rotation} 50 50)`);
  if (cell.flipX) transforms.push('translate(100 0) scale(-1 1)');

  return (
    <div
      key={idx}
      className="flex aspect-square items-center justify-center rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
    >
      <svg viewBox="0 0 100 100" className="h-full w-full">
        <defs>
          <pattern
            id={`stripe-${idx}`}
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="10" stroke={strokeColor} strokeWidth="5" />
          </pattern>
        </defs>
        <g transform={transforms.join(' ')}>
          {cell.shape === 'circle' && (
            <circle cx="50" cy="50" r="28" fill={fillVal} stroke={strokeColor} strokeWidth="6" />
          )}
          {cell.shape === 'square' && (
            <rect
              x="22"
              y="22"
              width="56"
              height="56"
              rx="6"
              fill={fillVal}
              stroke={strokeColor}
              strokeWidth="6"
            />
          )}
          {cell.shape === 'triangle' && (
            <polygon
              points="50,18 82,78 18,78"
              fill={fillVal}
              stroke={strokeColor}
              strokeWidth="6"
              strokeLinejoin="round"
            />
          )}
          {cell.shape === 'diamond' && (
            <polygon
              points="50,16 84,50 50,84 16,50"
              fill={fillVal}
              stroke={strokeColor}
              strokeWidth="6"
              strokeLinejoin="round"
            />
          )}
          {cell.shape === 'lshape' && (
            <path
              d="M30 20 H48 V64 H74 V80 H30 Z"
              fill={fillVal}
              stroke={strokeColor}
              strokeWidth="5"
              strokeLinejoin="round"
            />
          )}
        </g>
      </svg>
    </div>
  );
}

export function QuestionVisual({ data }: { data: VisualData | null | undefined }) {
  if (!data) return null;

  if (data.type === 'matrix3x3' && data.cells) {
    return (
      <div className="mx-auto my-5 max-w-[260px] rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 sm:max-w-[290px]">
        <div className="grid grid-cols-3 gap-2.5">
          {data.cells.map((cell, idx) => renderCellSvg(cell, idx))}
        </div>
      </div>
    );
  }

  if (data.type === 'sequence' && data.cells) {
    const cols = data.cells.length;
    return (
      <div className="mx-auto my-5 max-w-md rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
        <div
          className="grid items-center gap-2 sm:gap-3"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {data.cells.map((cell, idx) => renderCellSvg(cell, idx))}
        </div>
      </div>
    );
  }

  if (data.type === 'clock') {
    const hour = data.hour ?? 3;
    const minute = data.minute ?? 0;
    const hourAngle = (hour % 12) * 30 + minute * 0.5;
    const minuteAngle = minute * 6;
    return (
      <div className="mx-auto my-5 flex max-w-[200px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <svg viewBox="0 0 120 120" className="h-36 w-36">
          <circle cx="60" cy="60" r="52" fill="#FFFFFF" stroke="#0F172A" strokeWidth="4" />
          {Array.from({ length: 12 }).map((_, i) => (
            <line
              key={i}
              x1="60"
              y1="14"
              x2="60"
              y2={i % 3 === 0 ? '22' : '18'}
              stroke="#64748B"
              strokeWidth={i % 3 === 0 ? '3' : '1.5'}
              transform={`rotate(${i * 30} 60 60)`}
            />
          ))}
          <line
            x1="60"
            y1="60"
            x2="60"
            y2="24"
            stroke="#7C3AED"
            strokeWidth="3.5"
            strokeLinecap="round"
            transform={`rotate(${minuteAngle} 60 60)`}
          />
          <line
            x1="60"
            y1="60"
            x2="60"
            y2="34"
            stroke="#0F172A"
            strokeWidth="5"
            strokeLinecap="round"
            transform={`rotate(${hourAngle} 60 60)`}
          />
          <circle cx="60" cy="60" r="4.5" fill="#7C3AED" />
        </svg>
      </div>
    );
  }

  if (data.type === 'cube3x3') {
    return (
      <div className="mx-auto my-5 flex max-w-[220px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <svg viewBox="0 0 160 150" className="h-36 w-40">
          {/* Top face */}
          <polygon points="80,14 140,46 80,78 20,46" fill="#A78BFA" stroke="#0F172A" strokeWidth="2.2" />
          {/* Left face */}
          <polygon points="20,46 80,78 80,136 20,104" fill="#7C3AED" stroke="#0F172A" strokeWidth="2.2" />
          {/* Right face */}
          <polygon points="80,78 140,46 140,104 80,136" fill="#5B21B6" stroke="#0F172A" strokeWidth="2.2" />
          {/* Grid lines top */}
          <line x1="40" y1="35" x2="100" y2="67" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="60" y1="25" x2="120" y2="57" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="40" y1="57" x2="100" y2="25" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="60" y1="67" x2="120" y2="35" stroke="#0F172A" strokeWidth="1.5" />
          {/* Grid lines left */}
          <line x1="40" y1="57" x2="40" y2="115" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="60" y1="67" x2="60" y2="125" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="20" y1="65" x2="80" y2="97" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="20" y1="85" x2="80" y2="117" stroke="#0F172A" strokeWidth="1.5" />
          {/* Grid lines right */}
          <line x1="100" y1="67" x2="100" y2="125" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="120" y1="57" x2="120" y2="115" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="80" y1="97" x2="140" y2="65" stroke="#0F172A" strokeWidth="1.5" />
          <line x1="80" y1="117" x2="140" y2="85" stroke="#0F172A" strokeWidth="1.5" />
        </svg>
      </div>
    );
  }

  return null;
}
