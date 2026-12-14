import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, FolderOpen, Save, X } from 'lucide-react';
import { authHeaders, downloadBlob, downloadInstaller, drawImage, errorMessage, formatDate, loadImage, today } from './WeeklyReport';

const API_URL = '/api/reports';
const ROOT_NAME = 'Daily_Nutanix-PC_LogUserAccess';
const FOLDER_PATH = 'E:\\DATA-Server_ AO\\ISO-271001\\Nutanix\\' + ROOT_NAME;
const HANDLE_KEY = 'nutanix-pc-daily-year';
const FILE_NAME = 'C_NET_ตรวจเช็ค-Private-Cloud_Nutanix-PC';
const DEFAULT_HEADLINE = 'รายงานการตรวจเช็ค Review Log เก็บ log Nutanix prism central Virtual Private Cloud';
const EMPTY = '...';

type Values = Record<string, string>;
type Image = { file: Blob; url: string };
type Field = { name: string; label: string; options?: string[] };

// An item with a `caption` has a picture (saved as <jpg> in the day folder); the others are text only.
type Item = {
  key: string;
  label: string;
  text: string;
  caption?: string;
  jpg?: string;
  fields?: Field[];
  // Numbers the OCR may suggest for this picture: { kind, which values of the answer go to which field }
  ocr?: { kind: string; map: Record<string, string> };
};

const OCR_FIELDS = { dashboard: ['cpu', 'memory'], capacity: ['total', 'used'] };

const buildItems = (date: string, values: Values): Item[] => {
  const d = formatDate(date, false, '-');
  const v = (name: string) => values[name]?.trim() || EMPTY;
  const total = Number(values.total);
  const used = Number(values.used);
  const numbers = values.total?.trim() && values.used?.trim() && total > 0 && used >= 0;
  const percent = numbers ? ((used / total) * 100).toFixed(1) : '';
  const available = values.available?.trim() || (numbers ? (total - used).toFixed(2) : '');
  return [
    {
      key: 'dashboard', label: 'ข้อ 1 Dashboard',
      text: `1.จากรูปที่ 1 รายละเอียดการตรวจเช็ค Dashboard-Nutanix prism central_${d}`,
      caption: 'รูปที่ 1 แสดงรายละเอียดการตรวจเช็ค Dashboard Status Nutanix prism central',
      jpg: `1.Dashboard-Nutanix-PC_${d}.jpg`,
      fields: [
        { name: 'critical', label: 'Open Alerts Summary: Critical' },
        { name: 'resilience', label: 'Cluster Storage: Cluster Resilency', options: ['OK', 'ไม่ OK'] },
        { name: 'memory', label: 'Cluster Memory Usage (%)' },
        { name: 'cpu', label: 'Cluster CPU Usage (%)' }
      ],
      ocr: { kind: 'dashboard', map: { critical: 'critical', cpu: 'cpu', memory: 'memory' } }
    },
    {
      key: 'dashboardSummary', label: 'สรุปรูปที่ 1',
      text: `จากรูปที่ 1 สรุป ตรวจเช็ค สถานะระบบ
- Open Alerts Summary ตรวจเช็คค่า Critical: ${v('critical')}
- Cluster Storage Cluster Nutanix-2025 Cluster Resilency: ${values.resilience || 'OK'}
- Cluster Memory Usage ${v('memory')}%
- Cluster CPU Usage ${v('cpu')}%`
    },
    {
      key: 'version', label: 'ข้อ 2 Version',
      text: `2.จากรูปที่ 2 รายละเอียดการตรวจเช็ค Version-Nutanix prism central_${d}`,
      caption: 'รูปที่ 2 แสดงรายละเอียดการตรวจเช็ค Version Nutanix prism central',
      jpg: `2.Version-Nutanix-PC_${d}.jpg`
    },
    {
      key: 'summary', label: 'ข้อ 3 Summary',
      text: `3.จากรูปที่ 3 รายละเอียดการตรวจเช็ค Summary_Nutanix-2025_${d}`,
      caption: 'รูปที่ 3 แสดงรายละเอียดการตรวจเช็ค Summary_Nutanix-2025',
      jpg: `3.Summary_Nutanix-2025_${d}.jpg`,
      fields: [
        { name: 'total', label: 'Total Capacity (TiB)' },
        { name: 'used', label: 'Total Usage (TiB)' },
        { name: 'available', label: `Available Capacity (TiB) — เว้นว่างไว้ให้คำนวณ${available ? ` (${available})` : ''}` }
      ],
      ocr: { kind: 'cluster', map: { total: 'total', used: 'used' } }
    },
    {
      key: 'summaryText', label: 'สรุปรูปที่ 3',
      text: `จากรูปที่ 3 สรุป ตรวจเช็ค สถานะระบบ ระบบทำงานปกติ
ค่า Metrics
Total Capacity: ${v('total')} TiB
Total Usage: ${v('used')} TiB (${percent || EMPTY}%)
Available Capacity ${available || EMPTY} TiB`
    },
    {
      key: 'alerts', label: 'ข้อ 4 Alerts',
      text: `4.จากรูปที่ 4 รายละเอียดการตรวจเช็ค Alerts_${d} การทำงานปกติ`,
      caption: 'รูปที่ 4 แสดงรายละเอียดการตรวจเช็ค Alerts_Nutanix prism central',
      jpg: `4.Alerts_${d}.jpg`
    },
    {
      key: 'events', label: 'ข้อ 5 Events',
      text: `5.จากรูปที่ 5 รายละเอียดการตรวจเช็ค Events_${d} การทำงานปกติ`,
      caption: 'รูปที่ 5 แสดงรายละเอียดการตรวจเช็ค Events_Nutanix prism central',
      jpg: `5.Events_${d}.jpg`
    },
    {
      key: 'audit', label: 'ข้อ 6 Audit',
      text: `6.จากรูปที่ 6 รายละเอียดการตรวจเช็ค Audit_${d} การทำงาน login ปกติ`,
      caption: 'รูปที่ 6 แสดงรายละเอียดการตรวจเช็ค Audit_Nutanix prism central',
      jpg: `6.Audit_${d}.jpg`
    }
  ];
};

const csvNames = (date: string) => ['Alerts', 'Events-log', 'Events-User-Access-log', 'Audit-log']
  .map(name => `${name}_${formatDate(date, false, '-')}.csv`);

// --- the Daily_Nutanix-PC_LogUserAccess folder on the user's PC ---------------------------------------
// A web page may not write to a path by itself. The user picks the Buddhist-year folder (2569 ...); the browser
// remembers it, and the day folder, the CSV files and the pictures are written inside it.
const store = async (): Promise<IDBObjectStore> => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('jobao2-handles', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return db.transaction('handles', 'readwrite').objectStore('handles');
};
const wait = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

const writable = async (handle: any) => {
  const options = { mode: 'readwrite' };
  return (await handle.queryPermission(options)) === 'granted' || (await handle.requestPermission(options)) === 'granted';
};

// The year folder of the date: the remembered one when it is that year, otherwise the user picks it.
// Returns null when the user cancels.
const yearFolder = async (beYear: string, pickAgain: boolean): Promise<any> => {
  const picker = (window as any).showDirectoryPicker;
  if (!picker) throw new Error('เบราว์เซอร์นี้เลือก Folder ไม่ได้ กรุณาใช้ Chrome หรือ Edge');
  if (!pickAgain) {
    // Remembering is best effort: it fails e.g. in a private window.
    const remembered: any = await (async () => wait((await store()).get(HANDLE_KEY)))().catch(() => undefined);
    if (remembered?.name === beYear && (await writable(remembered))) return remembered;
  }
  let picked: any;
  try {
    picked = await picker.call(window, { id: 'nutanix-pc-daily', mode: 'readwrite' });
  } catch (error: any) {
    if (error?.name === 'AbortError') return null;
    throw error;
  }
  let year = picked;
  if (picked.name === ROOT_NAME) year = await picked.getDirectoryHandle(beYear, { create: true });
  else if (!/^\d{4}$/.test(picked.name)) {
    alert(`Folder ที่เลือกคือ "${picked.name}"\nกรุณาเลือก Folder ปี พ.ศ. (เช่น ${beYear}) ใน ${ROOT_NAME}`);
    return null;
  }
  if (year.name !== beYear && !confirm(`Folder ปีที่เลือกคือ ${year.name} แต่วันที่ในเอกสารเป็นปี ${beYear}\nต้องการสร้าง Folder ใน ${year.name} ต่อหรือไม่?`)) return null;
  await (async () => wait((await store()).put(year, HANDLE_KEY)))().catch(() => undefined);
  return year;
};

const exists = async (folder: any, name: string) => {
  try {
    await folder.getFileHandle(name);
    return true;
  } catch (error: any) {
    if (error?.name === 'NotFoundError') return false;
    throw error;
  }
};

const writeFile = async (folder: any, name: string, data?: Blob) => {
  const handle = await folder.getFileHandle(name, { create: true });
  const stream = await handle.createWritable();
  if (data) await stream.write(data);
  await stream.close();
};

export const toJpeg = async (source: Blob): Promise<Blob> => {
  const { canvas } = drawImage(await loadImage(source), 1);
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Cannot convert image'))), 'image/jpeg', 0.92));
};

const PrismVpc = () => {
  const [date, setDate] = useState(today);
  const day = date || today();
  const [headline, setHeadline] = useState(DEFAULT_HEADLINE);
  const [values, setValues] = useState<Values>({ resilience: 'OK' });
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [editedIntro, setEditedIntro] = useState<string | undefined>();
  const items = buildItems(day, values);
  const intro = editedIntro ?? `รายงาน ${formatDate(day, false)}`;
  const [images, setImages] = useState<(Image | null)[]>(() => items.map(() => null));
  const [status, setStatus] = useState<Record<number, string>>({});
  const [folderInfo, setFolderInfo] = useState('');
  const [creating, setCreating] = useState('');
  const dayFolder = useRef<any>(null);
  const imageVersion = useRef<number[]>(items.map(() => 0));
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => () => imagesRef.current.forEach(image => image && URL.revokeObjectURL(image.url)), []);
  // The day folder belongs to one date.
  useEffect(() => { dayFolder.current = null; setFolderInfo(''); }, [day]);

  const figureOf = (index: number) => items.slice(0, index + 1).filter(item => item.caption).length;
  const textOf = (index: number) => edited[items[index].key] ?? items[index].text;
  const note = (index: number, message: string) => setStatus(current => ({ ...current, [index]: message }));

  const setImage = (index: number, image: Image | null) => {
    setImages(current => {
      const previous = current[index];
      if (previous) URL.revokeObjectURL(previous.url);
      return current.map((item, i) => (i === index ? image : item));
    });
  };

  // A picture replaces the file of the same name in the day folder.
  const saveImage = async (index: number, jpeg: Blob) => {
    const folder = dayFolder.current;
    if (!folder) return;
    await writeFile(folder, itemsRef.current[index].jpg!, jpeg);
    note(index, `บันทึกแล้ว: ${itemsRef.current[index].jpg}`);
  };

  const addImage = async (index: number, source: File) => {
    const version = ++imageVersion.current[index];
    const item = items[index];
    try {
      const jpeg = await toJpeg(source);
      if (version !== imageVersion.current[index]) return;
      setImage(index, { file: jpeg, url: URL.createObjectURL(jpeg) });
      // Numbers read from the previous picture must not end up in this report.
      const names = item.ocr ? Object.values(item.ocr.map) : [];
      if (names.length) setValues(current => Object.fromEntries(Object.entries(current).filter(([key]) => !names.includes(key))));
      note(index, '');
      try {
        await saveImage(index, jpeg);
      } catch (error: any) {
        note(index, `ยังบันทึกลง Folder ไม่ได้ (${error?.message || error}) กดปุ่ม "บันทึกรูปลง Folder" อีกครั้ง`);
      }

      if (!item.ocr) return;
      note(index, (status[index] ? `${status[index]}\n` : '') + 'กำลังอ่านตัวเลขจากรูป...');
      const form = new FormData();
      form.append('kind', item.ocr.kind);
      form.append('image', jpeg, 'ocr.jpg');
      const res = await axios.post(`${API_URL}/ocr`, form, { headers: authHeaders() });
      if (version !== imageVersion.current[index]) return;
      const read: Values = Object.fromEntries(Object.entries(item.ocr.map)
        .filter(([from]) => res.data[from] !== undefined).map(([from, to]) => [to, res.data[from]]));
      // Keep anything the user typed while the picture was being read.
      setValues(current => ({ ...read, ...current }));
      note(index, `อ่านค่าได้ ${Object.keys(read).length}/${Object.keys(item.ocr.map).length} ค่า — กรุณาตรวจสอบกับรูปก่อนสร้างเอกสาร`);
    } catch (error: any) {
      if (version !== imageVersion.current[index]) return;
      note(index, '');
      alert(`รูปที่ ${figureOf(index)}: ${await errorMessage(error)}`);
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

  // Makes <year>\<dd-MM-yyyy> and the four empty CSV files (an existing file is never replaced), then saves
  // the pictures that are already attached.
  const createFolder = async (pickAgain: boolean) => {
    if (!date) {
      alert('กรุณาเลือกวันที่');
      return;
    }
    try {
      const beYear = formatDate(date, true).slice(-4);
      const year = await yearFolder(beYear, pickAgain);
      if (!year) return;
      const folder = await year.getDirectoryHandle(formatDate(date, false, '-'), { create: true });
      const created: string[] = [];
      for (const name of csvNames(date)) {
        if (!(await exists(folder, name))) {
          await writeFile(folder, name);
          created.push(name);
        }
      }
      dayFolder.current = folder;
      setFolderInfo(`${year.name}\\${folder.name}`);
      const saved: string[] = [];
      for (let i = 0; i < images.length; i++) {
        if (images[i]) {
          await saveImage(i, images[i]!.file);
          saved.push(items[i].jpg!);
        }
      }
      alert(`พร้อมใช้งาน Folder: ${year.name}\\${folder.name}\nสร้างไฟล์ CSV ใหม่ ${created.length} ไฟล์ (ที่มีอยู่แล้วไม่ถูกเขียนทับ)${saved.length ? `\nบันทึกรูป ${saved.length} รูป` : ''}`);
    } catch (error: any) {
      alert(`สร้าง Folder ไม่สำเร็จ: ${error?.message || error}`);
    }
  };

  const saveAllImages = async () => {
    if (!dayFolder.current) {
      await createFolder(false);
      return;
    }
    try {
      await writable(dayFolder.current);
      let count = 0;
      for (let i = 0; i < images.length; i++) {
        if (images[i]) {
          await saveImage(i, images[i]!.file);
          count++;
        }
      }
      alert(count ? `บันทึกรูป ${count} รูปลง Folder ${folderInfo} แล้ว` : 'ยังไม่ได้แนบรูป');
    } catch (error: any) {
      alert(`บันทึกรูปไม่สำเร็จ: ${error?.message || error}`);
    }
  };

  const createDocument = async (format: 'docx' | 'pdf') => {
    if (!date) {
      alert('กรุณาเลือกวันที่');
      return;
    }
    // The document is saved in today's folder on the user's PC. The folder is asked for first: the browser only
    // allows that right after the click.
    const now = today();
    const fileName = `${FILE_NAME}_${formatDate(now, false, '-')}.${format}`;
    let folder: any = null;
    let path = '';
    let folderError = 'ยังไม่ได้เลือก Folder';
    try {
      const year = await yearFolder(formatDate(now, true).slice(-4), false);
      if (year) {
        folder = await year.getDirectoryHandle(formatDate(now, false, '-'), { create: true });
        path = `${year.name}\\${folder.name}`;
      }
    } catch (error: any) {
      folderError = error?.message || String(error);
    }

    const texts = items.map((_, i) => textOf(i).trim());
    const warnings = [
      items.flatMap((item, i) => (item.caption && !images[i] ? [figureOf(i)] : [])).join(', ') && `ยังไม่ได้แนบรูปที่ ${items.flatMap((item, i) => (item.caption && !images[i] ? [figureOf(i)] : [])).join(', ')}`,
      texts.some(text => text.includes(EMPTY)) ? 'ยังกรอกตัวเลขไม่ครบ' : ''
    ].filter(Boolean);
    if (warnings.length && !confirm(`${warnings.join('\n')}\nต้องการสร้างเอกสารต่อหรือไม่?`)) return;

    const report = {
      title: 'รายงานการตรวจเช็ค Review Log',
      subtitle: 'ประจำวัน',
      operationDate: formatDate(date, false),
      style: 'banner',
      headline,
      intro,
      sections: items.map((item, i) => {
        const [heading, ...rest] = texts[i].split('\n');
        return { heading, text: rest.join('\n').trim(), caption: item.caption };
      })
    };
    const form = new FormData();
    form.append('report', JSON.stringify(report));
    // The report service matches picture N with section N.
    images.forEach((image, i) => image && form.append(`image${i}`, image.file, `image${i}`));

    setCreating(format);
    try {
      const res = await axios.post(`${API_URL}/weekly/${format}`, form, { headers: authHeaders(), responseType: 'blob' });
      if (folder) {
        try {
          await writeFile(folder, fileName, res.data);
          alert(`บันทึกแล้ว: ...\\${ROOT_NAME}\\${path}\\${fileName}`);
          return;
        } catch (error: any) {
          folderError = error?.message || String(error);
        }
      }
      // The document is not lost when the folder cannot be written.
      downloadBlob(res.data, fileName);
      alert(`บันทึกลง Folder ไม่ได้ (${folderError})\nดาวน์โหลด ${fileName} ไว้ที่ Folder Downloads แทน`);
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
          <div className="input-field full-width">
            <label>หัวข้อเอกสาร (แก้ไขได้)</label>
            <input type="text" value={headline} onChange={e => setHeadline(e.target.value)} />
          </div>
          <div className="input-field">
            <label>วันที่</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="input-field">
            <label>ข้อความใต้หัวข้อ (แก้ไขได้)</label>
            <input type="text" value={intro} onChange={e => setEditedIntro(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="add-contact">
        <h2>สร้าง Folder วัน-เดือน-ปี</h2>
        <p className="report-note">
          กดปุ่มสร้าง Folder แล้วจะได้ {FOLDER_PATH}\{formatDate(today(), true).slice(-4)}\{formatDate(today(), false, '-')} ในเครื่อง PC ที่เปิดเว็บนี้ (ใช้วันที่ปัจจุบันเสมอ)
        </p>
        <p className="report-note">
          พร้อมสร้างไฟล์ CSV เปล่า: {csvNames(today()).join(' , ')} (ไฟล์ที่มีอยู่แล้วจะไม่ถูกเขียนทับ)
        </p>
        <p className="report-note">
          ครั้งแรกของแต่ละเครื่อง (หรือหลังมีการอัปเดต) ให้ดาวน์โหลดตัวติดตั้งแล้วดับเบิลคลิก ถ้ากดแล้วไม่มีอะไรเกิดขึ้น แสดงว่ายังไม่ได้ติดตั้ง
        </p>
        <div className="report-actions">
          {/* A web page cannot create a folder by itself: the installer registers the "prismfolder:" link. */}
          <button type="button" className="add-btn" onClick={() => { window.location.href = 'prismfolder:open'; }}>
            <FolderOpen size={16} /> สร้าง Folder {formatDate(today(), false, '-')}
          </button>
          <button type="button" className="add-btn" onClick={downloadInstaller}>
            <Download size={16} /> ดาวน์โหลดตัวติดตั้ง
          </button>
          <button type="button" className="add-btn" onClick={saveAllImages}>
            <Save size={16} /> บันทึกรูปลง Folder
          </button>
        </div>
        {folderInfo && <p className="report-note">Folder ที่ใช้อยู่: ...\{ROOT_NAME}\{folderInfo}</p>}
        <p className="report-note">การบันทึกรูปลง Folder: กด "บันทึกรูปลง Folder" แล้วเลือก Folder ปี พ.ศ. และกดอนุญาตให้แก้ไข (ใช้ได้กับ Chrome และ Edge) หลังจากนั้นรูปที่แนบจะบันทึกเป็น JPG ให้อัตโนมัติ</p>
      </div>

      {items.map((item, index) => (
        <div className="add-contact" key={item.key} onPaste={e => item.caption && handlePaste(index, e)}>
          <h2>{item.label}</h2>

          <div className="input-field">
            <label>ข้อความในเอกสาร{item.caption ? '' : ' — บรรทัดแรกคือหัวข้อ'} (แก้ไขได้)</label>
            <textarea
              rows={item.caption ? 2 : 5}
              value={textOf(index)}
              onChange={e => setEdited({ ...edited, [item.key]: e.target.value })}
            />
          </div>
          {edited[item.key] !== undefined && (
            <p className="report-note">
              ข้อความนี้ถูกแก้ไขเอง จะไม่อัปเดตตามวันที่และตัวเลขอัตโนมัติ{' '}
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
                    <img src={images[index]!.url} alt={`รูปที่ ${figureOf(index)}`} />
                    <button type="button" className="logout-btn" onClick={() => removeImage(index)}>
                      <X size={16} /> ลบรูป
                    </button>
                  </>
                ) : (
                  <p>รูปที่ {figureOf(index)}: เลือกไฟล์ หรือคลิกในกรอบนี้แล้วกด Ctrl+V เพื่อวางภาพหน้าจอ</p>
                )}
                <input
                  type="file"
                  accept="image/*"
                  aria-label={`เลือกรูปที่ ${figureOf(index)}`}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) addImage(index, file);
                    e.target.value = '';
                  }}
                />
              </div>
              <p className="report-note">{item.caption}</p>
              <p className="report-note">บันทึกเป็นไฟล์: {item.jpg}</p>
              {status[index] && <p className="report-note" style={{ whiteSpace: 'pre-line' }}>{status[index]}</p>}
            </>
          )}

          {item.fields && (
            <div className="form-grid">
              {item.fields.map(field => (
                <div className="input-field" key={field.name}>
                  <label>{field.label}</label>
                  {field.options ? (
                    <select value={values[field.name] ?? field.options[0]} onChange={e => setValues({ ...values, [field.name]: e.target.value })}>
                      {field.options.map(option => <option key={option} value={option}>{option}</option>)}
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
      ))}

      <p className="report-note">
        ไฟล์ {FILE_NAME}_{formatDate(today(), false, '-')} จะบันทึกที่ {FOLDER_PATH}\{formatDate(today(), true).slice(-4)}\{formatDate(today(), false, '-')} (ไฟล์ชื่อเดิมจะถูกแทนที่)
        ครั้งแรกให้เลือก Folder ปี พ.ศ. แล้วกดอนุญาตให้แก้ไข
      </p>
      <div className="report-actions">
        {/* The "prismfolder:" link of the installer opens today's folder (and makes it first if it is missing). */}
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'prismfolder:open'; }}>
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

export default PrismVpc;
