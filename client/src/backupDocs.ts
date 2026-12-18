// Wording of the daily backup check documents. Only the dates change by themselves.
import { formatDate } from './WeeklyReport';

export type BackupKind = 'netbackup' | 'nutanix' | 'primera';

// `options` are the texts to tick one of; `text` is the single text of the other items.
// An item with a `caption` has a picture, and the caption is the line under it.
export type Item = {
  label: string;
  options?: { label: string; text: string }[];
  text?: string;
  caption?: string;
};

const datesOf = (date: string) => ({
  day: formatDate(date, false),
  previous: formatDate(date, false, '/', 1),
  dayBuddhist: formatDate(date, true)
});

type Dates = ReturnType<typeof datesOf>;

const normal = 'ตัวเลือกที่ 1 (ปกติ)';

const netbackupItems = (): Item[] => [
  {
    label: 'ข้อ 1',
    options: [
      { label: normal, text: '1.จากรูปที่ 1 การตรวจเช็ค Status Backup-DC ประจำวัน ไม่มี fail Backup ปกติ' },
      { label: 'ตัวเลือกที่ 2 (มี fail)', text: '1.จากรูปที่ 1 การตรวจเช็ค Status Backup-DC ประจำวัน มี fail' }
    ],
    caption: 'รูปที่ 1 แสดง สรุป Status Backup VM Summary DC'
  },
  {
    label: 'ข้อ 2',
    options: [
      { label: normal, text: '2.จากรูปที่ 2 ตรวจเช็ค Status Backup-DR ประจำวัน ไม่มี fail Backup ปกติ' },
      { label: 'ตัวเลือกที่ 2 (มี fail)', text: '2.จากรูปที่ 2 การตรวจเช็ค Status Backup-DR ประจำวัน มี fail' }
    ],
    caption: 'รูปที่ 2 แสดง สรุป Status Backup VM Summary DR'
  },
  {
    label: 'ข้อ 3',
    options: [
      { label: 'ตัวเลือกที่ 1 (ไม่มี Error)', text: '3.จากรูปที่ 3 ทำการ Job Summary by Server_Status_Warnings-Error สำรองข้อมูลรวมไม่มี Error' },
      { label: 'ตัวเลือกที่ 2 (มี Error)', text: '3.จากรูปที่ 3 ทำการ Job Summary by Server_Status_Warnings-Error สำรองข้อมูลรวมมี Error' }
    ],
    caption: 'รูปที่ 3 report backup'
  },
  {
    label: 'ข้อ 4',
    text: '4.จากรูปที่ 4 แสดง santi@master-srv-netbkup-dc Login From IP 10.199.0.151 ทำการ ตรวจเช็คผลการสำรองข้อมูล และระบบ master-srv-netbkup-dc',
    caption: 'รูปที่ 4 แสดง santi@master-srv-netbkup-dc Login From IP 10.199.0.151'
  },
  {
    label: 'ข้อ 5',
    text: '5.จากรูปที่ 5 แสดง santi@master-srv-netbkup-dr Login From IP 10.199.0.151 ทำการ ตรวจเช็คผลการสำรองข้อมูล และระบบ master-srv-netbkup-dr',
    caption: 'รูปที่ 5 แสดง santi@master-srv-netbkup-dr Login From IP 10.199.0.151'
  },
  {
    label: 'ข้อ 6',
    text: '6.จากรูปที่ 6 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dc สถานะปกติ',
    caption: 'รูปที่ 6 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dc'
  },
  {
    label: 'ข้อ 7',
    text: '7.จากรูปที่ 7 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dr สถานะปกติ',
    caption: 'รูปที่ 7 แสดงตรวจเช็ค Status Hardware ระบบ master-srv-netbkup-dr สถานะปกติ'
  },
  {
    label: 'ข้อ 8',
    text: '8.จากรูปที่ 8 ตรวจเช็ค Status System_topology_DC สถานะปกติ',
    caption: 'รูปที่ 8 แสดง ตรวจเช็ค Status System_topology_DC'
  },
  {
    label: 'ข้อ 9',
    text: '9.จากรูปที่ 9 ตรวจเช็ค Status System_topology_DR สถานะปกติ',
    caption: 'รูปที่ 9 แสดง ตรวจเช็ค Status System_topology_DR'
  },
  {
    label: 'ข้อ 10',
    text: '10.จากรูปที่ 10 ตรวจเช็ค Status NetBackup Disk Pool Capacity & Usage สถานะปกติ',
    caption: 'รูปที่ 10 แสดงตรวจเช็ค Status NetBackup Disk Pool Capacity & Usage'
  }
];

const nutanixItems = ({ day, previous, dayBuddhist }: Dates): Item[] => {
  const summary = (result: string) =>
    `สรุป จากรูปที่ 1 ผลการสำรองข้อมูลช่วงวันที่ ${previous} – ${day} ${result} โดยตรวจสอบจาก Protection Critical Alerts และ Protection Warning Alerts ดำเนินการตรวจสอบวันที่ ${dayBuddhist}`;
  return [
    {
      label: 'ข้อ 1',
      options: [
        { label: normal, text: '1. จากรูปที่ 1 แสดงหน้า Nutanix-2025 Data Protection Summary โดยไม่พบรายการ Backup Snapshot Failed' },
        { label: 'ตัวเลือกที่ 2 (พบ Failed)', text: '1. จากรูปที่ 1 แสดงหน้า Nutanix-2025 Data Protection Summary โดยพบรายการ Backup Snapshot Failed' }
      ],
      caption: 'รูปที่ 1 แสดงสรุปสถานะ Data Protection Summary Snapshot ของระบบ Nutanix-2025'
    },
    {
      label: 'สรุปข้อ 1',
      options: [
        { label: normal, text: summary('ทำงานปกติ') },
        { label: 'ตัวเลือกที่ 2 (ผิดปกติ)', text: summary('ทำงานผิดปกติ') }
      ]
    },
    {
      label: 'ข้อ 2',
      text: '2.จากรูปที่ 2 แสดงรายการ Event Log การ Login เข้าระบบ Nutanix-2025 โดย User santi เพื่อดำเนินการตรวจสอบระบบและสถานะการสำรองข้อมูล',
      caption: `รูปที่ 2 แสดง User Login เข้าระบบ Nutanix-2025 เพื่อตรวจสอบการสำรองข้อมูล วันที่ ${day}`
    },
    {
      label: 'ข้อ 3',
      options: [
        { label: normal, text: '3.จากรูปที่ 3 แสดงผลการตรวจสอบสถานะ Hardware ของระบบ Nutanix-2025 ไม่พบสิ่งผิดปกติในสถานะ Critical' },
        { label: 'ตัวเลือกที่ 2 (พบสิ่งผิดปกติ)', text: '3.จากรูปที่ 3 แสดงผลการตรวจสอบสถานะ Hardware ของระบบ Nutanix-2025 พบสิ่งผิดปกติในสถานะ Critical' }
      ],
      caption: 'รูปที่ 3 แสดงผลการตรวจสอบสถานะ Hardware ของระบบ Nutanix-2025'
    }
  ];
};

// ---- HPC-Primera-Storage ----
// What is read from picture 1 (the Scheduled Task of the HPE Primera & 3PAR console).
export type PrimeraTask = { name: string; id: string; detail: string; start: string; end: string };
export const EMPTY_PRIMERA_TASK: PrimeraTask = { name: '', id: '', detail: '', start: '', end: '' };
export const PRIMERA_TASK_NAME = 'Snapshot3DSnapshotDa325_VV_SET1';
const PRIMERA_SYSTEM = 'cmu-hpe';
const PRIMERA_SERIAL = 'SGH241X3WY';

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
// "2026-12-18 03:00:01 +07 Completed scheduled task."
const LOG_TIME = /(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;
const FAILED = /\b(fail(ed|ure)?|error|abort(ed)?|cancel(l?ed)?)\b/i;

// "18 ธ.ค. 2569, 3 นาฬิกา 0 นาที 00 วินาที"
const thaiTime = (m: RegExpExecArray) =>
  `${+m[3]} ${THAI_MONTHS[+m[2] - 1]} ${+m[1] + 543}, ${+m[4]} นาฬิกา ${+m[5]} นาที ${m[6]} วินาที`;

// Start, End and the result, all read from the Task Detail lines.
export const readPrimeraDetail = (detail: string) => {
  const lines = detail.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const times = lines.map(line => ({ line, match: LOG_TIME.exec(line) })).filter(row => row.match);
  const ended = times.filter(row => /completed/i.test(row.line));
  const endRow = ended.length ? ended[ended.length - 1] : times[times.length - 1];
  const all = lines.join('\n');
  return {
    lines,
    start: times.length ? thaiTime(times[0].match!) : '',
    end: endRow ? thaiTime(endRow.match!) : '',
    // null until something is written: an empty Task Detail is not a failure
    completed: lines.length ? /completed/i.test(all) && !FAILED.test(all) : null as boolean | null
  };
};

const primeraSummary = (task: PrimeraTask): string => {
  const read = readPrimeraDetail(task.detail);
  const result = read.completed === null ? '' : read.completed ? 'เสร็จสมบูรณ์' : 'Fail';
  return [
    'สรุป Status Backup HPC-Primera-Storage',
    `Scheduled Task (${task.name.trim() || PRIMERA_TASK_NAME})`,
    'General',
    `1. System ${PRIMERA_SYSTEM}`,
    `2. Serial number ${PRIMERA_SERIAL}`,
    `3. ID ${task.id.trim()}`,
    'Type Scheduled Task',
    `4. Start ${task.start.trim() || read.start}`,
    `5. End ${task.end.trim() || read.end}`,
    'Task Detail',
    ...read.lines,
    `จากการตรวจสอบการสำรองข้อมูล scheduled task. ${result}`
  ].join('\n');
};

const primeraItems = (_dates: Dates, task: PrimeraTask): Item[] => [
  {
    label: 'ข้อ 1',
    options: [
      { label: normal, text: '1.จากรูปที่ 1 การตรวจเช็ค Status Backup HPC-Primera-Storage ประจำวัน ไม่มี fail Backup ปกติ' },
      { label: 'ตัวเลือกที่ 2 (มี fail)', text: '1.จากรูปที่ 1 การตรวจเช็ค Status Backup HPC-Primera-Storage ประจำวัน มี fail' }
    ],
    caption: 'รูปที่ 1 แสดง สรุป Status Backup HPC-Primera-Storage'
  },
  { label: 'สรุป Status Backup', text: primeraSummary(task) }
];

export const BACKUP_DOCS: Record<BackupKind, {
  fileName: string;
  items: (dates: Dates, task: PrimeraTask) => Item[];
  headline?: (dates: Dates) => string;
  intro?: (dates: Dates) => string;
}> = {
  netbackup: { fileName: 'C_NET_NetBackup_แสดงผลการสำรองข้อมูล', items: netbackupItems },
  nutanix: { fileName: 'C_NET_Nutanix-DP_แสดงผลการสำรองข้อมูล', items: nutanixItems },
  primera: {
    fileName: 'C_NET_ตรวจเช็ค-Backup-HPE-Primera-Stroage',
    items: primeraItems,
    headline: ({ day }) => `ผลการตรวจสอบการสำรองข้อมูล HPC-Primera-Storage ประจำวันที่ ${day}`,
    intro: ({ day }) => `เป็นการสำรองข้อมูลวันที่ ${day}`
  }
};

export const backupDoc = (kind: BackupKind, date: string, task: PrimeraTask = EMPTY_PRIMERA_TASK) => {
  const dates = datesOf(date);
  const doc = BACKUP_DOCS[kind];
  return {
    items: doc.items(dates, task),
    fileName: `${doc.fileName}_${formatDate(date, false, '-')}`,
    headline: doc.headline ? doc.headline(dates) : `ผลการตรวจสอบการสำรองข้อมูลประจำวันที่ ${dates.day}`,
    intro: doc.intro ? doc.intro(dates) : `เป็นการสำรองข้อมูลวันที่ ${dates.previous} – ${dates.day}`
  };
};

// The data the report service turns into DOCX / PDF. `texts[i]` is the final text of item i.
export const backupReport = (kind: BackupKind, date: string, texts: string[]) => {
  const { items, headline, intro } = backupDoc(kind, date);
  return {
    title: 'ตรวจเช็คสถานะการสำรองข้อมูล',
    subtitle: 'ประจำวัน',
    operationDate: formatDate(date, false),
    style: 'banner',
    headline,
    intro,
    sections: items.map((item, i) => {
      const [heading, ...rest] = texts[i].trim().split('\n');
      return { heading, text: rest.join('\n').trim(), caption: item.caption };
    })
  };
};
