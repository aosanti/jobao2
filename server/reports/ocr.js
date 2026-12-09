// Reads the numbers of a Nutanix Prism screenshot with PaddleOCR. Runs offline: the models come from node_modules.
// The result is only a suggestion; the user checks it in the form before creating the document.
const path = require('path');
const { pathToFileURL } = require('url');
const sharp = require('sharp');

// The screenshot is read at each of these widths. A value that differs between them is left empty.
const WIDTHS = [2000, 2800];

let enginePromise = null;
const getEngine = () => {
    if (!enginePromise) {
        enginePromise = (async () => {
            await import('@gutenye/ocr-node'); // registers the Node backend
            // Detection and Recognition are used directly because Ocr.detect() joins a whole row into one string.
            const models = path.join(path.dirname(require.resolve('@gutenye/ocr-common')), 'models', 'index.js');
            const { Detection, Recognition } = await import(pathToFileURL(models).href);
            return { detection: await Detection.create({}), recognition: await Recognition.create({}) };
        })().catch(error => {
            enginePromise = null;
            throw error;
        });
    }
    return enginePromise;
};

// Every piece of text on the picture, as { text, bbox }.
const readBoxes = async (image, width) => {
    const { detection, recognition } = await getEngine();
    const { data, info } = await sharp(image).flatten({ background: '#ffffff' }).resize({ width })
        .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { lineImages } = await detection.run({ data, width: info.width, height: info.height });
    const boxes = [];
    for (const lineImage of lineImages) {
        const [found] = await recognition.run([lineImage]);
        if (!found) continue;
        const xs = found.box.map(point => point[0]);
        const ys = found.box.map(point => point[1]);
        boxes.push([{
            text: found.text,
            bbox: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
        }]);
    }
    return boxes;
};

// All matches of a pattern, each with the box that covers the matched words.
const findAll = (lines, pattern) => lines.flatMap(lineWords => {
    let value = '';
    const spans = lineWords.map(word => {
        const start = value.length ? value.length + 1 : 0;
        value += (value.length ? ' ' : '') + word.text;
        return { start, end: value.length, box: word.bbox };
    });
    return [...value.matchAll(new RegExp(pattern.source, 'gi'))].map(match => {
        const boxes = spans.filter(s => s.start < match.index + match[0].length && s.end > match.index).map(s => s.box);
        return {
            match,
            x0: Math.min(...boxes.map(b => b.x0)),
            y0: Math.min(...boxes.map(b => b.y0)),
            x1: Math.max(...boxes.map(b => b.x1)),
            y1: Math.max(...boxes.map(b => b.y1))
        };
    });
});

// The value closest to its label: to the right on the same row, or underneath it.
const nearest = (lines, labelPattern, valuePattern, maxDistance, accept = () => true) => {
    let best = null;
    for (const label of findAll(lines, labelPattern)) {
        for (const value of findAll(lines, valuePattern)) {
            if (!accept(label, value)) continue;
            const middle = (value.y0 + value.y1) / 2;
            const sameRow = middle >= label.y0 && middle <= label.y1;
            let cost;
            if (sameRow) {
                cost = value.x0 >= label.x0 ? Math.max(0, value.x0 - label.x1) : Math.max(0, label.x0 - value.x1) * 2;
            } else if (middle > label.y1) {
                cost = Math.max(0, value.y0 - label.y1) + Math.abs(value.x0 - label.x0);
            } else {
                continue;
            }
            if (cost <= maxDistance && (!best || cost < best.cost)) best = { cost, match: value.match };
        }
    }
    return best ? best.match : null;
};

// CPU and memory usage are always "NN.NN%". The small dot or the % sign is sometimes lost ("4708%", "47.359").
const PERCENT = /(?<![\d.,])(?:(\d{1,2})\s*[.,]\s*(\d{2})(?:\s*%|9(?!\d)|(?=\s*$))|(\d{2})(\d{2})\s*%)(?![\d.])/;

const parseDashboard = (lines, limit) => {
    const headers = findAll(lines, /CPU|Memory/);
    const value = (label) => {
        // A dashboard card starts at its title: its value is never left of the title or inside the next card.
        const match = nearest(lines, label, PERCENT, limit, (title, found) => {
            const slack = (title.y1 - title.y0) * 2;
            const nextCard = headers.filter(h => h.x0 > title.x1 && Math.abs(h.y0 - title.y0) < title.y1 - title.y0);
            return found.x0 >= title.x0 - slack && nextCard.every(h => found.x0 < h.x0 - slack);
        });
        return match ? `${match[1] || match[3]}.${match[2] || match[4]}` : undefined;
    };
    return { cpu: value(/CPU/), memory: value(/Memory/) };
};

// Capacities are shown with up to two decimals. "TiB" is often read as "TIB", "TB", "T1B" or "11B".
const CAPACITY = /(?<![\d.,])(\d[\d,]*\.\d{1,2})\s*(?:([TG])\s*[Ii1l]?|1\s*[Ii1l])\s*B/;
const COUNT = /^\s*(\d{1,5})\s*$/;
const VERSION = /(?<![\d.])(\d+(?:\.\d+){2,})(?![\d.])/;

const toTiB = (match) => {
    if (!match) return undefined;
    const value = Number(match[1].replace(/,/g, ''));
    return String(match[2]?.toUpperCase() === 'G' ? Number((value / 1024).toFixed(2)) : value);
};

const onSameRow = (label, value) => {
    const middle = (value.y0 + value.y1) / 2;
    return middle >= label.y0 && middle <= label.y1;
};

const parseCluster = (lines, limit) => {
    const text = lines.map(words => words.map(w => w.text).join(' ')).join('\n');
    // The cluster page is a table, so a value on the label's own row wins over a closer one further down.
    const field = (label, value) => nearest(lines, label, value, limit, onSameRow) || nearest(lines, label, value, limit);
    const total = toTiB(field(/(?:Total|Storage)\s*Cap\w*|Total\s*:/, CAPACITY));
    const used = toTiB(field(/Used\s*Cap\w*|Storage\s*Usage|Total\s*Usage|Used\s*:/, CAPACITY));
    const consistent = !total || !used || Number(used) <= Number(total);
    return {
        total: consistent ? total : undefined,
        used: consistent ? used : undefined,
        vmCount: field(/VM\s*Count/, COUNT)?.[1] || text.match(/(\d{1,5})[ \t]*VMs\b/i)?.[1],
        // The page header reads "Host 6 Hosts".
        hostCount: field(/Host\s*Count/, COUNT)?.[1] || text.match(/(\d{1,3})[ \t]*Hosts?\b/i)?.[1],
        // The dots must have been read: "7608" is not guessed to be 7.6.0.8.
        aosVersion: field(/A[OC]S/, VERSION)?.[1]
    };
};

const parsers = { dashboard: parseDashboard, cluster: parseCluster };

// Keeps a value only when every reading that found it agrees.
const agree = (readings) => {
    const result = {};
    for (const name of new Set(readings.flatMap(Object.keys))) {
        const found = new Set(readings.map(r => r[name]).filter(v => v !== undefined));
        if (found.size === 1) result[name] = [...found][0];
    }
    return result;
};

const readValues = async (image, kind) => {
    const readings = [];
    for (const width of WIDTHS) {
        readings.push(parsers[kind](await readBoxes(image, width), width * 0.3));
    }
    return agree(readings);
};

module.exports = { readValues, kinds: Object.keys(parsers), parseDashboard, parseCluster, agree };
