const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// --- VERİTABANI (SQLite) ---
const dbPath = path.resolve(__dirname, 'survival_os.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) console.error("DB Hatası:", err.message);
    else console.log("📦 Veritabanı Hazır (Localstorage İptal Edildi).");
});

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, done BOOLEAN)");
    db.run("CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, content TEXT)");
    db.run("INSERT OR IGNORE INTO notes (id, content) VALUES (1, '')");
    
    db.run("CREATE TABLE IF NOT EXISTS counters (id TEXT PRIMARY KEY, value INTEGER)");
    db.run("INSERT OR IGNORE INTO counters (id, value) VALUES ('cigarette', 0)");
    db.run("INSERT OR IGNORE INTO counters (id, value) VALUES ('email', 0)");
    db.run("INSERT OR IGNORE INTO counters (id, value) VALUES ('jargon', 0)");
    db.run("INSERT OR IGNORE INTO counters (id, value) VALUES ('global_rage', 14502)");

    db.run("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)");
    // Temel Ayarlar
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('is_setup', 'false')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('role', 'Köle')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('salary', '17002')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('start_time', '09:00')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('end_time', '18:00')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('expenses', '0')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('btc_qty', '0')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('thyao_qty', '0')");
    // Sağlık (Su ve Kahve artık DB'de)
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('water_state', '0,0,0,0,0,0,0,0')");
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('coffee_state', '0,0,0,0')");
    
    db.run("CREATE TABLE IF NOT EXISTS symbols (symbol TEXT PRIMARY KEY)");
});

// --- PING ---
app.get('/api/ping', async (req, res) => {
    const start = Date.now();
    try {
        await axios.get('https://www.google.com', { timeout: 3000 });
        res.json({ status: 'ok', ping: Date.now() - start });
    } catch (e) { res.json({ status: 'down', ping: 999 }); }
});

// --- SİSTEMİ SIFIRLA (HARD RESET) ---
app.post('/api/reset', (req, res) => {
    db.serialize(() => {
        db.run("UPDATE settings SET value = 'false' WHERE key = 'is_setup'");
        db.run("UPDATE settings SET value = '0' WHERE key = 'expenses'");
        db.run("UPDATE settings SET value = '0,0,0,0,0,0,0,0' WHERE key = 'water_state'");
        db.run("UPDATE settings SET value = '0,0,0,0' WHERE key = 'coffee_state'");
        db.run("UPDATE counters SET value = 0 WHERE id IN ('cigarette', 'email', 'jargon')");
        db.run("DELETE FROM tasks");
        db.run("UPDATE notes SET content = '' WHERE id = 1");
    });
    res.json({ success: true });
});

// --- AYARLAR ---
app.get('/api/settings', (req, res) => {
    db.all("SELECT key, value FROM settings", [], (err, rows) => {
        let s = {}; if(rows) rows.forEach(r => s[r.key] = r.value); res.json(s);
    });
});
app.post('/api/settings', (req, res) => {
    Object.keys(req.body).forEach(k => db.run("UPDATE settings SET value = ? WHERE key = ?", [req.body[k].toString(), k]));
    res.json({success: true});
});

// --- SAYAÇLAR ---
app.get('/api/counters', (req, res) => db.all("SELECT * FROM counters", [], (err, rows) => res.json(rows)));
app.post('/api/counters/:id/inc', (req, res) => {
    db.run("UPDATE counters SET value = value + 1 WHERE id = ?", [req.params.id], () => {
        db.get("SELECT value FROM counters WHERE id = ?", [req.params.id], (err, row) => res.json(row));
    });
});

// --- DİĞER MODÜLLER (Görev, Not, Sembol) ---
app.get('/api/tasks', (req, res) => db.all("SELECT * FROM tasks", [], (err, rows) => res.json(rows)));
app.post('/api/tasks', (req, res) => db.run("INSERT INTO tasks (text, done) VALUES (?, 0)", [req.body.text], function() { res.json({id: this.lastID, text: req.body.text, done: false}); }));
app.put('/api/tasks/:id', (req, res) => db.run("UPDATE tasks SET done = ? WHERE id = ?", [req.body.done ? 1 : 0, req.params.id], () => res.json({success: true})));
app.delete('/api/tasks/:id', (req, res) => db.run("DELETE FROM tasks WHERE id = ?", req.params.id, () => res.json({success: true})));

app.get('/api/notes', (req, res) => db.get("SELECT content FROM notes WHERE id = 1", [], (err, row) => res.json({content: row ? row.content : ''})));
app.put('/api/notes', (req, res) => db.run("UPDATE notes SET content = ? WHERE id = 1", [req.body.content], () => res.json({success: true})));

app.get('/api/symbols', (req, res) => db.all("SELECT symbol FROM symbols", [], (err, rows) => res.json(rows.map(r => r.symbol))));
app.post('/api/symbols', (req, res) => db.run("INSERT OR IGNORE INTO symbols (symbol) VALUES (?)", [req.body.symbol.trim().toUpperCase()], () => res.json({success: true})));
app.delete('/api/symbols/:sym', (req, res) => db.run("DELETE FROM symbols WHERE symbol = ?", [req.params.sym], () => res.json({success: true})));

// --- HABERLER (RSS) ---
app.get('/api/news', async (req, res) => {
    try {
        const rssRes = await axios.get('https://www.ntv.com.tr/son-dakika.rss');
        const $ = cheerio.load(rssRes.data, { xmlMode: true });
        let newsList = [];
        $('item title').each((i, el) => { if (i < 12) newsList.push($(el).text().trim().toUpperCase()); });
        res.json(newsList.length > 0 ? newsList : ["HABER YOK"]);
    } catch (e) { res.json(["HABER SUNUCUSU ÇÖKTÜ", "ÇALIŞMAYA DEVAM ET"]); }
});

// --- FİNANS MOTORU ---
app.get('/api/finance', async (req, res) => {
    try {
        const baseSymbols = ['TRY=X', 'EURTRY=X', 'BTC-USD', 'THYAO.IS'];
        db.all("SELECT symbol FROM symbols", [], async (err, rows) => {
            let userSymbols = rows ? rows.map(r => r.symbol) : [];
            const allSymbols = [...baseSymbols, ...userSymbols];
            const urls = allSymbols.map(sym => `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=1d`);
            const responses = await Promise.allSettled(urls.map(url => axios.get(url)));
            let dataList = [];
            const extractPrice = (resObj) => (resObj.status === 'fulfilled' && resObj.value.data.chart.result) ? resObj.value.data.chart.result[0].meta.regularMarketPrice : null;

            const usd = extractPrice(responses[0]), eur = extractPrice(responses[1]), btc = extractPrice(responses[2]), thyao = extractPrice(responses[3]);

            if(usd) dataList.push({ id: 'TRY=X', title: 'DOLAR', price: usd.toFixed(2), raw: usd, color: 'var(--primary-blue)', isFixed: true });
            if(eur) dataList.push({ id: 'EURTRY=X', title: 'EURO', price: eur.toFixed(2), raw: eur, color: 'var(--primary-blue)', isFixed: true });
            if(btc) dataList.push({ id: 'BTC-USD', title: 'BİTCOİN', price: Math.round(btc).toLocaleString(), raw: btc, color: 'var(--primary-yellow)', isFixed: true });
            if(thyao) dataList.push({ id: 'THYAO.IS', title: 'THYAO', price: thyao.toFixed(2), raw: thyao, color: 'var(--primary-red)', isFixed: true });

            for(let i = 0; i < userSymbols.length; i++) {
                const p = extractPrice(responses[baseSymbols.length + i]);
                if(p) dataList.push({ id: userSymbols[i], title: userSymbols[i], price: p.toFixed(2), color: 'var(--text-main)', isFixed: false });
            }
            res.json({ usdRaw: usd, btcRaw: btc, thyaoRaw: thyao, list: dataList });
        });
    } catch (e) { res.status(500).json({ error: "Finans Arızalı" }); }
});

app.listen(PORT, () => console.log(`🚀 Sistem Aktif: http://localhost:${PORT}`));