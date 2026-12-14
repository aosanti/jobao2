// System settings changed by the administrator: how long a login lasts, and the NTP server.
const dgram = require('dgram');

const DEFAULTS = { sessionMinutes: 60, ntpServer: '' };
const MIN_MINUTES = 5;
const MAX_MINUTES = 1440;
const HOST = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;

const withDefaults = (saved) => ({ ...DEFAULTS, ...(saved || {}) });

// Returns { settings } or { message } when a value is not accepted.
const validate = ({ sessionMinutes, ntpServer }) => {
    if (!Number.isInteger(sessionMinutes) || sessionMinutes < MIN_MINUTES || sessionMinutes > MAX_MINUTES) {
        return { message: `เวลาอยู่ในระบบต้องเป็นจำนวนเต็ม ${MIN_MINUTES} - ${MAX_MINUTES} นาที` };
    }
    if (typeof ntpServer !== 'string' || (ntpServer !== '' && !HOST.test(ntpServer))) {
        return { message: 'ชื่อ NTP server ไม่ถูกต้อง (ใส่ชื่อเครื่องหรือ IP)' };
    }
    return { settings: { sessionMinutes, ntpServer } };
};

// Seconds between 1900 (NTP) and 1970 (Unix).
const NTP_EPOCH = 2208988800;

// Asks an NTP server for the time (SNTP). offsetMs > 0 means this server's clock is behind.
const queryNtp = (host, timeoutMs = 4000) => new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    let done = false;
    const finish = (error, value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        socket.close();
        if (error) reject(error); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('NTP server ไม่ตอบกลับ (ตรวจชื่อเครื่องและ UDP port 123)')), timeoutMs);
    socket.on('error', finish);

    const request = Buffer.alloc(48);
    request[0] = 0x23; // version 4, client
    let sent = 0;
    socket.on('message', (reply) => {
        const received = Date.now();
        // A server reply (mode 4) with a usable stratum.
        if (reply.length < 48 || (reply[0] & 7) !== 4 || reply[1] === 0) return finish(new Error('คำตอบจาก NTP server ใช้ไม่ได้'));
        const time = at => (reply.readUInt32BE(at) - NTP_EPOCH) * 1000 + reply.readUInt32BE(at + 4) / 4294967.296;
        const offsetMs = Math.round(((time(32) - sent) + (time(40) - received)) / 2);
        finish(null, { offsetMs, stratum: reply[1], ntpTime: new Date(received + offsetMs).toISOString() });
    });
    socket.connect(123, host, (error) => {
        if (error) return finish(error);
        sent = Date.now();
        socket.send(request);
    });
});

module.exports = { withDefaults, validate, queryNtp, MIN_MINUTES, MAX_MINUTES };
