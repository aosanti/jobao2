const PDFDocument = require('pdfkit');

const REGULAR = require.resolve('@expo-google-fonts/sarabun/400Regular/Sarabun_400Regular.ttf');
const BOLD = require.resolve('@expo-google-fonts/sarabun/700Bold/Sarabun_700Bold.ttf');
const BLUE = '#4F81BD';
const MARGIN = 57; // 2 cm
const MAX_IMAGE_HEIGHT = 300;
const words = new Intl.Segmenter('th', { granularity: 'word' });
const graphemes = new Intl.Segmenter('th');

// Thai has no spaces between words, so PDFKit cannot wrap it by itself.
const wrap = (doc, value, width) => {
    const lines = [];
    for (const paragraph of value.split('\n')) {
        let line = '';
        const push = (piece) => {
            if (line && doc.widthOfString(line + piece) > width) {
                lines.push(line.trimEnd());
                line = piece.trimStart();
            } else {
                line += piece;
            }
        };
        for (const { segment } of words.segment(paragraph)) {
            if (doc.widthOfString(segment) <= width) push(segment);
            else for (const g of graphemes.segment(segment)) push(g.segment);
        }
        lines.push(line.trimEnd());
    }
    return lines;
};

const buildPdf = (report) => new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: report.title } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.registerFont('regular', REGULAR);
    doc.registerFont('bold', BOLD);

    const width = doc.page.width - MARGIN * 2;
    const bottom = doc.page.height - MARGIN;
    let y = MARGIN;

    const newPage = () => { doc.addPage(); y = MARGIN; };
    const layout = (value, { font = 'regular', size = 12, indent = 0 } = {}) => {
        doc.font(font).fontSize(size);
        return { lines: wrap(doc, value, width - indent), font, size, indent, lineHeight: size * 1.55 };
    };
    const draw = (block, align = 'left') => {
        for (const line of block.lines) {
            if (y + block.lineHeight > bottom) newPage();
            doc.font(block.font).fontSize(block.size);
            const free = width - block.indent - doc.widthOfString(line);
            const offset = align === 'center' ? free / 2 : align === 'right' ? free : 0;
            doc.text(line, MARGIN + block.indent + offset, y, { lineBreak: false });
            y += block.lineHeight;
        }
    };

    // "banner" is the Cacti layout: one title line between two rules, a summary, plain headings, captions under the pictures.
    const banner = report.style === 'banner';
    const rule = () => {
        y += 8;
        doc.moveTo(MARGIN + 20, y).lineTo(MARGIN + width - 20, y).lineWidth(0.8).strokeColor(BLUE).stroke();
        y += 8;
    };
    const drawBanner = (value) => {
        rule();
        doc.fillColor(BLUE);
        draw(layout(value, { font: 'bold', size: 16 }), 'center');
        doc.fillColor('black');
        rule();
    };
    if (banner) {
        drawBanner(report.headline || `${report.title} ${report.subtitle}  วันที่ ${report.operationDate}`);
        if (report.intro) {
            y += 16;
            draw(layout(report.intro));
        }
    } else {
        draw(layout(report.title, { font: 'bold', size: 15 }), 'center');
        draw(layout(report.subtitle, { font: 'bold', size: 13 }), 'center');
        draw(layout(`วันที่ดำเนินการ ${report.operationDate}`), 'right');
    }

    report.sections.forEach((section, index) => {
        // A further headline, on a new page (a report about more than one device).
        if (section.banner) {
            newPage();
            drawBanner(section.banner);
        }
        const heading = layout(section.heading, { font: banner ? 'regular' : 'bold', size: 13 });
        const body = layout(section.text, { indent: banner ? 0 : 18 });
        const caption = layout(section.caption || `รูปที่ ${index + 1}`, { size: banner ? 12 : 11 });
        let image = null;
        if (section.image) {
            const { width: w, height: h } = section.image;
            const scale = Math.min(width / w, MAX_IMAGE_HEIGHT / h, 0.75);
            image = { width: w * scale, height: h * scale };
        }

        // A section without text (the finding is in its heading) has no body lines.
        if (!section.text) body.lines = [];
        const total = 10 + heading.lines.length * heading.lineHeight + body.lines.length * body.lineHeight
            + (image ? image.height + 6 + caption.lineHeight : 0);
        if (y + total > bottom && total <= bottom - MARGIN) newPage();
        else y += 10;

        draw(heading);
        draw(body);
        if (image) {
            if (y + image.height + caption.lineHeight > bottom) newPage();
            doc.image(section.image.data, MARGIN + (width - image.width) / 2, y, image);
            y += image.height + 6;
            draw(caption, banner ? 'left' : 'center');
        }
    });

    doc.end();
});

module.exports = buildPdf;
