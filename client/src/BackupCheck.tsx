import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, FolderOpen, X } from 'lucide-react';
import { authHeaders, downloadBlob, drawImage, downloadInstaller, errorMessage, formatDate, loadImage, today, toPng } from './WeeklyReport';
import { backupDoc, backupReport, BackupKind } from './backupDocs';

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

const BackupCheck = ({ kind }: { kind: BackupKind }) => {
  const [date, setDate] = useState(today);
  const day = date || today();
  const { items, fileName, headline, intro } = backupDoc(kind, day);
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

  const addImage = async (index: number, source: File) => {
    const version = ++imageVersion.current[index];
    try {
      const element = await loadImage(source);
      const supported = source.type === 'image/png' || source.type === 'image/jpeg';
      const file = supported ? source : await toPng(drawImage(element, 1).canvas);
      if (version !== imageVersion.current[index]) return;
      setImage(index, { file, url: URL.createObjectURL(file) });
    } catch (error: any) {
      if (version === imageVersion.current[index]) alert(`รูปที่ ${figureOf(index)}: ${error.message}`);
    }
  };

  const removeImage = (index: number) => {
    imageVersion.current[index]++;
    setImage(index, null);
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

      {items.map((item, index) => (
        <div className="add-contact" key={index} onPaste={e => handlePaste(index, e)}>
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
              rows={3}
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
