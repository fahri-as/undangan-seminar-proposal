// api/wishes.js — Vercel Serverless Function untuk buku tamu undangan.
// Database: Neon PostgreSQL, connection string dibaca dari env var DATABASE_URL (diatur di Vercel, tidak ada di repo).
// Tabel wishes dibuat OTOMATIS saat function pertama kali jalan (CREATE TABLE IF NOT EXISTS),
// jadi tidak perlu membuat tabel manual di Neon console.
const { Pool } = require('pg');

let pool;
let tableReady = null;

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 1,
    });
    tableReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS wishes (
          id bigserial PRIMARY KEY,
          name text NOT NULL,
          message text NOT NULL,
          reply_to bigint REFERENCES wishes(id),
          created_at timestamptz NOT NULL DEFAULT now()
        )`
      )
      .catch((err) => {
        console.error('ensure wishes table failed', err);
        throw err;
      });
  }
  return pool;
}

async function ensureTable() {
  if (tableReady) await tableReady;
}

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    try {
      await ensureTable();
      const { rows } = await getPool().query(
        'SELECT id, name, message, created_at, reply_to FROM wishes ORDER BY created_at DESC, id DESC LIMIT 200'
      );
      res.status(200).json(rows);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'gagal memuat ucapan' });
    }
    return;
  }

  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const name = String(body.name || '').trim().slice(0, 100);
      const message = String(body.message || '').trim().slice(0, 1000);
      const replyTo =
        body.reply_to === null || body.reply_to === undefined ? null : Number(body.reply_to);
      if (!name || !message) {
        res.status(400).json({ error: 'nama dan ucapan wajib diisi' });
        return;
      }
      if (replyTo !== null && !Number.isInteger(replyTo)) {
        res.status(400).json({ error: 'reply_to tidak valid' });
        return;
      }
      await ensureTable();
      const { rows } = await getPool().query(
        'INSERT INTO wishes (name, message, reply_to) VALUES ($1, $2, $3) RETURNING id, name, message, created_at, reply_to',
        [name, message, replyTo]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'gagal menyimpan ucapan' });
    }
    return;
  }

  res.setHeader('Allow', 'GET, POST');
  res.status(405).json({ error: 'method tidak diizinkan' });
};
