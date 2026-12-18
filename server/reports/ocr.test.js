const assert = require('node:assert/strict');
const test = require('node:test');
const { parseDashboard, parseCluster, parseFirewall, parseFileSize, parsePrimera, parseClock, agree } = require('./ocr');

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

test('reads the firewall dashboard widgets', () => {
    const lines = boxes(
        word('System Resources', 10, 90, 10),
        word('Management CPU', 10, 80, 40), word('7%', 200, 215, 40),
        word('Data Plane CPU', 10, 80, 70), word('3%', 200, 215, 70),
        word('Session Count', 10, 80, 100), word('12,345 / 4,999,998', 200, 300, 100),
        word('ACC Risk Factor (Last 60 minutes)', 10, 200, 140), word('3.4', 20, 40, 170)
    );

    assert.deepEqual(parseFirewall(lines, 300),
        { mgmtCpu: '7', dataCpu: '3', sessionCount: '12345', risk: '3.4' });
});

test('the 60 in "Last 60 minutes" is not the risk factor', () => {
    const lines = boxes(word('ACC Risk Factor (Last 60 minutes)', 10, 200, 140));

    assert.equal(parseFirewall(lines, 300).risk, undefined);
});

test('reads the size of the traffic log, not of the .gz, in GB', () => {
    const lines = boxes(
        word('2026_11_19.traffic.log.gz', 10, 120, 10), word('1.2 GB', 300, 340, 10),
        word('2026_11_19.traffic.log', 10, 120, 40), word('12.34 GB', 300, 350, 40)
    );
    assert.deepEqual(parseFileSize(lines, 400), { fileSize: '12.34' });

    const explorer = boxes(word('2026_11_19.traffic.log', 10, 120, 40), word('13,631,488 KB', 300, 380, 40));
    assert.deepEqual(parseFileSize(explorer, 400), { fileSize: '13' });
});

test('reads the taskbar clock', () => {
    assert.deepEqual(parseClock(boxes(word('16:38', 10, 40), word('1/12/2569', 10, 60, 30))), { time: '16:38' });
    assert.deepEqual(parseClock(boxes(word('9:05 PM', 10, 40))), { time: '21:05' });
    assert.deepEqual(parseClock(boxes(word('1/12/2569', 10, 60))), { time: undefined });
});

test('drops a value on which two readings disagree', () => {
    assert.deepEqual(agree([{ cpu: '47.35', memory: '38.78' }, { cpu: '47.05' }]), { memory: '38.78' });
});

test('reads the ID and the Task Detail lines of a Primera scheduled task', () => {
    const lines = boxes(
        word('ID', 20, 40, 100), word('15938', 120, 170, 100),
        word('2026-12-18 03:00:00 +07 Created task.', 20, 300, 300),
        word('2026-12-18 03:00:00 +07 Updated Executing "Snapshot3DSnapshotDa325_VV_SET1" as 1:26653', 20, 600, 320),
        word('2026-12-18 03:00:01 +07 Completed scheduled task.', 20, 400, 340)
    );

    const { id, detail } = parsePrimera(lines, 600);
    assert.equal(id, '15938');
    assert.equal(detail, [
            '2026-12-18 03:00:00 +07 Created task.',
            '2026-12-18 03:00:00 +07 Updated Executing "Snapshot3DSnapshotDa325_VV_SET1" as 1:26653',
            '2026-12-18 03:00:01 +07 Completed scheduled task.'
    ].join('\n'));
});

test('numbers inside Task Detail lines are never taken as the ID', () => {
    const lines = boxes(word('ID', 20, 40, 100), word('2026-12-18 03:00:01 +07 Completed scheduled task.', 20, 400, 100));

    assert.equal(parsePrimera(lines, 600).id, undefined);
});

test('puts back the quotes around the task name that were read as other marks', () => {
    const lines = boxes(word("2026-12-18 03:00:00 +07 Updated Executing *Snapshot3DSnapshotDa325_VV_SET1' as 1:26653", 20, 600, 100));

    assert.equal(parsePrimera(lines, 600).detail,
        '2026-12-18 03:00:00 +07 Updated Executing "Snapshot3DSnapshotDa325_VV_SET1" as 1:26653');
});

test('reads Start time and End time of the English console as Thai text', () => {
    const lines = boxes(
        word('Start time', 20, 90, 100), word('December 18, 2026, 3:00:00 AM', 200, 420, 100),
        word('End time', 20, 80, 130), word('December18,2026,3:00:01AM', 200, 420, 130)
    );
    const { start, end } = parsePrimera(lines, 600);

    assert.equal(start, '18 ธ.ค. 2569, 3 นาฬิกา 0 นาที 00 วินาที');
    assert.equal(end, '18 ธ.ค. 2569, 3 นาฬิกา 0 นาที 01 วินาที');
});

test('Start time in the afternoon is written with the 24-hour clock', () => {
    const lines = boxes(word('Start time', 20, 90, 100), word('January 5, 2027, 12:05:09 PM', 200, 420, 100));

    assert.equal(parsePrimera(lines, 600).start, '5 ม.ค. 2570, 12 นาฬิกา 5 นาที 09 วินาที');
});
