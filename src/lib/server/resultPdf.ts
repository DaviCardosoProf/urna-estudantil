import { PDFDocument, rgb, PageSizes, type PDFPage, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import regularData from './fonts/geist-400.ttf?inline';
import boldData from './fonts/geist-700.ttf?inline';
import { ruleNames } from '../preparation';
import { outcomes, roundName } from '../results';
import { participationLabel } from '../polling';
import type { ConfirmedResult } from './reports';

const [width, height] = PageSizes.A4;
const left = 42,
  right = width - left,
  span = right - left;
const ink = rgb(0.075, 0.09, 0.16),
  muted = rgb(0.31, 0.36, 0.46),
  accent = rgb(0.29, 0.28, 0.8),
  teal = rgb(0, 0.44, 0.43);
const soft = rgb(0.94, 0.94, 1),
  line = rgb(0.85, 0.88, 0.93),
  white = rgb(1, 1, 1);
const date = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const bytes = (url: string) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

// O PDF usa somente os resultados consolidados, sem receber dados nominais.
export async function resultPdf(result: ConfirmedResult) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(bytes(regularData), { subset: true });
  const bold = await doc.embedFont(bytes(boldData), { subset: true });
  const last = result.rounds.at(-1)!;
  doc.setTitle(result.title + ' - Resultado');
  doc.setAuthor('Urna Estudantil');
  doc.setCreationDate(new Date(last.at));
  doc.setModificationDate(new Date(last.at));
  doc.setLanguage('pt-BR');
  let page: PDFPage;
  let y = 0;
  function text(
    value: string,
    x: number,
    top: number,
    size: number,
    font = regular,
    color = ink,
    alignRight = false,
  ) {
    page.drawText(value, {
      font,
      size,
      color,
      x: alignRight ? x - font.widthOfTextAtSize(value, size) : x,
      y: height - top - size,
    });
  }
  function box(x: number, top: number, w: number, h: number, color = line) {
    if (w > 0) page.drawRectangle({ x, y: height - top - h, width: w, height: h, color });
  }
  function wrap(value: string, size: number, max: number, font: PDFFont) {
    const lines: string[] = [];
    let line = '';
    for (const word of value.normalize('NFC').split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (font.widthOfTextAtSize(next, size) <= max) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const c of word) {
        if (font.widthOfTextAtSize(line + c, size) > max) {
          lines.push(line);
          line = '';
        }
        line += c;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  function block(value: string, size: number, face = regular, color = ink) {
    for (const ln of wrap(value, size, span, face)) {
      text(ln, left, y, size, face, color);
      y += size * 1.34;
    }
  }
  function start() {
    page = doc.addPage(PageSizes.A4);
    box(0, 0, width, 5, accent);
    page.drawSvgPath('M18 2 33 7v11c0 9-6 15-15 20C9 33 3 27 3 18V7Z', {
      x: left - 2,
      y: height - 28,
      scale: 0.79,
      color: accent,
    });
    page.drawSvgPath(
      'M9.5 16q4-1 8.5 2 4.5-3 8.5-2v8q-4-1-8.5 2-4.5-3-8.5-2Zm8.5 2v8M14 11l3 2.8 5-5.2',
      { x: left - 2, y: height - 28, scale: 0.79, borderColor: white, borderWidth: 1.8 },
    );
    text('Urna Estudantil', left + 32, 34, 14, bold);
    text('RESULTADO CONFIRMADO', right, 37, 9, bold, teal, true);
    box(left, 74, span, 1);
    y = 94;
    block(result.school, 12, bold, accent);
    y += 4;
    block(result.title, 23, bold);
    y += 21;
  }
  for (const r of result.rounds) {
    start();
    const title = roundName(r.mode, r.number);
    const winner = result.slates.find((s) => s.id === r.winner);
    const amount = r.scores?.find((s) => s.slate === r.winner && s.kind !== 'reject')?.votes;
    const selection = result.slates
      .filter((s) => r.selected.includes(s.id))
      .map((s) => s.name)
      .join(' e ');
    const detail = winner
      ? 'Chapa ' + String(winner.number).padStart(2, '0') + ' · ' + winner.name
      : selection
        ? 'Classificação definida pela escola · ' + selection
        : outcomes[r.outcome];
    const rows = wrap(detail, 17, span - (winner ? 150 : 34), bold);
    const h = 50 + rows.length * 22;
    box(left, y, span, h, soft);
    box(left, y, 4, h, accent);
    text(
      winner ? outcomes[r.outcome].toLocaleUpperCase('pt-BR') : 'DECISÃO DO TURNO',
      left + 17,
      y + 13,
      9,
      bold,
      accent,
    );
    rows.forEach((v, i) => text(v, left + 17, y + 31 + i * 22, 17, bold));
    if (winner && amount !== undefined) {
      text(String(amount), right - 16, y + 11, 23, bold, accent, true);
      text(
        amount === 1 ? 'voto na chapa' : 'votos na chapa',
        right - 16,
        y + 40,
        10,
        regular,
        muted,
        true,
      );
    }
    y += h + 24;
    block(title, 16, bold);
    y += 4;
    const rule = result.rules
      ? result.slates.length === 1
        ? ruleNames[result.rules.single]
        : ruleNames[result.rules.victory]
      : '';
    block(
      'Rodada ' +
        r.number +
        ' de ' +
        result.rounds.length +
        '   ·   ' +
        rule +
        '   ·   ' +
        date.format(new Date(r.at)) +
        ' (Brasília)',
      10,
      regular,
      muted,
    );
    y += 19;
    const metrics = [
      ['Aptos', r.eligible],
      ['Presenças', r.present],
      ['Participação', participationLabel((r.present * 100) / Math.max(1, r.eligible))],
      ['Cédulas', r.received],
      ['Válidos', r.valid ?? 0],
    ] as const;
    for (const [i, [label, value]] of metrics.entries()) {
      const x = left + (span * i) / metrics.length;
      text(label, x, y, 10, regular, muted);
      text(String(value), x, y + 15, 18, bold, i === 2 ? teal : ink);
    }
    y += 56;
    const header = () => {
      box(left, y, span, 29, rgb(0.95, 0.96, 0.98));
      text('Opção', left + 10, y + 7, 10, bold, muted);
      text('Votos', right - 100, y + 7, 10, bold, muted, true);
      text('% do total', right - 10, y + 7, 10, bold, muted, true);
      y += 29;
    };
    header();
    for (const s of r.scores ?? []) {
      const label = s.kind === 'blank' ? 'Em branco' : s.label;
      const lines = wrap(label, 11, span - 158, bold);
      const size = 27 + lines.length * 15;
      if (y + size > height - 85) {
        start();
        block(title + ' · continuação', 15, bold);
        y += 14;
        header();
      }
      const pct = (s.votes * 100) / Math.max(1, r.received);
      lines.forEach((v, i) => text(v, left + 10, y + 9 + i * 15, 11, bold));
      text(String(s.votes), right - 100, y + 9, 11, bold, ink, true);
      text(participationLabel(pct), right - 10, y + 9, 11, regular, muted, true);
      box(left + 10, y + size - 10, span - 158, 3, soft);
      box(
        left + 10,
        y + size - 10,
        ((span - 158) * pct) / 100,
        3,
        s.kind === 'blank' || s.kind === 'null' ? muted : accent,
      );
      y += size;
    }
    y += 9;
    block('Os percentuais das opções consideram todas as cédulas da rodada.', 9, regular, muted);
  }
  const pages = doc.getPages();
  pages.forEach((item, i) => {
    page = item;
    box(left, height - 58, span, 1);
    text('Grêmio Estudantil  ·  ' + result.year, left, height - 43, 9, bold, accent);
    text('Página ' + (i + 1) + ' de ' + pages.length, right, height - 43, 9, regular, muted, true);
  });
  return doc.save();
}
