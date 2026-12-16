import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const QUESTIONS_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/questions');
export const BRANDING_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/branding');

export function ensureUploadDir(): void {
  if (!fs.existsSync(QUESTIONS_UPLOAD_DIR)) {
    fs.mkdirSync(QUESTIONS_UPLOAD_DIR, { recursive: true });
  }
  if (!fs.existsSync(BRANDING_UPLOAD_DIR)) {
    fs.mkdirSync(BRANDING_UPLOAD_DIR, { recursive: true });
  }
}

export function sanitizeSvg(rawSvg: string): string {
  if (!rawSvg || rawSvg.includes('\0')) {
    throw new Error('Conteúdo SVG inválido.');
  }

  let svg = rawSvg.trim();

  // Strip XML declarations, DOCTYPE, and ENTITY (prevents XXE / entity expansion)
  svg = svg.replace(/<\?xml[\s\S]*?\?>/gi, '');
  svg = svg.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
  svg = svg.replace(/<!ENTITY[\s\S]*?>/gi, '');
  svg = svg.replace(/<!--[\s\S]*?-->/g, '');

  // Must start/contain an <svg ...> root and closing </svg>
  if (!/<svg[\s>]/i.test(svg) || !/<\/svg\s*>/i.test(svg)) {
    throw new Error('Arquivo SVG malformado: tag <svg> não encontrada.');
  }

  // Strip dangerous tags and their bodies
  const dangerousPairedTags = [
    'script',
    'foreignObject',
    'iframe',
    'object',
    'embed',
    'applet',
    'audio',
    'video',
    'style',
  ];
  for (const tag of dangerousPairedTags) {
    const pairedRe = new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
    svg = svg.replace(pairedRe, '');
    const selfClosingRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    svg = svg.replace(selfClosingRe, '');
  }

  // Strip self-closing/void dangerous tags
  const dangerousSingleTags = ['meta', 'link', 'base', 'animate', 'set', 'animateTransform', 'handler'];
  for (const tag of dangerousSingleTags) {
    const re = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    svg = svg.replace(re, '');
  }

  // Strip all inline event handlers (onload, onclick, onerror, etc.)
  svg = svg.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript:, vbscript:, or data:text/html URIs in attributes
  svg = svg.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^"]*"|'\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^']*')/gi,
    ''
  );
  svg = svg.replace(/\s+src\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');

  // Strip dangerous css url(...) or expression(...)
  svg = svg.replace(/url\s*\(\s*['"]?\s*(?:javascript:|data:|https?:|\/\/)[^)]*\)/gi, 'none');
  svg = svg.replace(/expression\s*\([^)]*\)/gi, '');

  // Final check: must still have valid <svg>...</svg> and no residual <script or javascript:
  if (
    !/<svg[\s>]/i.test(svg) ||
    !/<\/svg\s*>/i.test(svg) ||
    /<script/i.test(svg) ||
    /javascript\s*:/i.test(svg)
  ) {
    throw new Error('SVG rejeitado pela validação de segurança.');
  }

  return svg.trim();
}

export interface ValidatedImageResult {
  url: string;
  filename: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml';
  size: number;
}

function detectImageType(buffer: Buffer): 'png' | 'jpeg' | 'webp' | 'svg' | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  // SVG: text XML containing <svg
  if (!buffer.includes(0x00)) {
    const asText = buffer.toString('utf8').trim();
    if (/<svg[\s>]/i.test(asText) && /<\/svg\s*>/i.test(asText)) {
      return 'svg';
    }
  }

  return null;
}

export function validateAndSaveUploadedImage(
  buffer: Buffer,
  target: 'questions' | 'branding' = 'questions'
): ValidatedImageResult {
  if (!buffer || buffer.length === 0) {
    throw new Error('Arquivo de imagem vazio.');
  }

  if (buffer.length > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('A imagem excede o limite máximo de 2 MB.');
  }

  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error('Formato de imagem inválido. Envie apenas PNG, JPEG, WebP ou SVG válido.');
  }

  ensureUploadDir();

  let dataToWrite = buffer;
  let ext = '';
  let mimeType: ValidatedImageResult['mimeType'];

  if (detected === 'png') {
    ext = '.png';
    mimeType = 'image/png';
  } else if (detected === 'jpeg') {
    ext = '.jpg';
    mimeType = 'image/jpeg';
  } else if (detected === 'webp') {
    ext = '.webp';
    mimeType = 'image/webp';
  } else {
    const sanitized = sanitizeSvg(buffer.toString('utf8'));
    dataToWrite = Buffer.from(sanitized, 'utf8');
    ext = '.svg';
    mimeType = 'image/svg+xml';
  }

  const randomName = `${crypto.randomBytes(16).toString('hex')}${ext}`;
  const destDir = target === 'branding' ? BRANDING_UPLOAD_DIR : QUESTIONS_UPLOAD_DIR;
  const fullPath = path.join(destDir, randomName);
  fs.writeFileSync(fullPath, dataToWrite);

  return {
    url: `/uploads/${target}/${randomName}`,
    filename: randomName,
    mimeType,
    size: dataToWrite.length,
  };
}

export function saveSanitizedSvgString(rawSvg: string, fixedFilename?: string): string {
  ensureUploadDir();
  const sanitized = sanitizeSvg(rawSvg);
  const filename = fixedFilename || `${crypto.randomBytes(16).toString('hex')}.svg`;
  const safeName = path.basename(filename);
  const fullPath = path.join(QUESTIONS_UPLOAD_DIR, safeName);
  fs.writeFileSync(fullPath, sanitized, 'utf8');
  return `/uploads/questions/${safeName}`;
}

export function duplicateLocalImageUrl(imageUrl: string | null): string | null {
  if (!imageUrl || !imageUrl.startsWith('/uploads/questions/')) {
    return imageUrl;
  }
  const srcName = path.basename(imageUrl);
  const srcPath = path.join(QUESTIONS_UPLOAD_DIR, srcName);
  if (!fs.existsSync(srcPath)) {
    return imageUrl;
  }
  const ext = path.extname(srcName) || '.svg';
  const newName = `${crypto.randomBytes(16).toString('hex')}${ext}`;
  fs.copyFileSync(srcPath, path.join(QUESTIONS_UPLOAD_DIR, newName));
  return `/uploads/questions/${newName}`;
}
