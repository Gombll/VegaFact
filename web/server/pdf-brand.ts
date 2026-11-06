import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb } from 'pdf-lib';
import type { PDFFont, PDFImage, PDFPage, RGB } from 'pdf-lib';
import type { Database } from './core.ts';
import type { Storage } from './documents.ts';

/** What a company prints on its documents: identity, contact, colour, logo and standing texts. */
export type Brand = {
  /** Name shown large: the trade name when there is one. */
  name: string;
  /** Legal name (razón social) when it differs from the shown name. */
  legalName: string;
  ruc: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  /** #rrggbb */
  color: string;
  bankAccounts: string;
  documentNote: string;
  quoteValidityDays: number;
  quoteTerms: string;
  logo: { bytes: Uint8Array; type: string } | null;
};

export const defaultBrandColor = '#1f3a5f';
export const A4: [number, number] = [595.28, 841.89];
const margin = 40, contentRight = A4[0] - margin;

// Rows from company_settings and fiscal_profile.
// oxlint-disable-next-line typescript/no-explicit-any
type Row = Record<string, any>;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function brandFrom(company: Row, fiscal: Row | null = null, logo: Brand['logo'] = null): Brand {
  const name = str(company.name), trade = str(fiscal?.trade_name), legal = str(fiscal?.legal_name);
  const shown = trade || name || legal;
  return {
    name: shown,
    legalName: legal && legal.toLowerCase() !== shown.toLowerCase() ? legal : '',
    ruc: str(company.ruc),
    address: str(company.address) || str(fiscal?.address),
    phone: str(company.phone),
    email: str(company.email),
    website: str(company.website),
    color: /^#[0-9a-f]{6}$/.test(str(company.brand_color)) ? str(company.brand_color) : defaultBrandColor,
    bankAccounts: str(company.bank_accounts),
    documentNote: str(company.document_note),
    quoteValidityDays: Number(company.quote_validity_days) || 15,
    quoteTerms: str(company.quote_terms),
    logo,
  };
}

/** The company's brand for documents; a missing logo file prints the document without it. */
export async function loadBrand(db: Database, storage?: Storage | null): Promise<Brand> {
  const company = (await db.prepare("SELECT * FROM company_settings WHERE id='main'").first<Row>()) ?? {};
  const fiscal = await db.prepare('SELECT legal_name,trade_name,address FROM fiscal_profile LIMIT 1').first<Row>().catch(() => null);
  let logo: Brand['logo'] = null;
  if (storage && company.logo_key && ['image/png', 'image/jpeg'].includes(company.logo_type)) {
    const file = await storage.get(String(company.logo_key)).catch(() => null);
    if (file) logo = { bytes: new Uint8Array(await file.arrayBuffer()), type: String(company.logo_type) };
  }
  return brandFrom(company, fiscal, logo);
}

/** Keeps printable characters; the embedded fonts cover Spanish, currency signs and typographic quotes. */
export const clean = (s: unknown) =>
  (typeof s === 'string' || typeof s === 'number' ? String(s) : '')
    .normalize('NFC')
    .replace(/[\u2080-\u2089]/g, (c) => String(c.charCodeAt(0) - 0x2080))
    .replace(/\r\n?/g, '\n')
    // Control and invisible formatting characters would print as boxes or break the layout.
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ')
    // Emoji and other symbols outside the fonts would print as empty boxes.
    .replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27bf]/gu, '')
    .replace(/\ufe0f/g, '');

/** 2026-11-06 → 06/11/2026 (how dates are read in Peru); anything else is kept. */
export const displayDate = (value: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof value === 'string' ? value : '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : clean(value);
};
export const addDays = (isoDate: string, days: number) => {
  const d = new Date(isoDate.slice(0, 10) + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fontRoot = () => process.env.VEGA_FONTS_PATH || join(process.cwd(), 'server', 'fonts');
let fontFiles: Promise<Record<'regular' | 'strong' | 'mono', Uint8Array>> | null = null;
function fonts() {
  fontFiles ??= Promise.all(['IBMPlexSans-Regular.woff', 'IBMPlexSans-SemiBold.woff', 'IBMPlexMono-Medium.woff'].map((f) => readFile(join(fontRoot(), f))))
    .then(([regular, strong, mono]) => ({ regular, strong, mono }))
    .catch((error) => { fontFiles = null; throw error; });
  return fontFiles;
}

const hex = (value: string) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as [number, number, number];
const luminance = ([r, g, b]: number[]) => {
  const c = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];
/** The brand colour for text on white: darkened until it reads (contrast ≥ 4.5). */
export function readableAccent(color: string) {
  let c = hex(color);
  for (let i = 0; i < 20 && (1.05 / (luminance(c) + 0.05)) < 4.5; i++) c = mix(c, [0, 0, 0], 0.12);
  return c;
}

type TextOptions = { size?: number; strong?: boolean; mono?: boolean; color?: RGB; maxWidth?: number };
export type DocumentBox = {
  /** Kind of document, e.g. "FACTURA ELECTRÓNICA" or "COTIZACIÓN". */
  label: string;
  /** Series-number or internal code. */
  code: string;
  /** Optional third line, e.g. status. */
  detail?: string;
  detailColor?: RGB;
};

/**
 * Page canvas shared by every printed document: the company header with logo and document box,
 * running continuation header, text helpers and the footer with page numbers.
 */
export class BrandPdf {
  readonly pdf: PDFDocument;
  readonly brand: Brand;
  readonly box: DocumentBox;
  readonly pages: PDFPage[] = [];
  page!: PDFPage;
  y = 0;
  regular!: PDFFont;
  strong!: PDFFont;
  mono!: PDFFont;
  logo: PDFImage | null = null;
  readonly ink = rgb(0.09, 0.11, 0.15);
  readonly muted = rgb(0.4, 0.43, 0.49);
  readonly hairline = rgb(0.86, 0.88, 0.91);
  readonly zebra = rgb(0.975, 0.978, 0.983);
  readonly warn = rgb(0.6, 0.35, 0.02);
  readonly warnBg = rgb(1, 0.95, 0.85);
  readonly danger = rgb(0.72, 0.13, 0.13);
  readonly ok = rgb(0.06, 0.45, 0.25);
  readonly accent: RGB;
  readonly accentText: RGB;
  readonly tint: RGB;
  /** Lowest y the body may use before the footer. */
  readonly bottom = 86;
  private onNewPage: (() => void) | null = null;

  private constructor(pdf: PDFDocument, brand: Brand, box: DocumentBox) {
    this.pdf = pdf; this.brand = brand; this.box = box;
    const base = hex(brand.color);
    this.accent = rgb(...base);
    this.accentText = rgb(...readableAccent(brand.color));
    this.tint = rgb(...mix(base, [1, 1, 1], 0.9));
  }

  static async create(brand: Brand, box: DocumentBox, meta: { title: string; subject: string }) {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    pdf.setTitle(clean(meta.title));
    pdf.setAuthor(clean(brand.legalName || brand.name));
    pdf.setSubject(clean(meta.subject));
    pdf.setCreator('VegaFact');
    const doc = new BrandPdf(pdf, brand, box);
    const files = await fonts();
    doc.regular = await pdf.embedFont(files.regular, { subset: true });
    doc.strong = await pdf.embedFont(files.strong, { subset: true });
    doc.mono = await pdf.embedFont(files.mono, { subset: true });
    if (brand.logo) {
      // A logo that cannot be decoded is left out instead of failing the document.
      doc.logo = await (brand.logo.type === 'image/png' ? pdf.embedPng(brand.logo.bytes) : pdf.embedJpg(brand.logo.bytes)).catch(() => null);
    }
    doc.page = pdf.addPage(A4);
    doc.pages.push(doc.page);
    doc.header();
    return doc;
  }

  font(o: TextOptions = {}) { return o.mono ? this.mono : o.strong ? this.strong : this.regular; }
  width(value: unknown, o: TextOptions = {}) { return this.font(o).widthOfTextAtSize(clean(value), o.size ?? 9); }
  /** Shortens a single line with an ellipsis so it fits `maxWidth`. */
  fit(value: unknown, maxWidth: number, o: TextOptions = {}) {
    let v = clean(value).replace(/\n/g, ' ');
    if (this.width(v, o) <= maxWidth) return v;
    while (v.length > 1 && this.width(v + '…', o) > maxWidth) v = v.slice(0, -1);
    return v.trimEnd() + '…';
  }
  text(value: unknown, x: number, y: number, o: TextOptions = {}) {
    const v = o.maxWidth ? this.fit(value, o.maxWidth, o) : clean(value).replace(/\n/g, ' ');
    if (v) this.page.drawText(v, { x, y, size: o.size ?? 9, font: this.font(o), color: o.color ?? this.ink });
  }
  right(value: unknown, x: number, y: number, o: TextOptions = {}) { this.text(value, x - this.width(value, o), y, o); }
  center(value: unknown, x: number, y: number, o: TextOptions = {}) { this.text(value, x - this.width(value, o) / 2, y, o); }
  wrap(value: unknown, maxWidth: number, o: TextOptions = {}) {
    const lines: string[] = [];
    for (const paragraph of clean(value).split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? line + ' ' + word : word;
        if (this.width(next, o) <= maxWidth) { line = next; continue; }
        if (line) lines.push(line);
        let rest = word;
        while (this.width(rest, o) > maxWidth && rest.length > 1) {
          let i = 1;
          while (i < rest.length && this.width(rest.slice(0, i + 1), o) <= maxWidth) i++;
          lines.push(rest.slice(0, i)); rest = rest.slice(i);
        }
        line = rest;
      }
      lines.push(line);
    }
    while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
    return lines;
  }
  /** Wrapped text that flows across pages; returns nothing, moves `y`. */
  paragraph(value: unknown, o: TextOptions & { x?: number; gap?: number } = {}) {
    const size = o.size ?? 9, x = o.x ?? margin, lead = size * 1.45;
    for (const line of this.wrap(value, o.maxWidth ?? contentRight - x, o)) {
      this.ensure(lead);
      this.text(line, x, this.y, { ...o, maxWidth: undefined });
      this.y -= lead;
    }
    this.y -= o.gap ?? 4;
  }
  line(y = this.y, x1 = margin, x2 = contentRight, color = this.hairline, thickness = 0.5) {
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });
  }

  /** Called after a page break, e.g. to repeat a table header. */
  continueWith(fn: (() => void) | null) { this.onNewPage = fn; }
  ensure(height: number) {
    if (this.y - height >= this.bottom) return false;
    this.page = this.pdf.addPage(A4);
    this.pages.push(this.page);
    this.continuationHeader();
    this.onNewPage?.();
    return true;
  }

  /** Small uppercase label in the brand colour, followed by a hairline. */
  section(title: string) {
    this.ensure(44);
    this.y -= 10;
    this.text(title.toUpperCase(), margin, this.y, { size: 8, strong: true, color: this.accentText });
    this.y -= 7;
    this.line();
    this.y -= 15;
  }

  /** Label/value pairs in two columns. */
  facts(pairs: [string, string][], o: { labelWidth?: number; columns?: [number, number] } = {}) {
    const [a, b] = o.columns ?? [margin, 312], lw = o.labelWidth ?? 86;
    for (let i = 0; i < pairs.length; i += 2) {
      this.ensure(16);
      for (const [column, pair] of [pairs[i], pairs[i + 1]].entries()) {
        if (!pair) continue;
        const x = column === 0 ? a : b, limit = (column === 0 ? b - 14 : contentRight) - (x + lw);
        this.text(pair[0], x, this.y, { size: 7.5, color: this.muted });
        this.text(pair[1] || '—', x + lw, this.y, { size: 9, strong: true, maxWidth: limit });
      }
      this.y -= 15;
    }
  }

  banner(message: string, color = this.warn, background = this.warnBg) {
    const lines = this.wrap(message, 495, { size: 8.5, strong: true });
    const height = lines.length * 12 + 10;
    this.ensure(height + 10);
    this.page.drawRectangle({ x: margin, y: this.y - height + 12, width: contentRight - margin, height, color: background });
    lines.forEach((l, i) => this.text(l, margin + 10, this.y - i * 12, { size: 8.5, strong: true, color }));
    this.y -= height + 10;
  }

  /** Two signature lines with their captions. */
  signatures(left: string, right: string) {
    this.ensure(84);
    this.y -= 52;
    this.line(this.y, 48, 252, this.muted);
    this.line(this.y, 344, 548, this.muted);
    this.center(left, 150, this.y - 13, { size: 8.5, color: this.muted });
    this.center(right, 446, this.y - 13, { size: 8.5, color: this.muted });
    this.y -= 26;
  }

  /** Payment accounts and the company's standing note, in a quiet framed block. */
  closing(o: { bankAccounts?: boolean; note?: boolean; terms?: { title: string; text: string } | null } = {}) {
    const blocks: [string, string][] = [];
    if (o.terms?.text) blocks.push([o.terms.title, o.terms.text]);
    if (o.bankAccounts && this.brand.bankAccounts) blocks.push(['Cuentas para pago', this.brand.bankAccounts]);
    if (o.note && this.brand.documentNote) blocks.push(['Nota', this.brand.documentNote]);
    for (const [title, body] of blocks) {
      const lines = this.wrap(body, 495, { size: 8.5 });
      const height = 22 + lines.length * 12.5;
      if (height < 300) this.ensure(height + 8);
      this.y -= 6;
      const top = this.y + 8;
      this.page.drawRectangle({ x: margin, y: Math.max(this.bottom, top - height), width: 2, height: Math.min(height, top - this.bottom), color: this.accent });
      this.text(title.toUpperCase(), margin + 12, this.y - 4, { size: 7.5, strong: true, color: this.accentText });
      this.y -= 19;
      for (const l of lines) { this.ensure(12.5); this.text(l, margin + 12, this.y, { size: 8.5 }); this.y -= 12.5; }
      this.y -= 8;
    }
  }

  private header() {
    const { brand, page } = this;
    const top = A4[1] - 34;
    page.drawRectangle({ x: 0, y: A4[1] - 6, width: A4[0], height: 6, color: this.accent });

    // Document box on the right: RUC, kind of document and number.
    const boxX = 357, boxW = contentRight - boxX;
    const labelLines = this.wrap(this.box.label, boxW - 20, { size: 9.5, strong: true }).slice(0, 2);
    // Series-numbers fit on one line; long internal codes break onto two smaller lines.
    const codeSize = this.width(this.box.code, { size: 13, mono: true }) <= boxW - 20 ? 13 : 9;
    const codeLines = codeSize === 13 ? [this.box.code] : this.wrap(this.box.code, boxW - 18, { size: 9, mono: true }).slice(0, 2);
    const codeLead = codeSize === 13 ? 0 : 11;
    const boxH = 26 + labelLines.length * 13 + 20 + (codeLines.length - 1) * codeLead + (this.box.detail ? 13 : 0);
    page.drawRectangle({ x: boxX, y: top - boxH, width: boxW, height: boxH, borderColor: this.accent, borderWidth: 1.2 });
    page.drawRectangle({ x: boxX, y: top - 20, width: boxW, height: 20, color: this.tint });
    const mid = boxX + boxW / 2;
    this.center(`R.U.C. ${brand.ruc || 'sin registrar'}`, mid, top - 14, { size: 9, strong: true });
    let by = top - 38;
    for (const l of labelLines) { this.center(l, mid, by, { size: 9.5, strong: true, color: this.accentText }); by -= 13; }
    codeLines.forEach((l, i) => this.center(this.fit(l, boxW - 16, { size: codeSize, mono: true }), mid, by - 4 - i * codeLead, { size: codeSize, mono: true }));
    by -= (codeLines.length - 1) * codeLead;
    if (this.box.detail) this.center(this.box.detail, mid, by - 19, { size: 8, strong: true, color: this.box.detailColor ?? this.muted });

    // Company identity on the left, next to the logo.
    let x = margin;
    const textLimit = boxX - 16;
    if (this.logo) {
      const size = this.logo.scaleToFit(Math.min(150, (textLimit - margin) * 0.45), 58);
      page.drawImage(this.logo, { x, y: top - size.height, width: size.width, height: size.height });
      x += size.width + 14;
    }
    const w = textLimit - x;
    let y = top - 13;
    const nameLines = this.wrap(brand.name || 'Empresa', w, { size: 14, strong: true }).slice(0, 2);
    for (const l of nameLines) { this.text(l, x, y, { size: 14, strong: true }); y -= 16; }
    y -= 1;
    const small = (value: string, o: TextOptions = {}) => {
      for (const l of this.wrap(value, w, { size: 8, ...o }).slice(0, 2)) { this.text(l, x, y, { size: 8, color: this.muted, ...o }); y -= 10.5; }
    };
    if (brand.legalName) small(brand.legalName, { strong: true, color: this.ink });
    if (brand.address) small(brand.address);
    // Contact items are packed whole onto lines, so a separator never ends a line.
    let contact = '';
    for (const item of [brand.phone && 'Tel. ' + brand.phone, brand.email, brand.website.replace(/^https?:\/\//, '')].filter(Boolean)) {
      const joined = contact ? contact + '  ·  ' + item : item;
      if (contact && this.width(joined, { size: 8 }) > w) { small(contact); contact = item; } else contact = joined;
    }
    if (contact) small(contact);
    const logoBottom = this.logo ? top - this.logo.scaleToFit(Math.min(150, (textLimit - margin) * 0.45), 58).height : top;
    this.y = Math.min(y, top - boxH, logoBottom) - 22;
  }

  private continuationHeader() {
    this.page.drawRectangle({ x: 0, y: A4[1] - 6, width: A4[0], height: 6, color: this.accent });
    const y = A4[1] - 36;
    this.text(this.brand.name, margin, y, { size: 9, strong: true, maxWidth: 230 });
    this.right(`${this.box.label} ${this.box.code}`, contentRight, y, { size: 8, color: this.muted, maxWidth: 280 });
    this.text('Continuación', margin, y - 22, { size: 7.5, color: this.muted });
    this.line(y - 9);
    this.y = y - 42;
  }

  /** Footer on every page: a legal line on the left and "Página i de n" on the right. */
  async save(legal: string) {
    const total = this.pages.length;
    this.pages.forEach((p, i) => {
      this.page = p;
      this.line(62);
      const lines = this.wrap(legal, 420, { size: 7.5 }).slice(0, 2);
      lines.forEach((l, j) => this.text(l, margin, 49 - j * 10, { size: 7.5, color: this.muted }));
      this.right(`Página ${i + 1} de ${total}`, contentRight, 49, { size: 7.5, color: this.muted });
    });
    return this.pdf.save();
  }
}
