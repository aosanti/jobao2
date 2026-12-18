import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, ExternalLink, FolderOpen, X } from 'lucide-react';
import { authHeaders, downloadBlob, drawImage, downloadInstaller, errorMessage, formatDate, loadImage, today, toPng } from './WeeklyReport';
import { backupDoc, backupReport, BackupKind, EMPTY_PRIMERA_TASK, PRIMERA_TASK_NAME, PrimeraTask, readPrimeraDetail } from './backupDocs';

const API_URL = '/api/reports';

type Image = { file: Blob; url: string };

// Creates today's Protection-Status folder on the user's PC. A web page cannot do that itself: the installer
// registers the "protectionfolder:" link there.
const ProtectionFolderPanel = () => {
  const now = today();
  return (
    <div className="add-contact">
      <h2>สร้าง Folder วันที่ปัจจุบัน</h2>
      <p className="report-note">
        สร้าง Folder {formatDate(now, false, '-')} ในเครื่อง PC ที่เปิดเว็บนี้ แล้วเปิดขึ้นมา ที่
        E:\DATA-Server_ AO\ISO-271001\BACKUP-SERVER\Backup-Checklist\ใช้งานจริง ISO-271001\Protection-Status\{formatDate(now, true, '-').slice(-4)}\{formatDate(now, false, '-')}\Nutanix-2025_DP
      </p>
      <p className="report-note">
        พร้อมสร้างไฟล์ Nutanix-2025_PD-VM-Count_BKUP_{formatDate(now, false, '-')}.csv และ
        Prism_Nutanix-2025_Event_Log_{formatDate(now, false, '-')}.csv (ไฟล์ที่มีอยู่แล้วจะไม่ถูกเขียนทับ)
      </p>
      <div className="report-actions">
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'protectionfolder:open'; }}>
          <FolderOpen size={16} /> สร้าง Folder วันนี้ และเปิด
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
};

// Opens the HPE Primera & 3PAR console in Chrome and today's checklist folder on the user's PC. A web page cannot do
// either by itself: the installer registers the "primerachrome:" and "primerafolder:" links there.
const PrimeraLinksPanel = () => {
  const now = today();
  const day = formatDate(now, false, '-');
  return (
    <div className="add-contact">
      <h2>เปิดโปรแกรม และสร้าง Folder วันที่ปัจจุบัน</h2>
      <p className="report-note">
        สร้าง Folder {day} ในเครื่อง PC ที่เปิดเว็บนี้ แล้วเปิดขึ้นมา ที่
        E:\DATA-Server_ AO\Work-JobsCMU\Server-Info\HPC\BackupHPC-Checklist\{formatDate(now, true, '-').slice(-4)}\HPE-Primera-Stroage\{formatDate(now, true, '-').slice(-4)}\{day}
      </p>
      <div className="report-actions">
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'primerachrome:open'; }}>
          <ExternalLink size={16} /> เปิดโปรแกรม HPE Primera &amp; 3PAR (Chrome)
        </button>
        <button type="button" className="add-btn" onClick={() => { window.location.href = 'primerafolder:open'; }}>
          <FolderOpen size={16} /> สร้าง Folder วันนี้ และเปิด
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
};

// The values of picture 1. Start, End and the result are read from the Task Detail lines.
const PrimeraTaskPanel = ({ task, note, onChange }: { task: PrimeraTask; note: string; onChange: (task: PrimeraTask) => void }) => {
  const read = readPrimeraDetail(task.detail);
  const set = (field: keyof PrimeraTask) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ ...task, [field]: e.target.value });
  return (
    <div className="add-contact">
      <h2>ข้อมูลจากรูปที่ 1 (Scheduled Task)</h2>
      <div className="form-grid">
        <div className="input-field">
          <label>Scheduled Task</label>
          <input type="text" value={task.name} placeholder={PRIMERA_TASK_NAME} onChange={set('name')} />
        </div>
        <div className="input-field">
          <label>ID</label>
          <input type="text" inputMode="numeric" value={task.id} placeholder="เช่น 15938" onChange={set('id')} />
        </div>
        <div className="input-field">
          <label>Start (อ่านจาก Task Detail)</label>
          <input type="text" value={task.start || read.start} onChange={set('start')} />
        </div>
        <div className="input-field">
          <label>End (อ่านจาก Task Detail)</label>
          <input type="text" value={task.end || read.end} onChange={set('end')} />
        </div>
      </div>
      <div className="input-field">
        <label>Task Detail (อ่านจากรูปที่ 1 อัตโนมัติ หรือพิมพ์เอง บรรทัดละรายการ)</label>
        <textarea
          rows={5}
          spellCheck={false}
          value={task.detail}
          placeholder={'2026-12-18 03:00:00 +07 Created task.\n2026-12-18 03:00:01 +07 Completed scheduled task.'}
          onChange={set('detail')}
        />
      </div>
      {note && <p className="report-note">{note}</p>}
      <p className="report-note">
        {read.completed === null
          ? 'ผลการสำรองข้อมูลจะขึ้นเมื่อกรอก Task Detail (Completed = เสร็จสมบูรณ์ ถ้าไม่ใช่ = Fail)'
          : <>ผลที่อ่านได้จาก Task Detail: <strong>{read.completed ? 'เสร็จสมบูรณ์' : 'Fail'}</strong> (ข้อ 1 ต้องติ๊กเลือกเอง)</>}
      </p>
    </div>
  );
};

const BackupCheck = ({ kind }: { kind: BackupKind }) => {
  const [date, setDate] = useState(today);
  const day = date || today();
  const [task, setTask] = useState<PrimeraTask>(EMPTY_PRIMERA_TASK);
  // Picture 1 of the Primera report is read for the ID and the Task Detail. What was read is remembered, so that a
  // value read from an earlier picture is taken out again but anything typed by hand stays.
  const [readNote, setReadNote] = useState('');
  const fromPicture = useRef<{ id?: string; detail?: string; start?: string; end?: string }>({});
  const { items, fileName, headline, intro } = backupDoc(kind, day, task);
  // Nothing is ticked at first: the result must be chosen by the person who checked it.
  const [choices, setChoices] = useState<(number | null)[]>(() => items.map(() => null));
  // Edited texts, kept separately for each option.
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [images, setImages] = useState<(Image | null)[]>(() => items.map(() => null));
  const [creating, setCreating] = useState('');
  const imageVersion = useRef<number[]>(items.map(() => 0));
  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(() => () => imagesRef.current.forEach(image => image && URL.revokeObjectURL(image.url)), []);

  // Pictures are numbered on their own: an item without a caption has none.
  const figureOf = (index: number) => items.slice(0, index + 1).filter(item => item.caption).length;
  const keyOf = (index: number) => `${index}-${choices[index] ?? 0}`;
  const unticked = (index: number) => !!items[index].options && choices[index] === null;
  const textOf = (index: number) => {
    if (unticked(index)) return '';
    const item = items[index];
    return edited[keyOf(index)] ?? (item.options ? item.options[choices[index]!].text : item.text!);
  };
  const setImage = (index: number, image: Image | null) => {
    setImages(current => {
      const previous = current[index];
      if (previous) URL.revokeObjectURL(previous.url);
      return current.map((item, i) => (i === index ? image : item));
    });
  };

  const forgetPictureValues = () => {
    const old = fromPicture.current;
    fromPicture.current = {};
    setReadNote('');
    setTask(current => ({
      ...current,
      id: old.id !== undefined && current.id === old.id ? '' : current.id,
      detail: old.detail !== undefined && current.detail === old.detail ? '' : current.detail,
      start: old.start !== undefined && current.start === old.start ? '' : current.start,
      end: old.end !== undefined && current.end === old.end ? '' : current.end
    }));
  };

  const readPrimeraPicture = async (file: Blob, version: number) => {
    setReadNote('กำลังอ่านค่าจากรูป...');
    try {
      const form = new FormData();
      form.append('kind', 'primera');
      form.append('image', file, file.type === 'image/png' ? 'ocr.png' : 'ocr.jpg');
      const res = await axios.post(`${API_URL}/ocr`, form, { headers: authHeaders() });
      if (version !== imageVersion.current[0]) return;
      const { id, detail, start, end } = res.data as { id?: string; detail?: string; start?: string; end?: string };
      fromPicture.current = { id, detail, start, end };
      // Keep anything typed while the picture was being read. Start and End that the picture does not give are worked
      // out from the Task Detail lines.
      setTask(current => ({
        ...current,
        id: current.id || id || '',
        detail: current.detail || detail || '',
        start: current.start || start || '',
        end: current.end || end || ''
      }));
      const found = [id && 'ID', start && 'Start', end && 'End', detail && `Task Detail ${detail.split('\n').length} บรรทัด`].filter(Boolean);
      setReadNote(found.length
        ? `อ่านค่าจากรูปได้: ${found.join(', ')} — กรุณาตรวจสอบกับรูปก่อนสร้างเอกสาร`
        : 'อ่านค่าจากรูปไม่ได้ กรุณากรอก ID และ Task Detail เอง');
    } catch {
      if (version === imageVersion.current[0]) setReadNote('อ่านค่าจากรูปไม่ได้ กรุณากรอก ID และ Task Detail เอง');
    }
  };

  const addImage = async (index: number, source: File) => {
    const version = ++imageVersion.current[index];
    try {
      const element = await loadImage(source);
      const supported = source.type === 'image/png' || source.type === 'image/jpeg';
      const file = supported ? source : await toPng(drawImage(element, 1).canvas);
      if (version !== imageVersion.current[index]) return;
      setImage(index, { file, url: URL.createObjectURL(file) });
      if (kind === 'primera' && index === 0) {
        forgetPictureValues();
        readPrimeraPicture(file, version);
      }
    } catch (error: any) {
      if (version === imageVersion.current[index]) alert(`รูปที่ ${figureOf(index)}: ${error.message}`);
    }
  };

  const removeImage = (index: number) => {
    imageVersion.current[index]++;
    setImage(index, null);
    if (kind === 'primera' && index === 0) forgetPictureValues();
  };

  const handlePaste = (index: number, event: React.ClipboardEvent) => {
    const file = Array.from(event.clipboardData.files).find(f => f.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    addImage(index, file);
  };

  const createDocument = async (format: 'docx' | 'pdf') => {
    if (!date) {
      alert('กรุณาเลือกวันที่ตรวจสอบ');
      return;
    }
    if (kind === 'primera' && (!task.id.trim() || !readPrimeraDetail(task.detail).lines.length)) {
      alert('กรุณากรอก ID และ Task Detail จากรูปที่ 1');
      return;
    }
    const empty = items.flatMap((item, i) => (textOf(i).trim() ? [] : [item.label]));
    if (empty.length) {
      alert(`ยังไม่ได้เลือกหรือกรอกข้อความ ${empty.join(', ')}`);
      return;
    }
    const missing = items.flatMap((item, i) => (item.caption && !images[i] ? [figureOf(i)] : []));
    if (missing.length && !confirm(`ยังไม่ได้แนบรูปที่ ${missing.join(', ')}\nต้องการสร้างเอกสารต่อหรือไม่?`)) return;

    const form = new FormData();
    form.append('report', JSON.stringify(backupReport(kind, date, items.map((_, i) => textOf(i)))));
    // The report service matches picture N with section N.
    images.forEach((image, i) => image && form.append(`image${i}`, image.file, `image${i}`));
    setCreating(format);
    try {
      const res = await axios.post(`${API_URL}/weekly/${format}`, form, { headers: authHeaders(), responseType: 'blob' });
      downloadBlob(res.data, `${fileName}.${format}`);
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
            <label>วันที่ตรวจสอบ</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
        </div>
        <p className="report-note">{headline}</p>
        <p className="report-note">{intro}</p>
      </div>

      {kind === 'nutanix' && <ProtectionFolderPanel />}
      {kind === 'primera' && <PrimeraLinksPanel />}

      {items.map((item, index) => (
        <React.Fragment key={index}>
        {kind === 'primera' && index === 1 && <PrimeraTaskPanel task={task} note={readNote} onChange={setTask} />}
        <div className="add-contact" onPaste={e => handlePaste(index, e)}>
          <h2>{item.label}</h2>

          {item.options?.map((option, choice) => (
            <label key={choice} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
              <input
                type="radio"
                name={`backup-${kind}-${index}`}
                style={{ width: 'auto', marginTop: '0.25rem' }}
                checked={choices[index] === choice}
                onChange={() => setChoices(current => current.map((c, i) => (i === index ? choice : c)))}
              />
              <span><strong>{option.label}</strong> {option.text}</span>
            </label>
          ))}

          <div className="input-field">
            <label>ข้อความในเอกสาร (แก้ไขได้)</label>
            <textarea
              rows={Math.min(16, Math.max(3, textOf(index).split('\n').length + 1))}
              value={textOf(index)}
              disabled={unticked(index)}
              placeholder={item.options ? 'เลือกตัวเลือกด้านบนก่อน' : ''}
              onChange={e => setEdited({ ...edited, [keyOf(index)]: e.target.value })}
            />
          </div>

          {edited[keyOf(index)] !== undefined && !unticked(index) && (
            <p className="report-note">
              ข้อความนี้ถูกแก้ไขเอง จะไม่อัปเดตตามวันที่อัตโนมัติ{' '}
              <button
                type="button"
                className="report-link"
                onClick={() => setEdited(current => {
                  const next = { ...current };
                  delete next[keyOf(index)];
                  return next;
                })}
              >
                คืนค่าอัตโนมัติ
              </button>
            </p>
          )}

          {item.caption && <div className="report-image" tabIndex={0}>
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
          </div>}
          {item.caption && <p className="report-note">{item.caption}</p>}
        </div>
        </React.Fragment>
      ))}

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

export default BackupCheck;
