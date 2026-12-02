import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import type {
  DynamicTableData,
  ParsedPptxDocument,
  ParsedPptxSlide,
  PptxDiagramConnection,
  PptxDiagramNode,
} from '../src/types/workflow.ts';

const VIEWPORT_WIDTH = 960;

const ARRAY_TAGS = new Set([
  'p:sp',
  'p:cxnSp',
  'p:grpSp',
  'p:pic',
  'p:graphicFrame',
  'p:sldId',
  'a:p',
  'a:r',
  'a:tr',
  'a:tc',
  'a:avLst',
  'a:gd',
  'Relationship',
]);

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  isArray: (tagName) => ARRAY_TAGS.has(tagName),
  trimValues: false,
});

interface ThemePalette {
  [key: string]: string;
}

interface TransformBox {
  x: number;
  y: number;
  w: number;
  h: number;
  rotDeg: number;
  flipH: boolean;
  flipV: boolean;
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function emuToPx(emu: number | string | undefined, scale: number): number {
  const num = typeof emu === 'string' ? parseFloat(emu) : Number(emu ?? 0);
  if (!Number.isFinite(num)) return 0;
  return num * scale;
}

function resolveColorNode(
  colorParent: any,
  themePalette: ThemePalette,
  fallback?: string
): string | undefined {
  if (!colorParent || typeof colorParent !== 'object') return fallback;

  if (colorParent['a:srgbClr']) {
    const val = colorParent['a:srgbClr']['@_val'];
    if (typeof val === 'string' && /^[0-9A-Fa-f]{6}$/.test(val)) {
      return `#${val}`;
    }
  }

  if (colorParent['a:schemeClr']) {
    const schemeKey = colorParent['a:schemeClr']['@_val'];
    const mapped =
      schemeKey === 'tx1'
        ? themePalette.dk1
        : schemeKey === 'tx2'
          ? themePalette.dk2
          : schemeKey === 'bg1'
            ? themePalette.lt1
            : schemeKey === 'bg2'
              ? themePalette.lt2
              : themePalette[schemeKey];
    if (mapped) return mapped;
  }

  if (colorParent['a:prstClr']) {
    const preset = colorParent['a:prstClr']['@_val'];
    const presetMap: Record<string, string> = {
      black: '#000000',
      white: '#FFFFFF',
      red: '#DC2626',
      blue: '#2563EB',
      green: '#16A34A',
      yellow: '#EAB308',
      gray: '#64748B',
      dkGray: '#334155',
      ltGray: '#CBD5E1',
    };
    if (preset && presetMap[preset]) return presetMap[preset];
  }

  return fallback;
}

function extractParagraphText(txBody: any): {
  text: string;
  lines: string[];
  textColor?: string;
  fontSizePx?: number;
  align?: 'left' | 'center' | 'right';
} {
  if (!txBody) return { text: '', lines: [] };
  const paragraphs = asArray(txBody['a:p']);
  const lines: string[] = [];
  let textColor: string | undefined;
  let fontSizePx: number | undefined;
  let align: 'left' | 'center' | 'right' | undefined;

  for (const p of paragraphs) {
    const pAlign = p?.['a:pPr']?.['@_algn'];
    if (!align && pAlign) {
      if (pAlign === 'ctr') align = 'center';
      else if (pAlign === 'r') align = 'right';
      else align = 'left';
    }

    const runs = asArray(p['a:r']);
    let line = '';
    for (const r of runs) {
      const tVal = r['a:t'];
      if (typeof tVal === 'string') {
        line += tVal;
      } else if (typeof tVal === 'number') {
        line += String(tVal);
      } else if (tVal && typeof tVal === 'object' && '#text' in tVal) {
        line += String(tVal['#text'] ?? '');
      }

      const rPr = r['a:rPr'];
      if (rPr) {
        if (!fontSizePx && rPr['@_sz']) {
          const pt = Number(rPr['@_sz']) / 100;
          if (Number.isFinite(pt) && pt > 0) {
            fontSizePx = Math.max(9, Math.min(28, pt * 1.1));
          }
        }
        if (!textColor && rPr['a:solidFill']) {
          textColor = resolveColorNode(rPr['a:solidFill'], {}, undefined);
        }
      }
    }

    if (p['a:br']) {
      lines.push(line);
      continue;
    }

    // Also inspect direct a:fld (fields like slide numbers)
    if (p['a:fld']) {
      const fields = asArray(p['a:fld']);
      for (const fld of fields) {
        if (fld['a:t']) {
          line += typeof fld['a:t'] === 'string' ? fld['a:t'] : String(fld['a:t']['#text'] ?? '');
        }
      }
    }

    lines.push(line);
  }

  const cleanedLines = lines.map((l) => l.replace(/\s+/g, ' ').trim());
  const nonEmpty = cleanedLines.filter((l) => l.length > 0);
  return {
    text: nonEmpty.join('\n'),
    lines: nonEmpty,
    textColor,
    fontSizePx,
    align,
  };
}

function parseTransform(
  xfrm: any,
  scale: number,
  parentOffset = { x: 0, y: 0, sx: 1, sy: 1 }
): TransformBox {
  const off = xfrm?.['a:off'] ?? {};
  const ext = xfrm?.['a:ext'] ?? {};
  const rawX = emuToPx(off['@_x'], scale);
  const rawY = emuToPx(off['@_y'], scale);
  const rawW = emuToPx(ext['@_cx'], scale);
  const rawH = emuToPx(ext['@_cy'], scale);
  const rotRaw = Number(xfrm?.['@_rot'] ?? 0);
  const rotDeg = Number.isFinite(rotRaw) ? rotRaw / 60000 : 0;
  const flipH = xfrm?.['@_flipH'] === '1' || xfrm?.['@_flipH'] === 'true';
  const flipV = xfrm?.['@_flipV'] === '1' || xfrm?.['@_flipV'] === 'true';

  return {
    x: parentOffset.x + rawX * parentOffset.sx,
    y: parentOffset.y + rawY * parentOffset.sy,
    w: rawW * parentOffset.sx,
    h: rawH * parentOffset.sy,
    rotDeg,
    flipH,
    flipV,
  };
}

function wrapTextLines(lines: string[], boxWidth: number, fontSize: number): string[] {
  const maxChars = Math.max(8, Math.floor((boxWidth - 12) / (fontSize * 0.56)));
  const wrapped: string[] = [];

  for (const line of lines) {
    if (line.length <= maxChars) {
      wrapped.push(line);
      continue;
    }
    const words = line.split(' ');
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length <= maxChars) {
        current = (current + ' ' + word).trim();
      } else {
        if (current) wrapped.push(current);
        current = word;
      }
    }
    if (current) wrapped.push(current);
  }
  return wrapped;
}

function renderShapeSvg(
  geom: string,
  box: TransformBox,
  fill: string,
  stroke: string,
  strokeWidth: number,
  dashArray?: string
): string {
  const { x, y, w, h, rotDeg } = box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const transformAttr = rotDeg ? ` transform="rotate(${rotDeg.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})"` : '';
  const dashAttr = dashArray ? ` stroke-dasharray="${dashArray}"` : '';
  const common = `fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth.toFixed(1)}"${dashAttr}${transformAttr}`;

  if (w <= 0 && h <= 0) return '';

  switch (geom) {
    case 'ellipse':
    case 'flowChartConnector':
      return `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" ${common} />`;
    case 'diamond':
    case 'flowChartDecision': {
      const pts = `${cx.toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(y + h).toFixed(1)} ${x.toFixed(1)},${cy.toFixed(1)}`;
      return `<polygon points="${pts}" ${common} />`;
    }
    case 'roundRect':
    case 'flowChartAlternateProcess':
    case 'flowChartTerminator': {
      const r = geom === 'flowChartTerminator' ? Math.min(w, h) / 2 : Math.min(12, Math.min(w, h) * 0.18);
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${r.toFixed(1)}" ry="${r.toFixed(1)}" ${common} />`;
    }
    case 'parallelogram':
    case 'flowChartInputOutput': {
      const offset = Math.min(w * 0.18, 20);
      const pts = `${(x + offset).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${y.toFixed(1)} ${(x + w - offset).toFixed(1)},${(y + h).toFixed(1)} ${x.toFixed(1)},${(y + h).toFixed(1)}`;
      return `<polygon points="${pts}" ${common} />`;
    }
    case 'rightArrow': {
      const headW = Math.min(w * 0.35, 28);
      const shaftInset = h * 0.25;
      const pts = `${x.toFixed(1)},${(y + shaftInset).toFixed(1)} ${(x + w - headW).toFixed(1)},${(y + shaftInset).toFixed(1)} ${(x + w - headW).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${cy.toFixed(1)} ${(x + w - headW).toFixed(1)},${(y + h).toFixed(1)} ${(x + w - headW).toFixed(1)},${(y + h - shaftInset).toFixed(1)} ${x.toFixed(1)},${(y + h - shaftInset).toFixed(1)}`;
      return `<polygon points="${pts}" ${common} />`;
    }
    case 'leftArrow': {
      const headW = Math.min(w * 0.35, 28);
      const shaftInset = h * 0.25;
      const pts = `${x.toFixed(1)},${cy.toFixed(1)} ${(x + headW).toFixed(1)},${y.toFixed(1)} ${(x + headW).toFixed(1)},${(y + shaftInset).toFixed(1)} ${(x + w).toFixed(1)},${(y + shaftInset).toFixed(1)} ${(x + w).toFixed(1)},${(y + h - shaftInset).toFixed(1)} ${(x + headW).toFixed(1)},${(y + h - shaftInset).toFixed(1)} ${(x + headW).toFixed(1)},${(y + h).toFixed(1)}`;
      return `<polygon points="${pts}" ${common} />`;
    }
    case 'downArrow': {
      const headH = Math.min(h * 0.35, 28);
      const shaftInset = w * 0.25;
      const pts = `${(x + shaftInset).toFixed(1)},${y.toFixed(1)} ${(x + w - shaftInset).toFixed(1)},${y.toFixed(1)} ${(x + w - shaftInset).toFixed(1)},${(y + h - headH).toFixed(1)} ${(x + w).toFixed(1)},${(y + h - headH).toFixed(1)} ${cx.toFixed(1)},${(y + h).toFixed(1)} ${x.toFixed(1)},${(y + h - headH).toFixed(1)} ${(x + shaftInset).toFixed(1)},${(y + h - headH).toFixed(1)}`;
      return `<polygon points="${pts}" ${common} />`;
    }
    case 'upArrow': {
      const headH = Math.min(h * 0.35, 28);
      const shaftInset = w * 0.25;
      const pts = `${cx.toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${(y + headH).toFixed(1)} ${(x + w - shaftInset).toFixed(1)},${(y + headH).toFixed(1)} ${(x + w - shaftInset).toFixed(1)},${(y + h).toFixed(1)} ${(x + shaftInset).toFixed(1)},${(y + h).toFixed(1)} ${(x + shaftInset).toFixed(1)},${(y + headH).toFixed(1)} ${x.toFixed(1)},${(y + headH).toFixed(1)}`;
      return `<polygon points="${pts}" ${common} />`;
    }
    case 'chevron': {
      const notch = Math.min(w * 0.2, 20);
      const pts = `${x.toFixed(1)},${y.toFixed(1)} ${(x + w - notch).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${cy.toFixed(1)} ${(x + w - notch).toFixed(1)},${(y + h).toFixed(1)} ${x.toFixed(1)},${(y + h).toFixed(1)} ${(x + notch).toFixed(1)},${cy.toFixed(1)}`;
      return `<polygon points="${pts}" ${common} />`;
    }
    default:
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" ${common} />`;
  }
}

function renderConnectorSvg(
  geom: string,
  box: TransformBox,
  stroke: string,
  strokeWidth: number,
  dashArray: string | undefined,
  hasStartArrow: boolean,
  hasEndArrow: boolean,
  markerIdPrefix: string
): string {
  const { x, y, w, h, flipH, flipV, rotDeg } = box;
  const sx = flipH ? x + w : x;
  const sy = flipV ? y + h : y;
  const ex = flipH ? x : x + w;
  const ey = flipV ? y : y + h;

  const cx = x + w / 2;
  const cy = y + h / 2;
  const transformAttr = rotDeg ? ` transform="rotate(${rotDeg.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})"` : '';
  const dashAttr = dashArray ? ` stroke-dasharray="${dashArray}"` : '';
  const markerStart = hasStartArrow ? ` marker-start="url(#${markerIdPrefix}-start)"` : '';
  const markerEnd = hasEndArrow ? ` marker-end="url(#${markerIdPrefix}-end)"` : '';

  let d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;

  if (geom.startsWith('bentConnector')) {
    if (geom === 'bentConnector2') {
      if (Math.abs(w) >= Math.abs(h)) {
        d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      } else {
        d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${sx.toFixed(1)} ${ey.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      }
    } else {
      if (Math.abs(w) >= Math.abs(h)) {
        const mx = (sx + ex) / 2;
        d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${mx.toFixed(1)} ${sy.toFixed(1)} L ${mx.toFixed(1)} ${ey.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      } else {
        const my = (sy + ey) / 2;
        d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${sx.toFixed(1)} ${my.toFixed(1)} L ${ex.toFixed(1)} ${my.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      }
    }
  } else if (geom.startsWith('curvedConnector')) {
    const mx = (sx + ex) / 2;
    d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${mx.toFixed(1)} ${sy.toFixed(1)}, ${mx.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${Math.max(1.2, strokeWidth).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}${markerStart}${markerEnd}${transformAttr} />`;
}

function getDashArray(prstDash?: string): string | undefined {
  if (!prstDash || prstDash === 'solid') return undefined;
  if (prstDash === 'dot' || prstDash === 'sysDot') return '3,3';
  if (prstDash === 'dash' || prstDash === 'sysDash' || prstDash === 'lgDash') return '7,4';
  if (prstDash === 'dashDot' || prstDash === 'lgDashDot') return '7,3,2,3';
  return '5,3';
}

function extractThemePalette(themeXml: any): ThemePalette {
  const palette: ThemePalette = {
    dk1: '#0F172A',
    lt1: '#FFFFFF',
    dk2: '#1E293B',
    lt2: '#F1F5F9',
    accent1: '#2563EB',
    accent2: '#0F2547',
    accent3: '#16A34A',
    accent4: '#CA8A04',
    accent5: '#0284C7',
    accent6: '#475569',
  };

  const clrScheme =
    themeXml?.['a:theme']?.['a:themeElements']?.['a:clrScheme'];
  if (!clrScheme) return palette;

  for (const key of Object.keys(palette)) {
    const node = clrScheme[`a:${key}`];
    if (node) {
      const srgb = node['a:srgbClr']?.['@_val'];
      const sys = node['a:sysClr']?.['@_lastClr'];
      const hex = srgb || sys;
      if (hex && /^[0-9A-Fa-f]{6}$/.test(hex)) {
        palette[key] = `#${hex}`;
      }
    }
  }
  return palette;
}

function guessMimeFromExt(ext: string): string {
  const lower = ext.toLowerCase();
  if (lower === 'png') return 'image/png';
  if (lower === 'jpg' || lower === 'jpeg') return 'image/jpeg';
  if (lower === 'gif') return 'image/gif';
  if (lower === 'svg') return 'image/svg+xml';
  if (lower === 'webp') return 'image/webp';
  return 'application/octet-stream';
}

export async function parsePptxBuffer(buffer: Buffer): Promise<ParsedPptxDocument> {
  const zip = await JSZip.loadAsync(buffer);

  // 1. Parse theme colors if available
  let themePalette: ThemePalette = extractThemePalette(null);
  const themeFile = zip.file('ppt/theme/theme1.xml');
  if (themeFile) {
    const themeStr = await themeFile.async('string');
    themePalette = extractThemePalette(xmlParser.parse(themeStr));
  }

  // 2. Parse presentation.xml for slide dimensions and ordered slide IDs
  const presFile = zip.file('ppt/presentation.xml');
  if (!presFile) {
    throw new Error('Invalid PPTX file: presentation definition (presentation.xml) was not found.');
  }
  const presXml = xmlParser.parse(await presFile.async('string'));
  const sldSz = presXml?.['p:presentation']?.['p:sldSz'] ?? {};
  const slideWidthEmu = Number(sldSz['@_cx'] ?? 12192000);
  const slideHeightEmu = Number(sldSz['@_cy'] ?? 6858000);
  const scale = VIEWPORT_WIDTH / slideWidthEmu;
  const slideWidthPx = VIEWPORT_WIDTH;
  const slideHeightPx = Math.round(slideHeightEmu * scale);

  // Resolve slide paths in exact presentation order
  const presRelsFile = zip.file('ppt/_rels/presentation.xml.rels');
  const presRelMap = new Map<string, string>();
  if (presRelsFile) {
    const presRelsXml = xmlParser.parse(await presRelsFile.async('string'));
    for (const rel of asArray(presRelsXml?.['Relationships']?.['Relationship'])) {
      if (rel['@_Id'] && rel['@_Target']) {
        presRelMap.set(rel['@_Id'], rel['@_Target']);
      }
    }
  }

  const orderedSlidePaths: string[] = [];
  const sldIdList = asArray(presXml?.['p:presentation']?.['p:sldIdLst']?.['p:sldId']);
  for (const sldId of sldIdList) {
    const rId = sldId['@_r:id'];
    const target = rId ? presRelMap.get(rId) : undefined;
    if (target) {
      const normalized = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^(\.\.\/)+/, '')}`;
      orderedSlidePaths.push(normalized);
    }
  }

  // Fallback to natural slide file order if presentation.xml.rels lacked mappings
  if (orderedSlidePaths.length === 0) {
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
        return na - nb;
      });
    orderedSlidePaths.push(...slideFiles);
  }

  const slides: ParsedPptxSlide[] = [];

  for (let i = 0; i < orderedSlidePaths.length; i++) {
    const slidePath = orderedSlidePaths[i];
    const slideZipEntry = zip.file(slidePath);
    if (!slideZipEntry) continue;

    const slideXmlStr = await slideZipEntry.async('string');
    const slideXml = xmlParser.parse(slideXmlStr);

    // Load slide relationships (embedded media)
    const slideFileName = slidePath.split('/').pop()!;
    const relsPath = `ppt/slides/_rels/${slideFileName}.rels`;
    const slideRelsEntry = zip.file(relsPath);
    const mediaRelMap = new Map<string, string>();
    if (slideRelsEntry) {
      const relsXml = xmlParser.parse(await slideRelsEntry.async('string'));
      for (const rel of asArray(relsXml?.['Relationships']?.['Relationship'])) {
        const id = rel['@_Id'];
        const target = rel['@_Target'];
        if (id && target && !target.startsWith('http')) {
          const resolvedPath = `ppt/${target.replace(/^(\.\.\/)+/, '')}`;
          const mediaFile = zip.file(resolvedPath);
          if (mediaFile) {
            const ext = resolvedPath.split('.').pop() || 'png';
            if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext.toLowerCase())) {
              const b64 = await mediaFile.async('base64');
              mediaRelMap.set(id, `data:${guessMimeFromExt(ext)};base64,${b64}`);
            }
          }
        }
      }
    }

    const spTree = slideXml?.['p:sld']?.['p:cSld']?.['p:spTree'];
    const nodes: PptxDiagramNode[] = [];
    const connections: PptxDiagramConnection[] = [];
    const tables: DynamicTableData[] = [];
    const svgParts: string[] = [];
    const markerDefs: string[] = [];
    let markerCounter = 0;

    function traverseTree(
      treeNode: any,
      parentOffset = { x: 0, y: 0, sx: 1, sy: 1 }
    ): void {
      if (!treeNode || typeof treeNode !== 'object') return;

      // Shapes (p:sp)
      for (const sp of asArray(treeNode['p:sp'])) {
        const nvPr = sp['p:nvSpPr']?.['p:cNvPr'] ?? {};
        const id = String(nvPr['@_id'] ?? `sp-${nodes.length + 1}`);
        const name = String(nvPr['@_name'] ?? 'Shape');
        const spPr = sp['p:spPr'] ?? {};
        const box = parseTransform(spPr['a:xfrm'], scale, parentOffset);
        const geom = String(spPr['a:prstGeom']?.['@_prst'] ?? 'rect');

        const hasNoFill = Boolean(spPr['a:noFill']);
        const fill = hasNoFill
          ? 'none'
          : resolveColorNode(spPr['a:solidFill'], themePalette, '#F8FAFC') ?? '#F8FAFC';

        const ln = spPr['a:ln'];
        const hasNoLine = Boolean(ln?.['a:noFill']);
        const stroke = hasNoLine
          ? 'none'
          : resolveColorNode(ln?.['a:solidFill'], themePalette, '#64748B') ?? '#64748B';
        const strokeWidth = ln?.['@_w'] ? Math.max(1, (Number(ln['@_w']) / 12700) * 1.1) : (hasNoLine ? 0 : 1.2);
        const dashArray = getDashArray(ln?.['a:prstDash']?.['@_val']);

        const textInfo = extractParagraphText(sp['p:txBody']);
        nodes.push({
          id,
          name,
          kind: 'shape',
          geometry: geom,
          text: textInfo.text,
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.round(box.w),
          height: Math.round(box.h),
        });

        // Render shape SVG
        if (box.w > 0 || box.h > 0) {
          svgParts.push(renderShapeSvg(geom, box, fill, stroke, strokeWidth, dashArray));
        }

        // Render shape text SVG
        if (textInfo.lines.length > 0 && box.w > 10) {
          const fontSize = textInfo.fontSizePx ?? 11;
          const wrapped = wrapTextLines(textInfo.lines, box.w, fontSize);
          const lineHeight = fontSize * 1.25;
          const totalTextH = wrapped.length * lineHeight;
          const startY = box.y + Math.max(fontSize + 2, (box.h - totalTextH) / 2 + fontSize * 0.85);
          const tColor = textInfo.textColor ?? (fill !== 'none' && isDarkHex(fill) ? '#FFFFFF' : '#0F172A');
          const anchor = textInfo.align === 'left' ? 'start' : textInfo.align === 'right' ? 'end' : 'middle';
          const textX =
            anchor === 'start'
              ? box.x + 8
              : anchor === 'end'
                ? box.x + box.w - 8
                : box.x + box.w / 2;

          const tspans = wrapped
            .slice(0, Math.max(1, Math.floor(box.h / lineHeight) + 1))
            .map(
              (line, idx) =>
                `<tspan x="${textX.toFixed(1)}" dy="${idx === 0 ? 0 : lineHeight.toFixed(1)}">${escapeXml(line)}</tspan>`
            )
            .join('');

          svgParts.push(
            `<text x="${textX.toFixed(1)}" y="${startY.toFixed(1)}" text-anchor="${anchor}" font-family="DM Sans, Arial, sans-serif" font-size="${fontSize.toFixed(1)}" fill="${tColor}">${tspans}</text>`
          );
        }
      }

      // Connectors & Arrows (p:cxnSp)
      for (const cxn of asArray(treeNode['p:cxnSp'])) {
        const nvCxnPr = cxn['p:nvCxnSpPr'] ?? {};
        const cNvPr = nvCxnPr['p:cNvPr'] ?? {};
        const cNvCxnSpPr = nvCxnPr['p:cNvCxnSpPr'] ?? {};
        const id = String(cNvPr['@_id'] ?? `cxn-${connections.length + 1}`);
        const name = String(cNvPr['@_name'] ?? 'Connector');
        const spPr = cxn['p:spPr'] ?? {};
        const box = parseTransform(spPr['a:xfrm'], scale, parentOffset);
        const geom = String(spPr['a:prstGeom']?.['@_prst'] ?? 'straightConnector1');

        const ln = spPr['a:ln'] ?? {};
        const stroke =
          resolveColorNode(ln['a:solidFill'], themePalette, '#1E3A8A') ?? '#1E3A8A';
        const strokeWidth = ln['@_w'] ? Math.max(1.2, (Number(ln['@_w']) / 12700) * 1.1) : 1.6;
        const dashArray = getDashArray(ln['a:prstDash']?.['@_val']);

        const headEndType = String(ln['a:headEnd']?.['@_type'] ?? 'none');
        const tailEndType = String(ln['a:tailEnd']?.['@_type'] ?? 'none');
        const hasStartArrow = headEndType !== 'none';
        const hasEndArrow = tailEndType !== 'none';

        const stCxnId = cNvCxnSpPr['a:stCxn']?.['@_id']
          ? String(cNvCxnSpPr['a:stCxn']['@_id'])
          : undefined;
        const endCxnId = cNvCxnSpPr['a:endCxn']?.['@_id']
          ? String(cNvCxnSpPr['a:endCxn']['@_id'])
          : undefined;

        connections.push({
          id,
          name,
          geometry: geom,
          fromNodeId: stCxnId,
          toNodeId: endCxnId,
          arrowStart: headEndType,
          arrowEnd: tailEndType,
        });

        markerCounter += 1;
        const markerPrefix = `m-${i}-${markerCounter}`;
        if (hasStartArrow) {
          markerDefs.push(
            `<marker id="${markerPrefix}-start" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 10 1 L 0 5 L 10 9 z" fill="${stroke}" /></marker>`
          );
        }
        if (hasEndArrow) {
          markerDefs.push(
            `<marker id="${markerPrefix}-end" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="${stroke}" /></marker>`
          );
        }

        svgParts.push(
          renderConnectorSvg(
            geom,
            box,
            stroke,
            strokeWidth,
            dashArray,
            hasStartArrow,
            hasEndArrow,
            markerPrefix
          )
        );
      }

      // Embedded Pictures (p:pic)
      for (const pic of asArray(treeNode['p:pic'])) {
        const nvPr = pic['p:nvPicPr']?.['p:cNvPr'] ?? {};
        const id = String(nvPr['@_id'] ?? `pic-${nodes.length + 1}`);
        const name = String(nvPr['@_name'] ?? 'Image');
        const spPr = pic['p:spPr'] ?? {};
        const box = parseTransform(spPr['a:xfrm'], scale, parentOffset);
        const embedId = pic['p:blipFill']?.['a:blip']?.['@_r:embed'];
        const dataUri = embedId ? mediaRelMap.get(embedId) : undefined;

        nodes.push({
          id,
          name,
          kind: 'picture',
          geometry: 'image',
          text: name,
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.round(box.w),
          height: Math.round(box.h),
        });

        if (dataUri && box.w > 0 && box.h > 0) {
          svgParts.push(
            `<image href="${dataUri}" x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.w.toFixed(1)}" height="${box.h.toFixed(1)}" preserveAspectRatio="xMidYMid meet" />`
          );
        }
      }

      // Tables inside Graphic Frames (p:graphicFrame)
      for (const gf of asArray(treeNode['p:graphicFrame'])) {
        const nvPr = gf['p:nvGraphicFramePr']?.['p:cNvPr'] ?? {};
        const id = String(nvPr['@_id'] ?? `tbl-${nodes.length + 1}`);
        const name = String(nvPr['@_name'] ?? 'Table');
        const box = parseTransform(gf['p:xfrm'], scale, parentOffset);
        const tbl = gf['a:graphic']?.['a:graphicData']?.['a:tbl'];
        if (tbl) {
          const parsedRows: string[][] = [];
          for (const tr of asArray(tbl['a:tr'])) {
            const rowCells: string[] = [];
            for (const tc of asArray(tr['a:tc'])) {
              const cellText = extractParagraphText(tc['a:txBody']).text;
              rowCells.push(cellText);
            }
            parsedRows.push(rowCells);
          }
          if (parsedRows.length > 0) {
            const columns = parsedRows[0].map((c, idx) => c || `Column ${idx + 1}`);
            const rows = parsedRows.slice(1);
            tables.push({ columns, rows });

            nodes.push({
              id,
              name,
              kind: 'table',
              geometry: 'table',
              text: `${columns.join(' | ')} (${rows.length} rows)`,
              x: Math.round(box.x),
              y: Math.round(box.y),
              width: Math.round(box.w),
              height: Math.round(box.h),
            });

            // Simple table visual box in SVG
            if (box.w > 0 && box.h > 0) {
              svgParts.push(
                `<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.w.toFixed(1)}" height="${box.h.toFixed(1)}" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1" />`
              );
              const rowH = box.h / Math.max(1, parsedRows.length);
              parsedRows.slice(0, 8).forEach((row, rIdx) => {
                const ry = box.y + rIdx * rowH;
                svgParts.push(
                  `<line x1="${box.x.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(box.x + box.w).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#CBD5E1" stroke-width="0.8" />`
                );
                const cellW = box.w / Math.max(1, row.length);
                row.forEach((cell, cIdx) => {
                  const tx = box.x + cIdx * cellW + 6;
                  const ty = ry + Math.min(14, rowH * 0.65);
                  svgParts.push(
                    `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-family="DM Sans, Arial, sans-serif" font-size="9" fill="#1E293B">${escapeXml(cell.slice(0, 28))}</text>`
                  );
                });
              });
            }
          }
        }
      }

      // Grouped Shapes (p:grpSp)
      for (const grp of asArray(treeNode['p:grpSp'])) {
        const xfrm = grp['p:grpSpPr']?.['a:xfrm'];
        let nextOffset = parentOffset;
        if (xfrm) {
          const off = xfrm['a:off'] ?? {};
          const ext = xfrm['a:ext'] ?? {};
          const chOff = xfrm['a:chOff'] ?? {};
          const chExt = xfrm['a:chExt'] ?? {};

          const gx = emuToPx(off['@_x'], scale);
          const gy = emuToPx(off['@_y'], scale);
          const gw = emuToPx(ext['@_cx'], scale);
          const gh = emuToPx(ext['@_cy'], scale);
          const cx = emuToPx(chOff['@_x'], scale);
          const cy = emuToPx(chOff['@_y'], scale);
          const cw = emuToPx(chExt['@_cx'], scale) || gw;
          const ch = emuToPx(chExt['@_cy'], scale) || gh;

          const sx = cw > 0 ? (gw / cw) * parentOffset.sx : parentOffset.sx;
          const sy = ch > 0 ? (gh / ch) * parentOffset.sy : parentOffset.sy;
          nextOffset = {
            x: parentOffset.x + gx * parentOffset.sx - cx * sx,
            y: parentOffset.y + gy * parentOffset.sy - cy * sy,
            sx,
            sy,
          };
        }
        traverseTree(grp, nextOffset);
      }
    }

    if (spTree) {
      traverseTree(spTree);
    }

    // Resolve connection labels from node IDs
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    for (const conn of connections) {
      if (conn.fromNodeId && nodeById.has(conn.fromNodeId)) {
        const n = nodeById.get(conn.fromNodeId)!;
        conn.fromNodeLabel = n.text || n.name;
      }
      if (conn.toNodeId && nodeById.has(conn.toNodeId)) {
        const n = nodeById.get(conn.toNodeId)!;
        conn.toNodeLabel = n.text || n.name;
      }
    }

    const slideTitle =
      nodes.find((n) => n.name.toLowerCase().includes('title') && n.text)?.text ||
      nodes.find((n) => n.text.length > 0)?.text.split('\n')[0] ||
      `Slide ${i + 1}`;

    const svgMarkup = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${slideWidthPx} ${slideHeightPx}" width="100%" height="100%" style="background:#FFFFFF;">`,
      markerDefs.length > 0 ? `<defs>${markerDefs.join('')}</defs>` : '',
      `<rect x="0" y="0" width="${slideWidthPx}" height="${slideHeightPx}" fill="#FFFFFF" />`,
      svgParts.join(''),
      '</svg>',
    ].join('');

    const flowLines: string[] = [];
    flowLines.push(`Slide ${i + 1}: ${slideTitle}`);
    if (nodes.length > 0) {
      flowLines.push('Diagram Elements (Boxes / Steps / Images):');
      for (const n of nodes) {
        const label = n.text ? n.text.replace(/\n/g, ' / ') : '(no text)';
        flowLines.push(
          `- [ID:${n.id}] (${n.geometry}, pos x:${n.x}, y:${n.y}, size:${n.width}x${n.height}) => "${label}"`
        );
      }
    }
    if (connections.length > 0) {
      flowLines.push('Arrows and Connections:');
      for (const c of connections) {
        const fromStr = c.fromNodeId
          ? `ID:${c.fromNodeId} ("${(c.fromNodeLabel || '').replace(/\n/g, ' ')}")`
          : 'Unbound start';
        const toStr = c.toNodeId
          ? `ID:${c.toNodeId} ("${(c.toNodeLabel || '').replace(/\n/g, ' ')}")`
          : 'Unbound end';
        const arrowDir =
          c.arrowStart !== 'none' && c.arrowEnd !== 'none'
            ? 'bidirectional arrow'
            : c.arrowEnd !== 'none'
              ? 'forward arrow'
              : c.arrowStart !== 'none'
                ? 'reverse arrow'
                : 'undirected connector line';
        flowLines.push(`- [${c.geometry} | ${arrowDir}] ${fromStr} ---> ${toStr}`);
      }
    }
    if (tables.length > 0) {
      flowLines.push('Slide Tables:');
      tables.forEach((tbl, tIdx) => {
        flowLines.push(`Table ${tIdx + 1}: ${tbl.columns.join(' | ')}`);
        tbl.rows.forEach((r) => flowLines.push(`  - ${r.join(' | ')}`));
      });
    }

    slides.push({
      slideNumber: i + 1,
      title: slideTitle,
      widthPx: slideWidthPx,
      heightPx: slideHeightPx,
      svgMarkup,
      nodes,
      connections,
      tables,
      flowSummaryText: flowLines.join('\n'),
    });
  }

  return {
    slideCount: slides.length,
    slideWidthPx,
    slideHeightPx,
    slides,
  };
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.5;
}
