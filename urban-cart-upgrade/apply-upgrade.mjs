// usage: node apply-upgrade.mjs <folder with main.jsx> <folder with server.js>
import fs from 'node:fs'; import path from 'node:path';
const [web, api] = process.argv.slice(2), here = import.meta.dirname;
if (!web || !api) throw new Error('usage: node apply-upgrade.mjs <web src> <server folder>');
const read = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('Not found, nothing changed: ' + a); return s.replace(a, () => b); };
const before = (s, a, t) => swap(s, a, t + a), after = (s, a, t) => swap(s, a, a + t);
const J = path.join(web, 'main.jsx'), S = path.join(api, 'server.js');
let j = read(J), s = read(S);
if (j.includes('CouponBox')) throw new Error('Already upgraded.');

s = after(s, "} from './security.js';", "\nimport { mountPromos, addPromoPrices, priceOf, quoteOrder, countUse } from './promos.js';");
s = before(s, '/* ================= BASIC ROUTES', 'mountPromos(app, pool);\n\n');
s = swap(s, 'SELECT p.id,p.name,p.description,p.price,p.is_bestseller,', 'SELECT p.id,p.category_id,p.name,p.description,p.price,p.is_bestseller,');
s = before(s, '  rows.forEach(r => {\n    try { r.images', '  await addPromoPrices(pool, rows);\n');
s = swap(s, 'c.selected_color, p.name, p.description,', 'c.selected_color, p.category_id, p.name, p.description,');
s = swap(s, 'DESC`, [req.user.id]);\n  res.json(rows);\n}));\n\napp.post(\'/api/cart\'', 'DESC`, [req.user.id]);\n  await addPromoPrices(pool, rows);\n  res.json(rows);\n}));\n\napp.post(\'/api/cart\'');
s = swap(s, 'const price = (p.on_sale && p.sale_price) ? Number(p.sale_price) : Number(p.price);', 'await addPromoPrices(conn, [p]);\n      const price = priceOf(p);');
s = swap(s, 'total = money(total + deliveryFee);', 'const deal = await quoteOrder(conn, total, b.coupon_code, true);\n    total = money(total - deal.discount + deliveryFee);');
s = after(s, 'const orderId = orderResult.insertId;', "\n    await conn.query('UPDATE orders SET coupon_code=?, discount_total=? WHERE id=?', [deal.code || null, deal.discount, orderId]);");
s = before(s, '  try { await sendDeliveryOnce(orderId); } catch (e) { console.error(\'delivery note failed\'', '  await countUse(pool, o.coupon_code);\n');

const cut = j.indexOf('{adminOpen&&'); if (cut < 0) throw new Error('Admin section not found');
j = j.slice(0, cut).replace(/\b(p|selectedProduct)\.on_sale(?=\s*(\?|&&))(?!\s*&&\s*p\.sale_price)/g, 'isSale($1)') + j.slice(cut);
j = swap(j, 'function effectivePrice(p){ ', 'const isSale = p => p.promo_price!=null || !!p.on_sale;\nfunction effectivePrice(p){ if(p.promo_price!=null) return Number(p.promo_price); ');
j = after(j, "import './polish.css';", "\nimport './luxe.css';\nimport { CouponBox, PromoPanel } from './Promos.jsx';");
j = after(j, 'on_sale: r.on_sale,', ' promo_price: r.promo_price,');
j = swap(j, 'const grandTotal = total + deliveryFee;', "const [deal,setDeal]=useState({discount:0,code:''});\n const grandTotal = total - deal.discount + deliveryFee;");
j = after(j, 'customer_id: user?.id,', '\n      coupon_code: deal.code,');
j = before(j, '{/* === LEPHALALE DELIVERY === */}', '<CouponBox api={api} cart={cart} deal={deal} onDeal={setDeal}/>\n            ');
j = before(j, "<button className={adminTab==='reviews'?'on':''}", "<button className={adminTab==='promos'?'on':''} onClick={()=>setAdminTab('promos')}>OFFERS</button>\n        ");
j = before(j, "{adminTab==='staff' && (", "{adminTab==='promos' && <PromoPanel api={api} categories={categories} onChange={()=>api('/products').then(setProducts)}/>}\n\n      ");

const serif = t => t.replace(/Anton/g, 'Bodoni Moda').replace(/Syne/g, 'Jost');
const out = [[J, serif(j)], [S, s], ...['styles.css', 'polish.css'].map(f => [path.join(web, f), serif(read(path.join(web, f)))])];
for (const [f, t] of out) { fs.copyFileSync(f, f + '.bak'); fs.writeFileSync(f, t); }
for (const f of ['Promos.jsx', 'luxe.css']) fs.copyFileSync(path.join(here, f), path.join(web, f));
fs.copyFileSync(path.join(here, 'promos.js'), path.join(api, 'promos.js'));
console.log('Upgraded. Originals saved as .bak');
