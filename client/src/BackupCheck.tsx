import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Download, X } from 'lucide-react';
import { authHeaders, downloadBlob, drawImage, errorMessage, formatDate, loadImage, today, toPng } from './WeeklyReport';

const API_URL = '/api/reports';

type Image = { file: Blob; url: string };

// `options` are the texts to tick one of; `text` is the single text of the other items.
// `caption` is the line under the picture.
type Item = { options?: { label: string; text: string }[]; text?: string; caption: string };

const ITEMS: Item[] = [
  {
    options: [
      { label: 'ตัวเลือกที่ 1 (ปกติ)', text: '1.จากรูปที่ 1 การตรวจเช็ค Status Backup-DC ประจำวัน ไม่มี fail Backup ปกติ' },
      { label: 'ตัวเลือกที่ 2 (มี fail)', text: '1.จากรูปที่ 1 การตรวจเช็ค Status Backup-DC ประจำวัน มี fail' }
    ],
    caption: 'รูปที่ 1 แสดง สรุป Status Backup VM Summary DC'
  },
  {
    options: [
      { label: 'ตัวเลือกที่ 1 (ปกติ)', text: '2.จากรูปที่ 2 ตรวจเช็ค Status Backup-DR ประจำวัน ไม่มี fail Backup ปกติ' },
      { label: 'ตัวเลือกที่ 2 (มี fail)', text: '2.จากรูปที่ 2 การตรวจเช็ค Status Backup-DR ประจำวัน มี fail' }
    ],
    caption: 'รูปที่ 2 แสดง สรุป Status Backup VM Summary DR'
  },
  {
    options: [
      { label: 'ตัวเลือกที่ 1 (ไม่มี Error)', text: '3.จากรูปที่ 3 ทำการ Job Summary by Server_Status_Warnings-Error สำรองข้อมูลรวมไม่มี Error' },
      { label: 'ตัวเลือกที่ 2 (มี Error)', text: '3.จากรูปที่ 3 ทำการ Job Summary by Server_Status_Warnings-Error สำรองข้อมูลรวมมี Error' }
    ],
    caption: 'รูปที่ 3 report backup'
  },
  {
    text: '4.จากรูปที่ 4 แสดง santi@master-srv-netbkup-dc Login From IP 10.199.0.151 ทำการ ตรวจเช็คผลการสำรองข้อมูล และระบบ master-srv-netbkup-dc',
    caption: 'รูปที่ 4 แสดง santi@master-srv-netbkup-dc Login From IP 10.199.0.151'
  },
  {
    text: '5.จากรูปที่ 5 แสดง santi@master-srv-netbkup-dr Login From IP 10.199.0.151 ทำการ ตรวจเช็คผลการสำรองข้อมูล และระบบ master-srv-netbkup-dr',
    caption: 'รูปที่ 5 แสดง santi@master-srv-netbkup-dr Login From IP 10.199.0.151'
  },
  {
    text: '6.จากรูปที่ 6 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dc สถานะปกติ',
    caption: 'รูปที่ 6 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dc'
  },
  {
    text: '7.จากรูปที่ 7 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dr สถานะปกติ',
    caption: 'รูปที่ 7 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dr สถานะปกติ'
  }
];

const BackupCheck = () => {
  const [date, setDate] = useState(today);
  // Nothing is ticked at first: the result must be chosen by the person who checked it.
  const [choices, setChoices] = useState<(number | null)[]>(ITEMS.map(() => null));
  // Edited texts, kept separately for each option.
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [images, setImages] = useState<(Image | null)[]>(ITEMS.map(() => null));
  const [creating, setCreating] = useState('');
  const imageVersion = useRef<number[]>(ITEMS.map(() => 0));
  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(() => () => imagesRef.current.forEach(image => image && URL.revokeObjectURL(image.url)), []);

  const day = date || today();
  const headline = `ผลการตรวจสอบการสำรองข้อมูลประจำวันที่ ${formatDate(day, false)}`;
  const intro = `เป็นการสำรองข้อมูลวันที่ ${formatDate(day, false, '/', 1)} – ${formatDate(day, false)}`;

  const keyOf = (index: number) => `${index}-${choices[index] ?? 0}`;
  const defaultText = (index: number) => {
    const item = ITEMS[index];
    if (!item.options) return item.text!;
    const choice = choices[index];
    return choice === null ? '' : item.options[choice].text;
  };
  const textOf = (index: number) => (ITEMS[index].options && choices[index] === null ? '' : edited[keyOf(index)] ?? defaultText(index));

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
      if (version === imageVersion.current[index]) alert(`รูปที่ ${index + 1}: ${error.message}`);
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
    const empty = ITEMS.flatMap((_, i) => (textOf(i).trim() ? [] : [i + 1]));
    if (empty.length) {
      alert(`ยังไม่ได้เลือกหรือกรอกข้อความข้อ ${empty.join(', ')}`);
      return;
    }
    const missing = images.flatMap((image, i) => (image ? [] : [i + 1]));
    if (missing.length && !confirm(`ยังไม่ได้แนบรูปที่ ${missing.join(', ')}\nต้องการสร้างเอกสารต่อหรือไม่?`)) return;

    const sections = ITEMS.map((item, i) => {
      const [heading, ...rest] = textOf(i).trim().split('\n');
      return { heading, text: rest.join('\n').trim(), caption: item.caption };
    });
    const form = new FormData();
    form.append('report', JSON.stringify({
      title: 'ตรวจเช็คสถานะการสำรองข้อมูล',
      subtitle: 'ประจำวัน',
      operationDate: formatDate(date, false),
      style: 'banner',
      headline,
      intro,
      sections
    }));
    images.forEach((image, i) => image && form.append(`image${i}`, image.file, `image${i}`));

    setCreating(format);
    try {
      const res = await axios.post(`${API_URL}/weekly/${format}`, form, { headers: authHeaders(), responseType: 'blob' });
      downloadBlob(res.data, `C_NET_ตรวจเช็คสถานะการสำรองข้อมูลประจำวัน_${formatDate(date, false, '-')}.${format}`);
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

      {ITEMS.map((item, index) => (
        <div className="add-contact" key={index} onPaste={e => handlePaste(index, e)}>
          <h2>ข้อ {index + 1}</h2>

          {item.options?.map((option, choice) => (
            <label key={choice} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
              <input
                type="radio"
                name={`backup-item-${index}`}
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
              disabled={!!item.options && choices[index] === null}
              placeholder={item.options ? 'เลือกตัวเลือกด้านบนก่อน' : ''}
              onChange={e => setEdited({ ...edited, [keyOf(index)]: e.target.value })}
            />
          </div>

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
          <p className="report-note">{item.caption}</p>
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
