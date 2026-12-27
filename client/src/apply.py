"""Run from your project root: python apply.py  (checks everything first; keeps .bak copies)"""
import pathlib, sys
def find(name):
    hits=[p for p in pathlib.Path('.').rglob(name) if 'node_modules' not in p.parts and 'dist' not in p.parts]
    if len(hits)!=1: sys.exit(f'Need exactly one {name}, found {hits}')
    return hits[0]
files={n:find(n) for n in ['main.jsx','server.js','styles.css','polish.css']}
raw={n:p.read_bytes().decode('utf8') for n,p in files.items()}
text={n:t.replace('\r\n','\n') for n,t in raw.items()}
if 'PromoAdmin' in text['main.jsx']: sys.exit('Already applied.')
missing=[]
def sub(f,old,new):
    if text[f].count(old)!=1: missing.append(f'{f}: {old!r}')
    else: text[f]=text[f].replace(old,new)
def before(f,a,x): sub(f,a,x+a)
def after(f,a,x): sub(f,a,a+x)
m,s='main.jsx','server.js'
after(m,"RedirectOverlay } from './ProgressBars.jsx';","\nimport './luxe.css';\nimport { PromoAdmin, CouponBox, OfferStrip, Intro, unsale } from './Promos.jsx';")
sub(m,"const deliveryFee = !isLephalaleDelivery","const [quote,setQuote] = useState(null);\n useEffect(()=>{ setCart(old=>old.map(i=>{ const p=products.find(x=>x.id===i.id); return p?{...i, price:p.price, sale_price:p.sale_price, on_sale:p.on_sale, original_price:p.price}:i; })); },[products,cartLoaded]);\n const baseFee = !isLephalaleDelivery")
sub(m,"const grandTotal = total + deliveryFee;","const deliveryFee = quote?.freeDelivery ? 0 : baseFee;\n const grandTotal = total + deliveryFee - (quote?.discount || 0);")
for a in ["function startEdit(p){","async function toggleStock(p){","async function quickSaleToggle(p){"]: after(m,a,"\n    p = unsale(p);")
after(m,"phoneVerifiedToken: phoneVerifiedToken,","\n      coupon_code: quote?.coupon?.code,")
before(m,"<div style={{display:'flex', justifyContent:'space-between', fontWeight:800, fontSize:15,","<CouponBox api={api} cart={cart} quote={quote} onQuote={setQuote}/>\n                  ")
before(m,"<button className={adminTab==='staff'?'on':''}","<button className={adminTab==='promos'?'on':''} onClick={()=>setAdminTab('promos')}>PROMOS</button>\n        ")
before(m,"{adminTab==='categories' && (","{adminTab==='promos' && <PromoAdmin api={api} categories={categories} notify={setNotice} onChange={()=>api('/products').then(setProducts)}/>}\n\n      ")
sub(m,"<span>● FREE DELIVERY OVER R1,000","<span><OfferStrip api={api}/>● FREE DELIVERY OVER R1,000")
before(m,"<TopLoader active={adminLoading} />","<Intro/>\n  ")

after(s,"} from './security.js';","\nimport { promoRoutes, withSales, liveOffers, unitPrice, quote } from './promos.js';")
before(s,"/* ================= BASIC ROUTES","promoRoutes(app, pool, auth);\n\n")
sub(s,"p.active,p.is_active,c.name AS category\n     FROM","p.active,p.is_active,p.category_id,c.name AS category\n     FROM")
sub(s,"  res.json(rows);\n}));\n\napp.get('/api/categories'","  res.json(await withSales(pool, rows));\n}));\n\napp.get('/api/categories'")
sub(s,"p.unit_value, cat.name AS category","p.unit_value, p.category_id, cat.name AS category")
sub(s,"ORDER BY c.updated_at DESC`, [req.user.id]);\n  res.json(rows);","ORDER BY c.updated_at DESC`, [req.user.id]);\n  res.json(await withSales(pool, rows));")
after(s,"let total = 0;","\n    const sales = await liveOffers(conn);")
sub(s,"const price = (p.on_sale && p.sale_price) ? Number(p.sale_price) : Number(p.price);","const price = unitPrice(p, sales);")
sub(s,"total = money(total + deliveryFee);","const q = await quote(conn, total, b.coupon_code, req.user.id, true);\n    if (q.error) throw httpErr(400, q.error);\n    const fee = q.freeDelivery ? 0 : deliveryFee;\n    total = money(total - q.discount + fee);")
sub(s,"total, deliveryFee, 'pending'","total, fee, 'pending'")
after(s,"const orderId = orderResult.insertId;","\n    await conn.query('UPDATE orders SET coupon_code=?, discount=? WHERE id=?', [q.coupon?.code || null, q.discount, orderId]);")
if missing: sys.exit('Nothing changed. Could not match:\n'+'\n'.join(missing))

# luxury font: Bodoni Moda replaces Anton everywhere
sub('styles.css','family=Anton','family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..900;1,6..96,400..900')
for n in [m,'styles.css','polish.css']: text[n]=text[n].replace('Anton','Bodoni Moda')
for n,p in files.items():
    pathlib.Path(str(p)+'.bak').write_bytes(raw[n].encode())
    p.write_bytes((text[n].replace('\n','\r\n') if '\r\n' in raw[n] else text[n]).encode())
import shutil
here=pathlib.Path(__file__).resolve().parent
for name,anchor in [('promos.js',s),('Promos.jsx',m),('luxe.css',m)]:
    dest=files[anchor].parent/name
    if (here/name).resolve()!=dest.resolve(): shutil.copy(here/name,dest)
print('Done. Restart the server and the Vite dev server.')
