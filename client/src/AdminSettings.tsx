import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Settings } from 'lucide-react';
import { authHeaders, errorMessage } from './WeeklyReport';

const API_URL = '/api/settings';

const AdminSettings = () => {
  const [minutes, setMinutes] = useState('');
  const [ntp, setNtp] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    axios.get(API_URL, { headers: authHeaders() })
      .then(res => {
        setMinutes(String(res.data.sessionMinutes));
        setNtp(res.data.ntpServer);
      })
      .catch(async error => alert(`โหลดการตั้งค่าไม่สำเร็จ: ${await errorMessage(error)}`));
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await axios.put(API_URL, { sessionMinutes: Number(minutes), ntpServer: ntp.trim() }, { headers: authHeaders() });
      alert('บันทึกการตั้งค่าแล้ว\nเวลาอยู่ในระบบมีผลกับการเข้าสู่ระบบครั้งถัดไป');
    } catch (error: any) {
      alert(`บันทึกไม่สำเร็จ: ${await errorMessage(error)}`);
    }
  };

  const testNtp = async () => {
    setBusy(true);
    setResult('');
    try {
      const res = await axios.post(`${API_URL}/ntp-test`, { ntpServer: ntp.trim() }, { headers: authHeaders() });
      const { offsetMs, ntpTime, stratum } = res.data;
      const seconds = (Math.abs(offsetMs) / 1000).toFixed(3);
      const difference = offsetMs === 0 ? 'ตรงกัน' : `นาฬิกา server ${offsetMs > 0 ? 'ช้ากว่า' : 'เร็วกว่า'} ${seconds} วินาที`;
      setResult(`เวลาจาก NTP: ${new Date(ntpTime).toLocaleString('th-TH')} (stratum ${stratum}) — ${difference}`);
    } catch (error: any) {
      setResult(`ทดสอบไม่สำเร็จ: ${await errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="add-contact">
      <h2><Settings size={18} /> ตั้งค่าระบบ</h2>
      <form onSubmit={save} className="form-grid">
        <div className="input-field">
          <label>เวลาอยู่ในระบบต่อการเข้าสู่ระบบ (นาที, 5 - 1440)</label>
          <input type="number" min={5} max={1440} step={1} required value={minutes} onChange={e => setMinutes(e.target.value)} />
        </div>
        <div className="input-field">
          <label>NTP server (ชื่อเครื่องหรือ IP)</label>
          <input type="text" value={ntp} placeholder="เช่น time.navy.mi.th" onChange={e => setNtp(e.target.value)} />
        </div>
        <div className="report-actions full-width">
          <button type="submit" className="add-btn">บันทึกการตั้งค่า</button>
          <button type="button" className="add-btn" disabled={busy || !ntp.trim()} onClick={testNtp}>
            {busy ? 'กำลังทดสอบ...' : 'ทดสอบ NTP'}
          </button>
        </div>
      </form>
      {result && <p className="report-note">{result}</p>}
      <p className="report-note">
        ค่า NTP นี้ใช้ตรวจว่านาฬิกาของ server คลาดเคลื่อนเท่าไร ยังไม่ได้เปลี่ยนการตั้งเวลาของ Windows
      </p>
    </div>
  );
};

export default AdminSettings;
