// Coupons, automatic discounts and sales. Put next to server.js
import rateLimit from 'express-rate-limit';
import { wrap, cleanText, asInt } from './security.js';

const money = n => Math.round(n * 100) / 100;
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const live = r => r.active && (!r.starts_at || new Date(r.starts_at) <= new Date()) && (!r.ends_at || new Date(r.ends_at) >= new Date());

export async function liveOffers(db) {
  const [rows] = await db.query('SELECT * FROM offers WHERE active=1');
  return rows.filter(live);
}
// Lowest of: normal price, the product's own sale price, any live sale
export function unitPrice(p, offers) {
  const own = p.on_sale && p.sale_price ? Number(p.sale_price) : Number(p.price);
  return offers.filter(o => o.kind === 'sale' && (!o.category_id || o.category_id === p.category_id))
    .reduce((best, o) => Math.min(best, money(p.price * (1 - o.percent / 100))), own);
}
export async function withSales(db, rows) {
  const offers = await liveOffers(db);
  return rows.map(p => {
    const price = unitPrice(p, offers);
    const base = { base_on_sale: p.on_sale, base_sale_price: p.sale_price };
    return price < Number(p.price) ? { ...p, ...base, on_sale: 1, sale_price: price } : { ...p, ...base };
  });
}
// Best automatic discount first, then the coupon on what is left
export async function quote(db, subtotal, code, userId, lock = false) {
  const q = { subtotal: money(subtotal), offer: null, coupon: null, freeDelivery: false, discount: 0, error: '' };
  for (const o of await liveOffers(db)) {
    if (o.kind !== 'discount' || subtotal < o.min_subtotal) continue;
    const amount = money(subtotal * o.percent / 100);
    if (amount > (q.offer?.amount || 0)) q.offer = { name: o.name, amount };
  }
  const wanted = cleanText(code, 30).toUpperCase();
  if (wanted) {
    const tail = lock ? ' FOR UPDATE' : '';
    const [[c]] = await db.query('SELECT * FROM coupons WHERE code=?' + tail, [wanted]);
    if (!c || !live(c)) q.error = 'That code is not valid.';
    else if (subtotal < c.min_subtotal) q.error = `Spend R${c.min_subtotal} to use this code.`;
    else {
      const [used] = await db.query("SELECT customer_id FROM orders WHERE coupon_code=? AND status NOT IN ('cancelled','failed','refunded')" + tail, [wanted]);
      if (c.max_uses && used.length >= c.max_uses) q.error = 'That code has been fully used.';
      else if (c.once_per_customer && used.some(u => u.customer_id === userId)) q.error = 'You have already used that code.';
      else {
        const rest = subtotal - (q.offer?.amount || 0);
        const amount = c.type === 'percent' ? money(rest * c.value / 100) : c.type === 'fixed' ? Math.min(c.value, rest) : 0;
        q.freeDelivery = c.type === 'free_delivery';
        q.coupon = { code: wanted, amount };
      }
    }
  }
  q.discount = money(Math.min((q.offer?.amount || 0) + (q.coupon?.amount || 0), Math.max(0, subtotal - 5))); // PayFast minimum R5
  return q;
}

export function promoRoutes(app, pool, auth) {
  (async () => {
    const dates = 'starts_at DATETIME NULL, ends_at DATETIME NULL, active TINYINT(1) NOT NULL DEFAULT 1';
    await pool.query(`CREATE TABLE IF NOT EXISTS coupons (id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30) NOT NULL UNIQUE, type VARCHAR(20) NOT NULL, value DECIMAL(10,2) NOT NULL DEFAULT 0, min_subtotal DECIMAL(10,2) NOT NULL DEFAULT 0, max_uses INT NOT NULL DEFAULT 0, once_per_customer TINYINT(1) NOT NULL DEFAULT 1, ${dates})`);
    await pool.query(`CREATE TABLE IF NOT EXISTS offers (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(80) NOT NULL, kind VARCHAR(10) NOT NULL, percent DECIMAL(5,2) NOT NULL, category_id INT NULL, min_subtotal DECIMAL(10,2) NOT NULL DEFAULT 0, ${dates})`);
    for (const c of ['coupon_code VARCHAR(30) NULL', 'discount DECIMAL(10,2) NOT NULL DEFAULT 0'])
      try { await pool.query(`ALTER TABLE orders ADD COLUMN ${c}`); } catch {}
  })().catch(e => console.error('Promo schema:', e.message));

  const num = (v, max = 1e6) => { const n = Number(v || 0); if (!(n >= 0 && n <= max)) throw bad('Invalid number.'); return n; };
  const date = v => { if (!v) return null; const d = new Date(v); if (isNaN(d)) throw bad('Invalid date.'); return d; };
  const clean = {
    coupons: b => {
      const code = cleanText(b.code, 30).toUpperCase().replace(/\s/g, '');
      if (!code || !['percent', 'fixed', 'free_delivery'].includes(b.type)) throw bad('Code and type are required.');
      return { code, type: b.type, value: num(b.value, b.type === 'percent' ? 90 : 1e6), min_subtotal: num(b.min_subtotal), max_uses: Math.floor(num(b.max_uses)), once_per_customer: b.once_per_customer ? 1 : 0 };
    },
    offers: b => {
      const name = cleanText(b.name, 80);
      if (!name || !['sale', 'discount'].includes(b.kind) || !(b.percent > 0)) throw bad('Name, kind and percent are required.');
      return { name, kind: b.kind, percent: num(b.percent, 90), category_id: asInt(b.category_id, 1, 2147483647), min_subtotal: num(b.min_subtotal) };
    }
  };
  const save = wrap(async (req, res) => {
    const { table, id } = req.params;
    if (!clean[table]) throw bad('Not found', 404);
    const row = { ...clean[table](req.body), starts_at: date(req.body.starts_at), ends_at: date(req.body.ends_at), active: req.body.active ? 1 : 0 };
    try { await pool.query(id ? `UPDATE ${table} SET ? WHERE id=?` : `INSERT INTO ${table} SET ?`, id ? [row, Number(id)] : [row]); }
    catch (e) { if (e.code === 'ER_DUP_ENTRY') throw bad('That code already exists.', 409); throw e; }
    res.json({ ok: true });
  });
  // /api/admin is already protected by auth + adminOnly in server.js
  app.get('/api/admin/promos/:table', wrap(async (req, res) => {
    if (!clean[req.params.table]) throw bad('Not found', 404);
    const [rows] = await pool.query(`SELECT * FROM ${req.params.table} ORDER BY id DESC`);
    res.json(rows);
  }));
  app.post('/api/admin/promos/:table', save);
  app.put('/api/admin/promos/:table/:id', save);
  app.delete('/api/admin/promos/:table/:id', wrap(async (req, res) => {
    if (!clean[req.params.table]) throw bad('Not found', 404);
    await pool.query(`DELETE FROM ${req.params.table} WHERE id=?`, [Number(req.params.id)]);
    res.json({ ok: true });
  }));
  app.get('/api/offers', wrap(async (_req, res) => res.json(await liveOffers(pool))));
  app.post('/api/coupons/check', rateLimit({ windowMs: 15 * 60e3, limit: 60 }), auth, wrap(async (req, res) => {
    const items = (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 50);
    const offers = await liveOffers(pool);
    let subtotal = 0;
    for (const it of items) {
      const [[p]] = await pool.query('SELECT * FROM products WHERE id=?', [Number(it.id)]);
      if (p) subtotal += unitPrice(p, offers) * (asInt(it.quantity, 1, 99) || 1);
    }
    res.json(await quote(pool, subtotal, req.body.code, req.user.id));
  }));
}
