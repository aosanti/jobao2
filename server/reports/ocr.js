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
            if (cost <= maxDistance && (!best || cost < best.cost)) best = { cost, match: Object.assign(value.match, { box: value }) };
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

const identical = (a, b) => a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1;
// A value inside the label's own text ("Last 60 minutes") is not the widget's value.
const outsideLabel = (label, value) => !identical(label, value);

// Palo Alto dashboard: "Management CPU 7%", "Data Plane CPU 3%", "Session Count 12345 / 4999998", "ACC Risk Factor".
const CPU_PERCENT = /(?<![\d.,])(\d{1,3}(?:\.\d+)?)\s*%/;
const SESSIONS = /(?<![\d.,])(\d[\d,]*)\s*\/\s*(\d[\d,]*)/;
const INTEGER = /(?<![\d.,])(\d[\d,]*)(?![\d.,%])/;
const RISK = /(?<![\d.,])(\d(?:\.\d+)?)(?![\d.,%])/;

const parseFirewall = (lines, limit) => {
    const near = (label, value) => nearest(lines, label, value, limit, outsideLabel);
    const sessions = near(/Session\s*Count/, SESSIONS) || near(/Session\s*Count/, INTEGER);
    return {
        mgmtCpu: near(/Management\s*CPU/, CPU_PERCENT)?.[1],
        dataCpu: near(/Data\s*Plane\s*CPU/, CPU_PERCENT)?.[1],
        sessionCount: sessions?.[1].replace(/,/g, ''),
        sessionMax: sessions?.[2]?.replace(/,/g, ''),
        risk: near(/Risk\s*Factor/, RISK)?.[1],
        ...parseHighAvailability(lines, limit)
    };
};

// The "High Availability" widget: a state on the same row as its name. "HA1" is often read as "HAI" or "HAl".
const parseHighAvailability = (lines, limit) => {
    const state = (label, value) => {
        const match = nearest(lines, label, value, limit, (name, found) => onSameRow(name, found) && found.x1 > name.x0);
        return match ? match[1][0].toUpperCase() + match[1].slice(1).toLowerCase() : undefined;
    };
    return {
        haLocal: state(/\bLocal\b/, /(Active|Passive)\b/),
        haPeer: state(/\bPeer\b/, /(Active|Passive)\b/),
        ha1: state(/\bHA\s*[1Il](?!\s*Backup)(?![A-Za-z0-9-])/, /(Up|Down)\b/),
        ha2: state(/\bHA\s*2(?!\s*Backup)(?![A-Za-z0-9-])/, /(Up|Down)\b/)
    };
};

// Palo Alto "Monitor > User-ID": the latest receive time, and the UIA agents on the rows of that day.
const LOG_TIME = /(?<![\d/])(?:(20\d{2})\/)?(1[0-2]|0?[1-9])\/([12]\d|3[01]|0?[1-9])\s*(\d{1,2}:\d{2}:\d{2})/;
const AGENT = /UIA\s*-?\s*(\d{1,3})/;

const parseUserId = (lines) => {
    const two = value => String(value).padStart(2, '0');
    const rows = findAll(lines, LOG_TIME).map(row => {
        const [, year, month, day, time] = row.match;
        const date = `${year ? `${year}/` : ''}${two(month)}/${two(day)}`;
        return { ...row, date, text: `${date} ${time.padStart(8, '0')}` };
    });
    if (!rows.length) return { receiveTime: undefined, sources: undefined };
    const latest = rows.reduce((best, row) => (row.text > best.text ? row : best));
    const today = rows.filter(row => row.date === latest.date);
    const agents = new Set(findAll(lines, AGENT)
        .filter(agent => today.some(row => onSameRow(row, agent)))
        .map(agent => Number(agent.match[1])));
    return {
        receiveTime: latest.text,
        sources: agents.size ? [...agents].sort((a, b) => a - b).map(n => `UIA-${n}`).join(',') : undefined
    };
};

// The size of "<date>.traffic.log" (not the .gz) in a file list, in GB. Explorer shows sizes in KB (1 KB = 1024 bytes).
const FILE_SIZE = /(?<![\d.,])(\d[\d,]*(?:\.\d+)?)\s*(TB|GB|MB|KB|TiB|GiB|MiB|KiB)\b/i;
const TO_GB = { TB: 1024, GB: 1, MB: 1 / 1024, KB: 1 / 1048576 };

const parseFileSize = (lines, limit) => {
    const label = /traffic\.?\s*log(?!\s*\.?\s*gz)/;
    const match = nearest(lines, label, FILE_SIZE, limit, onSameRow) || nearest(lines, label, FILE_SIZE, limit);
    if (!match) return { fileSize: undefined };
    const gb = Number(match[1].replace(/,/g, '')) * TO_GB[match[2].toUpperCase().replace('I', '')];
    return { fileSize: String(Number(gb.toFixed(2))) };
};

// A file list of the log server (WinSCP): the folder shown above it and the names of the daily log files.
const THREAT_FILE = /PA\s*([12])\s*-\s*(\d{4})[\s_.-]*threat[\s_.-]*(20\d{2})[\s_.-]*(\d{2})[\s_.-]*(\d{2})/;
const TRAFFIC_FILE = /(?<!\d)(20\d{2})\s*-\s*(\d{2})\s*-\s*(\d{2})\s*[._]?\s*traffic[\s._]*log(\s*\.?\s*gz)?/;
const SERVER_PATH = /(?<![\w.:/])\/[\w.-]+(?:\/[\w.-]+)+\/?/;

// WinSCP does not write the whole path as text. It is put together from the window title ("syslog – 10.8.8.100 –
// WinSCP") and the folder tree: going up from that folder, each parent is the nearest name further to the left.
const treePath = (lines) => {
    const folder = findAll(lines, /^\W*([\w.+-]+)\s*[-–—]\s*\d{1,3}(?:\.\d{1,3}){3}\s*[-–—]\s*WinSCP/)[0]?.match[1];
    if (!folder) return undefined;
    const names = findAll(lines, /^.*$/)
        .map(found => ({ ...found, name: found.match[0].trim().split(/\s+/).pop() }))
        .sort((a, b) => a.y0 - b.y0);
    // The tree is below the toolbars, at the left edge of the window.
    const root = names.find(n => /root/i.test(n.name));
    if (!root) return undefined;
    const limit = root.x0 + (root.y1 - root.y0) * 20;
    const tree = names.filter(n => n.y0 > root.y0 && n.x0 < limit);
    let current = tree.find(n => n.name.toLowerCase() === folder.toLowerCase());
    if (!current) return undefined;
    const parts = [current.name];
    for (const parent of tree.filter(n => n.y0 < current.y0).reverse()) {
        if (parent.x0 < current.x0 - (current.y1 - current.y0) * 0.5) {
            parts.unshift(parent.name);
            current = parent;
        }
    }
    return `/${parts.join('/')}`;
};

const parseLogList = (lines) => {
    const threat = findAll(lines, THREAT_FILE).map(({ match: [, unit, model, year, month, day] }) =>
        `PA${unit}-${model}_threat_${year}_${month}_${day}_last_calendar_day.csv.gz`);
    const traffic = findAll(lines, TRAFFIC_FILE).map(({ match: [, year, month, day, gz] }) =>
        `${year}-${month}-${day}.traffic.log${gz ? '.gz' : ''}`);
    const path = findAll(lines, SERVER_PATH).map(found => found.match[0]).sort((a, b) => b.length - a.length)[0];
    // "0 B of 3.57 GB in 0 of 183" at the bottom: how many files the folder has.
    const total = findAll(lines, /\bin\s*[\d,]+\s*of\s*([\d,]+)/)[0]?.match[1].replace(/,/g, '');
    return { path: path || treePath(lines), total, files: [...threat, ...traffic].join('\n') };
};

// HPE Primera & 3PAR "Scheduled Task": the ID of the General panel and the lines of Task Detail,
// "2026-12-18 03:00:01 +07 Completed scheduled task." Start, End and the result are worked out from those lines.
const TASK_LINE = /(20\d{2})\s*-\s*(\d{2})\s*-\s*(\d{2})\s*[ T]\s*(\d{1,2})\s*:\s*(\d{2})\s*:\s*(\d{2})(?:\s*([+-]\s*\d{2}(?::?\d{2})?))?\s*(.*)/;
const TASK_ID = /(?<![\w.,:-])\d{3,9}(?![\w.,:%-])/;
const within = (inner, outer) =>
    inner.x0 >= outer.x0 - 1 && inner.x1 <= outer.x1 + 1 && inner.y0 >= outer.y0 - 1 && inner.y1 <= outer.y1 + 1;

// The console in English shows "Start time  December 18, 2026, 3:00:00 AM"; the report writes it in Thai:
// "18 ธ.ค. 2569, 3 นาฬิกา 0 นาที 00 วินาที". Spaces are sometimes lost in the reading ("December18,2026,3:00:00AM").
const PANEL_TIME = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s*(\d{1,2})\s*,?\s*(20\d{2})\s*,?\s*(\d{1,2})\s*:\s*(\d{2})\s*:\s*(\d{2})\s*([AP])\.?\s*M/i;
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thaiPanelTime = ([, month, day, year, hour, minute, second, half]) => {
    const hours = (Number(hour) % 12) + (half.toUpperCase() === 'P' ? 12 : 0);
    return `${Number(day)} ${TH_MONTHS[EN_MONTHS.indexOf(month.toLowerCase())]} ${Number(year) + 543}, ${hours} นาฬิกา ${Number(minute)} นาที ${second} วินาที`;
};

const parsePrimera = (lines, limit) => {
    const two = value => String(value).padStart(2, '0');
    const rows = findAll(lines, TASK_LINE).sort((a, b) => a.y0 - b.y0).map(row => {
        const [, year, month, day, hour, minute, second, zone, rest] = row.match;
        const when = `${year}-${month}-${day} ${two(hour)}:${minute}:${second}${zone ? ` ${zone.replace(/\s+/g, '')}` : ''}`;
        // The quotes around the task name are often read as * ' or `
        const message = rest.trim().replace(/\bExecuting\s*[^\w\s]+\s*([\w.-]+)\W*\s+as\b/i, 'Executing "$1" as');
        return { ...row, text: `${when} ${message}`.trim() };
    });
    // A number inside a Task Detail line ("as 1:26653") is not the ID
    const id = nearest(lines, /(?<![\w])ID(?![\w])/, TASK_ID, limit, (label, value) => !rows.some(row => within(value, row)));
    const panelTime = label => {
        const found = nearest(lines, label, PANEL_TIME, limit);
        return found ? thaiPanelTime(found) : undefined;
    };
    return {
        id: id ? id[0] : undefined,
        detail: rows.length ? rows.map(row => row.text).join('\n') : undefined,
        start: panelTime(/Start\s*time/),
        end: panelTime(/End\s*time/)
    };
};

const parsers = { dashboard: parseDashboard, cluster: parseCluster, firewall: parseFirewall, filesize: parseFileSize, userid: parseUserId, loglist: parseLogList, primera: parsePrimera };

// The taskbar clock is in the bottom right corner of a full screenshot: "16:38".
const CLOCK = /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/;
const parseClock = (lines) => {
    const text = lines.map(words => words.map(w => w.text).join(' ')).join(' ');
    const match = text.match(CLOCK);
    if (!match) return { time: undefined };
    let hour = Number(match[1]);
    if (/\bPM\b/i.test(text) && hour < 12) hour += 12;
    if (/\bAM\b/i.test(text) && hour === 12) hour = 0;
    return { time: `${String(hour).padStart(2, '0')}:${match[2]}` };
};

const readClock = async (image) => {
    const { width, height } = await sharp(image).metadata();
    const left = Math.floor(width * 0.8);
    const top = Math.floor(height * 0.92);
    const crop = await sharp(image).flatten({ background: '#ffffff' })
        .extract({ left, top, width: width - left, height: height - top }).png().toBuffer();
    const readings = [];
    for (const scale of [4, 6]) {
        readings.push(parseClock(await readBoxes(crop, (width - left) * scale)));
    }
    return agree(readings);
};

// Reads one short piece of text, skipping the text detector (it misses a lone digit).
const readLine = async (image, padding) => {
    const { recognition } = await getEngine();
    const { data, info } = await sharp(image)
        .extend({ top: padding, bottom: padding, left: padding, right: padding, background: '#ffffff' })
        .png().toBuffer()
        .then(padded => sharp(padded).resize({ height: 48 }).toColourspace('srgb').ensureAlpha().raw()
            .toBuffer({ resolveWithObject: true }));
    const raw = { data, width: info.width, height: info.height };
    const box = [[0, 0], [info.width, 0], [info.width, info.height], [0, info.height]];
    const [found] = await recognition.run([{ image: { resize: async () => raw }, box }]);
    return found?.text.trim() || '';
};

// Keeps the colourless pixels of a crop that are not lighter than `paper`: the number stays, while a coloured
// arrow or frame drawn on the screenshot (and its soft shadow) turns white.
const textOnly = async (image, paper) => {
    const { data, info } = await sharp(image).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += info.channels) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (Math.max(r, g, b) - Math.min(r, g, b) > 50 || Math.min(r, g, b) > paper) data.fill(255, i, i + info.channels);
    }
    return sharp(data, { raw: info }).png().toBuffer();
};

// The "Critical" count of Prism Central's "Open Alerts Summary": a lone number at the far end of the row.
// The count column is taken from the "Warning" row underneath, which is right-aligned with it.
const readCritical = async (image) => {
    const source = await sharp(image).flatten({ background: '#ffffff' }).png().toBuffer();
    const size = await sharp(source).metadata();
    const lines = await readBoxes(source, WIDTHS[0]);
    const label = findAll(lines, /^\W*Critical$/)[0];
    if (!label) return undefined;
    const height = label.y1 - label.y0;
    const count = findAll(lines, COUNT)
        .filter(c => c.x0 > label.x1 && c.y0 > label.y1 && c.y0 - label.y1 < height * 4)
        .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)[0];
    if (!count) return undefined;

    // The detector stretches the picture to multiples of 32 and reports its boxes in that stretched picture.
    const to32 = value => Math.ceil(value / 32) * 32;
    const kx = size.width / to32(WIDTHS[0]);
    const ky = size.height / to32(Math.round(size.height * WIDTHS[0] / size.width));
    const h = height * ky;
    const left = Math.max(0, Math.round(count.x0 * kx - h * 1.5));
    const top = Math.max(0, Math.round((label.y0 + label.y1) / 2 * ky - h * 0.6));
    const cropped = await sharp(source).extract({
        left, top,
        width: Math.min(size.width - left, Math.round((count.x1 - count.x0) * kx + h * 2)),
        height: Math.min(size.height - top, Math.round(h * 1.2))
    }).png().toBuffer();
    // A lone digit is not read the same way at every brightness and margin: several are tried, and the values
    // that are found must all agree.
    const readings = [];
    for (const paper of [205, 235, 255]) {
        const cell = await textOnly(cropped, paper);
        for (const padding of [0, 4, 10]) {
            // A lone zero is read as "o" or a ring.
            const text = (await readLine(cell, padding)).normalize('NFKC').replace(/[oO。]/g, '0');
            readings.push(/^\d{1,5}$/.test(text) ? { critical: text } : {});
        }
    }
    return agree(readings).critical;
};

// Is the number of the "ACC Risk Factor" drawn in red? Its colour tells whether the risk is normal.
const readRiskColor = async (image) => {
    const source = await sharp(image).flatten({ background: '#ffffff' }).png().toBuffer();
    const size = await sharp(source).metadata();
    const lines = await readBoxes(source, WIDTHS[0]);
    const match = nearest(lines, /Risk\s*Factor/, RISK, WIDTHS[0] * 0.3, outsideLabel);
    if (!match) return undefined;
    // The detector stretches the picture to multiples of 32 and reports its boxes in that stretched picture.
    const to32 = value => Math.ceil(value / 32) * 32;
    const kx = size.width / to32(WIDTHS[0]);
    const ky = size.height / to32(Math.round(size.height * WIDTHS[0] / size.width));
    const left = Math.max(0, Math.round(match.box.x0 * kx));
    const top = Math.max(0, Math.round(match.box.y0 * ky));
    const { data, info } = await sharp(source).extract({
        left, top,
        width: Math.max(1, Math.min(size.width - left, Math.round((match.box.x1 - match.box.x0) * kx))),
        height: Math.max(1, Math.min(size.height - top, Math.round((match.box.y1 - match.box.y0) * ky)))
    }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    // Of the pixels that are not background, how many are red (not orange or yellow).
    let ink = 0;
    let red = 0;
    for (let i = 0; i < data.length; i += info.channels) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (Math.min(r, g, b) > 200) continue;
        ink++;
        if (r > 140 && g < 90 && b < 90) red++;
    }
    return ink && red / ink > 0.3 ? 'red' : 'normal';
};

// Red or crimson: a hue close to pure red, leaning towards purple rather than orange.
const isRed = ([r, g, b]) => {
    if (r < g || r < b || r - Math.min(g, b) <= 40) return false;
    const hue = 60 * (g - b) / (r - Math.min(g, b));
    return hue <= 12 && hue >= -40;
};

// The "ACC Risk Factor" widget: a small pale number above a bar that runs from green to red. The text detector
// misses such a number, so it is located by the bar and read on its own.
const readRiskGauge = async (image) => {
    const source = await sharp(image).flatten({ background: '#ffffff' }).png().toBuffer();
    const size = await sharp(source).metadata();
    const width = WIDTHS[1];
    const label = findAll(await readBoxes(source, width), /Risk\s*Factor/)[0];
    if (!label) return {};
    // The detector stretches the picture to multiples of 32 and reports its boxes in that stretched picture.
    const to32 = value => Math.ceil(value / 32) * 32;
    const kx = size.width / to32(width);
    const ky = size.height / to32(Math.round(size.height * width / size.width));
    const h = Math.max(8, Math.round((label.y1 - label.y0) * ky));
    const left = Math.max(0, Math.round(label.x0 * kx));
    const top = Math.min(size.height - 1, Math.round(label.y1 * ky));
    const { data, info } = await sharp(source).extract({
        left, top,
        width: Math.min(size.width - left, Math.round(size.width * 0.45)),
        height: Math.min(size.height - top, h * 10)
    }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixel = (x, y) => {
        const i = (y * info.width + x) * info.channels;
        return [data[i], data[i + 1], data[i + 2]];
    };
    // The middle of the bar, where one colour turns into another, is rather grey.
    const coloured = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) > 40;

    // The bar: the first row with a long coloured run (the marker on it may leave a small gap).
    let bar = null;
    for (let y = 0; y < info.height && !bar; y++) {
        let start = -1;
        let end = -1;
        for (let x = 0; x <= info.width; x++) {
            if (x < info.width && coloured(pixel(x, y))) {
                if (start < 0 || x - end > h * 2) start = x;
                end = x;
                if (end - start > h * 5) bar = { y, start };
                if (bar) bar.end = end;
            } else if (bar && x - end > h * 2) {
                break;
            }
        }
    }
    if (!bar) return {};

    // The number: the first band of ink above the bar that is tall enough to be a digit.
    const ink = (x, y) => {
        const p = pixel(x, y);
        return Math.min(...p) < 200 || coloured(p);
    };
    const from = Math.max(0, bar.start - h);
    const to = Math.min(info.width - 1, bar.end + h);
    let band = null;
    let first = -1;
    for (let y = 0; y <= bar.y && !band; y++) {
        let found = false;
        for (let x = from; x <= to && y < bar.y && !found; x++) found = ink(x, y);
        if (found && first < 0) first = y;
        if (!found && first >= 0) {
            if (y - first >= h * 0.5) band = { y0: first, y1: y };
            first = -1;
        }
    }
    if (!band) return {};
    let x0 = to;
    let x1 = from;
    const sum = [0, 0, 0];
    let colouredInk = 0;
    for (let y = band.y0; y < band.y1; y++) {
        for (let x = from; x <= to; x++) {
            if (!ink(x, y)) continue;
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            const p = pixel(x, y);
            if (!coloured(p)) continue;
            colouredInk++;
            p.forEach((value, i) => { sum[i] += value; });
        }
    }
    // The number has the colour of its place on the bar. The hue tells red from orange, however pale the thin
    // strokes of a small digit are.
    const riskColor = colouredInk && isRed(sum.map(value => value / colouredInk)) ? 'red' : 'normal';

    const margin = Math.round(h * 0.25);
    const crop = await sharp(source).extract({
        left: Math.max(0, left + x0 - margin),
        top: Math.max(0, top + band.y0 - margin),
        width: Math.min(size.width - Math.max(0, left + x0 - margin), x1 - x0 + 1 + margin * 2),
        height: Math.min(size.height - Math.max(0, top + band.y0 - margin), band.y1 - band.y0 + margin * 2)
    }).png().toBuffer();
    const big = sharp(crop).resize({ height: 96, kernel: 'lanczos3' });
    const variants = await Promise.all([
        big.clone().png().toBuffer(),
        big.clone().greyscale().normalise().png().toBuffer(),
        big.clone().greyscale().normalise().linear(1.6, -100).png().toBuffer()
    ]);
    const readings = [];
    for (const variant of variants) {
        for (const padding of [4, 12, 24]) {
            const value = (await readLine(variant, padding)).normalize('NFKC').replace(/\s/g, '').replace(',', '.').replace(/[oO]/g, '0');
            if (/^[0-5](\.\d)?$/.test(value)) readings.push(value);
        }
    }
    // Most of the readings must give the same value.
    const best = [...new Set(readings)].map(value => [value, readings.filter(r => r === value).length])
        .sort((a, b) => b[1] - a[1])[0];
    return { risk: best && best[1] >= 3 && best[1] / readings.length >= 0.7 ? best[0] : undefined, riskColor };
};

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
    if (kind === 'clock') return readClock(image);
    const readings = [];
    for (const width of WIDTHS) {
        readings.push(parsers[kind](await readBoxes(image, width), width * 0.3));
    }
    // A long list is rarely read completely at one width: a name found at either width counts.
    if (kind === 'loglist') {
        return {
            path: readings.map(r => r.path).filter(Boolean).sort((a, b) => b.length - a.length)[0],
            total: agree(readings.map(r => (r.total ? { total: r.total } : {}))).total,
            files: [...new Set(readings.flatMap(r => r.files.split('\n')).filter(Boolean))].sort().join('\n')
        };
    }
    // The Task Detail lines of the reading that found the most of them; the ID only when both widths agree.
    if (kind === 'primera') {
        const detail = readings.map(r => (r.detail ? r.detail.split('\n') : [])).sort((a, b) => b.length - a.length)[0];
        const same = agree(readings.map(r => Object.fromEntries(['id', 'start', 'end'].filter(name => r[name]).map(name => [name, r[name]]))));
        return { ...same, detail: detail.length ? detail.join('\n') : undefined };
    }
    const result = agree(readings);
    if (kind === 'firewall') {
        const gauge = await readRiskGauge(image);
        if (gauge.risk !== undefined) result.risk = gauge.risk;
        if (gauge.riskColor) result.riskColor = gauge.riskColor;
        else if (result.risk !== undefined) result.riskColor = await readRiskColor(image);
    }
    if (kind === 'dashboard') {
        const critical = await readCritical(image);
        if (critical !== undefined) result.critical = critical;
        else delete result.critical;
    }
    return result;
};

module.exports = {
    readValues, kinds: [...Object.keys(parsers), 'clock'],
    parseDashboard, parseCluster, parseFirewall, parseFileSize, parseUserId, parseLogList, parsePrimera, parseClock, agree
};
