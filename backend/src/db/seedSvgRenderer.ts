import { saveSanitizedSvgString } from '../services/imageUpload';

export type ColorKey = 'navy' | 'violet' | 'slate';
export type FillStyle = 'solid' | 'outline' | 'striped';

export interface TileSpec {
  questionMark?: boolean;
  shape?:
    | 'circle'
    | 'square'
    | 'triangle'
    | 'diamond'
    | 'hexagon'
    | 'arrow'
    | 'lshape'
    | 'fshape'
    | 'flag'
    | 'cross'
    | 'vbar'
    | 'hbar'
    | 'ring'
    | 'dot'
    | 'bullseye'
    | 'square_cross'
    | 'square_dot'
    | 'circle_cross'
    | 'dots'
    | 'bars'
    | 'quad_dots'
    | 'tri_dots'
    | 'clock'
    | 'paper_fold';
  color?: ColorKey;
  fill?: FillStyle;
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
  scale?: number;
  count?: number;
  orientation?: 'vertical' | 'horizontal' | 'diagonal';
  quads?: Array<'TL' | 'TR' | 'BL' | 'BR'>;
  hour?: number;
  minute?: number;
  cutVariant?: 'fold_preview' | 'center_circle' | 'edge_notches' | 'diamond_hole' | 'corner_holes';
}

const COLORS: Record<ColorKey, string> = {
  navy: '#0F172A',
  violet: '#7C3AED',
  slate: '#64748B',
};

function renderTileInner(spec: TileSpec, uid: string): { defs: string; body: string } {
  if (spec.questionMark) {
    return {
      defs: '',
      body: `
        <rect x="4" y="4" width="92" height="92" rx="14" fill="#F5F3FF" stroke="#7C3AED" stroke-width="3" stroke-dasharray="7 5"/>
        <text x="50" y="64" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="42" font-weight="800" fill="#7C3AED">?</text>
      `,
    };
  }

  const c = COLORS[spec.color || 'violet'];
  const fillStyle = spec.fill || 'solid';
  const defs =
    fillStyle === 'striped'
      ? `<pattern id="st-${uid}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
           <line x1="0" y1="0" x2="0" y2="9" stroke="${c}" stroke-width="4.5"/>
         </pattern>`
      : '';
  const fillVal =
    fillStyle === 'outline' ? 'none' : fillStyle === 'striped' ? `url(#st-${uid})` : c;

  const transforms: string[] = [];
  if (spec.rotation) transforms.push(`rotate(${spec.rotation} 50 50)`);
  if (spec.flipX) transforms.push('translate(100 0) scale(-1 1)');
  if (spec.flipY) transforms.push('translate(0 100) scale(1 -1)');
  if (spec.scale && spec.scale !== 1) {
    const s = spec.scale;
    const t = 50 * (1 - s);
    transforms.push(`translate(${t} ${t}) scale(${s})`);
  }
  const gOpen = transforms.length ? `<g transform="${transforms.join(' ')}">` : '<g>';

  let inner = '';
  switch (spec.shape) {
    case 'circle':
      inner = `<circle cx="50" cy="50" r="28" fill="${fillVal}" stroke="${c}" stroke-width="5.5"/>`;
      break;
    case 'square':
      inner = `<rect x="22" y="22" width="56" height="56" rx="6" fill="${fillVal}" stroke="${c}" stroke-width="5.5"/>`;
      break;
    case 'triangle':
      inner = `<polygon points="50,18 82,78 18,78" fill="${fillVal}" stroke="${c}" stroke-width="5.5" stroke-linejoin="round"/>`;
      break;
    case 'diamond':
      inner = `<polygon points="50,16 84,50 50,84 16,50" fill="${fillVal}" stroke="${c}" stroke-width="5.5" stroke-linejoin="round"/>`;
      break;
    case 'hexagon':
      inner = `<polygon points="50,16 80,33 80,67 50,84 20,67 20,33" fill="${fillVal}" stroke="${c}" stroke-width="5.5" stroke-linejoin="round"/>`;
      break;
    case 'arrow':
      inner = `<polygon points="50,14 78,44 61,44 61,84 39,84 39,44 22,44" fill="${fillVal}" stroke="${c}" stroke-width="4.5" stroke-linejoin="round"/>`;
      break;
    case 'lshape':
      inner = `<path d="M28 18 H48 V62 H76 V80 H28 Z" fill="${fillVal}" stroke="${c}" stroke-width="4.5" stroke-linejoin="round"/>`;
      break;
    case 'fshape':
      inner = `<path d="M28 18 H74 V33 H45 V46 H66 V60 H45 V82 H28 Z" fill="${fillVal}" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>`;
      break;
    case 'flag':
      inner = `
        <line x1="30" y1="18" x2="30" y2="82" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
        <polygon points="30,20 76,34 30,52" fill="${fillVal}" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="30" cy="82" r="5" fill="${c}"/>
      `;
      break;
    case 'vbar':
      inner = `<line x1="50" y1="20" x2="50" y2="80" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`;
      break;
    case 'hbar':
      inner = `<line x1="20" y1="50" x2="80" y2="50" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`;
      break;
    case 'cross':
      inner = `
        <line x1="50" y1="20" x2="50" y2="80" stroke="${c}" stroke-width="8" stroke-linecap="round"/>
        <line x1="20" y1="50" x2="80" y2="50" stroke="${c}" stroke-width="8" stroke-linecap="round"/>
      `;
      break;
    case 'ring':
      inner = `<circle cx="50" cy="50" r="28" fill="none" stroke="${c}" stroke-width="6"/>`;
      break;
    case 'dot':
      inner = `<circle cx="50" cy="50" r="10" fill="${c}"/>`;
      break;
    case 'bullseye':
      inner = `
        <circle cx="50" cy="50" r="28" fill="none" stroke="${c}" stroke-width="6"/>
        <circle cx="50" cy="50" r="10" fill="${c}"/>
      `;
      break;
    case 'square_cross':
      inner = `
        <rect x="22" y="22" width="56" height="56" rx="6" fill="none" stroke="${c}" stroke-width="5.5"/>
        <line x1="50" y1="32" x2="50" y2="68" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
        <line x1="32" y1="50" x2="68" y2="50" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
      `;
      break;
    case 'square_dot':
      inner = `
        <rect x="22" y="22" width="56" height="56" rx="6" fill="none" stroke="${c}" stroke-width="5.5"/>
        <circle cx="50" cy="50" r="10" fill="${c}"/>
      `;
      break;
    case 'circle_cross':
      inner = `
        <circle cx="50" cy="50" r="28" fill="none" stroke="${c}" stroke-width="5.5"/>
        <line x1="50" y1="32" x2="50" y2="68" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
        <line x1="32" y1="50" x2="68" y2="50" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
      `;
      break;
    case 'dots': {
      const count = spec.count || 1;
      const posMap: Record<number, Array<[number, number]>> = {
        1: [[50, 50]],
        2: [[32, 50], [68, 50]],
        3: [[50, 28], [30, 68], [70, 68]],
        4: [[32, 32], [68, 32], [32, 68], [68, 68]],
        5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
        6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]],
      };
      inner = (posMap[count] || posMap[1])
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9.5" fill="${c}"/>`)
        .join('');
      break;
    }
    case 'bars': {
      const n = spec.count || 1;
      const orient = spec.orientation || 'vertical';
      const offsets = n === 1 ? [50] : n === 2 ? [36, 64] : [26, 50, 74];
      const lines = offsets
        .map((p) => {
          if (orient === 'horizontal') {
            return `<line x1="20" y1="${p}" x2="80" y2="${p}" stroke="${c}" stroke-width="7" stroke-linecap="round"/>`;
          }
          return `<line x1="${p}" y1="20" x2="${p}" y2="80" stroke="${c}" stroke-width="7" stroke-linecap="round"/>`;
        })
        .join('');
      inner =
        orient === 'diagonal'
          ? `<g transform="rotate(45 50 50)">${lines}</g>`
          : lines;
      break;
    }
    case 'quad_dots': {
      const quads = spec.quads || [];
      const coords: Record<string, [number, number]> = {
        TL: [32, 32],
        TR: [68, 32],
        BL: [32, 68],
        BR: [68, 68],
      };
      inner = `
        <rect x="16" y="16" width="68" height="68" rx="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="3"/>
        <line x1="50" y1="16" x2="50" y2="84" stroke="#CBD5E1" stroke-width="2.5"/>
        <line x1="16" y1="50" x2="84" y2="50" stroke="#CBD5E1" stroke-width="2.5"/>
        ${quads
          .map((q) => `<circle cx="${coords[q][0]}" cy="${coords[q][1]}" r="9.5" fill="${c}"/>`)
          .join('')}
      `;
      break;
    }
    case 'tri_dots': {
      const dotsCount = spec.count || 1;
      const dotXs = dotsCount === 1 ? [50] : dotsCount === 2 ? [37, 63] : [28, 50, 72];
      inner = `
        <polygon points="50,16 78,62 22,62" fill="${fillVal}" stroke="${c}" stroke-width="4.5" stroke-linejoin="round"/>
      `;
      const dotsOverlay = dotXs
        .map((x) => `<circle cx="${x}" cy="82" r="5.5" fill="#0F172A"/>`)
        .join('');
      return {
        defs,
        body: `<rect x="4" y="4" width="92" height="92" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2.5"/>
               ${gOpen}${inner}</g>${dotsOverlay}`,
      };
    }
    case 'clock': {
      const h = spec.hour ?? 3;
      const m = spec.minute ?? 0;
      const hAngle = (h % 12) * 30 + m * 0.5;
      const mAngle = m * 6;
      const ticks = Array.from({ length: 12 })
        .map(
          (_, i) =>
            `<line x1="50" y1="14" x2="50" y2="${i % 3 === 0 ? 21 : 18}" stroke="#64748B" stroke-width="${
              i % 3 === 0 ? 2.8 : 1.5
            }" transform="rotate(${i * 30} 50 50)"/>`
        )
        .join('');
      inner = `
        <circle cx="50" cy="50" r="38" fill="#FFFFFF" stroke="#0F172A" stroke-width="3.5"/>
        ${ticks}
        <line x1="50" y1="50" x2="50" y2="23" stroke="#7C3AED" stroke-width="3.2" stroke-linecap="round" transform="rotate(${mAngle} 50 50)"/>
        <line x1="50" y1="50" x2="50" y2="30" stroke="#0F172A" stroke-width="4.5" stroke-linecap="round" transform="rotate(${hAngle} 50 50)"/>
        <circle cx="50" cy="50" r="4" fill="#7C3AED"/>
      `;
      break;
    }
    case 'paper_fold': {
      const v = spec.cutVariant || 'center_circle';
      if (v === 'center_circle') {
        inner = `
          <rect x="18" y="18" width="64" height="64" rx="4" fill="#EDE9FE" stroke="#0F172A" stroke-width="3.5"/>
          <line x1="50" y1="18" x2="50" y2="82" stroke="#94A3B8" stroke-width="1.8" stroke-dasharray="4 3"/>
          <circle cx="50" cy="50" r="13" fill="#FFFFFF" stroke="#7C3AED" stroke-width="3"/>
        `;
      } else if (v === 'edge_notches') {
        inner = `
          <rect x="18" y="18" width="64" height="64" rx="4" fill="#EDE9FE" stroke="#0F172A" stroke-width="3.5"/>
          <circle cx="18" cy="50" r="11" fill="#FFFFFF" stroke="#7C3AED" stroke-width="3"/>
          <circle cx="82" cy="50" r="11" fill="#FFFFFF" stroke="#7C3AED" stroke-width="3"/>
        `;
      } else if (v === 'diamond_hole') {
        inner = `
          <rect x="18" y="18" width="64" height="64" rx="4" fill="#EDE9FE" stroke="#0F172A" stroke-width="3.5"/>
          <polygon points="50,35 65,50 50,65 35,50" fill="#FFFFFF" stroke="#7C3AED" stroke-width="3"/>
        `;
      } else {
        inner = `
          <rect x="18" y="18" width="64" height="64" rx="4" fill="#EDE9FE" stroke="#0F172A" stroke-width="3.5"/>
          <circle cx="30" cy="30" r="7" fill="#FFFFFF" stroke="#7C3AED" stroke-width="2.5"/>
          <circle cx="70" cy="30" r="7" fill="#FFFFFF" stroke="#7C3AED" stroke-width="2.5"/>
          <circle cx="30" cy="70" r="7" fill="#FFFFFF" stroke="#7C3AED" stroke-width="2.5"/>
          <circle cx="70" cy="70" r="7" fill="#FFFFFF" stroke="#7C3AED" stroke-width="2.5"/>
        `;
      }
      break;
    }
    default:
      inner = `<circle cx="50" cy="50" r="24" fill="${fillVal}" stroke="${c}" stroke-width="5"/>`;
  }

  return {
    defs,
    body: `<rect x="4" y="4" width="92" height="92" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2.5"/>
           ${gOpen}${inner}</g>`,
  };
}

export function saveTileSvg(filename: string, spec: TileSpec): string {
  const { defs, body } = renderTileInner(spec, filename.replace(/[^a-z0-9]/gi, ''));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="120" height="120">
    ${defs ? `<defs>${defs}</defs>` : ''}
    ${body}
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function saveMatrix3x3Svg(filename: string, cells: TileSpec[]): string {
  let allDefs = '';
  const cellGroups = cells.slice(0, 9).map((cell, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 14 + col * 108;
    const y = 14 + row * 108;
    const { defs, body } = renderTileInner(cell, `${filename.replace(/[^a-z0-9]/gi, '')}${idx}`);
    allDefs += defs;
    return `<g transform="translate(${x} ${y})">${body}</g>`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 344 344" width="344" height="344">
    ${allDefs ? `<defs>${allDefs}</defs>` : ''}
    <rect x="0" y="0" width="344" height="344" rx="20" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
    ${cellGroups.join('\n')}
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function saveSequenceSvg(filename: string, cells: TileSpec[]): string {
  let allDefs = '';
  const count = cells.length;
  const width = 16 + count * 108;
  const cellGroups = cells.map((cell, idx) => {
    const x = 12 + idx * 108;
    const { defs, body } = renderTileInner(cell, `${filename.replace(/[^a-z0-9]/gi, '')}${idx}`);
    allDefs += defs;
    return `<g transform="translate(${x} 14)">${body}</g>`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 128" width="${width}" height="128">
    ${allDefs ? `<defs>${allDefs}</defs>` : ''}
    <rect x="0" y="0" width="${width}" height="128" rx="18" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
    ${cellGroups.join('\n')}
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function saveMirrorPromptSvg(filename: string, spec: TileSpec): string {
  const { defs, body } = renderTileInner(spec, `${filename.replace(/[^a-z0-9]/gi, '')}m`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 128" width="260" height="128">
    ${defs ? `<defs>${defs}</defs>` : ''}
    <rect x="0" y="0" width="260" height="128" rx="18" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
    <g transform="translate(16 14)">${body}</g>
    <line x1="130" y1="14" x2="130" y2="114" stroke="#7C3AED" stroke-width="3.5" stroke-dasharray="7 5"/>
    <g transform="translate(144 14)">
      <rect x="4" y="4" width="92" height="92" rx="14" fill="#F5F3FF" stroke="#7C3AED" stroke-width="3" stroke-dasharray="7 5"/>
      <text x="50" y="64" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="42" font-weight="800" fill="#7C3AED">?</text>
    </g>
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function saveCube3x3Svg(filename: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 164" width="180" height="164">
    <rect x="0" y="0" width="180" height="164" rx="18" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
    <g transform="translate(10 6)">
      <polygon points="80,14 140,46 80,78 20,46" fill="#A78BFA" stroke="#0F172A" stroke-width="2.2"/>
      <polygon points="20,46 80,78 80,136 20,104" fill="#7C3AED" stroke="#0F172A" stroke-width="2.2"/>
      <polygon points="80,78 140,46 140,104 80,136" fill="#5B21B6" stroke="#0F172A" stroke-width="2.2"/>
      <line x1="40" y1="35" x2="100" y2="67" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="60" y1="25" x2="120" y2="57" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="40" y1="57" x2="100" y2="25" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="60" y1="67" x2="120" y2="35" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="40" y1="57" x2="40" y2="115" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="60" y1="67" x2="60" y2="125" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="20" y1="65" x2="80" y2="97" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="20" y1="85" x2="80" y2="117" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="100" y1="67" x2="100" y2="125" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="120" y1="57" x2="120" y2="115" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="80" y1="97" x2="140" y2="65" stroke="#0F172A" stroke-width="1.5"/>
      <line x1="80" y1="117" x2="140" y2="85" stroke="#0F172A" stroke-width="1.5"/>
    </g>
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function saveBlockStackSvg(filename: string): string {
  // 8 unit cubes: bottom layer 3x2 (6 cubes) + top layer 2 cubes at back-left
  const drawCube = (gx: number, gy: number, gz: number) => {
    const sx = 120 + (gx - gy) * 26;
    const sy = 96 + (gx + gy) * 14 - gz * 28;
    return `
      <polygon points="${sx},${sy - 14} ${sx + 26},${sy} ${sx},${sy + 14} ${sx - 26},${sy}" fill="#DDD6FE" stroke="#0F172A" stroke-width="2"/>
      <polygon points="${sx - 26},${sy} ${sx},${sy + 14} ${sx},${sy + 42} ${sx - 26},${sy + 28}" fill="#7C3AED" stroke="#0F172A" stroke-width="2"/>
      <polygon points="${sx},${sy + 14} ${sx + 26},${sy} ${sx + 26},${sy + 28} ${sx},${sy + 42}" fill="#4C1D95" stroke="#0F172A" stroke-width="2"/>
    `;
  };
  // Painter's order (back to front, bottom to top)
  const cubes = [
    drawCube(0, 0, 0),
    drawCube(1, 0, 0),
    drawCube(2, 0, 0),
    drawCube(0, 1, 0),
    drawCube(1, 1, 0),
    drawCube(2, 1, 0),
    drawCube(0, 0, 1),
    drawCube(1, 0, 1),
  ].join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180" width="240" height="180">
    <rect x="0" y="0" width="240" height="180" rx="18" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
    ${cubes}
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function savePaperFoldPromptSvg(filename: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 128" width="280" height="128">
    <rect x="0" y="0" width="280" height="128" rx="18" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
    <!-- Step 1: Square with fold line -->
    <rect x="20" y="24" width="80" height="80" rx="4" fill="#EDE9FE" stroke="#0F172A" stroke-width="3"/>
    <line x1="60" y1="18" x2="60" y2="110" stroke="#7C3AED" stroke-width="2.5" stroke-dasharray="5 4"/>
    <text x="122" y="70" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="800" fill="#64748B">→</text>
    <!-- Step 2: Folded half with semicircle cut on the fold (left edge) -->
    <rect x="156" y="24" width="40" height="80" rx="3" fill="#DDD6FE" stroke="#0F172A" stroke-width="3"/>
    <path d="M156 51 A13 13 0 0 1 156 77 Z" fill="#7C3AED" stroke="#0F172A" stroke-width="2"/>
    <text x="210" y="70" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="800" fill="#64748B">→</text>
    <text x="248" y="74" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="800" fill="#7C3AED">?</text>
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function saveCubeNetSvg(filename: string): string {
  const face = (x: number, y: number, label: string, highlight = false) => `
    <rect x="${x}" y="${y}" width="46" height="46" rx="6" fill="${highlight ? '#7C3AED' : '#FFFFFF'}" stroke="#0F172A" stroke-width="2.5"/>
    <text x="${x + 23}" y="${y + 30}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="800" fill="${highlight ? '#FFFFFF' : '#0F172A'}">${label}</text>
  `;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 220" width="210" height="220">
    <rect x="0" y="0" width="210" height="220" rx="18" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
    ${face(82, 16, 'A', true)}
    ${face(36, 62, 'B')}
    ${face(82, 62, 'C')}
    ${face(128, 62, 'D')}
    ${face(82, 108, 'E')}
    ${face(82, 154, 'F')}
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}

export function saveOddOneOutBannerSvg(filename: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 80" width="260" height="80">
    <rect x="0" y="0" width="260" height="80" rx="16" fill="#F5F3FF" stroke="#DDD6FE" stroke-width="2"/>
    <text x="130" y="34" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#0F172A">Compare as 4 alternativas</text>
    <text x="130" y="56" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="12" fill="#6D28D9">Apenas uma não pode ser obtida por rotação</text>
  </svg>`;
  return saveSanitizedSvgString(svg, filename);
}
