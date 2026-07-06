const fs = require('node:fs');
const path = require('node:path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const TEMPLATE_PATH = path.join(__dirname, '..', 'assets', 'decharge-template.pdf');

// Coordinates and font size below were measured directly off the template (PDF
// points, origin bottom-left) via pdfjs-dist text-position extraction — they match
// where each label's colon or cell ends and what size its own text renders at,
// not guessed/eyeballed.
const FONT_SIZE = 12;
const INK = rgb(0.1, 0.1, 0.1);
const WHITEOUT = rgb(1, 1, 1);

function formatToday() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')} / ${String(d.getMonth() + 1).padStart(2, '0')} / ${d.getFullYear()}`;
}

async function fillDechargePdf(row) {
  const templateBytes = fs.readFileSync(TEMPLATE_PATH);
  const pdfDoc = await PDFDocument.load(templateBytes);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const page = pdfDoc.getPage(0);

  const draw = (text, x, y) => {
    if (!text) return;
    page.drawText(String(text), { x, y, size: FONT_SIZE, font, color: INK });
  };
  const centerIn = (text, colStart, colEnd, y) => {
    if (!text) return;
    const str = String(text);
    const width = font.widthOfTextAtSize(str, FONT_SIZE);
    const x = colStart + (colEnd - colStart - width) / 2;
    draw(str, x, y);
  };
  const whiteOut = (x, y, width, height) => {
    page.drawRectangle({ x, y, width, height, color: WHITEOUT });
  };

  // Undersigned block
  draw(row.full_name, 170, 580);
  draw(row.id_number, 175, 566);
  draw(row.nationality, 175, 551);
  draw(row.position, 160, 536);

  // Handover table — data row sits at y=448, columns centered under their headers
  centerIn(row.phone_number, 105, 232, 448);
  centerIn(row.serial_number, 259, 397, 448);

  // "Issued at: Baladna El Djazair - Adrar" — the template ships with "Adrar" baked
  // in, so cover it before writing the card's actual handover location.
  whiteOut(217, 266, 45, 14);
  draw(row.handover_location || 'Adrar', 219, 270);

  // "Date: 04 / 07 / 2026" — likewise pre-stamped in the template; always overwrite
  // with today's date so a stale date never goes out on a fresh handover.
  whiteOut(92, 236, 100, 14);
  draw(formatToday(), 94, 240);

  return pdfDoc.save();
}

module.exports = { fillDechargePdf };
