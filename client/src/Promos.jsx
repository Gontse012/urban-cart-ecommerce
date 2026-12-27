import React, { useEffect, useState } from 'react';

const R = n => 'R' + Number(n || 0).toFixed(2);
// Strip a live sale off a product before the admin saves it, so it never becomes permanent
export const unsale = p => 'base_on_sale' in p ? { ...p, on_sale: p.base_on_sale, sale_price: p.base_sale_price } : p;

export function Intro() {
  const [show, set] = useState(() => !sessionStorage.getItem('uc_intro'));
  useEffect(() => { if (!show) return; sessionStorage.setItem('uc_intro', '1'); const t = setTimeout(() => set(false), 2100); return () => clearTimeout(t); }, []);
  return show ? <div className="intro" aria-hidden="true" onClick={() => set(false)}><span>Urban Cart</span></div> : null;
}

export function OfferStrip({ api }) {
  const [list, set] = useState([]);
  useEffect(() => { api('/offers').then(set).catch(() => {}); }, []);
  return list.map(o => <b key={o.id}>{o.name}: {Number(o.percent)}% off{o.kind === 'discount' && o.min_subtotal > 0 ? ` over R${Number(o.min_subtotal)}` : ''}&nbsp;&nbsp;✦&nbsp;&nbsp;</b>);
}

export function CouponBox({ api, cart, quote, onQuote }) {
  const [text, setText] = useState(''), [code, setCode] = useState('');
  const key = cart.map(i => i.id + 'x' + i.quantity).join();
  useEffect(() => {
    let off = false;
    onQuote(null);
    api('/coupons/check', { method: 'POST', body: JSON.stringify({ code, items: cart.map(i => ({ id: i.id, quantity: i.quantity })) }) })
      .then(q => !off && onQuote(q)).catch(e => !off && onQuote({ error: e.message }));
    return () => { off = true; };
  }, [code, key]);
  const apply = () => setCode(text.trim().toUpperCase());
  return (
    <div className="coupon">
      <div className="coupon-row">
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Coupon code" aria-label="Coupon code"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} />
        <button type="button" onClick={apply}>Apply</button>
      </div>
      {quote?.error && <p role="alert">{quote.error}</p>}
      {quote?.offer && <div><span>{quote.offer.name}</span><b>−{R(quote.offer.amount)}</b></div>}
      {quote?.coupon && <div><span>{quote.coupon.code} applied</span><b>{quote.freeDelivery ? 'Free delivery' : '−' + R(quote.coupon.amount)}</b></div>}
    </div>
  );
}

const DATES = [['starts_at', 'Starts (optional)', 'datetime-local'], ['ends_at', 'Ends (optional)', 'datetime-local']];
const local = v => v ? new Date(new Date(v) - new Date(v).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';

export function PromoAdmin({ api, categories, notify, onChange }) {
  const [table, setTable] = useState('coupons'), [rows, setRows] = useState([]), [f, setF] = useState(null);
  const fields = table === 'coupons'
    ? [['code', 'Code'], ['type', 'Type', [['percent', 'Percent off'], ['fixed', 'Rand off'], ['free_delivery', 'Free delivery']]], ['value', 'Value', 'number'], ['min_subtotal', 'Minimum spend', 'number'], ['max_uses', 'Total uses (0 = unlimited)', 'number'], ['once_per_customer', 'Once per customer', 'checkbox'], ...DATES]
    : [['name', 'Name shown to shoppers'], ['kind', 'Kind', [['sale', 'Sale (marks down products)'], ['discount', 'Discount (off the bag)']]], ['percent', 'Percent off', 'number'], ['category_id', 'Category (sales only)', [['', 'All products'], ...categories.map(c => [c.id, c.name])]], ['min_subtotal', 'Minimum spend (discounts only)', 'number'], ...DATES];
  const blank = () => table === 'coupons' ? { type: 'percent', once_per_customer: true, active: true } : { kind: 'sale', active: true };
  const load = () => api('/admin/promos/' + table).then(setRows).catch(e => notify(e.message));
  useEffect(() => { setF(null); setRows([]); load(); }, [table]);
  const send = async (method, id, row) => {
    try {
      const body = row && { ...row, starts_at: row.starts_at ? new Date(row.starts_at).toISOString() : null, ends_at: row.ends_at ? new Date(row.ends_at).toISOString() : null };
      await api(`/admin/promos/${table}${id ? '/' + id : ''}`, { method, body: body && JSON.stringify(body) });
      setF(null); load(); onChange(); notify('Saved');
    } catch (e) { notify(e.message); }
  };
  return (
    <div className="promo">
      <div className="auth-switch">{[['coupons', 'Coupons'], ['offers', 'Sales and discounts']].map(([k, l]) => <button key={k} type="button" className={table === k ? 'on' : ''} onClick={() => setTable(k)}>{l}</button>)}</div>
      {!f && <button type="button" className="btn-black full" onClick={() => setF(blank())}>{table === 'coupons' ? 'New coupon' : 'New sale or discount'}</button>}
      {f && <form onSubmit={e => { e.preventDefault(); send(f.id ? 'PUT' : 'POST', f.id, f); }}>
        {fields.map(([k, label, type = 'text']) => <label key={k}>{label}
          {Array.isArray(type) ? <select value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })}>{type.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            : type === 'checkbox' ? <input type="checkbox" checked={!!f[k]} onChange={e => setF({ ...f, [k]: e.target.checked })} />
              : <input type={type} min="0" step="any" value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })} />}
        </label>)}
        <button className="btn-black">Save</button><button type="button" className="btn-ghost" onClick={() => setF(null)}>Cancel</button>
      </form>}
      {!rows.length && <p>Nothing here yet.</p>}
      {rows.map(r => <div className="promo-row" key={r.id}>
        <span><b>{r.code || r.name}</b><small>{r.code ? `${r.type.replace('_', ' ')} ${Number(r.value) || ''}` : `${r.kind} ${Number(r.percent)}%`}</small></span>
        <button type="button" role="switch" aria-checked={!!r.active} aria-label="Active" className={`squash-toggle ${r.active ? 'on' : ''}`} onClick={() => send('PUT', r.id, { ...r, active: !r.active })}><span className="squash-knob" /></button>
        <button type="button" className="btn-ghost" onClick={() => setF({ ...r, starts_at: local(r.starts_at), ends_at: local(r.ends_at) })}>Edit</button>
        <button type="button" className="btn-ghost" onClick={() => confirm('Delete this?') && send('DELETE', r.id)}>Delete</button>
      </div>)}
    </div>
  );
}
