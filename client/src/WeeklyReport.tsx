import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, ExternalLink, FolderOpen, Play, X } from 'lucide-react';

const API_URL = '/api/reports';
const EXPORT_DAYS = 16; // the export range includes both the first and the last day

type Values = Record<string, string>;
type Image = { file: Blob; url: string };

const DEFAULT_TITLE = 'ตรวจสอบสถานะการทำงานของระบบ Nutanix Cluster เครื่องให้บริการเครื่องแม่ข่ายเสมือน';

const FIELDS: Record<number, { name: string; label: string }[]> = {
  0: [
    { name: 'cpu', label: 'CPU Usage (%)' },
    { name: 'memory', label: 'Memory Usage (%)' }
  ],
  1: [
    { name: 'total', label: 'Total (TiB)' },
    { name: 'used', label: 'Used (TiB)' },
    { name: 'vmCount', label: 'VM Count' },
    { name: 'hostCount', label: 'Host Count' },
    { name: 'aosVersion', label: 'AOS Version' }
  ]
};
const OCR_KIND: Record<number, string> = { 0: 'dashboard', 1: 'cluster' };

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const formatDate = (iso: string, buddhist: boolean, separator = '/', daysBefore = 0) => {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - daysBefore));
  const pad = (n: number) => String(n).padStart(2, '0');
  return [pad(date.getUTCDate()), pad(date.getUTCMonth() + 1), date.getUTCFullYear() + (buddhist ? 543 : 0)].join(separator);
};

const usagePercent = (values: Values) => {
  const total = Number(values.total);
  const used = Number(values.used);
  return total > 0 && values.used && used >= 0 ? ((used / total) * 100).toFixed(2) : '';
};

// `label` is the short name shown on this page; `caption` is the line under the picture (Cacti only).
type Section = { heading: string; text: string; label?: string; caption?: string };

const CACTI_TITLE = 'ตรวจเช็ค Review Cacti log';
const CACTI_INTRO = 'สรุปผลการตรวจเช็ค ไม่พบความผิดปกติ แสดงขั้นตอนผลการตรวจเช็คดังนี้';

// Wording follows the sample document C_NET_ตรวจเช็ค-Review-Cacti-log; only the dates change.
const buildCactiSections = (date: string, buddhist: boolean): Section[] => {
  const day = formatDate(date, buddhist);
  return [
    {
      label: '1.View Cacti Log',
      heading: '1.View Cacti Log',
      text: `ทำการตรวจเช็ค และ Export File Log ชื่อ file: Cacti-Log-System_${day} ออกมา จากการตรวจเช็คพบว่ามี WARNING ของระบบปกติ`,
      caption: 'รูปที่ 1 การตรวจเช็ค และ File Log Cacti'
    },
    {
      label: '2.คนหา Error, Failed',
      heading: '2.คนหา Error, Failed เพื่อดูปัญหาที่เกิดขึ้น ไม่พบ Error,Fail',
      text: '',
      caption: 'รูปที่ 2 แสดง คนหา Error, Failed'
    },
    {
      label: '3.View User Log',
      heading: `3.View User Log เพื่อดูการ ใช้งาน พบว่ามีการ login จาก user เข้ามาปกติ และทำการ export เป็น file Cacti-user-login-History_1_${day} ,  Cacti-user-login-History_2_${day} ออกมา`,
      text: '',
      caption: 'รูปที่ 3 แสดง View User Log'
    },
    {
      label: '4.View User Log Result Failed',
      heading: '4. View User Log Result Failed เพื่อดูการ login ที่ผิดปกติ',
      text: `จากการวิเคราะห์ มีการ login เข้ามาจาก user ของระบบ failed หลายครั้งและไม่สามารถ login ได้ และทำการ export เป็น Cacti-View-User-Log-Fail_1_${day} ,  Cacti-View-User-Log-Fail_2_${day} ออกมา`,
      caption: 'รูปที่ 4 แสดง View User Log Result Failed'
    }
  ];
};

// The Cacti text box holds the heading line and the lines under it.
const joinSection = (section: Section) => (section.text ? `${section.heading}\n${section.text}` : section.heading);

const buildSections = (values: Values, date: string, buddhist: boolean): Section[] => {
  const v = (name: string) => values[name]?.trim() || '...';
  const range = `${formatDate(date, buddhist, '/', EXPORT_DAYS - 1)} – ${formatDate(date, buddhist)}`;
  const fileDate = formatDate(date, buddhist, '-');
  return [
    {
      heading: '1.ตรวจเช็ค Main Dashboard status',
      text: `CPU Usage: ${v('cpu')}% , Memory Usage: ${v('memory')}%`
    },
    {
      heading: '2.ตรวจเช็ค Summary Cluster Nutanix-2025',
      text: `Total: ${v('total')} TiB , Used: ${v('used')} TiB คิดเป็น Usage ${usagePercent(values) || '...'}% มีการใช้งานปกติ VM Count: ${v('vmCount')} , Host Count: ${v('hostCount')} , AOS Version: ${v('aosVersion')}`
    },
    {
      heading: '3.การตรวจเช็ค Summary Alerts',
      text: `ไม่พบผิดปกติ และทำการ Export ${range}\nFile Name: Alerts_log_${fileDate}`
    },
    {
      heading: '4.ตรวจสอบ Events Log System',
      text: `มีการใช้งานปกติ และทำการ Export file ${range}\nFile Name: Events-LogSystem_log_${fileDate}`
    },
    {
      heading: '5.ตรวจสอบ Event user access',
      text: `user มีการใช้งานปกติโดยมี userใช้งานมี authorization และ user admin ระบบ เข้ามาผ่าน IP Address เครือข่ายที่กำหนดไว้จริง และทำการ Export file ${range}\nFile Name: Events-User_Access_log_${fileDate}`
    },
    {
      heading: '6.ตรวจเช็ค Audits Log',
      text: `การทำงานปกติ และทำการ Export file ${range}\nFile Name: Audit_log_${fileDate}`
    }
  ];
};

const loadImage = (blob: Blob) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(blob);
  const image = new window.Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Invalid image')); };
  image.src = url;
});

const toPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Cannot convert image'))), 'image/png'));

const drawImage = (image: HTMLImageElement, scale: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
};

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('sftp_token')}` });

const errorMessage = async (error: any) => {
  if (error.response?.status === 401 || error.response?.status === 403) return 'หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่';
  try {
    const data = error.response?.data;
    const body = data instanceof Blob ? JSON.parse(await data.text()) : data;
    if (body?.message) return body.message;
  } catch (e) {}
  return error.message;
};

// A web page cannot start programs by itself: the installer registers the "nccmail:" link on the user's PC.
// --- Saving into today's Cacti folder -------------------------------------------------------------
// A web page may not write to a path by itself. The user picks the Review-log folder once; the browser
// remembers it, and the Save dialog then opens in <Review-log>\<BE year>\<dd-MM-BE year>.
const HANDLE_KEY = 'cacti-review-log';

const handleStore = async (): Promise<IDBObjectStore> => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('jobao2-handles', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('handles');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return db.transaction('handles', 'readwrite').objectStore('handles');
};
const request = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

const cactiRootFolder = async (): Promise<any> => {
  const store = await handleStore();
  let root: any = await request(store.get(HANDLE_KEY)).catch(() => undefined);
  const options = { mode: 'readwrite' };
  if (root && (await root.queryPermission(options)) !== 'granted' && (await root.requestPermission(options)) !== 'granted') root = undefined;
  if (!root) {
    root = await (window as any).showDirectoryPicker({ id: 'cacti-review-log', mode: 'readwrite' });
    if (root.name.toLowerCase() !== 'review-log'
      && !confirm(`Folder ที่เลือกคือ "${root.name}" ไม่ใช่ Review-log\nต้องการใช้ folder นี้ต่อหรือไม่?`)) {
      throw new DOMException('cancelled', 'AbortError');
    }
    await request((await handleStore()).put(root, HANDLE_KEY));
  }
  return root;
};

const forgetCactiRootFolder = async () => {
  try { await request((await handleStore()).delete(HANDLE_KEY)); } catch (e) {}
};

// Creates today's folder and opens the Save dialog in it. Returns null when the browser cannot do that
// (the file is then downloaded as usual). Throws AbortError when the user cancels.
const chooseCactiTarget = async (fileName: string, mime: string, extension: string): Promise<any> => {
  const w = window as any;
  if (!w.showDirectoryPicker || !w.showSaveFilePicker) return null;
  try {
    const root = await cactiRootFolder();
    const [day, month, year] = formatDate(today(), true, '-').split('-');
    const yearFolder = await root.getDirectoryHandle(year, { create: true });
    const dayFolder = await yearFolder.getDirectoryHandle(`${day}-${month}-${year}`, { create: true });
    return await w.showSaveFilePicker({
      suggestedName: fileName,
      startIn: dayFolder,
      types: [{ description: extension.toUpperCase(), accept: { [mime]: [`.${extension}`] } }]
    });
  } catch (error: any) {
    if (error?.name === 'AbortError') throw error;
    await forgetCactiRootFolder();
    alert(`บันทึกลง Folder วันนี้ไม่ได้ (${error?.message || error}) ระบบจะดาวน์โหลดไฟล์ตามปกติ\nครั้งต่อไปให้เลือก Folder Review-log ใหม่`);
    return null;
  }
};

const MIME: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf'
};

const downloadInstaller = async () => {
  try {
    const res = await axios.get(`${API_URL}/nccmail/installer`, { headers: authHeaders(), responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Install-NccMail.cmd';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error: any) {
    alert(`ดาวน์โหลดไม่สำเร็จ: ${await errorMessage(error)}`);
  }
};

const NUTANIX_URL = 'https://cloud-mgmt.cmu.ac.th:9440/ui/iam/login?';
const CACTI_URL ='https://cacti-mk1.network.cmu.ac.th/';
// The Review-log folder on SharePoint, without the sharing token of the original link (this source is public).
const CACTI_SHAREPOINT_URL = 'https://o365cmu.sharepoint.com/sites/networkteam/Shared%20Documents/Forms/AllItems.aspx'
  + '?id=%2Fsites%2Fnetworkteam%2FShared%20Documents%2FServer%20Team%2Fsanti%2FCacti%2FReview-log';

// Creates today's Cacti review folder (Buddhist year) on the user's PC and opens it.
const CactiFolderPanel = () => (
  <div className="add-contact">
    <h2>สร้าง Folder วันที่ปัจจุบัน</h2>
    <p className="report-note">
      สร้าง Folder วันนี้ ({formatDate(today(), true, '-')}) ในเครื่อง PC ที่เปิดเว็บนี้ แล้วเปิดขึ้นมา
      ที่ E:\DATA-Server_ AO\ISO-271001\Cacit\Review-log\{formatDate(today(), true, '-').slice(-4)}
    </p>
    <div className="report-actions">
      <button type="button" className="add-btn" onClick={() => { window.location.href = 'cactifolder:open'; }}>
        <FolderOpen size={16} /> สร้าง Folder วันนี้ และเปิด
      </button>
      <button type="button" className="add-btn" onClick={() => { window.location.href = 'cactiroot:open'; }}>
        <FolderOpen size={16} /> เปิด Folder Review-log
      </button>
      <button type="button" className="add-btn" onClick={() => window.open(CACTI_SHAREPOINT_URL, '_blank', 'noopener')}>
        <ExternalLink size={16} /> เปิด SharePoint
      </button>
      <button type="button" className="add-btn" onClick={() => window.open(CACTI_URL, '_blank', 'noopener')}>
        <ExternalLink size={16} /> เปิด Cacti
      </button>
      <button type="button" className="add-btn" onClick={downloadInstaller}>
        <Download size={16} /> ดาวน์โหลดตัวติดตั้ง
      </button>
    </div>
    <p className="report-note">
      ครั้งแรกของแต่ละเครื่อง (หรือหลังมีการอัปเดต) ให้ดาวน์โหลดตัวติดตั้งแล้วดับเบิลคลิก ถ้ากดแล้วไม่มีอะไรเกิดขึ้น แสดงว่ายังไม่ได้ติดตั้ง
    </p>
  </div>
);

const NccMailPanel = () => {
  return (
    <div className="add-contact">
      <h2>1.Run NccMail.ps1 (สร้าง Folder บันทึกเมล NCC Check จาก Outlook)</h2>
      <p className="report-note">
        ทำงานบนเครื่อง PC ที่เปิดเว็บนี้ ใช้ Outlook (classic) ของผู้ใช้ที่ login อยู่
        ครั้งแรกของแต่ละเครื่อง ให้ดาวน์โหลดตัวติดตั้งแล้วดับเบิลคลิก (ไม่ต้อง Run as administrator)
      </p>
      <div className="report-actions">
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'nccmail:run'; }}>
          <Play size={16} /> Run NccMail.ps1
        </button>
        <button type="button" className="add-btn" onClick={() => window.open(NUTANIX_URL, '_blank', 'noopener')}>
          <ExternalLink size={16} /> เปิด Nutanix
        </button>
        <button type="button" className="add-btn" onClick={downloadInstaller}>
          <Download size={16} /> ดาวน์โหลดตัวติดตั้ง
        </button>
      </div>
      <p className="report-note">
        ถ้าเบราว์เซอร์ถามว่าจะเปิดแอปหรือไม่ ให้กดอนุญาต ถ้ากด Run แล้วไม่มีอะไรเกิดขึ้น แสดงว่าเครื่องนี้ยังไม่ได้ติดตั้ง
      </p>
    </div>
  );
};

// Opens the folder NccMail.ps1 created today, on the user's PC.
const openTodayFolder = () => { window.location.href = 'nccfolder:open'; };

// The ReviewLog folder on SharePoint. The sharing token of the original link is left out on purpose:
// this source is public, and people with access to the site open the folder after signing in.
const SHAREPOINT_URL = 'https://o365cmu.sharepoint.com/sites/networkteam/Shared%20Documents/Forms/AllItems.aspx'
  + '?id=%2Fsites%2Fnetworkteam%2FShared%20Documents%2FServer%20Team%2Fsanti%2FNutanix%2FReviewLog';

const WeeklyReport = ({ showNccMail = false, kind = 'nutanix' }: { showNccMail?: boolean; kind?: 'nutanix' | 'cacti' }) => {
  const cacti = kind === 'cacti';
  const count = cacti ? 4 : 6;
  // Cacti has no numbers to read from the pictures.
  const fieldsOf = (index: number) => (cacti ? undefined : FIELDS[index]);
  const ocrKindOf = (index: number) => (cacti ? undefined : OCR_KIND[index]);

  const [date, setDate] = useState(today);
  const [buddhist, setBuddhist] = useState(false);
  const [title, setTitle] = useState(cacti ? CACTI_TITLE : DEFAULT_TITLE);
  const [intro, setIntro] = useState(CACTI_INTRO);
  const [values, setValues] = useState<Values>({});
  const [images, setImages] = useState<(Image | null)[]>(Array(count).fill(null));
  const [editedTexts, setEditedTexts] = useState<Record<number, string>>({});
  const [ocrStatus, setOcrStatus] = useState<Record<number, string>>({});
  const [creating, setCreating] = useState('');
  const imageVersion = useRef<number[]>(Array(count).fill(0));
  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(() => () => imagesRef.current.forEach(image => image && URL.revokeObjectURL(image.url)), []);

  const sections = cacti ? buildCactiSections(date || today(), buddhist) : buildSections(values, date || today(), buddhist);

  const setImage = (index: number, image: Image | null) => {
    setImages(current => {
      const previous = current[index];
      if (previous) URL.revokeObjectURL(previous.url);
      return current.map((item, i) => (i === index ? image : item));
    });
  };

  // Clears the values taken from the previous picture so they cannot end up in the new report.
  const resetValues = (index: number) => {
    const names = fieldsOf(index)?.map(f => f.name);
    if (names) setValues(current => Object.fromEntries(Object.entries(current).filter(([key]) => !names.includes(key))));
    setOcrStatus(current => ({ ...current, [index]: '' }));
  };

  const addImage = async (index: number, source: File) => {
    const version = ++imageVersion.current[index];
    try {
      const element = await loadImage(source);
      const supported = source.type === 'image/png' || source.type === 'image/jpeg';
      const file = supported ? source : await toPng(drawImage(element, 1).canvas);
      if (version !== imageVersion.current[index]) return;
      setImage(index, { file, url: URL.createObjectURL(file) });
      resetValues(index);

      const ocrKind = ocrKindOf(index);
      if (!ocrKind) return;
      setOcrStatus(current => ({ ...current, [index]: 'กำลังอ่านตัวเลขจากรูป...' }));
      const form = new FormData();
      form.append('kind', ocrKind);
      form.append('image', file, 'ocr.png');
      const res = await axios.post(`${API_URL}/ocr`, form, { headers: authHeaders() });
      if (version !== imageVersion.current[index]) return;
      // Keep anything the user typed while the picture was being read.
      setValues(current => ({ ...res.data, ...current }));
      const found = Object.keys(res.data).length;
      setOcrStatus(current => ({
        ...current,
        [index]: `อ่านค่าได้ ${found}/${fieldsOf(index)!.length} ค่า — กรุณาตรวจสอบกับรูปก่อนสร้างเอกสาร`
      }));
    } catch (error: any) {
      if (version !== imageVersion.current[index]) return;
      setOcrStatus(current => ({ ...current, [index]: '' }));
      alert(`รูปที่ ${index + 1}: ${await errorMessage(error)}`);
    }
  };

  const removeImage = (index: number) => {
    imageVersion.current[index]++;
    setImage(index, null);
    resetValues(index);
  };

  const handlePaste = (index: number, event: React.ClipboardEvent) => {
    const file = Array.from(event.clipboardData.files).find(f => f.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    addImage(index, file);
  };

  const createDocument = async (format: 'docx' | 'pdf') => {
    if (!date) {
      alert('กรุณาเลือกวันที่ดำเนินการ');
      return;
    }
    const finalSections = sections.map((s, i) => {
      if (!cacti) return { heading: s.heading, text: editedTexts[i] ?? s.text };
      const [heading, ...rest] = (editedTexts[i] ?? joinSection(s)).split('\n');
      return { heading, text: rest.join('\n').trim(), caption: s.caption };
    });
    const missing = images.flatMap((image, i) => (image ? [] : [i + 1]));
    const warnings = [
      missing.length ? `ยังไม่ได้แนบรูปที่ ${missing.join(', ')}` : '',
      finalSections.some(s => s.text.includes('...')) ? 'ยังกรอกตัวเลขไม่ครบ' : ''
    ].filter(Boolean);
    if (warnings.length && !confirm(`${warnings.join('\n')}\nต้องการสร้างเอกสารต่อหรือไม่?`)) return;
    // Before the request: browsers only open a program or a Save dialog shortly after a click.
    if (showNccMail) openTodayFolder();
    // The file name always carries the current date in the Christian era, whatever the document shows.
    const baseName = cacti ? 'C_NET_ตรวจเช็ค-Review-Cacti-log' : 'C_NET_Nutanix-Log_Status_and_Review';
    const fileName = `${baseName}_${formatDate(today(), false, '-')}.${format}`;
    let target: any = null;
    if (cacti) {
      try {
        target = await chooseCactiTarget(fileName, MIME[format], format);
      } catch (error) {
        return; // the user closed a dialog
      }
    }

    const form = new FormData();
    form.append('report', JSON.stringify({
      title,
      subtitle: 'ประจำสัปดาห์',
      operationDate: formatDate(date, buddhist),
      ...(cacti ? { style: 'banner', intro } : {}),
      sections: finalSections
    }));
    images.forEach((image, i) => image && form.append(`image${i}`, image.file, `image${i}`));

    setCreating(format);
    try {
      const res = await axios.post(`${API_URL}/weekly/${format}`, form, { headers: authHeaders(), responseType: 'blob' });
      if (target) {
        const writable = await target.createWritable();
        await writable.write(res.data);
        await writable.close();
        alert(`บันทึกไฟล์แล้ว: ${target.name}`);
        return;
      }
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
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
            <label>ชื่อเรื่อง</label>
            <input type="text" value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="input-field">
            <label>วันที่ดำเนินการ</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="input-field">
            <label>รูปแบบปีในเอกสาร</label>
            <select value={buddhist ? 'be' : 'ce'} onChange={e => setBuddhist(e.target.value === 'be')}>
              <option value="ce">ค.ศ.</option>
              <option value="be">พ.ศ.</option>
            </select>
          </div>
          {cacti && (
            <div className="input-field full-width">
              <label>สรุปผล (ข้อความก่อนข้อ 1)</label>
              <input type="text" value={intro} onChange={e => setIntro(e.target.value)} />
            </div>
          )}
        </div>
      </div>

      {showNccMail && <NccMailPanel />}
      {cacti && <CactiFolderPanel />}

      {sections.map((section, index) => (
        <div className="add-contact" key={section.heading} onPaste={e => handlePaste(index, e)}>
          {/* The NccMail step is number 1 on this page only; the document keeps its own numbering. */}
          <h2>{section.label ?? (showNccMail ? section.heading.replace(/^\d+/, String(index + 2)) : section.heading)}</h2>

          <div className="report-image" tabIndex={0}>
            {images[index] ? (
              <>
                <img src={images[index]!.url} alt={`รูปที่ ${index + 1}`} />
                <button type="button" className="logout-btn" onClick={() => removeImage(index)}>
                  <X size={16} /> ลบรูป
                </button>
              </>
            ) : (
              <p>รูปที่ {index + 1}: เลือกไฟล์ หรือคลิกในกรอบนี้แล้วกด Ctrl+V เพื่อวางภาพหน้าจอ</p>
            )}
            <input
              type="file"
              accept="image/*"
              aria-label={`เลือกรูปที่ ${index + 1}`}
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) addImage(index, file);
                e.target.value = '';
              }}
            />
          </div>

          {ocrStatus[index] && <p className="report-note">{ocrStatus[index]}</p>}

          {fieldsOf(index) && (
            <div className="form-grid">
              {fieldsOf(index)!.map(field => (
                <div className="input-field" key={field.name}>
                  <label>{field.label}</label>
                  <input
                    type="text"
                    value={values[field.name] ?? ''}
                    onChange={e => setValues({ ...values, [field.name]: e.target.value })}
                  />
                </div>
              ))}
            </div>
          )}

          <div className="input-field">
            <label>{cacti ? 'ข้อความในเอกสาร — บรรทัดแรกคือหัวข้อ (แก้ไขได้)' : 'ข้อความในเอกสาร (แก้ไขได้)'}</label>
            <textarea
              rows={cacti ? 4 : 3}
              value={editedTexts[index] ?? (cacti ? joinSection(section) : section.text)}
              onChange={e => setEditedTexts({ ...editedTexts, [index]: e.target.value })}
            />
          </div>
          {editedTexts[index] !== undefined && (
            <p className="report-note">
              ข้อความนี้ถูกแก้ไขเอง จะไม่อัปเดตตามวันที่และตัวเลขอัตโนมัติ{' '}
              <button
                type="button"
                className="report-link"
                onClick={() => setEditedTexts(current => {
                  const next = { ...current };
                  delete next[index];
                  return next;
                })}
              >
                คืนค่าอัตโนมัติ
              </button>
            </p>
          )}
        </div>
      ))}

      <div className="report-actions">
        <button type="button" className="add-btn" disabled={!!creating} onClick={() => createDocument('docx')}>
          <Download size={16} /> {creating === 'docx' ? 'กำลังสร้าง...' : 'ดาวน์โหลด DOCX'}
        </button>
        <button type="button" className="add-btn" disabled={!!creating} onClick={() => createDocument('pdf')}>
          <Download size={16} /> {creating === 'pdf' ? 'กำลังสร้าง...' : 'ดาวน์โหลด PDF'}
        </button>
        {showNccMail && (
          <button type="button" className="add-btn" onClick={openTodayFolder}>
            <FolderOpen size={16} /> เปิด Folder วันนี้
          </button>
        )}
        {showNccMail && (
          <button type="button" className="add-btn" onClick={() => window.open(SHAREPOINT_URL, '_blank', 'noopener')}>
            <ExternalLink size={16} /> เปิด SharePoint
          </button>
        )}
      </div>
    </main>
  );
};

export default WeeklyReport;
