const { Document, Packer, Paragraph, TextRun, ImageRun, AlignmentType } = require('docx');

const FONT = 'TH Sarabun New';
const MAX_IMAGE_WIDTH = 640; // px at 96 dpi, A4 with 2 cm margins
const MAX_IMAGE_HEIGHT = 400;

const text = (value, options = {}) => new TextRun({ text: value, font: FONT, size: 32, ...options });

const buildDocx = (report) => {
    const children = [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [text(report.title, { bold: true, size: 36 })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [text(report.subtitle, { bold: true })] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 200 }, children: [text(`วันที่ดำเนินการ ${report.operationDate}`)] })
    ];

    report.sections.forEach((section, index) => {
        children.push(new Paragraph({ keepNext: true, spacing: { before: 200 }, children: [text(section.heading, { bold: true })] }));
        section.text.split('\n').forEach(line => {
            children.push(new Paragraph({ keepNext: true, indent: { left: 360 }, children: [text(line)] }));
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
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [text(`รูปที่ ${index + 1}`, { size: 28 })] }));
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
