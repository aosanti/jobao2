import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, ExternalLink, FolderOpen, X } from 'lucide-react';
import { authHeaders, downloadBlob, downloadInstaller, errorMessage, formatDate, today } from './WeeklyReport';
import { toJpeg } from './PrismVpc';

const API_URL = '/api/reports';
const FOLDER_PATH = 'E:\\DATA-Server_ AO\\ISO-271001\\Paloalto\\Check-FW-to-Log-Server-10.8.8.100';
const SERVER = 'santi@10.8.8.100';
const FILE_NAME = 'C_NET_ตรวจเช็ค-Server-เก็บ-Traffice_Threat_Log-จาก-Firewall';
const EMPTY = '...';

type Image = { file: Blob; url: string };

// The two checks. `groups` are the sets of files that must each have one file a day; `lastDay` is how many days
// before the date of the document the newest file is expected (the traffic log of the day itself is counted).
const CHECKS = [
  {
    key: 'threat', figure: 1, name: 'Threat',
    title: '1.ตรวจเช็ค การส่งและ จัดเก็บ Threat Log จาก Firewall',
    caption: 'รูปที่ 1 จัดเก็บ Threat Log จาก Firewall',
    groups: ['PA1-5410', 'PA2-5410'].map(device => ({
      label: `${device}_threat_*_last_calendar_day.csv.gz`,
      pattern: new RegExp(`${device}_threat_(\\d{4})[_-](\\d{2})[_-](\\d{2})`, 'gi'),
      lastDay: 1
    })),
    example: 'PA1-5410_threat_2026_09_14_last_calendar_day.csv.gz'
  },
  {
    key: 'traffic', figure: 2, name: 'Traffice',
    title: '2.ตรวจเช็ค การส่งและ จัดเก็บ Traffice Log จาก Firewall',
    caption: 'รูปที่ 2 จัดเก็บ Traffice Log จาก Firewall',
    groups: [{
      label: '*.traffic.log.gz และ *.traffic.log',
      pattern: /(\d{4})-(\d{2})-(\d{2})\.traffic\.log/gi,
      lastDay: 0
    }],
    example: '2026-09-13.traffic.log.gz'
  }
];
type Check = typeof CHECKS[number];

const DAY = 86400000;
const toDay = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
const show = (day: number) => formatDate(new Date(day * DAY).toISOString().slice(0, 10), false, '-');

// The days found in the file names, and the days with no file between the first one and the last expected one.
const analyse = (names: string, pattern: RegExp, expected: number) => {
  const days = [...new Set([...names.matchAll(pattern)]
    .map(m => {
      const iso = `${m[1]}-${m[2]}-${m[3]}`;
      const day = toDay(iso);
      // A date that does not exist (2026-02-30) is not counted.
      return Number.isNaN(day) || new Date(day * DAY).toISOString().slice(0, 10) !== iso ? undefined : day;
    })
    .filter((day): day is number => day !== undefined))].sort((a, b) => a - b);
  if (!days.length) return null;
  const found = new Set(days);
  const first = days[0];
  const last = days[days.length - 1];
  const gaps: [number, number][] = [];
  let missing = 0;
  for (let day = first; day <= Math.max(last, expected); day++) {
    if (found.has(day)) continue;
    missing++;
    const gap = gaps[gaps.length - 1];
    if (gap && gap[1] === day - 1) gap[1] = day; else gaps.push([day, day]);
  }
  const list = gaps.map(([a, b]) => (a === b ? show(a) : `${show(a)} ถึง ${show(b)}`)).join(', ');
  return { first: show(first), last: show(last), total: days.length, missing, list };
};

const summaryOf = (check: Check, path: string, names: string, date: string) => [
  `สรุปการตรวจเช็ค ${check.name} จาก Firewall จากรูปที่ ${check.figure}`,
  `- แสดง Path ที่จัดเก็บ : ${path.trim() || EMPTY}`,
  ...check.groups.map(group => {
    const result = analyse(names, group.pattern, toDay(date) - group.lastDay);
    if (!result) return `- ตรวจสอบ จัดเก็บ file ${group.label} วันเริ่มต้น: ${EMPTY} - วันสิ้นสุด ${EMPTY} รวมทั้งหมด: ${EMPTY} วัน`;
    const status = result.missing ? `วันหายไป ${result.missing} วัน: ${result.list}` : 'ปกติ';
    return `- ตรวจสอบ จัดเก็บ file ${group.label} วันเริ่มต้น: ${result.first} - วันสิ้นสุด ${result.last} รวมทั้งหมด: ${result.total} วัน — ${status}`;
  })
].join('\n');

const headlineOf = (date: string) =>
  `ตรวจเช็ค สถานะจัดเก็บ Traffice,Threat Log จาก Firewall ประจำทุกวัน วันที่ ${formatDate(date, false)}`;

const LogStorage = () => {
  const [date, setDate] = useState(today);
  const day = date || today();
  const [editedHeadline, setEditedHeadline] = useState<string | undefined>();
  const headline = editedHeadline ?? headlineOf(day);
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [images, setImages] = useState<Record<string, Image>>({});
  const [status, setStatus] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState('');
  const imageVersion = useRef<Record<string, number>>({});
  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(() => () => Object.values(imagesRef.current).forEach(image => URL.revokeObjectURL(image.url)), []);

  // Each check is two parts of the document: the picture, then its summary.
  const parts = CHECKS.flatMap(check => [
    { key: check.key, check, picture: true, text: check.title },
    { key: `${check.key}Summary`, check, picture: false, text: summaryOf(check, paths[check.key] || '', names[check.key] || '', day) }
  ]);
  const textOf = (part: typeof parts[number]) => edited[part.key] ?? part.text;
  const note = (key: string, message: string) => setStatus(current => ({ ...current, [key]: message }));
  const nextVersion = (key: string) => (imageVersion.current[key] = (imageVersion.current[key] || 0) + 1);

  const setImage = (key: string, image: Image | null) => {
    setImages(current => {
      if (current[key]) URL.revokeObjectURL(current[key].url);
      const next = { ...current };
      if (image) next[key] = image; else delete next[key];
      return next;
    });
  };

  const addImage = async (check: Check, source: File) => {
    const { key } = check;
    const version = nextVersion(key);
    try {
      const jpeg = await toJpeg(source);
      if (version !== imageVersion.current[key]) return;
      setImage(key, { file: jpeg, url: URL.createObjectURL(jpeg) });
      // What was read from the previous picture must not end up in this report.
      setPaths(current => ({ ...current, [key]: '' }));
      setNames(current => ({ ...current, [key]: '' }));
      note(key, 'กำลังอ่านรายชื่อไฟล์จากรูป... (ประมาณ 20-30 วินาที)');
      const form = new FormData();
      form.append('kind', 'loglist');
      form.append('image', jpeg, 'ocr.jpg');
      const res = await axios.post(`${API_URL}/ocr`, form, { headers: authHeaders() });
      if (version !== imageVersion.current[key]) return;
      const files: string = res.data.files || '';
      // Keep anything the user typed while the picture was being read.
      setPaths(current => ({ ...current, [key]: current[key] || res.data.path || '' }));
      setNames(current => ({ ...current, [key]: current[key] || files }));
      const count = files ? files.split('\n').length : 0;
      // The status bar of WinSCP tells how many files there are: a name that was not read would look like a missing day.
      const total = Number(res.data.total) || 0;
      const compare = !total ? '' : count === total ? ` ครบตามที่ WinSCP แสดง (${total} ไฟล์)`
        : ` แต่ WinSCP แสดง ${total} ไฟล์ — ตรวจวันที่ที่ขึ้นว่าหายกับรูปอีกครั้ง`;
      note(key, `อ่านชื่อไฟล์ได้ ${count} ไฟล์${compare} — กรุณาตรวจสอบกับรูปก่อนสร้างเอกสาร`);
    } catch (error: any) {
      if (version !== imageVersion.current[key]) return;
      note(key, '');
      alert(`รูปที่ ${check.figure}: ${await errorMessage(error)}`);
    }
  };

  const removeImage = (key: string) => {
    nextVersion(key);
    setImage(key, null);
    note(key, '');
  };

  const handlePaste = (check: Check, event: React.ClipboardEvent) => {
    const file = Array.from(event.clipboardData.files).find(f => f.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    addImage(check, file);
  };

  // A web page cannot create folders or start programs by itself: the installer registers these links.
  const openFolder = () => { window.location.href = 'fwlogfolder:open'; };

  const createDocument = async (format: 'docx' | 'pdf') => {
    if (!date) {
      alert('กรุณาเลือกวันที่');
      return;
    }
    const texts = parts.map(part => textOf(part).trim());
    const missing = CHECKS.filter(check => !images[check.key]).map(check => check.figure).join(', ');
    const warnings = [
      missing ? `ยังไม่ได้แนบรูปที่ ${missing}` : '',
      texts.some(text => text.includes(EMPTY)) ? 'ยังกรอกข้อมูลไม่ครบ' : ''
    ].filter(Boolean);
    if (warnings.length && !confirm(`${warnings.join('\n')}\nต้องการสร้างเอกสารต่อหรือไม่?`)) return;

    const report = {
      title: 'ตรวจเช็คสถานะจัดเก็บ Traffice,Threat Log',
      subtitle: 'ประจำวัน',
      operationDate: formatDate(date, false),
      style: 'banner',
      // The date goes on its own line, so that the PDF does not break it in the middle.
      headline: headline.replace(' วันที่ ', '\nวันที่ '),
      sections: parts.map((part, i) => {
        const [heading, ...rest] = texts[i].split('\n');
        return { heading, text: rest.join('\n').trim(), caption: part.picture ? part.check.caption : undefined };
      })
    };
    const form = new FormData();
    form.append('report', JSON.stringify(report));
    // The report service matches picture N with section N.
    parts.forEach((part, i) => part.picture && images[part.key] && form.append(`image${i}`, images[part.key].file, `image${i}`));

    setCreating(format);
    try {
      const res = await axios.post(`${API_URL}/weekly/${format}`, form, { headers: authHeaders(), responseType: 'blob' });
      downloadBlob(res.data, `${FILE_NAME}_${formatDate(today(), false, '-')}.${format}`);
    } catch (error: any) {
      alert(`สร้างเอกสารไม่สำเร็จ: ${await errorMessage(error)}`);
    } finally {
      setCreating('');
    }
  };

  const textArea = (part: typeof parts[number]) => (
    <>
      <div className="input-field">
        <label>ข้อความในเอกสาร{part.picture ? '' : ' — บรรทัดแรกคือหัวข้อ'} (แก้ไขได้)</label>
        <textarea
          rows={part.picture ? 2 : 7}
          value={textOf(part)}
          onChange={e => setEdited({ ...edited, [part.key]: e.target.value })}
        />
      </div>
      {edited[part.key] !== undefined && (
        <p className="report-note">
          ข้อความนี้ถูกแก้ไขเอง จะไม่อัปเดตตามค่าอัตโนมัติ{' '}
          <button
            type="button"
            className="report-link"
            onClick={() => setEdited(current => {
              const next = { ...current };
              delete next[part.key];
              return next;
            })}
          >
            คืนค่าอัตโนมัติ
          </button>
        </p>
      )}
    </>
  );

  return (
    <main className="report-page">
      <div className="add-contact">
        <h2>ข้อมูลเอกสาร</h2>
        <div className="form-grid">
          <div className="input-field full-width">
            <label>หัวข้อเอกสาร (แก้ไขได้)</label>
            <input type="text" value={headline} onChange={e => setEditedHeadline(e.target.value)} />
          </div>
          <div className="input-field">
            <label>วันที่</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="add-contact">
        <h2>Server เก็บ Log และ Folder ประจำวัน</h2>
        <p className="report-note">
          Folder: {FOLDER_PATH}\{formatDate(today(), true).slice(-4)}\{formatDate(today(), false, '-')} ในเครื่อง PC ที่เปิดเว็บนี้ (ใช้วันที่ปัจจุบันเสมอ)
        </p>
        <p className="report-note">
          ครั้งแรกของแต่ละเครื่อง (หรือหลังมีการอัปเดต) ให้ดาวน์โหลดตัวติดตั้งแล้วดับเบิลคลิก ถ้ากดแล้วไม่มีอะไรเกิดขึ้น แสดงว่ายังไม่ได้ติดตั้ง
        </p>
        <div className="report-actions">
          <button type="button" className="add-btn" onClick={() => { window.location.href = 'winscpfwlog:open'; }}>
            <ExternalLink size={16} /> เปิด WinSCP {SERVER}
          </button>
          <button type="button" className="add-btn" onClick={openFolder}>
            <FolderOpen size={16} /> สร้าง Folder {formatDate(today(), false, '-')}
          </button>
          <button type="button" className="add-btn" onClick={downloadInstaller}>
            <Download size={16} /> ดาวน์โหลดตัวติดตั้ง
          </button>
        </div>
      </div>

      {CHECKS.map(check => {
        const [picture, summary] = parts.filter(part => part.check === check);
        const image = images[check.key];
        return (
          <React.Fragment key={check.key}>
            <div className="add-contact" onPaste={e => handlePaste(check, e)}>
              <h2>{check.figure}. {check.name} Log</h2>
              {textArea(picture)}
              <div className="report-image" tabIndex={0}>
                {image ? (
                  <>
                    <img src={image.url} alt={`รูปที่ ${check.figure}`} />
                    <button type="button" className="logout-btn" onClick={() => removeImage(check.key)}>
                      <X size={16} /> ลบรูป
                    </button>
                  </>
                ) : (
                  <p>รูปที่ {check.figure}: เลือกไฟล์ หรือคลิกในกรอบนี้แล้วกด Ctrl+V เพื่อวางภาพหน้าจอ</p>
                )}
                <input
                  type="file"
                  accept="image/*"
                  aria-label={`เลือกรูปที่ ${check.figure}`}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) addImage(check, file);
                    e.target.value = '';
                  }}
                />
              </div>
              <p className="report-note">{check.caption}</p>
              {status[check.key] && <p className="report-note">{status[check.key]}</p>}
              <div className="input-field">
                <label>Path ที่จัดเก็บ</label>
                <input type="text" value={paths[check.key] || ''} onChange={e => setPaths({ ...paths, [check.key]: e.target.value })} />
              </div>
              <div className="input-field">
                <label>รายชื่อไฟล์ (บรรทัดละ 1 ไฟล์ เช่น {check.example}) — อ่านจากรูป หรือคัดลอกรายชื่อทั้งหมดมาวาง</label>
                <textarea rows={8} value={names[check.key] || ''} onChange={e => setNames({ ...names, [check.key]: e.target.value })} />
              </div>
            </div>

            <div className="add-contact">
              <h2>สรุป {check.name} จากรูปที่ {check.figure}</h2>
              {textArea(summary)}
            </div>
          </React.Fragment>
        );
      })}

      <p className="report-note">ไฟล์ที่ได้: {FILE_NAME}_{formatDate(today(), false, '-')}</p>
      <div className="report-actions">
        <button type="button" className="add-btn" onClick={openFolder}>
          <FolderOpen size={16} /> เปิด Folder {formatDate(today(), false, '-')}
        </button>
        <button type="button" className="add-btn" disabled={!!creating} onClick={() => createDocument('docx')}>
          <Download size={16} /> {creating === 'docx' ? 'กำลังสร้าง...' : 'ดาวน์โหลด DOCX'}
        </button>
        <button type="button" className="add-btn" disabled={!!creating} onClick={() => createDocument('pdf')}>
          <Download size={16} /> {creating === 'pdf' ? 'กำลังสร้าง...' : 'ดาวน์โหลด PDF'}
        </button>
      </div>
    </main>
  );
};

export default LogStorage;
