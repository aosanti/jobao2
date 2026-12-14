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

export const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const formatDate = (iso: string, buddhist: boolean, separator = '/', daysBefore = 0) => {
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
type Section = { heading: string; text: string; label?: string; caption?: string; figure?: string };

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

// --- Firewall/IPS ------------------------------------------------------------------------------------
const FIREWALL_TITLE = 'ตรวจเช็คสถานการณ์ทำงานอุปกรณ์ ของระบบ Firewall/IPS';
const FIREWALL_INTRO = 'สรุปการทดสอบตรวจเช็ค log\n\nขั้นตอนการตรวจเช็คดังนี้';

const CLOCK_HINT = '(HH:MM อ่านจากนาฬิกามุมขวาล่างของรูป)';
const FIREWALL_FIELDS: Record<number, { name: string; label: string }[]> = {
  2: [{ name: 'dlStart', label: `เวลาเริ่ม download ${CLOCK_HINT}` }],
  3: [{ name: 'dlEnd', label: `เวลาสิ้นสุด download ${CLOCK_HINT}` }],
  4: [{ name: 'unzipStart', label: `เวลาเริ่ม unzip ${CLOCK_HINT}` }],
  5: [{ name: 'unzipEnd', label: `เวลาสิ้นสุด unzip ${CLOCK_HINT}` }],
  6: [
    { name: 'mgmtCpu', label: 'Management CPU (%)' },
    { name: 'dataCpu', label: 'Data Plane CPU (%)' },
    { name: 'sessionCount', label: 'Session Count (จาก /4999998)' },
    { name: 'risk', label: 'ACC Risk Factor' }
  ],
  11: [{ name: 'fileSize', label: 'ขนาด file (GB)' }]
};
// `map` renames the values the server returns to the field names of the section.
const FIREWALL_OCR: Record<number, { kind: string; map?: Record<string, string> }> = {
  2: { kind: 'clock', map: { time: 'dlStart' } },
  3: { kind: 'clock', map: { time: 'dlEnd' } },
  4: { kind: 'clock', map: { time: 'unzipStart' } },
  5: { kind: 'clock', map: { time: 'unzipEnd' } },
  6: { kind: 'firewall' },
  11: { kind: 'filesize' }
};

// 2026_11_19 style, always in the Christian era (the names of the log files).
const fileDate = (iso: string, daysBefore = 0) => {
  const [d, m, y] = formatDate(iso, false, '-', daysBefore).split('-');
  return `${y}_${m}_${d}`;
};

const minutesOf = (time?: string) => {
  const match = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(time ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// The time between two clock readings, past midnight included.
const duration = (start?: string, end?: string) => {
  const from = minutesOf(start);
  const to = minutesOf(end);
  if (from === null || to === null) return '...';
  const minutes = (to - from + 1440) % 1440;
  if (minutes === 0) return 'น้อยกว่า 1 นาที';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours} ชั่วโมง${rest ? ` ${rest} นาที` : ''}` : `${rest} นาที`;
};

// Wording follows the procedure given for the Firewall/IPS review. Traffic.log files are of the day before
// the report date, the other file names carry the report date.
const buildFirewallSections = (values: Values, date: string): Section[] => {
  const v = (name: string) => values[name]?.trim() || '...';
  const t = fileDate(date);
  const trafficLog = `${fileDate(date, 1)}.traffic.log`;
  const threatFile = `PA1-5410_threat_${t}_last_calendar_day`;
  return [
    {
      label: '1.Threat Log', figure: '1',
      heading: '1.ตรวจเช็คความพร้อมใช้งานของ Threat Log file ที่ส่งมาจาก Filewall/IPS ปกติ', text: '',
      caption: 'รูปที่ 1 Filewall/IPS ส่ง Threat Log มาที่ Server Log'
    },
    {
      label: '2.Traffice Log', figure: '2',
      heading: '2.ตรวจเช็คความพร้อมใช้งานของ Traffice Log file ที่ส่งมาจาก Filewall/IPS ปกติ', text: '',
      caption: 'รูปที่ 2 Filewall/IPS ส่ง Traffice Log มาที่ Server Log'
    },
    {
      label: '2.1 เริ่ม download', figure: '3',
      heading: `2.1 จากรูปที่ 3, 3.1 ทดสอบ download สามารถ Download Traffice,Threat log  File : ${trafficLog}, ${threatFile}.csv.gz ออกมาได้ปกติเพื่อทำการทดสอบเปิด file`,
      text: 'แสดงการเริ่ม download',
      caption: 'รูปที่ 3 แสดงการเริ่ม download'
    },
    {
      label: '2.2 สิ้นสุด download', figure: '3.1',
      heading: `2.2 สิ้นสุด Download  Traffice  ใช้เวลา ${duration(values.dlStart, values.dlEnd)}`, text: '',
      caption: 'รูปที่ 3.1 แสดงสิ้นสุด download'
    },
    {
      label: '2.3 เริ่ม unzip', figure: '3.2',
      heading: `2.3 แสดง เริ่ม unzip file ${trafficLog}.gz`, text: '',
      caption: `รูปที่ 3.2 แสดง เริ่ม unzip file ${trafficLog}.gz`
    },
    {
      label: '2.4 สิ้นสุด unzip', figure: '3.3',
      heading: `2.4 สิ้นสุด unzip file ${trafficLog}.gz ใช้เวลา ${duration(values.unzipStart, values.unzipEnd)}`, text: '',
      caption: `รูปที่ 3.3 แสดง สิ้นสุด unzip file ${trafficLog}.gz`
    },
    {
      label: '3.Dashboard Firewall/IPS', figure: '4',
      heading: '3.การตรวจเช็คสถานการณ์ทำงานภาพรวมจาก Dashboard Firewall/IPS',
      text: `-login In Admin 4 session ปกติ
- High Availability HA Active-passive (Local Active / Peer Passive) ทำงานปกติ
- System Resources  ปกติ
Management CPU ${v('mgmtCpu')}%
Data Plane CPU ${v('dataCpu')}%
Session Count ${v('sessionCount')}/4999998
-ACC Risk Factor (Last 60 minutes) ${v('risk')} ปกติ`,
      caption: 'รูปที่ 4 แสดงการตรวจเช็คสถานการณ์ทำงานภาพรวมจาก Dashboard Firewall/IPS'
    },
    {
      label: '4.System Log (critical)', figure: '5',
      heading: '4. ตรวจเช็ค System Log ดู ชนิดเหตุการณ์ ทีมี Severity critical ( severity eq critical ) มี  Received traditional password authentication for the user xxx but the related auth profile "cmu_az_ad_saml" is of type "SAML", please check the configure, or check this username for a potential attack  ระบบพบความพยายามล็อกอินที่ ไม่ตรงกับรูปแบบการยืนยันตัวตนที่ตั้งค่าไว้  โดยได้ตรวจเช็คจาก ผู้ดูแลมี การ กำหนดค่า SAML ไม่ตรงตาม',
      text: 'System-Monitor',
      caption: 'รูปที่ 5 ตรวจเช็ค System Log ดู ชนิดเหตุการณ์ ทีมี Severity critical'
    },
    {
      label: '5.การเข้าถึงระบบของ user', figure: '6',
      heading: `5.ตรวจสอบการเข้าถึงระบบ Firewall/IPS ของ user โดย ( description contains 'logged' ) เข้าถึงระบบปกติ และ Export File: System-Monitor_user_access_login_${t} ออกมา`, text: '',
      caption: 'รูปที่ 6 แสดงการ ตรวจสอบการเข้าถึงระบบ Firewall/IPS ของ user'
    },
    {
      label: '6.Traffic Monitor', figure: '7',
      heading: `6.ตรวจสอบ Traffic Monitor มี Traffic ผ่าน Firewall/IPS ปกติ และ Export File: Traffice-log-${t} ออกมา`, text: '',
      caption: 'รูปที่ 7 แสดงการตรวจสอบ Traffic Monitor'
    },
    {
      label: '7.Threat-Monitor', figure: '8',
      heading: `7. ตรวจสอบสถานการณ์วิเคราะห์ Threat-Monitor ระบบสามารถทำงานได้ปกติ drop ตาม signature  และ Export File: Threat-log-${t} ออกมา`, text: '',
      caption: 'รูปที่ 8 แสดงการตรวจสอบสถานการณ์วิเคราะห์ Threat-Monitor'
    },
    {
      label: '8.ขนาด file', figure: '9',
      heading: `8. จากรูปที่ 9 ทำการตรวจเช็คขนาดของ file จากรูป file ${trafficLog} มีขนาด ${v('fileSize')} GB  มีขนาด file ปกติ`, text: '',
      caption: 'รูปที่ 9 การตรวจเช็คขนาดของ file'
    },
    {
      label: '9.ทดสอบเปิด traffic.log', figure: '10',
      heading: '9.ทดสอบทำการทดสอบเปิด file เพื่อให้แน่ใจว่า file log สามารถใช้งานได้ปกติเมื่อเกิดเหตุ',
      text: `- จากรูปที่ 10 ทดสอบเปิด file ${trafficLog}  สามารถเปิดมาใช้งานได้ปกติ (เปิดวันที่ ก่อนหน้า วันที่ตรวจสอบ 1 วัน เนื่องจาก file zip เสร็จแล้ว)`,
      caption: `รูปที่ 10 แสดงการทดสอบเปิด file ${trafficLog}`
    },
    {
      label: '10.ทดสอบเปิด threat', figure: '11',
      heading: `10.จากรูปที่ 11 File : ${threatFile}  สามารถเปิดมาใช้งานได้ปกติ`, text: '',
      caption: `รูปที่ 11 แสดงการทดสอบเปิด file : ${threatFile}.csv`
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

export const loadImage = (blob: Blob) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(blob);
  const image = new window.Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Invalid image')); };
  image.src = url;
});

export const toPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Cannot convert image'))), 'image/png'));

export const drawImage = (image: HTMLImageElement, scale: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
};

export const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('sftp_token')}` });

export const errorMessage = async (error: any) => {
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

// The folder remembered from an earlier visit, when the browser still lets us write to it.
const rememberedFolder = async (): Promise<any> => {
  const handle: any = await request((await handleStore()).get(HANDLE_KEY)).catch(() => undefined);
  const options = { mode: 'readwrite' };
  if (handle && (await handle.queryPermission(options)) !== 'granted' && (await handle.requestPermission(options)) !== 'granted') {
    return undefined;
  }
  return handle;
};

// Today's folder out of the folder the user picked. The picked folder may be Review-log (today's folder is
// made inside it), the year folder, or today's folder itself; null when it is none of these.
const todayFolderIn = async (picked: any): Promise<any> => {
  const [day, month, year] = formatDate(today(), true, '-').split('-');
  const dayName = `${day}-${month}-${year}`;
  if (picked.name === dayName) return picked;
  if (picked.name === year) return picked.getDirectoryHandle(dayName, { create: true });
  if (picked.name.toLowerCase() === 'review-log') {
    return (await picked.getDirectoryHandle(year, { create: true })).getDirectoryHandle(dayName, { create: true });
  }
  return null;
};

const forgetCactiRootFolder = async () => {
  try { await request((await handleStore()).delete(HANDLE_KEY)); } catch (e) {}
};

// Today's folder, <Review-log>\<BE year>\<dd-MM-BE year>: the one the "สร้าง Folder วันนี้" button makes.
// Created here too when it is not there yet. Returns null when the browser cannot write to folders (the file
// is then downloaded as usual). Throws AbortError when the user cancels.
const cactiTodayFolder = async (): Promise<any> => {
  if (!(window as any).showDirectoryPicker) return null;
  try {
    const remembered = await rememberedFolder();
    let folder = remembered ? await todayFolderIn(remembered) : null;
    if (!folder) {
      if (remembered) await forgetCactiRootFolder(); // e.g. the folder of an earlier day
      const picked = await (window as any).showDirectoryPicker({ id: 'cacti-review-log', mode: 'readwrite' });
      folder = await todayFolderIn(picked);
      if (!folder) {
        alert(`Folder ที่เลือกคือ "${picked.name}" กรุณาเลือก folder Review-log (หรือ folder ของวันนี้)`);
        throw new DOMException('cancelled', 'AbortError');
      }
      // Today's folder alone is not kept: tomorrow it is another folder.
      if (picked.name !== folder.name) await request((await handleStore()).put(picked, HANDLE_KEY));
    }
    return folder;
  } catch (error: any) {
    if (error?.name === 'AbortError') throw error;
    await forgetCactiRootFolder();
    alert(`เข้า Folder วันนี้ไม่ได้ (${error?.message || error}) ระบบจะดาวน์โหลดไฟล์ตามปกติ\nครั้งต่อไปให้เลือก Folder Review-log ใหม่`);
    return null;
  }
};

// Writes the file into the folder. A name that is already there gets _2, _3 ... so nothing is overwritten.
const saveInFolder = async (folder: any, name: string, data: Blob): Promise<string> => {
  const dot = name.lastIndexOf('.');
  let candidate = name;
  for (let n = 2; ; n++) {
    try {
      await folder.getFileHandle(candidate);
    } catch (error: any) {
      if (error?.name === 'NotFoundError') break;
      throw error;
    }
    candidate = `${name.slice(0, dot)}_${n}${name.slice(dot)}`;
  }
  const handle = await folder.getFileHandle(candidate, { create: true });
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
  return candidate;
};

export const downloadBlob = (data: Blob, name: string) => {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadInstaller = async () => {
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

const CACTI_URL ='https://cacti-mk1.network.cmu.ac.th/';
// The Review-log folder on SharePoint, without the sharing token of the original link (this source is public).
const CACTI_SHAREPOINT_URL = 'https://o365cmu.sharepoint.com/sites/networkteam/Shared%20Documents/Forms/AllItems.aspx'
  + '?id=%2Fsites%2Fnetworkteam%2FShared%20Documents%2FServer%20Team%2Fsanti%2FCacti%2FReview-log';

// The Firewall Review-LOG folder on SharePoint, without the sharing token of the original link (this source is public).
const FIREWALL_SHAREPOINT_URL = 'https://o365cmu.sharepoint.com/sites/networkteam/Shared%20Documents/Forms/AllItems.aspx'
  + '?id=%2Fsites%2Fnetworkteam%2FShared%20Documents%2FSecurity%2Fsanti%2FFirewall%2FReview-LOG';

// Links for the Firewall/IPS report: the ReviewLog folder on the user's PC and on SharePoint.
const FirewallLinksPanel = () => (
  <div className="add-contact">
    <h2>Folder เก็บ Log Firewall/IPS</h2>
    <p className="report-note">E:\DATA-Server_ AO\ISO-271001\Paloalto\ReviewLog (ในเครื่อง PC ที่เปิดเว็บนี้)</p>
    <div className="report-actions">
      <button type="button" className="add-btn" onClick={() => { window.location.href = 'paloroot:open'; }}>
        <FolderOpen size={16} /> เปิด Folder ReviewLog
      </button>
      <button type="button" className="add-btn" onClick={() => window.open(FIREWALL_SHAREPOINT_URL, '_blank', 'noopener')}>
        <ExternalLink size={16} /> เปิด SharePoint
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

// Creates today's Cacti review folder (Buddhist year) on the user's PC and opens it.
const CactiFolderPanel = () => (
  <div className="add-contact">
    <h2>สร้าง Folder วันที่ปัจจุบัน</h2>
    <p className="report-note">
      สร้าง Folder วันนี้ ({formatDate(today(), true, '-')}) ในเครื่อง PC ที่เปิดเว็บนี้ แล้วเปิดขึ้นมา
      ที่ E:\DATA-Server_ AO\ISO-271001\Cacit\Review-log\{formatDate(today(), true, '-').slice(-4)}
      พร้อมสร้างไฟล์ PDF เปล่า 5 ไฟล์ไว้ให้ ({formatDate(today(), false, '-')}) ได้แก่ Cacti-Log_System, Cacti-user-login-History_1, _2,
      Cacti-View-User-Log-Fail_1, _2 (ไฟล์ที่มีอยู่แล้วจะไม่ถูกเขียนทับ)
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
      <p className="report-note">
        หลังบันทึกเมลแล้ว จะสร้าง Folder วันนี้และไฟล์ CSV เปล่า 4 ไฟล์ ({formatDate(today(), false, '-')}):
        Alerts_log, Audit_log, Events-LogSystem_log, Events-User_Access_log (ไฟล์ที่มีอยู่แล้วจะไม่ถูกเขียนทับ)
      </p>
      <div className="report-actions">
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'nccroot:open'; }}>
          <FolderOpen size={16} /> เปิด Folder {formatDate(today(), true).slice(-4)}
        </button>
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'nccmail:run'; }}>
          <Play size={16} /> Run NccMail.ps1
        </button>
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'nutanixfirefox:open'; }}>
          <ExternalLink size={16} /> เปิด Nutanix (Firefox)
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

const WeeklyReport = ({ showNccMail = false, kind = 'nutanix' }: { showNccMail?: boolean; kind?: 'nutanix' | 'cacti' | 'firewall' }) => {
  const cacti = kind === 'cacti';
  const firewall = kind === 'firewall';
  // Cacti and Firewall/IPS share the "banner" document: the first line of each text box is the heading.
  const joined = cacti || firewall;
  const count = cacti ? 4 : firewall ? 14 : 6;
  // Cacti has no numbers to read from the pictures.
  const fieldsOf = (index: number) => (firewall ? FIREWALL_FIELDS[index] : cacti ? undefined : FIELDS[index]);
  const ocrOf = (index: number): { kind: string; map?: Record<string, string> } | undefined =>
    firewall ? FIREWALL_OCR[index] : cacti || !OCR_KIND[index] ? undefined : { kind: OCR_KIND[index] };

  const [date, setDate] = useState(today);
  const [buddhist, setBuddhist] = useState(false);
  const [title, setTitle] = useState(cacti ? CACTI_TITLE : firewall ? FIREWALL_TITLE : DEFAULT_TITLE);
  const [intro, setIntro] = useState(firewall ? FIREWALL_INTRO : CACTI_INTRO);
  const [values, setValues] = useState<Values>({});
  const [images, setImages] = useState<(Image | null)[]>(Array(count).fill(null));
  const [editedTexts, setEditedTexts] = useState<Record<number, string>>({});
  const [ocrStatus, setOcrStatus] = useState<Record<number, string>>({});
  const [creating, setCreating] = useState('');
  const imageVersion = useRef<number[]>(Array(count).fill(0));
  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(() => () => imagesRef.current.forEach(image => image && URL.revokeObjectURL(image.url)), []);

  const sections = cacti ? buildCactiSections(date || today(), buddhist)
    : firewall ? buildFirewallSections(values, date || today())
      : buildSections(values, date || today(), buddhist);
  // The number printed in the document for the picture of section `index` (Firewall/IPS has 3.1, 3.2, 3.3).
  const figureOf = (index: number) => sections[index]?.figure ?? String(index + 1);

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

      const ocr = ocrOf(index);
      if (!ocr) return;
      setOcrStatus(current => ({ ...current, [index]: 'กำลังอ่านตัวเลขจากรูป...' }));
      const form = new FormData();
      form.append('kind', ocr.kind);
      form.append('image', file, 'ocr.png');
      const res = await axios.post(`${API_URL}/ocr`, form, { headers: authHeaders() });
      if (version !== imageVersion.current[index]) return;
      const read: Values = ocr.map
        ? Object.fromEntries(Object.entries(res.data as Values).map(([key, value]) => [ocr.map![key] ?? key, value]))
        : res.data;
      // Keep anything the user typed while the picture was being read.
      setValues(current => ({ ...read, ...current }));
      const found = Object.keys(read).length;
      setOcrStatus(current => ({
        ...current,
        [index]: `อ่านค่าได้ ${found}/${fieldsOf(index)!.length} ค่า — กรุณาตรวจสอบกับรูปก่อนสร้างเอกสาร`
      }));
    } catch (error: any) {
      if (version !== imageVersion.current[index]) return;
      setOcrStatus(current => ({ ...current, [index]: '' }));
      alert(`รูปที่ ${figureOf(index)}: ${await errorMessage(error)}`);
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
      if (!joined) return { heading: s.heading, text: editedTexts[i] ?? s.text };
      const [heading, ...rest] = (editedTexts[i] ?? joinSection(s)).split('\n');
      return { heading, text: rest.join('\n').trim(), caption: s.caption };
    });
    const missing = images.flatMap((image, i) => (image ? [] : [figureOf(i)]));
    const warnings = [
      missing.length ? `ยังไม่ได้แนบรูปที่ ${missing.join(', ')}` : '',
      finalSections.some(s => `${s.heading}${s.text}`.includes('...')) ? 'ยังกรอกตัวเลขหรือเวลาไม่ครบ' : ''
    ].filter(Boolean);
    if (warnings.length && !confirm(`${warnings.join('\n')}\nต้องการสร้างเอกสารต่อหรือไม่?`)) return;
    // Before the request: browsers only open a program or a Save dialog shortly after a click.
    if (showNccMail) openTodayFolder();
    // The file name always carries the current date in the Christian era, whatever the document shows.
    const baseName = cacti ? 'C_NET_ตรวจเช็ค-Review-Cacti-log'
      : firewall ? 'C_NET_ตรวจเช็ค-Review-Firewall-IPS' : 'C_NET_Nutanix-Log_Status_and_Review';
    const fileName = `${baseName}_${formatDate(today(), false, '-')}.${format}`;
    // Cacti: the file is saved straight into today's folder (the one made by the "สร้าง Folder วันนี้" button).
    let folder: any = null;
    if (cacti) {
      try {
        folder = await cactiTodayFolder();
      } catch (error) {
        return; // the user closed the folder dialog
      }
    }

    const form = new FormData();
    form.append('report', JSON.stringify({
      title,
      subtitle: 'ประจำสัปดาห์',
      operationDate: formatDate(date, buddhist),
      ...(joined ? { style: 'banner', intro } : {}),
      ...(firewall ? { headline: `${title} ประจำสัปดาห์ ตรงกับวันที่ ${formatDate(date, buddhist)}` } : {}),
      sections: finalSections
    }));
    images.forEach((image, i) => image && form.append(`image${i}`, image.file, `image${i}`));

    setCreating(format);
    try {
      const res = await axios.post(`${API_URL}/weekly/${format}`, form, { headers: authHeaders(), responseType: 'blob' });
      if (folder) {
        try {
          const saved = await saveInFolder(folder, fileName, res.data);
          alert(`บันทึกไฟล์แล้วใน Folder วันนี้: ${saved}`);
          return;
        } catch (error: any) {
          alert(`บันทึกลง Folder ไม่สำเร็จ (${error?.message || error}) ระบบจะดาวน์โหลดไฟล์ตามปกติ`);
        }
      }
      downloadBlob(res.data, fileName);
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
          {joined && (
            <div className="input-field full-width">
              <label>ข้อความก่อนข้อ 1 (แก้ไขได้)</label>
              <textarea rows={firewall ? 3 : 2} value={intro} onChange={e => setIntro(e.target.value)} />
            </div>
          )}
        </div>
      </div>

      {showNccMail && <NccMailPanel />}
      {cacti && <CactiFolderPanel />}
      {firewall && <FirewallLinksPanel />}

      {sections.map((section, index) => (
        <div className="add-contact" key={index} onPaste={e => handlePaste(index, e)}>
          {/* The NccMail step is number 1 on this page only; the document keeps its own numbering. */}
          <h2>{section.label ?? (showNccMail ? section.heading.replace(/^\d+/, String(index + 2)) : section.heading)}</h2>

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
            <label>{joined ? 'ข้อความในเอกสาร — บรรทัดแรกคือหัวข้อ (แก้ไขได้)' : 'ข้อความในเอกสาร (แก้ไขได้)'}</label>
            <textarea
              rows={joined ? 5 : 3}
              value={editedTexts[index] ?? (joined ? joinSection(section) : section.text)}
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
