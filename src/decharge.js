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

  // The template's content runs close to the true page edge, and most printers have a
  // few millimeters they physically can't print to — cropping whatever sits there.
  // Growing the page (an earlier attempt) only helps if the print dialog is set to
  // scale-to-fit; at "actual size" it does nothing, since the printer just truncates
  // a fixed distance from the top regardless of how tall the page claims to be. The
  // reliable fix is to shrink the whole filled page inward so real content sits well
  // inside any printer's margin no matter how it's printed: embed the finished page
  // as an object and redraw it, scaled down and centered, onto a fresh same-size page.
  const { width, height } = page.getSize();
  const embedded = await pdfDoc.embedPage(page);
  const INSET = 0.92; // ~4% margin on every side
  const drawWidth = width * INSET;
  const drawHeight = height * INSET;
  const freshPage = pdfDoc.insertPage(0, [width, height]);
  freshPage.drawPage(embedded, {
    x: (width - drawWidth) / 2,
    y: (height - drawHeight) / 2,
    width: drawWidth,
    height: drawHeight,
  });
  pdfDoc.removePage(1);

  return pdfDoc.save();
}

module.exports = { fillDechargePdf };
