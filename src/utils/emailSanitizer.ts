import DOMPurify from 'dompurify';

export interface SanitizedEmailResult {
  html: string;
  blockedRemoteImages: number;
  blockedTrackingPixels: number;
  hadRemoteImages: boolean;
}

const TRACKING_URL_PATTERNS: RegExp[] = [
  /\/(open|track|pixel|beacon|t\.gif|o\.gif|spacer\.gif|1x1\.gif)(\/|\?|$)/i,
  /mailtrack\.io/i,
  /sendgrid\.net\/wf\/open/i,
  /list-manage\.com\/track\/open/i,
  /hubspot(email|links)?\.net\/e2t\/o/i,
  /constantcontact\.com\/.*\/o\.gif/i,
  /mandrillapp\.com\/track\/open/i,
  /mailgun\.(org|net)\/o\//i,
  /sparkpostmail\.com\/q\//i,
  /postmarkapp\.com\/.*\/open/i,
  /google-analytics\.com\/collect/i,
  /doubleclick\.net/i,
  /pixel\./i,
];

const SAFE_INLINE_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'text-align',
  'text-decoration',
  'vertical-align',
  'white-space',
  'letter-spacing',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-width',
  'border-style',
  'border-radius',
  'border-collapse',
  'width',
  'max-width',
  'min-width',
  'height',
  'max-height',
  'display',
  'list-style-type',
]);

function parseNumericDimension(val: string | null): number | null {
  if (!val) return null;
  const cleaned = val.trim().toLowerCase().replace(/px$/, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

function isLikelyTrackingPixel(img: HTMLImageElement, src: string): boolean {
  const widthAttr = parseNumericDimension(img.getAttribute('width'));
  const heightAttr = parseNumericDimension(img.getAttribute('height'));
  const styleWidth = parseNumericDimension(img.style?.width || null);
  const styleHeight = parseNumericDimension(img.style?.height || null);

  const w = widthAttr ?? styleWidth;
  const h = heightAttr ?? styleHeight;

  if ((w !== null && w <= 2) && (h !== null && h <= 2)) {
    return true;
  }
  if (w === 0 || h === 0) {
    return true;
  }
  if (img.style?.display === 'none' || img.style?.visibility === 'hidden' || img.style?.opacity === '0') {
    return true;
  }
  return TRACKING_URL_PATTERNS.some((rx) => rx.test(src));
}

function sanitizeInlineStyleAttribute(rawStyle: string): string {
  const declarations = rawStyle.split(';');
  const safeParts: string[] = [];

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();

    if (!SAFE_INLINE_STYLE_PROPS.has(prop)) continue;
    // Block url(), expression(), @import, javascript:, and behavior injections inside CSS
    if (/url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:/i.test(val)) {
      continue;
    }
    if (val.length > 250) continue;
    safeParts.push(`${prop}: ${val}`);
  }

  return safeParts.join('; ');
}

function isSafeLinkHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return true;
  try {
    const url = new URL(trimmed, 'https://example.invalid');
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export function sanitizeEmailHtml(
  rawHtml: string,
  options: {
    allowRemoteImages?: boolean;
    inlineImages?: Record<string, string>;
  } = {}
): SanitizedEmailResult {
  const allowRemoteImages = Boolean(options.allowRemoteImages);
  const inlineImages = options.inlineImages || {};

  if (!rawHtml || !rawHtml.trim()) {
    return {
      html: '',
      blockedRemoteImages: 0,
      blockedTrackingPixels: 0,
      hadRemoteImages: false,
    };
  }

  // First pass: DOMPurify strict sanitization removing scripts, iframes, forms, SVG, styles, event handlers
  const purified = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'frame',
      'frameset',
      'object',
      'embed',
      'applet',
      'form',
      'input',
      'button',
      'select',
      'textarea',
      'meta',
      'link',
      'base',
      'svg',
      'math',
      'audio',
      'video',
      'source',
      'canvas',
      'noscript',
    ],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onfocus',
      'formaction',
      'srcdoc',
      'background',
      'poster',
      'ping',
    ],
    ALLOW_DATA_ATTR: false,
  });

  // Second pass: DOM inspection for tracking pixel blocking, remote image control, cid: resolution, link hardening, style allowlist
  const parser = new DOMParser();
  const doc = parser.parseFromString(purified, 'text/html');

  let blockedRemoteImages = 0;
  let blockedTrackingPixels = 0;
  let hadRemoteImages = false;

  // Sanitize all inline styles and strip background images
  const styledEls = doc.body.querySelectorAll('[style]');
  styledEls.forEach((el) => {
    const rawStyle = el.getAttribute('style') || '';
    if (/url\s*\(/i.test(rawStyle)) {
      hadRemoteImages = true;
      blockedRemoteImages += 1;
    }
    const cleanStyle = sanitizeInlineStyleAttribute(rawStyle);
    if (cleanStyle) {
      el.setAttribute('style', cleanStyle);
    } else {
      el.removeAttribute('style');
    }
  });

  // Harden all anchor links
  const links = doc.body.querySelectorAll('a');
  links.forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (!isSafeLinkHref(href)) {
      a.removeAttribute('href');
    } else {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer nofollow');
    }
  });

  // Control all images: resolve cid:, always strip tracking pixels, block remote images by default
  const images = Array.from(doc.body.querySelectorAll('img'));
  images.forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    img.removeAttribute('srcset');
    img.removeAttribute('usemap');
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.setAttribute('loading', 'lazy');

    // Safe inline cid: attachment resolution
    if (src.toLowerCase().startsWith('cid:')) {
      const cidKey = src.slice(4).replace(/^<|>$/g, '').trim();
      const resolvedDataUri = inlineImages[cidKey];
      if (resolvedDataUri && /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(resolvedDataUri)) {
        img.setAttribute('src', resolvedDataUri);
        return;
      }
      img.remove();
      return;
    }

    // Safe embedded raster data URIs (never SVG)
    if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(src)) {
      return;
    }

    // Remote http(s) images
    if (/^https?:\/\//i.test(src)) {
      hadRemoteImages = true;

      // Always strip 1x1 / hidden / known tracking pixels even when remote images are enabled
      if (isLikelyTrackingPixel(img, src)) {
        blockedTrackingPixels += 1;
        img.remove();
        return;
      }

      if (!allowRemoteImages) {
        blockedRemoteImages += 1;
        const alt = (img.getAttribute('alt') || '').trim();
        if (alt) {
          const placeholder = doc.createElement('span');
          placeholder.textContent = `[Image blocked: ${alt.slice(0, 80)}]`;
          placeholder.setAttribute(
            'style',
            'display: inline-block; padding: 2px 8px; margin: 2px 0; border-radius: 6px; border: 1px dashed #cbd5e1; background-color: #f8fafc; color: #64748b; font-size: 11px;'
          );
          img.replaceWith(placeholder);
        } else {
          img.remove();
        }
        return;
      }

      // Remote image allowed by user
      img.setAttribute('style', `${img.getAttribute('style') || ''}; max-width: 100%; height: auto;`.trim());
      return;
    }

    // Any other unrecognized scheme is removed
    img.remove();
  });

  return {
    html: doc.body.innerHTML,
    blockedRemoteImages,
    blockedTrackingPixels,
    hadRemoteImages,
  };
}

export function sanitizeSignatureHtml(rawHtml: string): string {
  return DOMPurify.sanitize(rawHtml || '', {
    ALLOWED_TAGS: ['b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'span', 'a', 'hr'],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'style'],
    ALLOW_DATA_ATTR: false,
  });
}

// ==========================================
// EMAIL ADDRESS & THREADING HELPERS
// ==========================================

export function extractEmailAddress(raw: string): string {
  const str = String(raw || '').trim();
  const angleMatch = str.match(/<([^>]+)>/);
  if (angleMatch && angleMatch[1]) {
    return angleMatch[1].trim().toLowerCase();
  }
  const emailMatch = str.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/);
  return emailMatch ? emailMatch[0].trim().toLowerCase() : str.toLowerCase();
}

export function extractDisplayName(raw: string): string {
  const str = String(raw || '').trim();
  const angleMatch = str.match(/^"?([^"<]+?)"?\s*<[^>]+>$/);
  if (angleMatch && angleMatch[1]?.trim()) {
    return angleMatch[1].trim();
  }
  return str;
}

export function parseAddressList(headerValue: string): string[] {
  if (!headerValue) return [];
  const results: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < headerValue.length; i += 1) {
    const ch = headerValue[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === ',' && !inQuotes) {
      if (current.trim()) results.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) results.push(current.trim());
  return results;
}

export function buildReplyAllRecipients(params: {
  myEmail: string;
  from: string;
  replyTo?: string;
  to: string;
  cc?: string;
}): { to: string; cc: string } {
  const myNorm = params.myEmail.trim().toLowerCase();
  const seen = new Set<string>();
  const toList: string[] = [];
  const ccList: string[] = [];

  const primaryReplyTarget = (params.replyTo || '').trim() || params.from;
  for (const addr of parseAddressList(primaryReplyTarget)) {
    const email = extractEmailAddress(addr);
    if (!email || email === myNorm || seen.has(email)) continue;
    seen.add(email);
    toList.push(addr);
  }

  for (const addr of parseAddressList(params.to)) {
    const email = extractEmailAddress(addr);
    if (!email || email === myNorm || seen.has(email)) continue;
    seen.add(email);
    if (toList.length === 0) {
      toList.push(addr);
    } else {
      ccList.push(addr);
    }
  }

  for (const addr of parseAddressList(params.cc || '')) {
    const email = extractEmailAddress(addr);
    if (!email || email === myNorm || seen.has(email)) continue;
    seen.add(email);
    ccList.push(addr);
  }

  // Fallback if replying to own sent email
  if (toList.length === 0 && params.to) {
    toList.push(...parseAddressList(params.to));
  }

  return {
    to: toList.join(', '),
    cc: ccList.join(', '),
  };
}

export function formatSubjectPrefix(subject: string, prefix: 'Re:' | 'Fwd:'): string {
  const clean = (subject || '(No subject)').trim();
  const rx = prefix === 'Re:' ? /^re:\s*/i : /^(fwd?|fw):\s*/i;
  return rx.test(clean) ? clean : `${prefix} ${clean}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function plainTextToSafeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r\n|\r|\n/g, '<br />');
}
