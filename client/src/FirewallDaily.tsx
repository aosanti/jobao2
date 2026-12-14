import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, FolderOpen, X } from 'lucide-react';
import { authHeaders, downloadBlob, downloadInstaller, errorMessage, formatDate, today } from './WeeklyReport';
import { toJpeg } from './PrismVpc';

const API_URL = '/api/reports';
const FOLDER_PATH = 'E:\\DATA-Server_ AO\\ISO-271001\\Paloalto\\ReviewLog-Daily\\ผลการตรวจเช็ค Firewall User-ID Status login';
const FILE_NAME = 'C_NET_ตรวจเช็คสถานะประจำวัน Firewall_USER-ID';
const EMPTY = '...';

const DEVICES = [
  { id: '5250', name: 'PA-5250', peer: '10.200.2.22' },
  { id: '5410', name: 'PA-5410', peer: '10.200.2.18' }
];
type Device = typeof DEVICES[number];

type Values = Record<string, string>;
type Image = { file: Blob; url: string };
type Field = { name: string; label: string; options?: string[] };

// An item with a `caption` has a picture; the others are text only.
type Item = {
  key: string;
  device: Device;
  label: string;
  text: string;
  caption?: string;
  figure?: number;
  fields?: Field[];
  // Values the OCR may suggest for this picture: { kind, which values of the answer go to which field }
  ocr?: { kind: string; map: Record<string, string> };
};

const csvNames = (date: string) => {
  const d = formatDate(date, false, '-');
  return [
    ...DEVICES.flatMap(({ name }) => ['System-log', 'Traffice-log', 'User-Access-system-log'].map(log => `${name}_${log}_${d}.csv`)),
    ...DEVICES.map(({ name }) => `User-ID-VsysAll_${name}_${d}.csv`)
  ];
};

const headlineOf = (device: Device, date: string) =>
  `ตรวจเช็คสถานะประจำวัน Firewall ${device.name} และ USER-ID วันที่ ${formatDate(date, false)}`;

// The date goes on its own line, so that the PDF does not break it in the middle.
const twoLines = (title: string) => title.replace(' วันที่ ', '\nวันที่ ');

// Is the receive time ("12/14 08:15:22" or "2026/12/14 08:15:22") on the date of the document?
const isOfDate = (receiveTime: string, date: string) => {
  const match = receiveTime.match(/(?:(\d{4})[/-])?(\d{1,2})[/-](\d{1,2})/);
  if (!match) return false;
  const [year, month, day] = date.split('-').map(Number);
  return (!match[1] || Number(match[1]) === year) && Number(match[2]) === month && Number(match[3]) === day;
};

const buildItems = (device: Device, date: string, values: Values): Item[] => {
  const k = (name: string) => `${device.id}_${name}`;
  const value = (name: string) => values[k(name)]?.trim() || '';
  const v = (name: string) => value(name) || EMPTY;

  const ha: [string, string][] = [['haLocal', 'Active'], ['haPeer', 'Passive'], ['ha1', 'Up'], ['ha2', 'Up']];
  const haStatus = !ha.every(([name]) => value(name)) ? EMPTY
    : ha.every(([name, good]) => value(name).toLowerCase() === good.toLowerCase()) ? 'สถานะปกติ' : 'สถานะผิดปกติ';

  // The risk factor is normal unless its number is red in the picture. The user can choose the status instead.
  const riskStatus = value('riskStatus') || (!value('risk') ? EMPTY : value('riskColor') === 'red' ? 'ผิดปกติ' : 'ปกติ');

  const time = value('receiveTime');
  const current = !!time && isOfDate(time, date);
  const sources = value('sources').toUpperCase();
  const both = /UIA-?\s*56/.test(sources) && /UIA-?\s*57/.test(sources);
  const timeStatus = !time ? '' : current ? ' วันที่ปัจจุบัน login ปกติ' : ' ไม่ใช่วันที่ปัจจุบัน';
  const sourceStatus = !sources || !time ? ''
    : both && current ? ' เข้ามาวันที่ปัจจุบัน ปกติ' : ' ไม่พบ UIA-56,UIA-57 ครบในวันที่ปัจจุบัน';

  return [
    {
      key: k('dashboard'), device, label: `1. Dashboard ${device.name}`, figure: 1,
      text: `1.ตรวจเช็คสถานะ Firewall ${device.name} Dashboard`,
      caption: `รูปที่ 1 แสดง ตรวจเช็คสถานะ Firewall ${device.name} Dashboard`,
      fields: [
        { name: k('haLocal'), label: 'High Availability: Local' },
        { name: k('haPeer'), label: `High Availability: Peer (${device.peer})` },
        { name: k('ha1'), label: 'HA1' },
        { name: k('ha2'), label: 'HA2' },
        { name: k('mgmtCpu'), label: 'Management CPU (%)' },
        { name: k('dataCpu'), label: 'Data Plane CPU (%)' },
        { name: k('sessionCount'), label: 'Session Count' },
        { name: k('sessionMax'), label: 'Session สูงสุด (เลขหลังเครื่องหมาย /)' },
        { name: k('risk'), label: 'ACC Risk Factor (Last 60 minutes)' },
        { name: k('riskStatus'), label: 'สถานะ ACC Risk Factor', options: ['', 'ปกติ', 'ผิดปกติ'] }
      ],
      ocr: {
        kind: 'firewall',
        map: Object.fromEntries(['haLocal', 'haPeer', 'ha1', 'ha2', 'mgmtCpu', 'dataCpu', 'sessionCount', 'sessionMax', 'risk', 'riskColor'].map(n => [n, k(n)]))
      }
    },
    {
      key: k('dashboardSummary'), device, label: `สรุป Dashboard ${device.name}`,
      text: `สรุปการตรวจเช็ค เช็คสถานะ Firewall ${device.name} Dashboard
1.1 ตรวจเช็ค High Availability ${haStatus}
- Local : ${v('haLocal')}
- Peer (${device.peer}) : ${v('haPeer')}
- HA1: ${v('ha1')}
- HA2: ${v('ha2')}
1.2 ตรวจเช็ค System Resources จากรูปที่ 1
Management CPU : ${v('mgmtCpu')}%
Data Plane CPU : ${v('dataCpu')}%
Session Count : ${v('sessionCount')}/${v('sessionMax')}
1.3 ตรวจเช็คสถานะ ACC Risk Factor(Last 60 minutes) : ${v('risk')} สถานะ ${riskStatus}`
    },
    {
      key: k('userid'), device, label: `2. User-ID ${device.name}`, figure: 2,
      text: '2.ตรวจเช็คสถานะ Monitor User-ID',
      caption: 'รูปที่ 2 แสดง สถานะ User-ID',
      fields: [
        { name: k('receiveTime'), label: 'Receive time ล่าสุด (เช่น 12/14 08:15:22)' },
        { name: k('sources'), label: 'Source Name ที่พบ (เช่น UIA-56,UIA-57)' }
      ],
      ocr: { kind: 'userid', map: { receiveTime: k('receiveTime'), sources: k('sources') } }
    },
    {
      key: k('useridSummary'), device, label: `สรุป User-ID ${device.name}`,
      text: `สรุปตรวจเช็ค User-ID จากรูปที่ 2
- Receive time : ${v('receiveTime')}${timeStatus}
- Source Name: ${v('sources')}${sourceStatus}`
    }
  ];
};

const FirewallDaily = () => {
  const [date, setDate] = useState(today);
  const day = date || today();
  const [values, setValues] = useState<Values>({});
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [headlines, setHeadlines] = useState<Record<string, string>>({});
  const items = DEVICES.flatMap(device => buildItems(device, day, values));
  const [images, setImages] = useState<(Image | null)[]>(() => items.map(() => null));
  const [status, setStatus] = useState<Record<number, string>>({});
  const [creating, setCreating] = useState('');
  const imageVersion = useRef<number[]>(items.map(() => 0));
  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(() => () => imagesRef.current.forEach(image => image && URL.revokeObjectURL(image.url)), []);

  const headline = (device: Device) => headlines[device.id] ?? headlineOf(device, day);
  const textOf = (index: number) => edited[items[index].key] ?? items[index].text;
  const pictureName = (item: Item) => `รูปที่ ${item.figure} (${item.device.name})`;
  const note = (index: number, message: string) => setStatus(current => ({ ...current, [index]: message }));

  const setImage = (index: number, image: Image | null) => {
    setImages(current => {
      const previous = current[index];
      if (previous) URL.revokeObjectURL(previous.url);
      return current.map((item, i) => (i === index ? image : item));
    });
  };

  const addImage = async (index: number, source: File) => {
    const version = ++imageVersion.current[index];
    const item = items[index];
    try {
      const jpeg = await toJpeg(source);
      if (version !== imageVersion.current[index]) return;
      setImage(index, { file: jpeg, url: URL.createObjectURL(jpeg) });
      if (!item.ocr) return;
      // Values read from the previous picture must not end up in this report.
      const names = Object.values(item.ocr.map);
      setValues(current => Object.fromEntries(Object.entries(current).filter(([key]) => !names.includes(key))));
      note(index, 'กำลังอ่านค่าจากรูป...');
      const form = new FormData();
      form.append('kind', item.ocr.kind);
      form.append('image', jpeg, 'ocr.jpg');
      const res = await axios.post(`${API_URL}/ocr`, form, { headers: authHeaders() });
      if (version !== imageVersion.current[index]) return;
      const read: Values = Object.fromEntries(Object.entries(item.ocr.map)
        .filter(([from]) => res.data[from] !== undefined).map(([from, to]) => [to, res.data[from]]));
      // Keep anything the user typed while the picture was being read.
      setValues(current => ({ ...read, ...current }));
      // The colour of the risk factor is not a value of its own.
      const count = Object.keys(item.ocr.map).filter(from => from !== 'riskColor');
      note(index, `อ่านค่าได้ ${count.filter(from => res.data[from] !== undefined).length}/${count.length} ค่า — กรุณาตรวจสอบกับรูปก่อนสร้างเอกสาร`);
    } catch (error: any) {
      if (version !== imageVersion.current[index]) return;
      note(index, '');
      alert(`${pictureName(item)}: ${await errorMessage(error)}`);
    }
  };

  const removeImage = (index: number) => {
    imageVersion.current[index]++;
    setImage(index, null);
    note(index, '');
  };

  const handlePaste = (index: number, event: React.ClipboardEvent) => {
    const file = Array.from(event.clipboardData.files).find(f => f.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    addImage(index, file);
  };

  const createDocument = async (format: 'docx' | 'pdf') => {
    if (!date) {
      alert('กรุณาเลือกวันที่');
      return;
    }
    const texts = items.map((_, i) => textOf(i).trim());
    const missing = items.filter((item, i) => item.caption && !images[i]).map(pictureName);
    const warnings = [
      missing.length ? `ยังไม่ได้แนบ ${missing.join(', ')}` : '',
      texts.some(text => text.includes(EMPTY)) ? 'ยังกรอกค่าไม่ครบ' : ''
    ].filter(Boolean);
    if (warnings.length && !confirm(`${warnings.join('\n')}\nต้องการสร้างเอกสารต่อหรือไม่?`)) return;

    const report = {
      title: 'ตรวจเช็คสถานะประจำวัน Firewall และ USER-ID',
      subtitle: 'ประจำวัน',
      operationDate: formatDate(date, false),
      style: 'banner',
      headline: twoLines(headline(DEVICES[0])),
      sections: items.map((item, i) => {
        const [heading, ...rest] = texts[i].split('\n');
        // The first section of each further firewall starts a new page under its own headline.
        const starts = i > 0 && item.device !== items[i - 1].device;
        return { heading, text: rest.join('\n').trim(), caption: item.caption, banner: starts ? twoLines(headline(item.device)) : undefined };
      })
    };
    const form = new FormData();
    form.append('report', JSON.stringify(report));
    // The report service matches picture N with section N.
    images.forEach((image, i) => image && form.append(`image${i}`, image.file, `image${i}`));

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

  return (
    <main className="report-page">
      <div className="add-contact">
        <h2>ข้อมูลเอกสาร</h2>
        <div className="form-grid">
          <div className="input-field">
            <label>วันที่</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="add-contact">
        <h2>สร้าง Folder วัน-เดือน-ปี</h2>
        <p className="report-note">
          กดปุ่มสร้าง Folder แล้วจะได้ {FOLDER_PATH}\{formatDate(today(), true).slice(-4)}\{formatDate(today(), false, '-')} ในเครื่อง PC ที่เปิดเว็บนี้ (ใช้วันที่ปัจจุบันเสมอ)
        </p>
        <p className="report-note">
          พร้อมสร้างไฟล์ CSV เปล่า (ไฟล์ที่มีอยู่แล้วจะไม่ถูกเขียนทับ): {csvNames(today()).join(' , ')}
        </p>
        <p className="report-note">และไฟล์ Command.txt (คำสั่ง filter สำหรับตรวจ User-ID และ system log)</p>
        <p className="report-note">
          ครั้งแรกของแต่ละเครื่อง (หรือหลังมีการอัปเดต) ให้ดาวน์โหลดตัวติดตั้งแล้วดับเบิลคลิก ถ้ากดแล้วไม่มีอะไรเกิดขึ้น แสดงว่ายังไม่ได้ติดตั้ง
        </p>
        <div className="report-actions">
          {/* A web page cannot create a folder by itself: the installer registers the "fwdailyfolder:" link. */}
          <button type="button" className="add-btn" onClick={() => { window.location.href = 'fwdailyfolder:open'; }}>
            <FolderOpen size={16} /> สร้าง Folder {formatDate(today(), false, '-')}
          </button>
          <button type="button" className="add-btn" onClick={downloadInstaller}>
            <Download size={16} /> ดาวน์โหลดตัวติดตั้ง
          </button>
        </div>
      </div>

      {items.map((item, index) => (
        <React.Fragment key={item.key}>
          {(index === 0 || item.device !== items[index - 1].device) && (
            <div className="add-contact">
              <h2>{item.device.name}</h2>
              <div className="input-field">
                <label>หัวข้อ (แก้ไขได้)</label>
                <input type="text" value={headline(item.device)} onChange={e => setHeadlines({ ...headlines, [item.device.id]: e.target.value })} />
              </div>
            </div>
          )}

          <div className="add-contact" onPaste={e => item.caption && handlePaste(index, e)}>
            <h2>{item.label}</h2>

            <div className="input-field">
              <label>ข้อความในเอกสาร{item.caption ? '' : ' — บรรทัดแรกคือหัวข้อ'} (แก้ไขได้)</label>
              <textarea
                rows={Math.max(2, textOf(index).split('\n').length)}
                value={textOf(index)}
                onChange={e => setEdited({ ...edited, [item.key]: e.target.value })}
              />
            </div>
            {edited[item.key] !== undefined && (
              <p className="report-note">
                ข้อความนี้ถูกแก้ไขเอง จะไม่อัปเดตตามค่าอัตโนมัติ{' '}
                <button
                  type="button"
                  className="report-link"
                  onClick={() => setEdited(current => {
                    const next = { ...current };
                    delete next[item.key];
                    return next;
                  })}
                >
                  คืนค่าอัตโนมัติ
                </button>
              </p>
            )}

            {item.caption && (
              <>
                <div className="report-image" tabIndex={0}>
                  {images[index] ? (
                    <>
                      <img src={images[index]!.url} alt={pictureName(item)} />
                      <button type="button" className="logout-btn" onClick={() => removeImage(index)}>
                        <X size={16} /> ลบรูป
                      </button>
                    </>
                  ) : (
                    <p>รูปที่ {item.figure}: เลือกไฟล์ หรือคลิกในกรอบนี้แล้วกด Ctrl+V เพื่อวางภาพหน้าจอ</p>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    aria-label={`เลือก${pictureName(item)}`}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) addImage(index, file);
                      e.target.value = '';
                    }}
                  />
                </div>
                <p className="report-note">{item.caption}</p>
                {status[index] && <p className="report-note">{status[index]}</p>}
              </>
            )}

            {item.fields && (
              <div className="form-grid">
                {item.fields.map(field => (
                  <div className="input-field" key={field.name}>
                    <label>{field.label}</label>
                    {field.options ? (
                      <select value={values[field.name] ?? ''} onChange={e => setValues({ ...values, [field.name]: e.target.value })}>
                        {field.options.map(option => <option key={option} value={option}>{option || 'อัตโนมัติ'}</option>)}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={values[field.name] ?? ''}
                        onChange={e => setValues({ ...values, [field.name]: e.target.value })}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </React.Fragment>
      ))}

      <p className="report-note">ไฟล์ที่ได้: {FILE_NAME}_{formatDate(today(), false, '-')}</p>
      <div className="report-actions">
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

export default FirewallDaily;
