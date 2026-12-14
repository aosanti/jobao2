const { Document, Packer, Paragraph, TextRun, ImageRun, AlignmentType, BorderStyle } = require('docx');

const FONT = 'TH Sarabun New';
const BLUE = '4F81BD';
const MAX_IMAGE_WIDTH = 640; // px at 96 dpi, A4 with 2 cm margins
const MAX_IMAGE_HEIGHT = 400;

const text = (value, options = {}) => new TextRun({ text: value, font: FONT, size: 32, ...options });

const buildDocx = (report) => {
    // "banner" is the Cacti layout: one title line between two rules, a summary, plain headings, captions under the pictures.
    const banner = report.style === 'banner';
    const rule = { style: BorderStyle.SINGLE, size: 6, color: BLUE, space: 12 };
    const children = banner ? [
        new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 200, after: 400 },
            border: { top: rule, bottom: rule },
            children: [text(report.headline || `${report.title} ${report.subtitle}  วันที่ ${report.operationDate}`, { bold: true, italics: true, size: 40, color: BLUE })]
        }),
        ...(report.intro ? report.intro.split('\n').map((line, i) => new Paragraph({ spacing: { before: i ? 0 : 200 }, children: [text(line)] })) : [])
    ] : [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [text(report.title, { bold: true, size: 36 })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [text(report.subtitle, { bold: true })] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 200 }, children: [text(`วันที่ดำเนินการ ${report.operationDate}`)] })
    ];

    report.sections.forEach((section, index) => {
        // A further headline, on a new page (a report about more than one device).
        if (section.banner) {
            children.push(new Paragraph({
                alignment: AlignmentType.CENTER,
                pageBreakBefore: true,
                keepNext: true,
                spacing: { before: 200, after: 200 },
                border: { top: rule, bottom: rule },
                children: [text(section.banner, { bold: true, italics: true, size: 40, color: BLUE })]
            }));
        }
        children.push(new Paragraph({ keepNext: true, spacing: { before: 200 }, children: [text(section.heading, { bold: !banner })] }));
        (section.text ? section.text.split('\n') : []).forEach(line => {
            children.push(new Paragraph({ keepNext: true, indent: { left: banner ? 0 : 360 }, children: [text(line)] }));
        });
        if (!section.image) return;

        const { data, type, width, height } = section.image;
        const scale = Math.min(1, MAX_IMAGE_WIDTH / width, MAX_IMAGE_HEIGHT / height);
        children.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            keepNext: true,
            children: [new ImageRun({
                type,
                data,
                transformation: { width: Math.round(width * scale), height: Math.round(height * scale) }
            })]
        }));
        children.push(new Paragraph({
            alignment: banner ? AlignmentType.LEFT : AlignmentType.CENTER,
            children: [text(section.caption || `รูปที่ ${index + 1}`, { size: banner ? 32 : 28 })]
        }));
    });

    const doc = new Document({
        sections: [{
            properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 } } },
            children
        }]
    });
    return Packer.toBuffer(doc);
};

module.exports = buildDocx;
