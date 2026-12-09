const assert = require('node:assert/strict');
const test = require('node:test');
const { parseDashboard, parseCluster, agree } = require('./ocr');

const word = (text, x0, x1, y0 = 10) => ({ text, bbox: { x0, y0, x1, y1: y0 + 10 } });
// One piece of text per box, as PaddleOCR returns them.
const boxes = (...words) => words.map(w => [w]);

test('reads two-digit CPU and memory percentages with two decimal places', () => {
    const lines = [[
        word('CPU', 0, 25), word('Usage:', 30, 60), word('38.78%', 65, 105),
        word('Memory', 150, 195), word('Usage:', 200, 230), word('47.35%', 235, 275)
    ]];

    assert.deepEqual(parseDashboard(lines, 200), { cpu: '38.78', memory: '47.35' });
});

test('ignores percentages without exactly two decimal digits', () => {
    const lines = [[
        word('CPU', 0, 25), word('Usage:', 30, 60), word('735%', 65, 95),
        word('Memory', 150, 195), word('Usage:', 200, 230), word('47.3%', 235, 265)
    ]];

    assert.deepEqual(parseDashboard(lines, 200), { cpu: undefined, memory: undefined });
});

// Layout of the Prism Central main dashboard: the memory card is left of the CPU card.
const cards = (memory, cpu) => boxes(
    word('Cluster Memory Usage', 133, 220), word(memory, 353, 380, 50),
    word('Cluster CPU Usage', 448, 520), word(cpu, 668, 695, 50)
);

test('each card gets its own value', () => {
    assert.deepEqual(parseDashboard(cards('47.35%', '38.78%'), 400), { cpu: '38.78', memory: '47.35' });
});

test('puts back a lost dot or percent sign', () => {
    assert.deepEqual(parseDashboard(cards('4735%', '38.789'), 400), { cpu: '38.78', memory: '47.35' });
});

test('never takes the value of the neighbouring card', () => {
    assert.deepEqual(parseDashboard(cards('47.35%', ''), 400), { cpu: undefined, memory: '47.35' });
    assert.deepEqual(parseDashboard(cards('', '38.78%'), 400), { cpu: '38.78', memory: undefined });
});

test('reads the cluster table, preferring the value on the same row', () => {
    const lines = boxes(
        word('Storage Capacity', 197, 280), word('328.55 TB', 416, 470),
        word('Used Capacity', 197, 270, 40), word('124.14 11B', 570, 620, 40),
        word('VM Count', 197, 250, 70), word('726', 417, 435, 70), word('6', 200, 205, 90),
        word('AOS Version', 197, 260, 120), word('7.6.0.8', 416, 450, 120)
    );

    assert.deepEqual(parseCluster(lines, 600),
        { total: '328.55', used: '124.14', vmCount: '726', hostCount: undefined, aosVersion: '7.6.0.8' });
});

test('drops a value on which two readings disagree', () => {
    assert.deepEqual(agree([{ cpu: '47.35', memory: '38.78' }, { cpu: '47.05' }]), { memory: '38.78' });
});
