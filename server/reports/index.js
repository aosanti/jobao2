const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { imageSize } = require('image-size');
const buildDocx = require('./docx');
const buildPdf = require('./pdf');
const ocr = require('./ocr');

const router = express.Router();
const MAX_SECTIONS = 20; // Nutanix has 6 sections, Cacti 4, Firewall/IPS 14
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, fieldSize: 100 * 1024 } });

const formats = {
    docx: { build: buildDocx, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    pdf: { build: buildPdf, mime: 'application/pdf' }
};

// Returns null unless the buffer really is a PNG or JPEG.
const readImage = (data) => {
    try {
        const { type, width, height } = imageSize(data);
        if ((type === 'png' || type === 'jpg') && width && height) return { data, type, width, height };
    } catch (e) {}
    return null;
};

const isText = (value, max) => typeof value === 'string' && value.length <= max;

router.post('/ocr', upload.single('image'), async (req, res) => {
    const image = req.file && readImage(req.file.buffer);
    if (!image || !ocr.kinds.includes(req.body.kind)) return res.status(400).json({ message: 'Invalid image' });
    try {
        res.json(await ocr.readValues(image.data, req.body.kind));
    } catch (error) {
        console.error('OCR failed:', error);
        res.status(500).json({ message: 'อ่านค่าจากรูปไม่สำเร็จ' });
    }
});

const imageFields = Array.from({ length: MAX_SECTIONS }, (_, i) => ({ name: `image${i}`, maxCount: 1 }));

router.post('/weekly/:format', upload.fields(imageFields), async (req, res) => {
    const format = Object.hasOwn(formats, req.params.format) ? formats[req.params.format] : null;
    if (!format) return res.status(404).json({ message: 'Unknown format' });

    let report;
    try {
        report = JSON.parse(req.body.report);
    } catch (e) {
        return res.status(400).json({ message: 'Invalid report data' });
    }
    const valid = report && [report.title, report.subtitle, report.operationDate].every(v => isText(v, 500))
        && (report.style === undefined || report.style === 'banner')
        && (report.intro === undefined || isText(report.intro, 4000))
        && (report.headline === undefined || isText(report.headline, 500))
        && Array.isArray(report.sections) && report.sections.length >= 1 && report.sections.length <= MAX_SECTIONS
        && report.sections.every(s => s && isText(s.heading, 500) && isText(s.text, 4000)
            && (s.caption === undefined || isText(s.caption, 500))
            && (s.banner === undefined || isText(s.banner, 500)));
    if (!valid) return res.status(400).json({ message: 'Invalid report data' });

    for (let i = 0; i < report.sections.length; i++) {
        const file = req.files?.[`image${i}`]?.[0];
        report.sections[i].image = file ? readImage(file.buffer) : null;
        if (file && !report.sections[i].image) {
            return res.status(400).json({ message: `รูปที่ ${i + 1} ต้องเป็นไฟล์ PNG หรือ JPG` });
        }
    }

    try {
        const buffer = await format.build(report);
        res.setHeader('Content-Type', format.mime);
        res.send(buffer);
    } catch (error) {
        console.error('Report generation failed:', error);
        res.status(500).json({ message: 'สร้างเอกสารไม่สำเร็จ' });
    }
});

// One .cmd file that installs NccMail.ps1 on the PC of the person using the web page.
router.get('/nccmail/installer', (req, res) => {
    const read = name => fs.readFileSync(path.join(__dirname, 'nccmail', name), 'utf8').replace(/^﻿/, '');
    const content = `${read('install.cmd')}#=NCCMAIL=\n${read('NccMail.ps1')}`.replace(/\r?\n/g, '\r\n');
    res.attachment('Install-NccMail.cmd');
    res.send(Buffer.from(content, 'utf8'));
});

router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        return res.status(400).json({ message: 'รูปมีขนาดใหญ่เกินไป (สูงสุด 12 MB ต่อรูป)' });
    }
    next(error);
});

module.exports = router;
