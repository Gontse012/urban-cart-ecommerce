// server/promos.js : coupons (code), discounts (automatic, order), sales (automatic, product)
const money = n => Math.round(n * 100) / 100;
const err = m => Object.assign(new Error(m), { status: 400 });
const off = (p, base) => Math.min(base, p.value_type === 'percent' ? base * p.value / 100 : Number(p.value));
async function live(db, type) {
  const now = new Date();
  const [r] = await db.query(`SELECT * FROM promos WHERE type=? AND active=1 AND (starts_at IS NULL OR starts_at<=?)
    AND (ends_at IS NULL OR ends_at>=?) AND (max_uses IS NULL OR used_count<max_uses)`, [type, now, now]);
  return r;
}
export const priceOf = p => Number(p.promo_price ?? ((p.on_sale && p.sale_price) ? p.sale_price : p.price));
export async function addPromoPrices(db, rows) {
  const sales = await live(db, 'sale');
  for (const p of rows) {
    const base = priceOf(p);
    const best = Math.min(base, ...sales.filter(s => !s.category_id || s.category_id === p.category_id)
      .map(s => money(Number(p.price) - off(s, Number(p.price)))));
    if (best < base) p.promo_price = Math.max(1, best);
  }
}
export async function quoteOrder(db, subtotal, code, strict) {
  const fits = p => subtotal >= Number(p.min_spend);
  const auto = Math.max(0, ...(await live(db, 'discount')).filter(fits).map(p => off(p, subtotal)));
  const wanted = String(code || '').trim().toUpperCase();
  let coupon = 0, message = '';
  if (wanted) {
    const c = (await live(db, 'coupon')).find(p => p.code === wanted);
    if (!c) message = 'That code is not valid or has ended.';
    else if (!fits(c)) message = `Spend R${c.min_spend} to use this code.`;
    else coupon = off(c, subtotal - auto);
    if (message && strict) throw err(message);
  }
  const discount = money(Math.max(0, Math.min(auto + coupon, subtotal - 5))); // PayFast minimum is R5
  return { subtotal, discount, code: coupon ? wanted : '', message };
}
export const countUse = (db, code) => code && db.query("UPDATE promos SET used_count=used_count+1 WHERE code=?", [code]);

function clean(b) {
  const type = ['coupon', 'discount', 'sale'].includes(b.type) ? b.type : null;
  const name = String(b.name || '').trim().slice(0, 100);
  const value = Number(b.value), vt = b.value_type === 'fixed' ? 'fixed' : 'percent';
  const code = type === 'coupon' ? String(b.code || '').trim().toUpperCase().slice(0, 30) : null;
  if (!type || !name || !(value > 0) || (vt === 'percent' && value > 90) || (type === 'coupon' && !code))
    throw err('Check the name, value (percent up to 90) and code.');
  const date = v => v ? new Date(v) : null;
  return [type, name, code, vt, value, Number(b.min_spend) || 0, type === 'sale' ? Number(b.category_id) || null : null,
    date(b.starts_at), date(b.ends_at), Number(b.max_uses) || null, b.active ? 1 : 0];
}
const COLS = 'type,name,code,value_type,value,min_spend,category_id,starts_at,ends_at,max_uses,active';

export function mountPromos(app, pool) { // call AFTER app.use('/api/admin', auth, adminOnly)
  (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS promos (id INT AUTO_INCREMENT PRIMARY KEY,
      type VARCHAR(10) NOT NULL, name VARCHAR(100) NOT NULL, code VARCHAR(30) NULL UNIQUE,
      value_type VARCHAR(10) NOT NULL, value DECIMAL(10,2) NOT NULL, min_spend DECIMAL(10,2) NOT NULL DEFAULT 0,
      category_id INT NULL, starts_at DATETIME NULL, ends_at DATETIME NULL, max_uses INT NULL,
      used_count INT NOT NULL DEFAULT 0, active TINYINT(1) NOT NULL DEFAULT 0)`);
    for (const c of ['coupon_code VARCHAR(30) NULL', 'discount_total DECIMAL(10,2) DEFAULT 0'])
      await pool.query(`ALTER TABLE orders ADD COLUMN ${c}`).catch(() => {});
  })().catch(e => console.error('promo schema', e.message));
  const run = fn => (req, res, next) => fn(req, res).catch(e =>
    e.code === 'ER_DUP_ENTRY' ? res.status(409).json({ error: 'That code already exists.' }) : next(e));
  app.post('/api/promos/quote', run(async (req, res) => {
    let subtotal = 0;
    for (const i of (req.body.items || []).slice(0, 50)) {
      const [[p]] = await pool.query('SELECT * FROM products WHERE id=? AND is_active<>0', [Number(i.id) || 0]);
      if (!p) continue;
      await addPromoPrices(pool, [p]);
      subtotal += priceOf(p) * Math.min(99, Math.max(1, Number(i.quantity) || 1));
    }
    res.json(await quoteOrder(pool, money(subtotal), req.body.code, false));
  }));
  app.get('/api/admin/promos', run(async (_q, res) => res.json((await pool.query('SELECT * FROM promos ORDER BY id DESC'))[0])));
  app.post('/api/admin/promos', run(async (req, res) => {
    await pool.query(`INSERT INTO promos (${COLS}) VALUES (?)`, [clean(req.body)]); res.json({ ok: true });
  }));
  app.put('/api/admin/promos/:id', run(async (req, res) => {
    const v = clean(req.body);
    await pool.query(`UPDATE promos SET ${COLS.split(',').map(c => c + '=?').join(',')} WHERE id=?`, [...v, Number(req.params.id)]);
    res.json({ ok: true });
  }));
  app.delete('/api/admin/promos/:id', run(async (req, res) => {
    await pool.query('DELETE FROM promos WHERE id=?', [Number(req.params.id)]); res.json({ ok: true });
  }));
}
