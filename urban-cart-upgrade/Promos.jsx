import React, { useEffect, useState } from 'react';

export function CouponBox({ api, cart, deal, onDeal }) {
  const [code, setCode] = useState(deal.code), [applied, setApplied] = useState(deal.code), [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    api('/promos/quote', { method: 'POST', body: JSON.stringify({ code: applied, items: cart.map(p => ({ id: p.id, quantity: p.quantity })) }) })
      .then(q => { if (live) { onDeal(q); setMsg(q.message || (q.code ? `${q.code} applied` : '')); } })
      .catch(e => live && setMsg(e.message));
    return () => { live = false; };
  }, [applied, cart]);
  return (
    <div className="coupon">
      <div><input className="addr-input" aria-label="Coupon code" placeholder="Coupon code" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setApplied(code); } }} />
        <button type="button" className="btn-ghost" onClick={() => setApplied(code)}>Apply</button></div>
      {msg && <small role="status">{msg}</small>}
      {deal.discount > 0 && <p><span>You save</span><b>-R{deal.discount.toFixed(2)}</b></p>}
    </div>
  );
}

const blank = { type: 'coupon', name: '', code: '', value_type: 'percent', value: '', min_spend: '', category_id: '', starts_at: '', ends_at: '', max_uses: '', active: true };
const local = v => v ? new Date(new Date(v) - new Date(v).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
const iso = v => v ? new Date(v).toISOString() : null;

export function PromoPanel({ api, categories, onChange }) {
  const [list, setList] = useState([]), [f, setF] = useState(blank), [msg, setMsg] = useState('');
  const load = () => api('/admin/promos').then(setList).catch(e => setMsg(e.message));
  useEffect(() => { load(); }, []);
  const send = async (path, method, body) => {
    try { await api(path, { method, body: body && JSON.stringify({ ...body, starts_at: iso(body.starts_at), ends_at: iso(body.ends_at) }) });
      setMsg('Saved'); load(); onChange(); return true; }
    catch (e) { setMsg(e.message); }
  };
  const field = (k, label, type = 'text') => <label className="pf-field"><span>{label}</span>
    <input type={type} value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>;
  const pick = (k, label, opts) => <label className="pf-field"><span>{label}</span>
    <select value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  return (
    <div className="pf-wrap">
      <form className="pf pf-card" onSubmit={async e => { e.preventDefault();
        if (await send(f.id ? `/admin/promos/${f.id}` : '/admin/promos', f.id ? 'PUT' : 'POST', f)) setF(blank); }}>
        <div className="pf-grid">
          {pick('type', 'Kind', [['coupon', 'Coupon (customer types a code)'], ['discount', 'Discount (automatic on the order)'], ['sale', 'Sale (lower product prices)']])}
          {field('name', 'Name')}
          {f.type === 'coupon' && field('code', 'Code')}
          {pick('value_type', 'Type', [['percent', 'Percent off'], ['fixed', 'Rand off']])}
          {field('value', 'Amount', 'number')}
          {f.type === 'sale' ? pick('category_id', 'Category', [['', 'All products'], ...categories.map(c => [c.id, c.name])]) : field('min_spend', 'Minimum spend', 'number')}
          {field('starts_at', 'Starts (optional)', 'datetime-local')}
          {field('ends_at', 'Ends (optional)', 'datetime-local')}
          {f.type === 'coupon' && field('max_uses', 'Max paid uses (optional)', 'number')}
        </div>
        <button className="btn-black">{f.id ? 'Save changes' : 'Create'}</button>
        {f.id && <button type="button" className="btn-ghost" onClick={() => setF(blank)}>Cancel</button>}
        {msg && <small role="status">{msg}</small>}
      </form>
      {list.map(p => {
        const row = { ...p, active: !!p.active, starts_at: local(p.starts_at), ends_at: local(p.ends_at) };
        return <div key={p.id} className="promo-row">
          <span><b>{p.name}</b><small>{p.type} {p.code} · {p.value_type === 'percent' ? `${Number(p.value)}%` : `R${p.value}`} off · used {p.used_count}</small></span>
          <button type="button" role="switch" aria-checked={row.active} className={p.active ? 'btn-black' : 'btn-ghost'}
            onClick={() => send(`/admin/promos/${p.id}`, 'PUT', { ...row, active: !p.active })}>{p.active ? 'On' : 'Off'}</button>
          <button type="button" className="btn-ghost" onClick={() => setF(row)}>Edit</button>
          <button type="button" className="btn-ghost" onClick={() => window.confirm(`Delete ${p.name}?`) && send(`/admin/promos/${p.id}`, 'DELETE')}>Delete</button>
        </div>;
      })}
    </div>
  );
}
