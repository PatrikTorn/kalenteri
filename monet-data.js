// monitor.js
// Run: node monitor.js
// Setup: npm i axios node-cron nodemailer dotenv

const axios = require('axios');
const cron = require('node-cron');
const nodemailer = require('nodemailer');
const fs = require('fs/promises');
const path = require('path');
require('dotenv').config();

// ====== CONFIG ======
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'updateTimes.json');
const SOURCE_URL = process.env.SOURCE_URL || 'url'; // <-- put your URL or set in .env
const EMAIL_TO = process.env.EMAIL_TO;               // required
const EMAIL_FROM = process.env.EMAIL_FROM || process.env.SMTP_USER; // default from SMTP user

// SMTP settings (use your provider or a local mail relay)
const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,         // e.g., "smtp.gmail.com" (if using OAuth/less-secure app handled)
    port: Number(process.env.SMTP_PORT), // e.g., 587
    secure: false,                       // true for 465, false for 587/STARTTLS
    auth: process.env.SMTP_USER && process.env.SMTP_PASS ? {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    } : undefined,
});

// ====== UTILITIES ======
async function loadDatabase() {
    try {
        const raw = await fs.readFile(DATA_FILE, 'utf8');
        console.log("ASADS", raw);

        if (!raw.trim()) {
            // file exists but is empty
            return { byName: {} };
        }

        return JSON.parse(raw);
    } catch (err) {
        if (err.code === 'ENOENT') {
            return { byName: {} }; // first run, no data yet
        }
        throw err;
    }
}


async function saveDatabase(db) {
    const payload = JSON.stringify(db, null, 2);
    await fs.writeFile(DATA_FILE, payload, 'utf8');
}

function toMapByName(list) {
    const map = {};
    for (const item of list) {
        map[item.name] = item.updateTime;
    }
    return map;
}

function diffChanges(prevMap, nextList) {
    const changes = [];
    for (const item of nextList) {
        const prev = prevMap[item.name];
        if (prev && prev !== item.updateTime) {
            changes.push({
                name: item.name,
                previous: prev,
                current: item.updateTime,
            });
        }
    }
    return changes;
}

async function sendEmail(changes) {
    if (!EMAIL_TO || !EMAIL_FROM) {
        console.warn('[email] Missing EMAIL_TO or EMAIL_FROM — skipping email send.');
        return;
    }

    const subject = `Service updates changed (${changes.length})`;
    const lines = changes.map(
        c => `- ${c.name}\n  previous: ${c.previous}\n  current:  ${c.current}`
    );
    const text = `The following service update times changed:\n\n${lines.join('\n\n')}\n`;

    const html = `
    <p>The following service update times changed:</p>
    <ul>
      ${changes.map(c => `<li><strong>${escapeHtml(c.name)}</strong><br/>
        previous: <code>${escapeHtml(c.previous)}</code><br/>
        current: <code>${escapeHtml(c.current)}</code>
      </li>`).join('')}
    </ul>
  `;

    await transporter.sendMail({
        from: EMAIL_FROM,
        to: EMAIL_TO,
        subject,
        text,
        html,
    });
}

function escapeHtml(s) {
    return String(s)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;');
}

// ====== CORE CHECK ======
const check = async () => {
    try {
        const res = await axios.get(SOURCE_URL, { timeout: 15000 });
        const data = res.data;
        // Mock
        // const data = require('./monet-data.json');

        // Adjust this mapping if your payload differs
        const updateTimes = data.service.map(service => ({
            name: service.title,
            updateTime: service.updateTime,
        }));

        // Load current DB
        const db = await loadDatabase(); // { byName: { [name]: updateTime } }
        // Diff
        const changes = diffChanges(db.byName, updateTimes);

        if (changes.length > 0) {
            // Update DB
            const nextMap = toMapByName(updateTimes);
            await saveDatabase({ byName: nextMap });

            // Send email
            await sendEmail(changes);
            console.log(`[${new Date().toISOString()}] Detected ${changes.length} change(s). Database updated and email sent.`);
        } else {
            // On first run with empty db, initialize without emailing
            if (Object.keys(db.byName).length === 0) {
                await saveDatabase({ byName: toMapByName(updateTimes) });
                console.log(`[${new Date().toISOString()}] Initialized database with ${updateTimes.length} entries (no email).`);
            } else {
                console.log(`[${new Date().toISOString()}] No changes detected.`);
            }
        }
    } catch (err) {
        console.error(`[${new Date().toISOString()}] Error during check:`, err.message);
    }
};

// ====== SCHEDULING ======
// Run once on start
check();

// Then every 5 minutes
cron.schedule('*/5 * * * *', () => {
    check();
});


// const axios = require('axios');
// const check = async () => {
//     const res = await axios.get('https://outlook.office365.com/BookingsService/api/V1/bookingBusinessesc2/monetrapirkanmaarekrytointipalvelut@monetra.fi/services');
//     const data = await res.data;
//     const updateTimes = data.service.map(service => ({ name: service.title, updateTime: service.updateTime }))
//     console.log("!!!", updateTimes)
// }

// check()

// data.service.map(service => service.bookingsSchedulingPolicy.bookingServiceWindows.map(bookingServiceWindow => bookingServiceWindow.bookableHours)
// console.log("ASD", data.service.map(service => service.bookingsSchedulingPolicy.bookingServiceWindows.reduce((acc, bookingServiceWindow) => ({ ...acc, [`${bookingServiceWindow.startDate}-${bookingServiceWindow.endDate}`]: [...acc[`${bookingServiceWindow.startDate}-${bookingServiceWindow.endDate}`] || [], ...bookingServiceWindow.bookableHours] }), {})))