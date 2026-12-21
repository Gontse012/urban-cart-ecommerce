import React, { useEffect, useLayoutEffect, useMemo, useState, useRef, useCallback, useId } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Search, ShoppingBag, ArrowUpRight, Plus, Minus, X, Menu, Check, ShieldCheck, Truck, RotateCcw, PackageCheck, UserRound, MapPin, Clock, FileText, AlertTriangle, Bell, Tag, Ban, MessageCircle, Printer, TrendingUp, DollarSign, Users, Crown, Eye, Archive, Strikethrough, MoreHorizontal, ArrowLeft, ArrowUp, ChevronLeft, ChevronRight, ChevronDown, Home as HomeIcon, LayoutGrid, Heart } from 'lucide-react';
import './styles.css';
import './polish.css'; // NEW: glass, radius, responsive + animation layer. Must stay AFTER styles.css
import { FreeDeliveryBar, TrackProgress, TopLoader, RedirectOverlay } from './ProgressBars.jsx';

const RAW = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');
const API = RAW.includes('/api') ? RAW : RAW + '/api';
const API_URL = API;

const sortByDateDesc = (a,b) => new Date(b.created_at) - new Date(a.created_at);
const fmt = n => new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2}).format(Number(n||0));
const PROVINCES = ['LIMPOPO','GAUTENG','WESTERN CAPE','EASTERN CAPE','KWAZULU-NATAL','FREE STATE','MPUMALANGA','NORTH WEST','NORTHERN CAPE'];
const LOGO = 'https://i.im.ge/QQwblAT/urban-cart-logo-cutout.png';
const REVIEWS_STEP = 3;   // reviews shown at first, and per "show more" tap
const REVIEWS_MAX = 12;   // hard ceiling of reviews ever rendered on a product page

// === STATUS MAP & SAFE HELPER ===
const STATUS_MAP = {
  'Order Placed':'pending',
  'Processing':'processing',
  'Packed':'processing',
  'Shipped':'shipped',
  'Out for Delivery':'shipped',
  'Delivered':'delivered',
  'Delayed':'processing',
  'Cancelled':'cancelled',
  'Refunded':'refunded',
  'Refund Pending':'refund_pending',
  'Failed':'failed'
};
const DB_SAFE_STATUSES = ['pending','paid','processing','shipped','delivered','cancelled','refunded','refund_pending','failed'];
function toSafeStatus(s){
  if(!s) return 'pending';
  const lower = String(s).toLowerCase().trim();
  if(lower === 'delivered') return 'delivered';
  if(lower === 'refunded' || lower === 'refund') return 'refunded';
  if(lower === 'refund_pending' || lower === 'refund pending') return 'refund_pending';
  if(DB_SAFE_STATUSES.includes(lower)) return lower;
  return STATUS_MAP[s] || 'processing';
}

function isValidSAphone(phone){
  const cleaned = String(phone||'').replace(/\s/g,'');
  return /^(?:\+27|27|0)[6-8][0-9]{8}$/.test(cleaned);
}

async function api(path, options={}) {
  const isAuthForm = path.startsWith('/auth/login') || path.startsWith('/auth/register');
  const token = localStorage.getItem('uc_token');
  const url = path.startsWith('http') ? path : `${API}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token && !isAuthForm ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));

  // Only a request that actually sent a token can mean "session expired"
  if (res.status === 401 && token && !isAuthForm) {
    localStorage.removeItem('uc_token');
    localStorage.removeItem('uc_user');
    // don't clear the cart here - keep it for after re-login
    throw new Error('SESSION_EXPIRED');
  }

  if (!res.ok) throw new Error(data.error || `Request failed: ${res.status}`);
  return data;
}


function getCartKey(user){ return `uc_cart_${user?.id || 'guest'}`; }
const wishKey = u => u ? `uc_wishlist_${u.id}` : 'uc_wishlist';

function normCartItem(r){
  const size = r.selectedSize ?? r.selected_size ?? r.size ?? '';
  const color = r.selectedColor ?? r.selected_color ?? r.color ?? '';
  return {
    ...r,
    id: r.product_id || r.id,
    product_id: r.product_id || r.id,
    quantity: Number(r.quantity || 1),
    // always save BOTH names so every part of your code finds it
    selectedSize: size,
    selected_size: size,
    size: size,
    selectedColor: color,
    selected_color: color,
    color: color,
  };
}

// Merge duplicates: same product + same size + same colour = ONE line, quantities summed
function dedupeCart(list){
  const map = new Map();
  for(const raw of (list || [])){
    const item = normCartItem(raw);
    const key = `${item.product_id || item.id}|${item.selectedSize || ''}|${item.selectedColor || ''}`;
    if(map.has(key)){
      const old = map.get(key);
      map.set(key, { ...old, quantity: old.quantity + item.quantity });
    } else {
      map.set(key, item);
    }
  }
  return [...map.values()];
}

function effectivePrice(p){ return p.on_sale && p.sale_price ? Number(p.sale_price) : Number(p.price); }

function getProductImages(p){
  if(!p) return [];
  let extra = [];
  try{
    extra = Array.isArray(p.images) ? p.images : (typeof p.images === 'string' ? JSON.parse(p.images || '[]') : []);
  }catch{ extra = []; }
  const all = [p.image_url, ...extra].filter(Boolean);
  const unique = [...new Set(all)];

  // If admin hasn't added extras yet, fill with category defaults
  if(unique.length < 5){
    const defaults = DEFAULT_GALLERY[p.category] || DEFAULT_GALLERY['Lifestyle'];
    for(const d of defaults){
      if(unique.length >= 5) break;
      if(!unique.includes(d)) unique.push(d);
    }
  }
  return unique.slice(0,5);
}

const DEFAULT_GALLERY = {
  'Tech': [
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=900&q=85',
  ],
  'Home': [
    'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=900&q=85',
  ],
  'Lifestyle': [
    'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=900&q=85',
  ],
  'Accessories': [
    'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1611312449408-fcece27cdbb7?auto=format&fit=crop&w=900&q=85',
  ],
};

function isOutOfStock(p){ return !p.is_active || Number(p.stock) <= 0; }

function printDoc(html){
  const w = window.open('', '_blank', 'width=800,height=900');
  if(!w) return;
  w.document.write(html);
  w.document.close();
  setTimeout(()=>w.print(), 400);
}

/* ---------- Forgiving search: ignores case/accents and tolerates one typo ---------- */
const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function withinOne(a,b){
  if(a===b) return true;
  const la=a.length, lb=b.length;
  if(Math.abs(la-lb)>1) return false;
  let i=0,j=0,edits=0;
  while(i<la && j<lb){
    if(a[i]===b[j]){ i++; j++; continue; }
    if(++edits>1) return false;
    if(la>lb) i++; else if(lb>la) j++; else { i++; j++; }
  }
  return edits + (la-i) + (lb-j) <= 1;
}
function matchesSearch(p,q){
  const tokens = norm(q).split(/\s+/).filter(Boolean);
  if(!tokens.length) return true;
  const hay = norm(`${p.name} ${p.description||''} ${p.category||''}`);
  const words = hay.split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.every(t => hay.includes(t) || (t.length>=4 && words.some(w=>withinOne(w,t))));
}

/* ---------- Navigation: every page gets its own URL, Back really goes back ---------- */
const navIdx = () => (window.history.state && window.history.state.idx) || 0;
function pushView(view, pid){
  const u = new URL(window.location.href);
  u.searchParams.delete('p'); u.searchParams.delete('view');
  if(view==='product') u.searchParams.set('p', pid);
  else if(view!=='home') u.searchParams.set('view', view);
  const next = u.pathname + u.search + u.hash;
  if(next === window.location.pathname + window.location.search + window.location.hash) return;
  try{ window.history.pushState({uc:1, idx:navIdx()+1, view, pid}, '', next); }catch{}
}
const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* =====================================================================
   CRAFT PACK - interaction components
   ===================================================================== */

// Toggle squash - the knob stretches while pressed, then springs across
function Toggle({checked, onChange, label}){
  return (
    <button type="button" role="switch" aria-checked={!!checked} aria-label={label}
      className={`squash-toggle ${checked?'on':''}`} onClick={()=>onChange(!checked)}>
      <span className="squash-knob"/>
    </button>
  );
}

// Hold to confirm - destructive actions need a deliberate press, no confirm() popup
function HoldButton({onConfirm, children, className='', style, duration=900, disabled=false}){
  const [p,setP] = useState(0);
  const raf = useRef(0);
  const startAt = useRef(0);
  const done = useRef(false);
  useEffect(()=>()=>cancelAnimationFrame(raf.current),[]);
  const tick = (t)=>{
    if(!startAt.current) startAt.current = t;
    const v = Math.min((t - startAt.current) / duration, 1);
    setP(v);
    if(v >= 1){
      done.current = true;
      onConfirm();
      setTimeout(()=>{ done.current = false; setP(0); }, 350);
    } else {
      raf.current = requestAnimationFrame(tick);
    }
  };
  const begin = ()=>{
    if(disabled || done.current) return;
    cancelAnimationFrame(raf.current);
    startAt.current = 0;
    raf.current = requestAnimationFrame(tick);
  };
  const stop = ()=>{
    cancelAnimationFrame(raf.current);
    startAt.current = 0;
    if(!done.current) setP(0);
  };
  return (
    <button type="button" disabled={disabled} title="Press and hold"
      className={`hold-btn ${className}`} style={style}
      onPointerDown={begin} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={e=>{ if((e.key==='Enter'||e.key===' ') && !e.repeat){ e.preventDefault(); begin(); } }}
      onKeyUp={e=>{ if(e.key==='Enter'||e.key===' ') stop(); }}
      onContextMenu={e=>e.preventDefault()}>
      <span className="hold-fill" style={{transform:`scaleX(${p})`}}/>
      <span className="hold-label">{p>0 && p<1 ? 'KEEP HOLDING…' : children}</span>
    </button>
  );
}

// Tap pill glide - one highlight slides between the filter pills (and scrolls the active pill into view)
function PillGlide({options, value, onChange, className='filter-pills'}){
  const ref = useRef(null);
  const [g,setG] = useState({x:0,y:0,w:0,h:0,ready:false});
  const key = options.join('|');
  const measure = useCallback(()=>{
    const el = ref.current?.querySelector('.filter-pill.active');
    if(el) setG({x:el.offsetLeft, y:el.offsetTop, w:el.offsetWidth, h:el.offsetHeight, ready:true});
  },[]);
  useLayoutEffect(()=>{ measure(); },[value,key,measure]);
  useEffect(()=>{
    window.addEventListener('resize',measure);
    document.fonts?.ready?.then(measure);
    let ro;
    if('ResizeObserver' in window && ref.current){ ro = new ResizeObserver(measure); ro.observe(ref.current); }
    return ()=>{ window.removeEventListener('resize',measure); ro?.disconnect(); };
  },[measure]);
  return (
    <div ref={ref} role="tablist" className={`${className} glide-wrap ${g.ready?'ready':''}`}>
      {g.ready && <span className="glide" style={{transform:`translate(${g.x}px,${g.y}px)`, width:g.w, height:g.h}}/>}
      {options.map(c=><button key={c} role="tab" aria-selected={value===c} className={value===c?'filter-pill active':'filter-pill'}
        onClick={e=>{ onChange(c); e.currentTarget.scrollIntoView?.({inline:'center', block:'nearest', behavior:'smooth'}); }}>{c}</button>)}
    </div>
  );
}

// Crossfade icons with blur - two icons share one spot
function IconSwap({a, b, swapped}){
  return (
    <span className="icon-swap">
      <span className={`icon-a ${swapped?'out':''}`}>{a}</span>
      <span className={`icon-b ${swapped?'in':''}`}>{b}</span>
    </span>
  );
}

// Liquid heart - fills like water, with a wave on the surface
const HEART_PATH = 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z';
function HeartButton({active, onToggle, size=18, className=''}){
  const id = 'h' + useId().replace(/[^a-zA-Z0-9]/g,'');
  return (
    <button type="button" aria-pressed={active} aria-label={active?'Remove from saved':'Save for later'} title={active?'Saved':'Save for later'}
      className={`heart-btn ${active?'on':''} ${className}`}
      onClick={e=>{ e.stopPropagation(); onToggle(); }}>
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        <defs><clipPath id={id}><path d={HEART_PATH}/></clipPath></defs>
        <g clipPath={`url(#${id})`}>
          <g className="heart-liquid">
            <path className="wave" d="M-24 0 q6 -3 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 V30 H-24 Z"/>
          </g>
        </g>
        <path d={HEART_PATH} className="heart-outline"/>
      </svg>
    </button>
  );
}

// Hick's law - fewer choices up front, the rest one tap away
function MoreMenu({children}){
  const [open,setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-ghost" style={{height:32, fontSize:10}} aria-expanded={open} onClick={()=>setOpen(o=>!o)}>
        <MoreHorizontal size={12}/> {open ? 'LESS' : 'MORE'}
      </button>
      <div className={`more-inline ${open?'open':''}`}><div>{children}</div></div>
    </>
  );
}

// Skeleton handoff - same shape as a real card, so content swaps in without a jump
function SkeletonCard(){
  return (
    <article className="card skeleton-card" aria-hidden="true">
      <div className="card-img sk"/>
      <div className="card-info">
        <div style={{flex:1}}><div className="sk-line" style={{width:'70%'}}/><div className="sk-line" style={{width:'40%', marginTop:8}}/></div>
        <div className="sk-line" style={{width:46}}/>
      </div>
    </article>
  );
}

/* ---------- NEW: scroll reveal, count-up, back-to-top, gallery, lightbox, search, filters, back bar ---------- */

// Scroll reveal - sections fade + rise as they enter the screen
function Reveal({children, className='', as:Tag='div', delay=0}){
  const ref = useRef(null);
  const [on,setOn] = useState(false);
  useEffect(()=>{
    const el = ref.current;
    if(!el) return;
    if(!('IntersectionObserver' in window) || prefersReduced()){ setOn(true); return; }
    const io = new IntersectionObserver(([e])=>{ if(e.isIntersecting){ setOn(true); io.disconnect(); } }, {threshold:.12, rootMargin:'0px 0px -6% 0px'});
    io.observe(el);
    return ()=>io.disconnect();
  },[]);
  return <Tag ref={ref} className={`reveal ${on?'in':''} ${className}`} style={{'--d':`${delay}ms`}}>{children}</Tag>;
}

// Count-up numbers - tick up when scrolled into view
function CountUp({to=0, duration=1200}){
  const ref = useRef(null);
  const [v,setV] = useState(0);
  useEffect(()=>{
    const el = ref.current;
    if(!el) return;
    if(prefersReduced() || !('IntersectionObserver' in window)){ setV(to); return; }
    let raf=0;
    const io = new IntersectionObserver(([e])=>{
      if(!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = t=>{
        const k = Math.min((t-t0)/duration,1);
        setV(Math.round(to * (1 - Math.pow(1-k,3))));
        if(k<1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },{threshold:.4});
    io.observe(el);
    return ()=>{ io.disconnect(); cancelAnimationFrame(raf); };
  },[to,duration]);
  return <span ref={ref}>{v}</span>;
}

// Back to top - floats with the screen, shows scroll progress as a ring
function BackToTop({lift=false}){
  const [y,setY] = useState(0);
  const [p,setP] = useState(0);
  useEffect(()=>{
    let raf=0;
    const on = ()=>{
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(()=>{
        const h = document.documentElement;
        const max = h.scrollHeight - h.clientHeight;
        setY(window.scrollY);
        setP(max>0 ? Math.min(window.scrollY/max,1) : 0);
      });
    };
    on();
    window.addEventListener('scroll',on,{passive:true});
    window.addEventListener('resize',on);
    return ()=>{ cancelAnimationFrame(raf); window.removeEventListener('scroll',on); window.removeEventListener('resize',on); };
  },[]);
  const C = 2*Math.PI*21;
  return (
    <button type="button" className={`to-top${y>420?' show':''}${lift?' lift':''}`} aria-label="Back to top" title="Back to top"
      onClick={()=>window.scrollTo({top:0, behavior: prefersReduced() ? 'auto' : 'smooth'})}>
      <svg viewBox="0 0 48 48" className="to-top-ring" aria-hidden="true">
        <circle cx="24" cy="24" r="21" className="trk"/>
        <circle cx="24" cy="24" r="21" className="bar" style={{strokeDasharray:C, strokeDashoffset:C*(1-p)}}/>
      </svg>
      <ArrowUp size={16}/><span className="to-top-lbl">TOP</span>
    </button>
  );
}

// Product gallery - swipe on phones (scroll-snap), arrows + thumbnails on big screens
function Gallery({images, name, badge, onZoom}){
  const track = useRef(null);
  const [i,setI] = useState(0);
  const first = images[0];
  useEffect(()=>{ setI(0); if(track.current) track.current.scrollTo({left:0, behavior:'auto'}); },[first, images.length]);
  const go = useCallback(n=>{
    const el = track.current; if(!el) return;
    const k = Math.max(0, Math.min(images.length-1, n));
    el.scrollTo({left:k*el.clientWidth, behavior: prefersReduced() ? 'auto' : 'smooth'});
  },[images.length]);
  const onScroll = ()=>{
    const el = track.current; if(!el || !el.clientWidth) return;
    const k = Math.round(el.scrollLeft/el.clientWidth);
    if(k!==i) setI(k);
  };
  const many = images.length>1;
  return (
    <div className="gallery" tabIndex={0} role="region" aria-roledescription="carousel" aria-label={`${name} photos`}
      onKeyDown={e=>{ if(e.key==='ArrowRight'){ e.preventDefault(); go(i+1);} if(e.key==='ArrowLeft'){ e.preventDefault(); go(i-1);} }}>
      {badge}
      <div className="gallery-track" ref={track} onScroll={onScroll}>
        {images.map((src,k)=>(
          <div className="gallery-slide" key={src+k} aria-roledescription="slide" aria-label={`${k+1} of ${images.length}`}>
            <img src={src} alt={`${name} - photo ${k+1}`} draggable={false} loading={k===0?'eager':'lazy'}
              onClick={()=>onZoom(k)} style={k===0 ? {viewTransitionName:'product-hero'} : undefined}/>
          </div>
        ))}
      </div>
      {many && <>
        <button type="button" className="gal-arrow prev" aria-label="Previous photo" onClick={()=>go(i-1)} disabled={i===0}><ChevronLeft size={20}/></button>
        <button type="button" className="gal-arrow next" aria-label="Next photo" onClick={()=>go(i+1)} disabled={i===images.length-1}><ChevronRight size={20}/></button>
        <div className="gal-count" aria-live="polite">{i+1} / {images.length}</div>
        <div className="gal-dots" role="tablist" aria-label="Choose photo">
          {images.map((_,k)=><button key={k} type="button" role="tab" aria-selected={k===i} aria-label={`Photo ${k+1}`} className={k===i?'on':''} onClick={()=>go(k)}/>)}
        </div>
        <div className="gal-hint" aria-hidden="true"><ChevronLeft size={12}/> SWIPE <ChevronRight size={12}/></div>
        <div className="gal-thumbs">
          {images.map((src,k)=><button key={k} type="button" className={k===i?'on':''} aria-label={`Show photo ${k+1}`} onClick={()=>go(k)}><img src={src} alt="" loading="lazy" draggable={false}/></button>)}
        </div>
      </>}
    </div>
  );
}

// Full-screen zoom with arrows, swipe, keyboard
function Lightbox({images, index, name, onClose, onIndex}){
  const t = useRef(null);
  useEffect(()=>{
    const k = e=>{
      if(e.key==='Escape') onClose();
      if(e.key==='ArrowRight') onIndex(Math.min(images.length-1, index+1));
      if(e.key==='ArrowLeft') onIndex(Math.max(0, index-1));
    };
    window.addEventListener('keydown',k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return ()=>{ window.removeEventListener('keydown',k); document.body.style.overflow = prev; };
  },[index, images.length, onClose, onIndex]);
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${name} photos`} onClick={onClose}
      onTouchStart={e=>{ t.current = e.touches[0].clientX; }}
      onTouchEnd={e=>{
        if(t.current==null) return;
        const dx = e.changedTouches[0].clientX - t.current; t.current = null;
        if(Math.abs(dx)>50) onIndex(dx<0 ? Math.min(images.length-1,index+1) : Math.max(0,index-1));
      }}>
      <button type="button" className="lb-close" onClick={onClose} aria-label="Close photo"><X size={16}/> CLOSE</button>
      {index>0 && <button type="button" className="lb-nav prev" aria-label="Previous photo" onClick={e=>{e.stopPropagation(); onIndex(index-1);}}><ChevronLeft size={22}/></button>}
      {index<images.length-1 && <button type="button" className="lb-nav next" aria-label="Next photo" onClick={e=>{e.stopPropagation(); onIndex(index+1);}}><ChevronRight size={22}/></button>}
      <img key={index} src={images[index]} alt={`${name} - photo ${index+1}`} onClick={e=>e.stopPropagation()}/>
      {images.length>1 && <div className="lb-thumbs" onClick={e=>e.stopPropagation()}>
        {images.map((src,k)=><button key={k} type="button" className={k===index?'on':''} aria-label={`Photo ${k+1}`} onClick={()=>onIndex(k)}><img src={src} alt=""/></button>)}
      </div>}
    </div>
  );
}

// One search box for every screen size: pill on desktop, expands over the header on phones
function SearchBox({value, onChange, onSubmit, products, onPick, mobileOpen, onMobileClose}){
  const ref = useRef(null);
  const [focus,setFocus] = useState(false);
  useEffect(()=>{ if(mobileOpen) ref.current?.focus(); },[mobileOpen]);
  const results = useMemo(()=> value.trim().length>=2 ? products.filter(p=>matchesSearch(p,value)).slice(0,5) : [], [products,value]);
  const showDrop = focus && value.trim().length>=2;
  return (
    <div className={`search-box${mobileOpen?' open':''}${focus?' focus':''}`} role="search">
      <label className="search-pill">
        <Search size={14} aria-hidden="true"/>
        <input ref={ref} value={value} onChange={e=>onChange(e.target.value)} placeholder="SEARCH" aria-label="Search products"
          enterKeyHint="search" autoComplete="off" spellCheck={false}
          onFocus={()=>setFocus(true)} onBlur={()=>setTimeout(()=>setFocus(false),170)}
          onKeyDown={e=>{
            if(e.key==='Enter'){ e.preventDefault(); onSubmit(); ref.current?.blur(); }
            if(e.key==='Escape'){ if(value) onChange(''); else { ref.current?.blur(); onMobileClose(); } }
          }}/>
        {value
          ? <button type="button" className="search-clear" aria-label="Clear search" onMouseDown={e=>e.preventDefault()} onClick={()=>{ onChange(''); ref.current?.focus(); }}><X size={12}/></button>
          : <kbd aria-hidden="true">⌘K</kbd>}
      </label>
      <button type="button" className="search-close" aria-label="Close search" onClick={onMobileClose}><X size={16}/></button>
      {showDrop && (
        <div className="search-drop" role="listbox" onMouseDown={e=>e.preventDefault()}>
          {!results.length && <div className="sd-empty">No matches for “{value.trim()}”. Try another word.</div>}
          {results.map(p=>(
            <button key={p.id} type="button" role="option" className="sd-item" onClick={()=>onPick(p)}>
              <img src={p.image_url} alt="" loading="lazy"/>
              <span><b>{p.name}</b><small>{p.category}</small></span>
              <i>{fmt(effectivePrice(p))}</i>
            </button>
          ))}
          {results.length>0 && <button type="button" className="sd-all" onClick={onSubmit}>SEE ALL RESULTS <ArrowUpRight size={13}/></button>}
        </div>
      )}
    </div>
  );
}

// Category pills + saved + sort. Scrolls sideways on phones, wraps neatly on desktop. No price filters.
function FilterBar({options, value, onChange, savedOnly, onToggleSaved, savedCount, sort, onSort, count, onReset}){
  const dirty = value!=='All' || savedOnly || sort!=='featured';
  return (
    <div className="filter-bar" role="region" aria-label="Filter products">
      <div className="filter-scroll"><PillGlide options={options} value={value} onChange={onChange}/></div>
      <div className="filter-tools">
        <button type="button" className={`tool-chip${savedOnly?' on':''}`} aria-pressed={savedOnly} onClick={onToggleSaved}>
          <Heart size={13}/> SAVED <b>{savedCount}</b>
        </button>
        <label className="sort-select">
          <span className="sr-only">Sort products</span>
          <select value={sort} onChange={e=>onSort(e.target.value)}>
            <option value="featured">Featured</option>
            <option value="newest">Newest</option>
            <option value="name">Name: A to Z</option>
            <option value="name-desc">Name: Z to A</option>
          </select>
          <ChevronDown size={14} aria-hidden="true"/>
        </label>
        {dirty && <button type="button" className="tool-chip reset" onClick={onReset}><X size={12}/> RESET</button>}
        <span className="result-count" aria-live="polite">{count} {count===1?'ITEM':'ITEMS'}</span>
      </div>
    </div>
  );
}

// Easy-to-find Back button + breadcrumb trail (sticky glass strip under the header)
function BackBar({onBack, label='BACK', crumbs=[]}){
  return (
    <div className="backbar">
      <button type="button" className="back-btn" onClick={onBack}><ArrowLeft size={16}/><span>{label}</span></button>
      <nav className="crumbs" aria-label="Breadcrumb">
        {crumbs.map((c,i)=> c.onClick
          ? <button key={i} type="button" className="crumb" onClick={c.onClick}>{c.label}</button>
          : <span key={i} className="crumb current" aria-current="page">{c.label}</span>)}
      </nav>
    </div>
  );
}

// Global pointer effects: origin-aware modals, velocity tilt, card spotlight, hero parallax, magnetic buttons, rubber band
function useCraftEffects(){
  useEffect(()=>{
    const root = document.documentElement;
    const fine = window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    const reduce = prefersReduced();

    // Origin-aware: modals grow from where you tapped
    const onDown = e=>{ root.style.setProperty('--ox', e.clientX+'px'); root.style.setProperty('--oy', e.clientY+'px'); };
    window.addEventListener('pointerdown', onDown, true);

    let tiltEl = null;
    let last = {x:0, t:0};
    const resetTilt = el=>{ el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); };
    const onMove = e=>{
      if(!fine || reduce || e.pointerType !== 'mouse') return;

      // Hero parallax: layers drift with the pointer
      const hero = e.target.closest?.('.hero-grid');
      if(hero){
        const r = hero.getBoundingClientRect();
        hero.style.setProperty('--px', (((e.clientX-r.left)/r.width)-.5).toFixed(3));
        hero.style.setProperty('--py', (((e.clientY-r.top)/r.height)-.5).toFixed(3));
      }

      // Velocity tilt + spotlight: lean with the pointer, with a soft light that follows it
      const card = e.target.closest?.('.grid .card:not(.skeleton-card)');
      if(tiltEl && tiltEl !== card) resetTilt(tiltEl);
      tiltEl = card || null;
      if(card){
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - .5;
        const py = (e.clientY - r.top) / r.height - .5;
        const now = performance.now();
        const vx = (e.clientX - last.x) / Math.max(now - last.t, 16);
        last = {x:e.clientX, t:now};
        const lean = Math.max(-6, Math.min(6, vx * 5));
        card.style.setProperty('--rx', (-py * 6).toFixed(2) + 'deg');
        card.style.setProperty('--ry', (px * 8 + lean).toFixed(2) + 'deg');
        card.style.setProperty('--sx', ((px+.5)*100).toFixed(1) + '%');
        card.style.setProperty('--sy', ((py+.5)*100).toFixed(1) + '%');
      }

      // Magnetic buttons: pulled a few pixels toward the pointer when near
      document.querySelectorAll('.magnetic').forEach(el=>{
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width/2);
        const dy = e.clientY - (r.top + r.height/2);
        const near = Math.hypot(dx, dy) < Math.max(r.width, r.height) * .75 + 30;
        el.style.setProperty('--mx', near ? Math.max(-10, Math.min(10, dx * .18)) + 'px' : '0px');
        el.style.setProperty('--my', near ? Math.max(-8, Math.min(8, dy * .22)) + 'px' : '0px');
      });
    };
    window.addEventListener('pointermove', onMove, {passive:true});

    // Rubber band: pull past the end of a list, it stretches and springs back
    const timers = new WeakMap();
    const onWheel = e=>{
      const el = e.target.closest?.('[data-rubber]');
      if(!el || reduce) return;
      if(el.scrollHeight <= el.clientHeight + 1) return;
      const atTop = el.scrollTop <= 0 && e.deltaY < 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0;
      if(!atTop && !atBottom) return;
      el.classList.remove('rb-release');
      const cur = parseFloat(el.style.getPropertyValue('--rb')) || 0;
      const next = Math.max(-46, Math.min(46, cur - e.deltaY * .22 * (1 - Math.abs(cur) / 56)));
      el.style.setProperty('--rb', next + 'px');
      clearTimeout(timers.get(el));
      timers.set(el, setTimeout(()=>{ el.classList.add('rb-release'); el.style.setProperty('--rb','0px'); }, 110));
    };
    window.addEventListener('wheel', onWheel, {passive:true});

    return ()=>{
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('wheel', onWheel);
    };
  },[]);
}

function App(){
 const [products,setProducts]=useState([]),[category,setCategory]=useState('All'),[search,setSearch]=useState(''),[cart,setCart]=useState([]),[cartOpen,setCartOpen]=useState(false),[checkoutOpen,setCheckoutOpen]=useState(false),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[menuOpen,setMenuOpen]=useState(false),[accountOpen,setAccountOpen]=useState(false),[authMode,setAuthMode]=useState('login'),[user,setUser]=useState(()=>JSON.parse(localStorage.getItem('uc_user')||'null')),[orders,setOrders]=useState([]),[adminOpen,setAdminOpen]=useState(false),[adminOrders,setAdminOrders]=useState([]),[adminUsers,setAdminUsers]=useState([]),[busy,setBusy]=useState(false),[selectedProduct,setSelectedProduct]=useState(null),[showAll,setShowAll]=useState(false);
 const [activeTab,setActiveTab]=useState('shop');
 const [searchOpen,setSearchOpen]=useState(false);
 const [checkoutError,_setCheckoutError]=useState('');
 const [trackingOrders,setTrackingOrders]=useState([]);
 const [editingOrder,setEditingOrder]=useState(null);
 const [cancelModal,setCancelModal]=useState(null);
 const [cancelReason,setCancelReason]=useState('');
 const [cartLoaded, setCartLoaded] = useState(false);
 const [lightboxIdx,setLightboxIdx]=useState(null);
 const [redirecting, setRedirecting] = useState(false);
 const [editData,setEditData]=useState({delivery_status:'Order Placed', current_location:'Warehouse - Lephalale', eta:'1-2 business days', tracking_note:''});
 const [form,setForm]=useState(
  {full_name:'',
    email:'',phone:'',
    address_type: '',
    complex_name: '',
    unit_number: '',
    floor_number: '',
    apt_suite: '',
    suburb: '',
    city: '',
    access_instructions: '',
    address_search:'',
    delivery_address:'',
    province:'LIMPOPO',
    postal_code:''});
 const [authForm,setAuthForm]=useState({name:'',email:'',password:'', acceptTerms:false});
 const [authError,setAuthError]=useState('');
 const [showTerms,setShowTerms]=useState(false);
 const [termsTab,setTermsTab]=useState('Shipping');
 const [termsFromSignup,setTermsFromSignup]=useState(false);
 const [adminTab,setAdminTab]=useState('dashboard');
 const [prodForm,setProdForm]=useState({name:'',category:'Tech',price:'',sale_price:'',is_bestseller: 0, on_sale:false,stock:'',description:'',image_url:'',images:['','','',''],is_active:true,unit:'none',unit_value:'', colors:'', sizes:'', has_colors:false, has_sizes:false});
 const [categories, setCategories] = useState([]);
 const [catName, setCatName] = useState('');
 const [editingCatId, setEditingCatId] = useState(null);
 const [editingId,setEditingId]=useState(null);
 const [orderFilter,setOrderFilter]=useState('all');
 const [userSearch,setUserSearch]=useState('');
 const [phoneOtpSent, setPhoneOtpSent] = useState(false);
 const [phoneOtp, setPhoneOtp] = useState('');
 const [phoneVerified, setPhoneVerified] = useState(false);
 const [phoneVerifiedToken, setPhoneVerifiedToken] = useState('');
 const [otpStatus, setOtpStatus] = useState('');
 const [selectedSize, setSelectedSize] = useState('');
 const [reviews, setReviews] = useState([]);
 const [reviewsShown, setReviewsShown] = useState(REVIEWS_STEP);
 const [reviewRating, setReviewRating] = useState(5);
 const [reviewComment, setReviewComment] = useState('');
 const [reviewMsg, setReviewMsg] = useState('');
 const [adminReviews, setAdminReviews] = useState([]);
 const [selectedColor, setSelectedColor] = useState('');
 const [variantError, _setVariantError] = useState('');
 const [deletePw, setDeletePw] = useState('');
 const [cookieConsent, setCookieConsent] = useState(() => localStorage.getItem('uc_cookie_consent') === 'yes');

 // === CRAFT PACK state ===
 // Saved items: instant from this device, then synced with the database once signed in
 const [wishlist, setWishlist] = useState(()=>{ try{ const u=JSON.parse(localStorage.getItem('uc_user')||'null'); return JSON.parse(localStorage.getItem(wishKey(u))||'[]'); }catch{ return []; } });
 const [savedOnly, setSavedOnly] = useState(false);
 const [recent, setRecent] = useState(()=>{ try{ return JSON.parse(localStorage.getItem('uc_recent')||'[]'); }catch{ return []; } });
 const [justAdded, setJustAdded] = useState(null);          // pulse to confirm
 const reviewCache = useRef({});                             // Doherty: warm reviews before the click
 const cartOpens = useRef((()=>{ try{ return Number(sessionStorage.getItem('uc_cart_opens')||0); }catch{ return 0; } })()); // frequency of use
 const scrollMemo = useRef(0);
 const productsRef = useRef([]);
 const selectedIdRef = useRef(null);
 const stagedRef = useRef(false); 
 
 const urlApplied = useRef(false);
 useCraftEffects();

 // === Forgot password states ===
 const [forgotOpen,setForgotOpen]=useState(false);
 const [adminLoading, setAdminLoading] = useState(false);
 const [forgotEmail,setForgotEmail]=useState('');
 const categoryOptions = ['All', ...categories.map(c => c.name)];
 const [indexFilter, setIndexFilter] = useState('All');
 const [indexSort, setIndexSort] = useState('featured');
 const [resetToken, setResetToken] = useState(null);
 const [resetOpen, setResetOpen] = useState(false);
 const [forgotStatus, setForgotStatus] = useState('');
 const [resetPassword, setResetPassword] = useState('');
 const [resetStatus, setResetStatus] = useState('');

 productsRef.current = products;
 selectedIdRef.current = selectedProduct?.id ?? null;

  useEffect(()=>{
    const params = new URLSearchParams(window.location.search);
    const t = params.get('reset_token');
    if(t){
      setResetToken(t);
      setResetOpen(true);
      setAccountOpen(false);
      setForgotOpen(false);
    }
  },[]);

useEffect(()=>{ loadCategories(); },[]);

useEffect(() => {
  const params = new URLSearchParams(window.location.search);

  if (params.get('payment') === 'return') {
    setCart([]);
    setCartLoaded(true);

    // Order id comes back on the return URL, e.g. ?payment=return&orderId=123
    const orderId = params.get('orderId') || params.get('order_id') || params.get('order');

    if (!orderId) {
      setNotice('Order received. Check TRACK ORDER for its status.');
      return;
    }

    setNotice('Confirming your payment...');
    setBusy(true);
    (async () => {
      try {
        const r = await api(`/orders/${orderId}/payment-return`, { method: 'POST' });
        setNotice(r.paid
          ? `Payment confirmed! Order #${orderId} received. Thank you!`
          : `Order #${orderId}: PayFast hasn't confirmed your payment yet. Check TRACK ORDER in a minute.`);
      } catch (e) {
        if (e.message !== 'SESSION_EXPIRED') setNotice(`Order #${orderId} received. Check TRACK ORDER for its status.`);
      } finally { setBusy(false); loadTracking(); }
    })();
    return;
  }

  const key = getCartKey(user);
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    setCart(Array.isArray(saved) ? saved : []);
  } catch { setCart([]); }

  if (user) {
    api('/cart/mine').then(dbRows => {
      if (Array.isArray(dbRows) && dbRows.length) {
        // normalise size/colour + merge duplicate DB rows
        const mapped = dedupeCart(dbRows.map(r => ({
          id: r.product_id,
          product_id: r.product_id,
          quantity: r.quantity,
          name: r.name,
          price: effectivePrice(r),
          original_price: r.price,
          sale_price: r.sale_price,
          on_sale: r.on_sale,
          image_url: r.image_url,
          description: r.description || '',
          category: r.category || 'Tech',
          stock: r.stock ?? 99,
          is_active: r.is_active ?? true,
          selectedSize: r.selectedSize || r.selected_size || r.size || '',
          selectedColor: r.selectedColor || r.selected_color || r.color || '',
          unit: r.unit || 'none',
          unit_value: r.unit_value || ''
        })));
        setCart(mapped);
        localStorage.setItem(key, JSON.stringify(mapped));
      } else if (Array.isArray(dbRows)) {
        // the server bag is empty (cleared after payment): trust it
        setCart([]);
        localStorage.setItem(key, '[]');
      }
      setCartLoaded(true);
    }).catch(() => {
      // Keep the local bag - don't wipe it on 401 / network error
      try {
        const saved = JSON.parse(localStorage.getItem(key) || '[]');
        setCart(dedupeCart(saved));
      } catch {}
      setCartLoaded(true);
    });
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      setCart(dedupeCart(saved));
    } catch { setCart([]); }
    setCartLoaded(true);
  }
}, [user]);

  useEffect(()=>{
    if(!user) return;
    // validate session on reload, before trying to load cart/orders
    api('/auth/me').catch(()=>{
      setUser(null);
      setNotice('Your session expired - please sign in again to see your bag and orders.');
      setAccountOpen(true);
      setAuthMode('login');
    });
  },[]);

  // === SAVED ITEMS <-> DATABASE ===
  // Signed in: load hearts from the DB (and merge anything tapped as a guest). Signed out: use this device's list.
  useEffect(()=>{
    if(!user){
      try{ setWishlist(JSON.parse(localStorage.getItem('uc_wishlist')||'[]')); }catch{ setWishlist([]); }
      return;
    }
    let cancelled = false;
    (async ()=>{
      let guest = [];
      try{ guest = JSON.parse(localStorage.getItem('uc_wishlist')||'[]'); }catch{}
      try{
        const ids = guest.length
          ? await api('/wishlist/merge',{method:'POST', body:JSON.stringify({ids:guest})})
          : await api('/wishlist/mine');
        if(cancelled || !Array.isArray(ids)) return;
        setWishlist(ids);
        try{ localStorage.setItem(wishKey(user), JSON.stringify(ids)); if(guest.length) localStorage.removeItem('uc_wishlist'); }catch{}
      }catch{
        if(cancelled) return;
        try{ setWishlist(JSON.parse(localStorage.getItem(wishKey(user))||'[]')); }catch{}
      }
    })();
    return ()=>{ cancelled = true; };
  },[user]);

  // === History + one URL per page ===
  useEffect(()=>{
    try{ window.history.scrollRestoration = 'manual'; }catch{}
    if(!window.history.state || !window.history.state.uc){
      try{ window.history.replaceState({uc:1, idx:0}, '', window.location.href); }catch{}
    }
  },[]);


async function sendPhoneOtp(){
  const phone = form.phone?.trim();
  if(!isValidSAphone(phone)){ setOtpStatus('❌ Invalid SA phone'); return; }
  setOtpStatus('Sending OTP...');
  try{
    const data = await api('/auth/send-phone-otp', {
      method:'POST',
      body: JSON.stringify({ phone }) // only phone, no otp
    });
    setPhoneOtpSent(true);
    setOtpStatus(`✅ OTP sent to ${phone}. Check SMS${data.debug_otp ? ` (TEST OTP: ${data.debug_otp})` : ''}`);
  }catch(e){ setOtpStatus('❌ '+e.message); }
}

async function verifyPhoneOtp(){
  try{
    const data = await api('/auth/verify-phone-otp', {
      method:'POST',
      body: JSON.stringify({ phone: form.phone, otp: phoneOtp })
    });
    setPhoneVerified(true);
    setPhoneVerifiedToken(data.phoneVerifiedToken);
    setOtpStatus('✅ Phone verified! You can now place order.');
  }catch(e){ setOtpStatus('❌ '+e.message); }
}


async function handleForgotSubmit(e){
  e.preventDefault();
  setForgotStatus('Sending...');
  try{
    const r = await fetch(`${API_URL}/auth/forgot-password`, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ email: forgotEmail })
    });
    const data = await r.json();
    if(!r.ok) throw new Error(data.error || 'Failed');
    setForgotStatus('✅ Reset link sent! Check inbox & spam folder.');
  }catch(err){
    setForgotStatus('❌ ' + err.message);
  }
}

async function handleResetSubmit(e){
  e.preventDefault();
  setResetStatus('Resetting...');
  try{
    const r = await fetch(`${API_URL}/auth/reset-password`, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ token: resetToken, newPassword: resetPassword })
    });
    const data = await r.json();
    if(!r.ok) throw new Error(data.error || 'Failed');
    setResetStatus('✅ Password changed! You can now login.');
    setTimeout(()=>{
      setResetOpen(false);
      setResetToken('');
      setResetPassword('');
      window.history.replaceState({uc:1, idx:0}, '', '/');
    },2000);
  }catch(err){
    setResetStatus('❌ ' + err.message);
  }
}

  useEffect(()=>{
    if(!cartLoaded) return; // don't save [] before load finishes
    const key = getCartKey(user);
    localStorage.setItem(key, JSON.stringify(cart));
    localStorage.removeItem('uc_cart');
  },[cart, user, cartLoaded]);

useEffect(()=>{
  const params = new URLSearchParams(window.location.search);
  const pay = params.get('payment');

  if(pay === 'return'){
    if(!user) return;   // wait until we know who is signed in
    const orderId = Number(params.get('order')) || Number(localStorage.getItem('lastOrderId'));
    window.history.replaceState({uc:1, idx:0}, '', window.location.pathname);
    setActiveTab('track');

    // PayFast only sends you to return_url AFTER success. Clear NOW - don't wait 20s for ITN.
    clearCart();
    localStorage.removeItem('uc_cart_backup');
    localStorage.removeItem('lastOrderId');
    localStorage.removeItem('uc_cart');
    localStorage.removeItem('cart');
    localStorage.removeItem('uc_cart_guest');

    // Poll in background ONLY to refresh the order list
    (async ()=>{
      for(let i = 0; i < 5; i++){
        try{
          const list = await api('/orders/my-orders');
          const sorted = [...(list||[])].sort(sortByDateDesc);
          setTrackingOrders(sorted); setOrders(sorted);
          const o = sorted.find(x => x.id === orderId);
          if(o && (o.payment_status === 'paid' || ['paid','processing','shipped','delivered'].includes(o.status))){
            return;
          }
        }catch(e){ if(e.message === 'SESSION_EXPIRED') return; }
        await new Promise(r => setTimeout(r, 2000));
      }
      loadTracking();
    })();
    return;
  }

  if(pay === 'cancel'){
    const cancelledOrderId = params.get('order') || params.get('orderId') || localStorage.getItem('lastOrderId');
    if(cancelledOrderId){
      api(`/orders/${cancelledOrderId}/cancel`, {method:'POST'}).catch(()=>{});
      localStorage.removeItem('lastOrderId');
    }
    try{
      const backup = JSON.parse(localStorage.getItem('uc_cart_backup') || '[]');
      if(backup.length){
        setCart(backup);
        localStorage.setItem(getCartKey(user), JSON.stringify(backup));
        // No re-POST to the server: its bag was never cleared, so re-adding would double the quantities.
      }
    }catch{}
    setNotice('Payment cancelled - order cancelled. Your items are still in your bag.');
    window.history.replaceState({uc:1, idx:0}, '', window.location.pathname);
    loadTracking();
  }
},[user]);

 useEffect(()=>{api('/products').then((rows)=>{ if(Array.isArray(rows)&&rows.length) setProducts(rows); }).catch(()=>{}).finally(()=>setLoading(false));},[]);

 // Open the page named in the URL (?p=12 / ?view=index) once products are here - shared links just work
 useEffect(()=>{
   if(urlApplied.current || loading) return;
   urlApplied.current = true;
   const q = new URLSearchParams(window.location.search);
   const pid = Number(q.get('p')); const view = q.get('view');
   if(pid){
     const p = products.find(x=>x.id===pid);
     if(p){ showProductState(p); fetchReviews(p); }
   } else if(view==='index'){ setShowAll(true); }
   else if(view==='track'){ setActiveTab('track'); }
 },[loading, products]);

 useEffect(()=>{
   if(user){
     setForm(f=>({...f, full_name: user.name || f.full_name, email: user.email || f.email }));
     api('/orders/mine').then(setOrders).catch((e)=>{
        if(e.message === 'SESSION_EXPIRED') return;
        // keep old orders, don't blank them
      });
     loadTracking();
   }
 },[user]);

 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),6500);return()=>clearTimeout(t);}},[notice]);

 // Cmd/Ctrl+K focuses search on desktop and opens it on phones
 useEffect(()=>{
   const onKey = (e)=>{
     if((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==='k'){
       e.preventDefault();
       const input = document.querySelector('.search-box input');
       if(input && input.offsetParent !== null){ input.focus(); }
       else { setSearchOpen(true); }
     }
   };
   window.addEventListener('keydown', onKey);
   return ()=>window.removeEventListener('keydown', onKey);
 },[]);

 useEffect(() => {
  const onShow = (e) => { if (e.persisted) setRedirecting(false); };
  window.addEventListener('pageshow', onShow);
  return () => window.removeEventListener('pageshow', onShow);
}, []);

 // Browser / phone Back button: re-open whatever page the URL names
 const applyUrlRef = useRef(()=>{});
 useEffect(()=>{
   const on = ()=>applyUrlRef.current();
   window.addEventListener('popstate', on);
   return ()=>window.removeEventListener('popstate', on);
 },[]);

 // Unique title, description and structured data per page (helps Google + shared links)
 useEffect(()=>{
   const base = 'Urban Cart';
   let t = `${base} - Find your kind of good`;
   let d = 'Curated tech, home and everyday essentials from Ellisras. Tracked delivery across Lephalale and secure PayFast checkout.';
   if(selectedProduct){ t = `${selectedProduct.name} | ${base}`; d = String(selectedProduct.description || d).replace(/\s+/g,' ').slice(0,155); }
   else if(activeTab==='track'){ t = `Track your order | ${base}`; }
   else if(showAll){ t = `Shop the full index | ${base}`; }
   document.title = t;
   let m = document.querySelector('meta[name="description"]');
   if(!m){ m = document.createElement('meta'); m.setAttribute('name','description'); document.head.appendChild(m); }
   m.setAttribute('content', d);
   let ld = document.getElementById('uc-jsonld');
   if(!selectedProduct){ ld?.remove(); return; }
   if(!ld){ ld = document.createElement('script'); ld.type='application/ld+json'; ld.id='uc-jsonld'; document.head.appendChild(ld); }
   const data = {
     '@context':'https://schema.org', '@type':'Product',
     name: selectedProduct.name, description: d, image: getProductImages(selectedProduct), category: selectedProduct.category,
     offers: { '@type':'Offer', priceCurrency:'ZAR', price: effectivePrice(selectedProduct).toFixed(2), availability: isOutOfStock(selectedProduct) ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', url: window.location.href }
   };
   if(reviews.length){ data.aggregateRating = { '@type':'AggregateRating', ratingValue:(reviews.reduce((s,r)=>s+Number(r.rating),0)/reviews.length).toFixed(1), reviewCount: reviews.length }; }
   ld.textContent = JSON.stringify(data);
 },[selectedProduct, showAll, activeTab, reviews]);

 const sortList = (list, sort)=>{
   const l = [...list];
   if(sort==='name') l.sort((a,b)=>a.name.localeCompare(b.name));
   else if(sort==='name-desc') l.sort((a,b)=>b.name.localeCompare(a.name));
   else if(sort==='newest') l.sort((a,b)=>b.id-a.id);
   else l.sort((a,b)=>(b.is_bestseller?1:0)-(a.is_bestseller?1:0) || b.id-a.id);
   return l;
 };
 const catMatch = (p,c)=> c==='All' || (p.category||'').toLowerCase()===c.toLowerCase();

 const visible=useMemo(()=> sortList(products.filter(p =>
    catMatch(p,indexFilter) && (!savedOnly || wishlist.includes(p.id)) && matchesSearch(p,search)
 ), indexSort),[products,search,indexFilter,indexSort,savedOnly,wishlist]);

 const visibleAll = useMemo(()=> sortList(products.filter(p =>
    catMatch(p,category) && (!savedOnly || wishlist.includes(p.id)) && matchesSearch(p,search)
 ), indexSort),[products,search,category,indexSort,savedOnly,wishlist]);

 const savedCount = useMemo(()=>wishlist.filter(id=>products.some(p=>p.id===id)).length,[wishlist,products]);
 const recentProducts = useMemo(()=>recent.map(id=>products.find(p=>p.id===id)).filter(Boolean),[recent,products]);

 const count = cart.reduce((s,p)=>s+p.quantity,0), total=cart.reduce((s,p)=>s+effectivePrice(p)*p.quantity,0);
 const isLephalaleDelivery = form.province === 'LIMPOPO' && ['0555','0556','0557'].includes((form.postal_code || '').trim());
 const deliveryFee = !isLephalaleDelivery ? 0 : total >= 1000 ? 0 : 60;
 const grandTotal = total + deliveryFee;
 const setField=(k,v)=>{setForm(f=>({...f,[k]:v})); setCheckoutError(''); };
 const hasOrders = trackingOrders.length > 0 || orders.length > 0;

 // Stage the focus: when a modal or drawer is open, the page behind steps back
 const staged = cartOpen || checkoutOpen || accountOpen || adminOpen || showTerms || forgotOpen || resetOpen || lightboxIdx!==null;
 stagedRef.current = staged;

 // === FOCUS ENGINE ===
const [focusReq,setFocusReq]=useState(null);
// scrollSel = what to bring into view, focusSel = what to focus (null = don't focus)
const requestFocus=(scrollSel, focusSel=scrollSel, block='start')=>setFocusReq({scrollSel,focusSel,block,n:Date.now()});

useEffect(()=>{
  if(!focusReq) return;
  const raf=requestAnimationFrame(()=>{ // wait for React to paint the new content
    document.querySelector(focusReq.scrollSel)?.scrollIntoView({behavior: prefersReduced()?'auto':'smooth', block: focusReq.block});
    if(focusReq.focusSel) document.querySelector(focusReq.focusSel)?.focus?.({preventScroll:true});
  });
  return ()=>cancelAnimationFrame(raf);
},[focusReq]);

// Errors scroll themselves into view, so nobody presses PAY and sees nothing happen
const setCheckoutError=(m)=>{ _setCheckoutError(m); if(m) requestFocus('#checkout-error',null,'center'); };
const setVariantError=(m)=>{ _setVariantError(m); if(m) requestFocus(/size/i.test(m)?'#size-picker':'#colour-picker',null,'center'); };

// Admin: switching tabs always starts at the top of the modal
useEffect(()=>{
  if(!adminOpen) return;
  const m=document.querySelector('.wide-modal');
  [m, m?.parentElement].forEach(el=>el?.scrollTo?.({top:0}));
},[adminTab, adminOpen]);

// New page = focus moves to the content (keyboard + screen readers), but never steals focus from a field being typed in
const firstNav=useRef(true);
useEffect(()=>{
  if(firstNav.current){ firstNav.current=false; return; }
  const a=document.activeElement;
  if(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
  document.querySelector('main')?.focus({preventScroll:true});
},[selectedProduct?.id, activeTab, showAll]);

// Close a modal/drawer = focus goes back to the button that opened it
const lastFocus=useRef(null);
useEffect(()=>{
  const on=e=>{ if(!stagedRef.current) lastFocus.current=e.target; };
  document.addEventListener('focusin',on);
  return ()=>document.removeEventListener('focusin',on);
},[]);
useEffect(()=>{
  if(!staged && lastFocus.current && document.contains(lastFocus.current)) lastFocus.current.focus?.({preventScroll:true});
},[staged]);

 const analytics = useMemo(()=>{
   const todayStr = new Date().toISOString().slice(0,10);
   const thisMonth = new Date().toISOString().slice(0,7);
   let todayRev=0, monthRev=0, totalRev=0;
   let pending=0, failed=0;
   const salesMap = {};
   adminOrders.forEach(o=>{
     const d = (o.created_at||'').slice(0,10);
     const m = (o.created_at||'').slice(0,7);
     const amt = Number(o.total||0);
     if(o.status!=='cancelled' && o.status!=='refunded' && o.payment_status!=='failed'){
       totalRev+=amt;
       if(d===todayStr) todayRev+=amt;
       if(m===thisMonth) monthRev+=amt;
     }
     if(o.status==='pending') pending++;
     if(o.payment_status==='failed') failed++;
     (o.items||[]).forEach(it=>{
       const k = it.product_id || it.id || it.name;
       salesMap[k] = salesMap[k] || {name: it.name, qty:0, total:0, id:k};
       salesMap[k].qty += Number(it.quantity||0);
       salesMap[k].total += Number(it.price||0)*Number(it.quantity||0);
     });
   });
   const best = Object.values(salesMap).sort((a,b)=>b.qty-a.qty).slice(0,5);
   return {todayRev, monthRev, totalRev, pending, failed, best, totalOrders: adminOrders.length};
  },[adminOrders]);

// Frequency of use: the more someone opens the bag, the less it animates
function openCart(){
  cartOpens.current += 1;
  try{ sessionStorage.setItem('uc_cart_opens', String(cartOpens.current)); }catch{}
  setCartOpen(true);
}

// Saved items: optimistic, then written to the database when signed in
async function toggleWish(p){
  const was = wishlist.includes(p.id);
  const prev = wishlist;
  const next = was ? wishlist.filter(x=>x!==p.id) : [p.id, ...wishlist];
  setWishlist(next);
  try{ localStorage.setItem(wishKey(user), JSON.stringify(next)); }catch{}
  if(!user){
    if(!was && !localStorage.getItem('uc_wish_hint')){
      setNotice('Saved on this device. Sign in to keep your favourites on every device.');
      try{ localStorage.setItem('uc_wish_hint','1'); }catch{}
    }
    return;
  }
  try{
    await api(`/wishlist/${p.id}`, {method: was ? 'DELETE' : 'PUT'});
  }catch(e){
    if(e.message === 'SESSION_EXPIRED') return;
    setWishlist(prev);
    try{ localStorage.setItem(wishKey(user), JSON.stringify(prev)); }catch{}
    setNotice('Could not save that - please try again.');
  }
}

function pushRecent(id){
  setRecent(old=>{
    const n = [id, ...old.filter(x=>x!==id)].slice(0,8);
    try{ localStorage.setItem('uc_recent', JSON.stringify(n)); }catch{}
    return n;
  });
}

// Doherty threshold: start loading reviews the moment a card is hovered or touched
function prefetchReviews(p){
  if(reviewCache.current[p.id] !== undefined) return;
  reviewCache.current[p.id] = null;
  api(`/products/${p.id}/reviews`).then(r=>{ reviewCache.current[p.id] = Array.isArray(r) ? r : []; }).catch(()=>{ delete reviewCache.current[p.id]; });
}

function fetchReviews(p){
  api(`/products/${p.id}/reviews`)
    .then(r=>{ reviewCache.current[p.id] = r; if(selectedIdRef.current===p.id) setReviews(r); })
    .catch(()=>{ if(!reviewCache.current[p.id] && selectedIdRef.current===p.id) setReviews([]); });
}

async function add(p){
    const size = p.selectedSize || selectedSize || '';
    const color = p.selectedColor || selectedColor || '';

    setVariantError('');

    if(p.unit === 'size' && !size){
      setVariantError('⚠ Please select a size first');
      setNotice(`⚠ ${p.name} needs a size — tap the product to choose one`);
      return;
    }
    if(p.colors && !color){
      setVariantError('⚠ Please select a colour first');
      setNotice(`⚠ ${p.name} needs a colour — tap the product to choose one`);
      return;
    }
    if(isOutOfStock(p)){
      setVariantError(`⚠ ${p.name} is out of stock`);
      return;
    }

    setCart(old=>{
      const found=old.find(x=>x.id===p.id && (x.selectedSize||'')===size && (x.selectedColor||'')===color);
      return found ? old.map(x=>x.id===p.id && (x.selectedSize||'')===size && (x.selectedColor||'')===color ? {...x, quantity:Math.min(x.quantity+1,99)} : x) : [...old,{...p, price: effectivePrice(p), original_price: p.price, quantity:1, selectedSize:size, selectedColor:color}];
    });

    // Pulse to confirm: the button itself says "added" for a moment
    setJustAdded(p.id);
    setTimeout(()=>setJustAdded(cur=>cur===p.id?null:cur), 1400);

    setNotice(`${p.name} ${size ? `(Size ${size})` : ''} ${color ? `(${color})` : ''} added to bag`);
    setTimeout(()=> setNotice(''), 3000);

    if(user){
      try{ await api('/cart',{method:'POST', body:JSON.stringify({product_id:p.id, quantity:1, selectedSize:size, selectedColor:color, selected_size:size, selected_color:color})}); }catch{}
    }
}

async function changeQty(id, d, size='', color=''){
  const current = cart.find(x=>x.id===id && (x.selectedSize||'')===(size||'') && (x.selectedColor||'')===(color||''));
  if(!current) return;
  const newQty = current.quantity + d;
  if(newQty <=0){ setCart(old=>old.filter(x=>!(x.id===id && (x.selectedSize||'')===(size||'') && (x.selectedColor||'')===(color||'')))); }
  else{ setCart(old=>old.map(p=>(p.id===id && (p.selectedSize||'')===(size||'') && (p.selectedColor||'')===(color||'')) ? {...p, quantity:newQty} : p)); }
  if(user){
    try{
      const q = `?selected_size=${encodeURIComponent(size||'')}&selected_color=${encodeURIComponent(color||'')}`;
      if(newQty<=0) await api(`/cart/${id}${q}`,{method:'DELETE'});
      else await api(`/cart/${id}${q}`,{method:'PATCH', body:JSON.stringify({quantity:newQty})});
    }catch{}
  }
}

async function changeSize(id, newSize, color='', oldSize=''){
  const prev = cart.find(x=>x.id===id && (x.selectedSize||'')===(oldSize||'') && (x.selectedColor||'')===(color||''));
  if(!prev || (newSize||'')===(oldSize||'')) return;

  const existing = cart.find(x=>x.id===id && (x.selectedSize||'')===(newSize||'') && (x.selectedColor||'')===(color||''));

  setCart(old=>{
    const without = old.filter(x=>!(x.id===id && (x.selectedSize||'')===(oldSize||'') && (x.selectedColor||'')===(color||'')));
    const match = without.find(x=>x.id===id && (x.selectedSize||'')===(newSize||'') && (x.selectedColor||'')===(color||''));
    if(match) return without.map(x=>x===match ? {...x, quantity: Math.min(x.quantity + prev.quantity, 99)} : x);
    return [...without, {...prev, selectedSize:newSize, selected_size:newSize, size:newSize}];
  });

  if(existing){
    setNotice(`${prev.name} in size ${newSize} was already in your bag, so the quantities were combined.`);
  }

  if(user){
    try{
      const qOld = `?selected_size=${encodeURIComponent(oldSize||'')}&selected_color=${encodeURIComponent(color||'')}`;
      await api(`/cart/${id}${qOld}`,{method:'DELETE'});
      await api('/cart',{method:'POST', body:JSON.stringify({product_id:id, quantity:prev.quantity, selectedSize:newSize, selectedColor:color, selected_size:newSize, selected_color:color})});
    }catch{}
  }
}

async function removeItem(id, size='', color=''){
  const s = size || '';
  const c = color || '';

  setCart(old => old.filter(x => !(
    (x.product_id || x.id) === id &&
    (x.selected_size || x.selectedSize || x.size || '') === s &&
    (x.selected_color || x.selectedColor || x.color || '') === c
  )));

  const key = getCartKey(user);
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    const filtered = saved.filter(x => !(
      (x.product_id || x.id) === id &&
      (x.selected_size || x.selectedSize || x.size || '') === s &&
      (x.selected_color || x.selectedColor || x.color || '') === c
    ));
    localStorage.setItem(key, JSON.stringify(filtered));
  } catch {}

  // Delete from DB - size + colour go in the URL (a DELETE body is ignored by some proxies)
  if(user){
    try{
      await api(`/cart/${id}?selected_size=${encodeURIComponent(s)}&selected_color=${encodeURIComponent(c)}`, { method:'DELETE' });
    }catch{}
  }
}

async function clearCart(){
  setCart([]);
  const key = getCartKey(user);
  localStorage.setItem(key, '[]');
  localStorage.removeItem('uc_cart_backup');
  localStorage.removeItem('uc_cart');
  localStorage.removeItem('cart');
  localStorage.removeItem('uc_cart_guest');
  if(user){ try{ await api('/cart', { method:'DELETE' }); }catch{} }
}

/* ---------- navigation ---------- */
// Cross-fade between pages; when leaving a product, its photo shrinks back into its card ("back goes back")
function runTransition(fn, leavingPid){
  const canVT = typeof document.startViewTransition === 'function' && !prefersReduced();
  if(!canVT){ fn(); return; }
  const t = document.startViewTransition(()=>{
    flushSync(fn);
    if(leavingPid){
      const img = document.querySelector(`[data-pid="${leavingPid}"] .card-img img`);
      if(img) img.style.viewTransitionName = 'product-hero';
    }
  });
  t.ready?.catch(()=>{}); t.updateCallbackDone?.catch(()=>{});
  t.finished.catch(()=>{}).finally(()=>{ document.querySelectorAll('.card-img img').forEach(i=>{ i.style.viewTransitionName=''; }); });
}

function showProductState(p){
  setSelectedProduct(p);
  setVariantError('');
  setSelectedSize('');
  setSelectedColor('');
  setActiveTab('shop');
  setLightboxIdx(null);
  setReviews(reviewCache.current[p.id] || []);
  setReviewsShown(REVIEWS_STEP);
  setReviewComment('');
  setReviewRating(5);
  setReviewMsg('');
  pushRecent(p.id);
}

// Expand the same element: the card photo grows into the product photo (View Transitions API)
function openProduct(p, ev){
  const img = ev?.currentTarget?.querySelector?.('.card-img img');
  if(selectedProduct === null && activeTab !== 'track') scrollMemo.current = window.scrollY;
  const apply = ()=>{
    showProductState(p);
    window.scrollTo({top:0, behavior:'instant'});
  };
  pushView('product', p.id);
  if(img && typeof document.startViewTransition === 'function' && !prefersReduced()){
    img.style.viewTransitionName = 'product-hero';
    const t = document.startViewTransition(()=>{ flushSync(apply); });
    t.ready?.catch(()=>{}); t.updateCallbackDone?.catch(()=>{});
    t.finished.catch(()=>{}).finally(()=>{ img.style.viewTransitionName = ''; });
  } else {
    apply();
  }
  fetchReviews(p);
}

// Browser Back / forward: restore the page the URL names
function applyUrl(){
  const q = new URLSearchParams(window.location.search);
  const pid = Number(q.get('p')); const view = q.get('view');
  const leaving = selectedIdRef.current;
  const run = ()=>{
    setCartOpen(false); setAccountOpen(false); setMenuOpen(false); setSearchOpen(false); setLightboxIdx(null);
    const p = pid ? productsRef.current.find(x=>x.id===pid) : null;
    if(p){ showProductState(p); window.scrollTo({top:0, behavior:'instant'}); fetchReviews(p); return; }
    setSelectedProduct(null);
    if(view==='track'){ setActiveTab('track'); }
    else { setActiveTab('shop'); setShowAll(view==='index'); }
    window.scrollTo({top: view==='track' ? 0 : (scrollMemo.current||0), behavior:'instant'});
  };
  runTransition(run, (!pid && leaving) ? leaving : null);
}
applyUrlRef.current = applyUrl;

// Real "back": previous page in this visit, or a sensible fallback if this page was opened directly
function goBack(fallback){
  if(navIdx() > 0){ window.history.back(); }
  else { (fallback || handleHome)(); }
}

function handleViewEverything(){
  setCategory('All'); setIndexFilter('All'); setSearch(''); setSavedOnly(false); setIndexSort('featured');
  setShowAll(true); setSelectedProduct(null); setActiveTab('shop'); setSearchOpen(false); setMenuOpen(false);
  pushView('index');
  window.scrollTo({top:0, behavior:'smooth'});
}
function handleHome(){
  setShowAll(false);
  setSelectedProduct(null);
  setCategory('All');
  setIndexFilter('All');
  setSearch('');
  setSavedOnly(false);
  setActiveTab('shop');
  setSearchOpen(false); setMenuOpen(false);
  pushView('home');
  window.scrollTo({top:0, behavior:'smooth'});
}
function openTrack(){
  setSelectedProduct(null); setActiveTab('track'); setMenuOpen(false); setAccountOpen(false);
  pushView('track');
  loadTracking();
  window.scrollTo({top:0, behavior:'smooth'});
}
function openSaved(){
  setSavedOnly(true); setCategory('All'); setIndexFilter('All'); setSearch('');
  setShowAll(true); setSelectedProduct(null); setActiveTab('shop'); setMenuOpen(false);
  pushView('index');
  window.scrollTo({top:0, behavior:'smooth'});
}
function pickCategory(c){ setCategory(c); setIndexFilter(c); }
function resetFilters(){ setCategory('All'); setIndexFilter('All'); setSavedOnly(false); setIndexSort('featured'); }

// One search behaviour on every screen size
function handleSearchChange(v){
  setSearch(v);
  if(v.trim() && (selectedProduct || activeTab==='track')){
    setSelectedProduct(null); setActiveTab('shop'); setShowAll(true); setCategory('All'); setIndexFilter('All');
    pushView('index');
  }
}
function submitSearch(){
  if(!search.trim()) return;
  setSelectedProduct(null); setActiveTab('shop'); setShowAll(true); setCategory('All'); setIndexFilter('All');
  setSearchOpen(false);
  pushView('index');
  window.scrollTo({top:0, behavior:'smooth'});
}
function pickSearchResult(p){
  setSearch(''); setSearchOpen(false);
  openProduct(p);
}

 async function submitAuth(e){
  e.preventDefault();
  setAuthError('');
  if(authMode==='register' && !authForm.acceptTerms){
    setAuthError('You must accept the Terms & Conditions to create an account.');
    return;
  }
  setBusy(true);
  try{
    const payload = {name: authForm.name, email: authForm.email, password: authForm.password};
    const data=await api(`/auth/${authMode}`,{method:'POST',body:JSON.stringify(payload)});
    const guestKey = getCartKey(null);
    const guestCart = JSON.parse(localStorage.getItem(guestKey) || '[]');
    localStorage.setItem('uc_token',data.token);
    localStorage.setItem('uc_user',JSON.stringify(data.user));
    setUser(data.user);
    setAccountOpen(false);
    setNotice(`Welcome${data.user.name?', '+data.user.name.split(' ')[0]:''}!`);
    setAuthForm({name:'',email:'',password:'', acceptTerms:false});
    setAuthError('');
    if(guestCart.length){
      for(const item of guestCart){
        try{ await api('/cart',{method:'POST', body:JSON.stringify({product_id:item.id, quantity:item.quantity, selectedSize:item.selectedSize || '', selectedColor:item.selectedColor || '', selected_size:item.selectedSize || '', selected_color:item.selectedColor || ''})}); }catch{}
      }
      localStorage.removeItem(guestKey);
    }
  }catch(err){ setAuthError(err.message); }
  finally{setBusy(false);}
 }

 function logout(){
  const key = getCartKey(user);
  localStorage.removeItem('uc_token');
  localStorage.removeItem('uc_user');
  localStorage.removeItem('uc_cart');
  localStorage.removeItem('cart');
  localStorage.removeItem('uc_cart_guest');
  localStorage.removeItem(key);
  setUser(null);
  setOrders([]);
  setTrackingOrders([]);
  setCart([]);
  setAdminOpen(false);
  setAccountOpen(false);
  setSavedOnly(false);
  setActiveTab('shop');
  setNotice('You have signed out. Your bag and saved items are kept for next login.');
 }

async function loadTracking(){
  try{
    const data = await api('/orders/my-orders');
    const sorted = [...(data||[])].sort(sortByDateDesc);
    setTrackingOrders(sorted);
    setOrders(sorted);
  }catch(e){
    if(e.message === 'SESSION_EXPIRED') return; // /auth/me effect already shows login modal
    setNotice('Could not load orders - please try again.');
  }
}

 // Hold to confirm - the server needs the current password, so it is asked for first
 async function deleteAccount(){
  if(!deletePw){ setNotice('Type your password first, then hold the button.'); return; }
  setBusy(true);
  try{
    await api('/auth/me',{method:'DELETE', body:JSON.stringify({password: deletePw})});
    const key = getCartKey(user);
    localStorage.removeItem('uc_token');
    localStorage.removeItem('uc_user');
    localStorage.removeItem(key);
    localStorage.removeItem(wishKey(user));
    localStorage.removeItem('uc_cart');
    setUser(null);
    setOrders([]);
    setCart([]);
    setDeletePw('');
    setAccountOpen(false);
    setNotice('Your account has been deleted.');
  }catch(e){ setAuthError(e.message); setNotice(e.message); }
  finally{ setBusy(false); }
 }

 function handleCheckoutClick(){
   if(!user){
     setCartOpen(false);
     setAccountOpen(true);
     setAuthMode('login');
     setAuthError('Please sign in or create an account before checkout.');
     setNotice('You must sign in before checkout');
     return;
   }
   setCartOpen(false);
   setCheckoutOpen(true);
   // Smart defaults: bring back the last delivery address
   try{
     const saved = JSON.parse(localStorage.getItem(`uc_addr_${user.id}`) || 'null');
     if(saved) setForm(f=>({...f, ...Object.fromEntries(Object.entries(saved).filter(([k,v])=>v && !f[k]))}));
   }catch{}
   // Reset phone verification when opening checkout
   setPhoneVerified(false);
   setPhoneOtpSent(false);
   setPhoneOtp('');
   setOtpStatus('');
   setPhoneVerifiedToken('');
 }

 function closeTerms(){
  const cameFromSignup = termsFromSignup;
  setShowTerms(false);
  setTermsFromSignup(false);
  if(cameFromSignup){
    setTimeout(()=>{
      setAuthMode('register');
      setAccountOpen(true);
    }, 120);
  }
}

  const [addrResults,setAddrResults]=useState([]);
  async function searchAddress(q){
    if(q.length<3){ setAddrResults([]); return; }
    try{
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=za&addressdetails=1&limit=5&q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setAddrResults(data);
    }catch{}
  }
  function pickAddress(r){
    const a = r.address || {};
    setForm(f=>({...f,
      delivery_address: r.display_name.split(',').slice(0,2).join(',').trim(),
      suburb: a.suburb || a.neighbourhood || a.village || f.suburb,
      city: a.city || a.town || a.municipality || f.city,
      province: a.state || f.province,
      postal_code: a.postcode || f.postal_code,
    }));
    setAddrResults([]);
  }

async function placeOrder(e) {
  e.preventDefault();
  if(!user){ setAuthError('Please sign in first'); setAccountOpen(true); return; }

  // --- VALIDATION - FORCES CORRECT ADDRESS ---
  if(!form.full_name.trim()||!form.email.trim()||!form.phone.trim()){
    setCheckoutError('Please fill Full Name, Email and Phone'); return;
  }
  if(!form.address_type){
    setCheckoutError('Please pick: House, Complex or Flat'); return;
  }
  if(form.address_type==='Complex' && (!form.complex_name.trim() || !form.unit_number.trim())){
    setCheckoutError('Please enter Complex Name and Unit No.'); return;
  }
  if(form.address_type==='Flat' && (!form.complex_name.trim() || !form.unit_number.trim())){
    setCheckoutError('Please enter Building Name and Flat No.'); return;
  }
  if(!form.delivery_address.trim()||!form.suburb.trim()||!form.city.trim()||!form.province.trim()||!form.postal_code.trim()){
    setCheckoutError('Please fill all: Address, Suburb, City, Province, Postal Code'); return;
  }
  if(!isValidSAphone(form.phone)){ setCheckoutError('Invalid SA phone.'); return; }
  if(!/^[0-9]{4}$/.test(form.postal_code.trim())){ setCheckoutError('Postal code must be 4 digits (SA) e.g. 2196'); return; }
  if(!cart.length){ setCheckoutError('Your bag is empty.'); return; }
  if(!(form.province === 'LIMPOPO' && ['0555','0556','0557'].includes(form.postal_code.trim()))){
    setCheckoutError('Sorry — delivery is Lephalale / Ellisras only for now (0555, 0556, 0557). Coming Soon to your area.');
    return;
  }

  setBusy(true); setCheckoutError('');
  try {
    const order = await api('/orders',{method:'POST',body:JSON.stringify({
      phoneVerifiedToken: phoneVerifiedToken,
      full_name: form.full_name, customer_name: form.full_name, email: form.email, phone: form.phone,
      address_type: form.address_type,
      complex_name: form.complex_name,
      unit_number: form.unit_number,
      floor_number: form.floor_number,
      apt_suite: form.apt_suite,
      access_instructions: form.access_instructions,
      suburb: form.suburb,
      delivery_address: form.delivery_address, address: form.delivery_address,
      address_search: form.delivery_address,
      province: form.province, postal_code: form.postal_code, city: form.city,
      customer_id: user?.id,
      items: cart.map(p => ({ id: p.id, product_id: p.id, quantity: p.quantity, price: effectivePrice(p), selectedSize: p.selectedSize, selectedColor: p.selectedColor, unit: p.unit, unit_value: p.unit_value }))
    })});

    const pay = await api('/payfast/checkout',{method:'POST',body:JSON.stringify({ orderId: order.orderId })});
    if (!pay.action || !pay.fields) throw new Error('PayFast is not configured yet on server');

    localStorage.setItem('lastOrderId', order.orderId);
    // BACKUP cart before leaving for PayFast - so we can restore on cancel
    localStorage.setItem('uc_cart_backup', JSON.stringify(cart));
    localStorage.setItem(getCartKey(user), JSON.stringify(cart));
    // Smart defaults: remember the delivery address for next time (no phone / no OTP data)
    try{
      const { address_type, complex_name, unit_number, floor_number, apt_suite, suburb, city, province, postal_code, delivery_address, access_instructions } = form;
      localStorage.setItem(`uc_addr_${user.id}`, JSON.stringify({ address_type, complex_name, unit_number, floor_number, apt_suite, suburb, city, province, postal_code, delivery_address, access_instructions }));
    }catch{}

    // 1) build the form FIRST
    const formEl = document.createElement('form');
    formEl.method = 'POST';
    formEl.action = pay.action;
    formEl.style.display = 'none';
    Object.entries(pay.fields).forEach(([name, value]) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = String(value ?? '');
      formEl.appendChild(input);
    });
    document.body.appendChild(formEl);

    // 2) then show the redirect screen and submit
    setCheckoutOpen(false);
    setRedirecting(true);
    setTimeout(() => setRedirecting(false), 30000); // safety: never leave the user stuck
    formEl.submit();
  } catch (err) {
    setRedirecting(false);
    setCheckoutError(err.message || 'Could not start PayFast checkout.');
  } finally {
    setBusy(false);
  }
}

 async function createProduct(e){
    e.preventDefault();
    try{
      const payload={...prodForm,
        images: prodForm.images.filter(Boolean).slice(0,4),
        price:Number(prodForm.price),
        colors: prodForm.has_colors ? prodForm.colors : '',
        sizes: prodForm.has_sizes ? prodForm.sizes : '',
        sale_price: prodForm.sale_price?Number(prodForm.sale_price):null,
        stock:Number(prodForm.stock), on_sale: Boolean(prodForm.on_sale),
        is_active: Boolean(prodForm.is_active)};

      const p = await api('/admin/products',{method:'POST', body:JSON.stringify(payload)});
      setProducts(old=>[p,...old]); setNotice('Product created');
      setProdForm({name:'',category:'Tech',price:'',sale_price:'',is_bestseller:0,on_sale:false,stock:'',description:'',image_url:'',images:['','','',''],is_active:true,unit:'none',unit_value:'',colors:'',sizes:'',has_colors:false,has_sizes:false});
    }catch(err){setNotice(err.message)}
  }

  async function saveEdit(e){
    e.preventDefault();
    const id = editingId; 
    try{
      const payload={...prodForm, colors: prodForm.has_colors ? prodForm.colors : '', sizes: prodForm.has_sizes ? prodForm.sizes : '', images: prodForm.images.filter(Boolean).slice(0,4), price:Number(prodForm.price), sale_price: prodForm.sale_price?Number(prodForm.sale_price):null, stock:Number(prodForm.stock), on_sale: Boolean(prodForm.on_sale), is_active: Boolean(prodForm.is_active)};
      const p = await api(`/admin/products/${editingId}`,{method:'PUT', body:JSON.stringify(payload)});
      setProducts(old=>old.map(x=>x.id===editingId? p : x));
      setEditingId(null); setProdForm({name:'',category:'Tech',price:'',sale_price:'',is_bestseller:0,on_sale:false,stock:'',description:'',image_url:'',images:['','','',''],is_active:true,unit:'none',unit_value:'',colors:'',sizes:'',has_colors:false,has_sizes:false}); setNotice('Product updated');
      requestFocus(`#pf-row-${id}`, null, 'center'); 
    }catch(err){setNotice(err.message)}
  }

  function startEdit(p){
    setEditingId(p.id);
    const extra = getProductImages(p).slice(1); // skip main image, keep extras
    setProdForm({
      name:p.name,
      category:p.category||'Tech',
      unit: p.unit || 'none',
      unit_value: p.unit_value || '',
      price:String(p.price),
      is_bestseller: p.is_bestseller || 0,
      sale_price: p.sale_price?String(p.sale_price):'',
      colors: p.colors || '',
      has_colors: !!(p.colors),
      sizes: p.sizes || '',
      has_sizes: !!(p.sizes),
      on_sale: !!p.on_sale,
      stock:String(p.stock),
      description:p.description,
      image_url:p.image_url,
      images: [...extra, '','','',''].slice(0,4), // fill up to 4 slots
      is_active: p.is_active ?? true
    });
    setAdminTab('products');
    requestFocus('#pf-form', '#pf-name');
  }

  // Hold to confirm - no confirm() popup
  async function deleteProduct(id){
    try{ await api(`/admin/products/${id}`,{method:'DELETE'}); setProducts(old=>old.filter(x=>x.id!==id)); setNotice('Product deleted'); }catch(err){setNotice(err.message)}
  }
  async function toggleStock(p){
    try{
      const payload = isOutOfStock(p) ? {...p, is_active:true, stock:10} : {...p, is_active:false, stock:0};
      const updated = await api(`/admin/products/${p.id}`,{method:'PUT', body:JSON.stringify(payload)});
      setProducts(old=>old.map(x=>x.id===p.id?updated:x));
      setNotice(isOutOfStock(p) ? 'Product back in stock' : 'Marked out of stock');
    }catch(e){ setNotice(e.message); }
  }
  async function quickSaleToggle(p){
    try{
      const payload = {...p, on_sale: !p.on_sale};
      if(!payload.sale_price) payload.sale_price = Math.round(Number(p.price)*0.8);
      const updated = await api(`/admin/products/${p.id}`,{method:'PUT', body:JSON.stringify(payload)});
      setProducts(old=>old.map(x=>x.id===p.id?updated:x));
    }catch(e){ setNotice(e.message); }
  }


  async function loadCategories(){
  try {
    const rows = await api('/categories');
    if (Array.isArray(rows)) setCategories(rows);
  } catch {}
  }

 async function showAdmin(){
   setAdminLoading(true);
   try{
     const ordersData=await api('/admin/orders');
     setAdminOrders(ordersData);
     await loadCategories();
     try{ const rev = await api('/admin/reviews'); setAdminReviews(rev); }catch{ setAdminReviews([]); }
     try{
       const usersData=await api('/admin/users');
       setAdminUsers(usersData);
     }catch{ setAdminUsers([]); }
     setAdminOpen(true);
     setAdminTab('dashboard');
   }catch(e){setNotice(e.message);}
   finally{
     setTimeout(() => setAdminLoading(false), 400);
   }
 }

 async function updateStatus(id,status){
   if(status==='cancelled'){ setCancelModal(id); return; }
   const safeStatus = toSafeStatus(status);
   try{
     await api(`/admin/orders/${id}/status`,{method:'PATCH',body:JSON.stringify({status: safeStatus})});
     setAdminOrders(old=>old.map(o=>o.id===id?{...o,status: safeStatus, delivery_status: safeStatus.charAt(0).toUpperCase()+safeStatus.slice(1)}:o));
     setNotice(`Order #${id} updated to ${safeStatus}`);
   }catch(e){
     // fallback try refund endpoint if refund
     if(safeStatus==='refunded'){
       try{
         await api(`/admin/orders/${id}/refund`,{method:'POST', body:JSON.stringify({reason:'Admin refund'})});
         setAdminOrders(old=>old.map(o=>o.id===id?{...o,status:'refunded', payment_status:'refunded'}:o));
         setNotice(`Order #${id} refunded`);
         return;
       }catch{}
     }
     setNotice(`⚠️ ${e.message} (Hint: run fix_status_enum.sql)`);
   }
 }
 async function confirmCancel(){
   if(!cancelModal) return;
   if(!cancelReason.trim()){ setNotice('Please provide a reason for cancelling'); return; }
   try{
     await api(`/admin/orders/${cancelModal}/status`,{method:'PATCH',body:JSON.stringify({status:'cancelled', cancel_reason: cancelReason})});
     setAdminOrders(old=>old.map(o=>o.id===cancelModal?{...o,status:'cancelled', delivery_status:'Cancelled', cancel_reason: cancelReason}:o));
     setNotice(`Order #${cancelModal} cancelled. Reason: ${cancelReason}`);
     setCancelModal(null); setCancelReason('');
   }catch(e){ setNotice(e.message); }
 }
 // Hold to confirm - marks as refunded; you still refund via the PayFast dashboard
 async function issueRefund(id){
   try{
     await api(`/admin/orders/${id}/refund`,{method:'POST', body:JSON.stringify({reason:'Admin refund'})});
     setAdminOrders(old=>old.map(o=>o.id===id?{...o,status:'refunded', payment_status:'refunded'}:o));
     setNotice(`Order #${id} refunded - remember to refund via the PayFast dashboard`);
   }catch(e){
     try{
       await api(`/admin/orders/${id}/status`,{method:'PATCH',body:JSON.stringify({status:'refunded'})});
       setAdminOrders(old=>old.map(o=>o.id===id?{...o,status:'refunded', payment_status:'refunded'}:o));
       setNotice(`Order #${id} marked as refunded (manual refund in PayFast)`);
     }catch(err){ setNotice(`⚠️ ${err.message}`); }
   }
 }
 async function blockUser(u){
   const action = u.is_blocked ? 'unblock' : 'block';
   if(!confirm(`${action.toUpperCase()} ${u.email}?`)) return;
   try{
     await api(`/admin/users/${u.id}/${action}`,{method:'PATCH'});
     setAdminUsers(old=>old.map(x=>x.id===u.id?{...x, is_blocked: !x.is_blocked}:x));
     setNotice(`${u.email} ${action}ed`);
   }catch(e){ setNotice(e.message); }
 }
 async function makeAdmin(u){
   const newRole = u.role==='admin' ? 'customer' : 'admin';
   if(!confirm(`Make ${u.email} ${newRole}?`)) return;
   try{
     await api(`/admin/users/${u.id}/role`,{method:'PATCH', body:JSON.stringify({role:newRole})});
     setAdminUsers(old=>old.map(x=>x.id===u.id?{...x, role:newRole}:x));
     setNotice(`${u.email} is now ${newRole}`);
   }catch(e){ setNotice(e.message); }
 }
 function messageUser(u){
   const msg = prompt(`Message to ${u.email} / ${u.phone||''}:`, `Hi ${u.name||''}, regarding your order...`);
   if(!msg) return;
   const wa = u.phone ? `https://wa.me/${String(u.phone).replace(/[^0-9]/g,'').replace(/^0/,'27')}?text=${encodeURIComponent(msg)}` : null;
   if(wa && confirm('Open WhatsApp?')) window.open(wa, '_blank');
   else window.location.href = `mailto:${u.email}?subject=Urban Cart - Your Order&body=${encodeURIComponent(msg)}`;
 }
 // saveTrackingUpdate never writes a human label to the status column
 async function saveTrackingUpdate(){
   if(!editingOrder) return;
   setBusy(true);
   const mappedStatus = STATUS_MAP[editData.delivery_status] || toSafeStatus(editData.delivery_status);
   const bodyForTracking = {
     delivery_status: editData.delivery_status,
     delivery_status_code: mappedStatus,
     current_location: editData.current_location,
     eta: editData.eta,
     tracking_note: editData.tracking_note,
     status: mappedStatus // server should ignore for tracking-only endpoint
   };
   const bodyForStatus = {
     delivery_status: editData.delivery_status,
     current_location: editData.current_location,
     eta: editData.eta,
     tracking_note: editData.tracking_note,
     status: mappedStatus
   };
   try{
     // Try dedicated tracking endpoint first (safe, never touches status ENUM with label)
     try{
       await api(`/admin/orders/${editingOrder.id}/tracking`,{method:'PUT', body:JSON.stringify(bodyForTracking)});
       setNotice(`Tracking updated for Order #${editingOrder.id} → ${editData.delivery_status} (mapped to ${mappedStatus})`);
       setEditingOrder(null);
       showAdmin();
       return;
     }catch(_e){
       await api(`/admin/orders/${editingOrder.id}`,{method:'PUT', body:JSON.stringify(bodyForStatus)});
       setNotice(`Tracking updated for Order #${editingOrder.id}`);
       setEditingOrder(null);
       showAdmin();
     }
   }catch(e){
     setNotice(`⚠️ ${e.message} — Tip: Check fix_status_enum.sql for DB ENUM fix`);
   } finally { setBusy(false); }
 }
 function printInvoice(o, type='invoice'){
   const getVariantLabel = (it) => {
  const parts = [];
  if(it.selected_size || it.selectedSize || it.size) parts.push(`Size: ${it.selected_size || it.selectedSize || it.size}`);
  if(it.selected_color || it.selectedColor || it.color) parts.push(`Colour: ${it.selected_color || it.selectedColor || it.color}`);
  if(it.unit && it.unit !== 'none' && it.unit !== 'size' && it.unit_value) parts.push(`${it.unit_value}${it.unit}`);
  return parts.length ? `<br/><span style="font-size:10px;color:#92400E;font-weight:700;">${parts.join(' | ')}</span>` : '';
};
const itemsHtml = (o.items||[]).map(it=>`<tr><td>${it.name}${getVariantLabel(it)}</td><td style="text-align:center">${it.quantity}</td><td style="text-align:right">${fmt(it.price)}</td><td style="text-align:right">${fmt(Number(it.price)*Number(it.quantity))}</td></tr>`).join('');

   const html = `
   <html><head>
   <link rel="icon" type="image/png" href="/favicon.png" />
    <link rel="icon" type="image/png" href="${LOGO}" />
    <title>${type.toUpperCase()} #${o.id}</title>
      <style>body{font-family:monospace;padding:32px;color:#121212}h1{font-family:Anton,sans-serif;font-size:32px;margin:0} table{width:100%;border-collapse:collapse;margin-top:16px} td,th{border:1px solid #121212;padding:8px;font-size:12px} .head{display:flex;justify-content:space-between;border-bottom:3px solid #121212;padding-bottom:12px}</style>
      </head><body>
      <div class="head"><div><h1>URBAN CART</h1><small>Ellisras — Lephalale — SA<br/>PayFast Secure</small></div><div style="text-align:right"><b>${type.toUpperCase()}</b><br/>#${o.id}<br/>${new Date(o.created_at).toLocaleDateString()}<br/>${o.status.toUpperCase()} / ${(o.payment_status||'paid').toUpperCase()}</div></div>
      <div style="display:flex;gap:40px;margin-top:20px"><div><b>BILL TO:</b><br/>${o.customer_name||o.full_name}<br/>${o.email}<br/>${o.phone}<br/>${o.delivery_address||o.address}<br/>${o.province}, ${o.postal_code}</div><div><b>${type==='invoice'?'SHIP TO:':'DELIVERY:'}</b><br/>${o.delivery_address||o.address}<br/>${o.province}<br/>Courier: ${o.current_location||'Warehouse Lephalale'}<br/>ETA: ${o.eta||'2-3 days'}</div></div>
      <table><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>${itemsHtml}</tbody><tfoot><tr><td colspan="3" style="text-align:right"><b>TOTAL</b></td><td style="text-align:right"><b>${fmt(o.total)}</b></td></tr></tfoot></table>
      ${type==='delivery' ? `<div style="margin-top:40px;border:2px dashed #121212;padding:16px"><b>DELIVERY NOTE:</b><br/>Order #${o.id} — Handle with care. Customer phone: ${o.phone}. Signature required. ${o.cancel_reason?'<br/>NOTE: '+o.cancel_reason:''}</div>` : ''}
      <p style="font-size:10px;margin-top:32px">Generated by Urban Cart Admin — ${new Date().toLocaleString()}</p>
   </body></html>`;
   printDoc(html);
 }

 const filteredOrders = useMemo(()=>{
   if(orderFilter==='all') return adminOrders;
   if(orderFilter==='new') return adminOrders.filter(o=>['pending','paid'].includes(o.status) && (Date.now() - new Date(o.created_at).getTime()) < 1000*60*60*24);
   if(orderFilter==='paid') return adminOrders.filter(o=>o.payment_status==='paid' || o.status==='paid');
   if(orderFilter==='failed') return adminOrders.filter(o=>o.payment_status==='failed');
   if(orderFilter==='cancelled') return adminOrders.filter(o=>o.status==='cancelled');
   return adminOrders.filter(o=>o.status===orderFilter);
 },[adminOrders, orderFilter]);

 const filteredUsers = useMemo(()=>{
   if(!userSearch) return adminUsers;
   return adminUsers.filter(u=> `${u.name} ${u.email} ${u.phone||''}`.toLowerCase().includes(userSearch.toLowerCase()));
 },[adminUsers, userSearch]);

 function resetProdForm(){
   setEditingId(null);
   setProdForm({name:'',category:'Tech',price:'',sale_price:'',is_bestseller:0,on_sale:false,stock:'',description:'',image_url:'',images:['','','',''],is_active:true,unit:'none',unit_value:'',colors:'',sizes:'',has_colors:false,has_sizes:false});
 }
 const overlayCalm = cartOpens.current > 3 ? ' calm' : '';
 const shownReviews = reviews.slice(0, Math.min(reviewsShown, REVIEWS_MAX));
 const canMoreReviews = reviews.length > shownReviews.length && shownReviews.length < REVIEWS_MAX;
 const pImages = selectedProduct ? getProductImages(selectedProduct) : [];

 // One card, used on Home and in the Full Index
 const renderCard = (p,i,allMode)=>(
  <article key={p.id} data-pid={p.id} className={(!allMode && p.is_bestseller)?'card big':'card'} onClick={(e)=>openProduct(p,e)} onPointerEnter={()=>prefetchReviews(p)} onTouchStart={()=>prefetchReviews(p)} style={{opacity: isOutOfStock(p)?0.55:1, '--i': Math.min(i,12)}}>
    <div className="card-img"><img src={p.image_url} alt={p.name} loading="lazy"/>
      <span className="tag" style={{background: isOutOfStock(p)?'#ff3b30': p.on_sale?'#F59E0B':undefined, color: isOutOfStock(p)||p.on_sale?'#fff':undefined}}>{isOutOfStock(p)?'OUT OF STOCK': p.is_bestseller?'BESTSELLER': p.on_sale?'SALE':p.category}</span>
      <HeartButton className="card-heart" active={wishlist.includes(p.id)} onToggle={()=>toggleWish(p)} />
      <button className={`add${justAdded===p.id?' done':''}`} aria-label={`Add ${p.name} to bag`} onClick={e=>{e.stopPropagation();
        const needsSize = p.unit === 'size';
        const needsColor = !!p.colors;
        if(needsSize || needsColor){
          openProduct(p);
          setNotice(`Please select ${needsSize ? 'a size' : ''}${needsSize && needsColor ? ' and ' : ''}${needsColor ? 'a colour' : ''} for ${p.name}`);
        } else {
          add(p);
        }
      }} disabled={isOutOfStock(p)}><IconSwap a={<Plus size={16}/>} b={<Check size={16}/>} swapped={justAdded===p.id}/></button>
    </div>
    <div className="card-info"><div><h3><a href={`/?p=${p.id}`} onClick={e=>e.preventDefault()}>{p.name}</a></h3><small>{p.category}</small></div>
      <div style={{textAlign:'right', lineHeight:1.2}}>{p.on_sale?<>
        <small style={{fontSize:9, fontWeight:700, opacity:.6}}>WAS <span style={{textDecoration:'line-through'}}>{fmt(p.price)}</span></small><br/>
        <small style={{fontSize:9, fontWeight:700, color:'#92400E'}}>NOW</small> <b style={{color:'#92400E'}}>{fmt(effectivePrice(p))}</b></>:<>
        <small style={{fontSize:9, fontWeight:700, opacity:.6}}>PRICE</small><br/><b>{fmt(p.price)}</b></>}</div></div>
  </article>
 );

 const filterBar = (
  <FilterBar options={categoryOptions} value={category} onChange={pickCategory}
    savedOnly={savedOnly} onToggleSaved={()=>setSavedOnly(s=>!s)} savedCount={savedCount}
    sort={indexSort} onSort={setIndexSort} count={showAll ? visibleAll.length : visible.length} onReset={resetFilters}/>
 );

 return <div className={`app${staged?' staged':''}${selectedProduct?' on-product':''}`}>
  <TopLoader active={adminLoading} />
  <TopLoader active={loading || busy || redirecting} />
  <RedirectOverlay active={redirecting} />
  <div className="ticker" role="marquee" aria-label="Free delivery over R1,000. Secure PayFast. Curated in SA. Everyday elevated.">
  <div className="ticker-track">
    <span>● FREE DELIVERY OVER R1,000 &nbsp;●&nbsp; SECURE PAYFAST &nbsp;●&nbsp; EVERYDAY ELEVATED &nbsp;●&nbsp; CURATED IN SA</span>
  </div>
  </div>
  <header className={`header${searchOpen?' search-open':''}`}>
    <div className="header-left">
      <button className="icon-btn mobile-only" onClick={()=>setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen}><Menu size={20}/></button>
      <a className="brand" href="/" onClick={e=>{e.preventDefault(); handleHome();}} aria-label="Urban Cart home">
        <img src={LOGO} alt="" className="brand-logo" />
        <span className="brand-name">URBAN CART <i>®</i></span>
      </a>
      <nav className={menuOpen?'nav open':'nav'} aria-label="Main menu">
        <div className="nav-brand"><img src={LOGO} alt="Urban Cart logo"/><span>URBAN CART</span></div>
        <button className="nav-close" onClick={()=>setMenuOpen(false)} aria-label="Close menu"><X size={24}/></button>
        <a href="/" onClick={e=>{e.preventDefault(); handleHome();}}><HomeIcon size={20} className="nav-ico"/> HOME</a>
        <a href="/?view=index" onClick={e=>{e.preventDefault(); handleViewEverything();}}><LayoutGrid size={20} className="nav-ico"/> INDEX</a>
        <a href="/?view=index" onClick={e=>{e.preventDefault(); openSaved();}}><Heart size={20} className="nav-ico"/> SAVED <b className="nav-count">{savedCount}</b></a>
        {hasOrders && <a href="/?view=track" onClick={e=>{e.preventDefault(); openTrack();}}><Truck size={20} className="nav-ico"/> TRACK ORDER</a>}
        <a href="#story" onClick={()=>setMenuOpen(false)}><FileText size={20} className="nav-ico"/> MANIFESTO</a>
        <a href="#" onClick={e=>{e.preventDefault(); setMenuOpen(false); openCart();}}><ShoppingBag size={20} className="nav-ico"/> BAG <b className="nav-count">{count}</b></a>
      </nav>
    </div>
    <div className="header-right">
      <SearchBox value={search} onChange={handleSearchChange} onSubmit={submitSearch} products={products}
        onPick={pickSearchResult} mobileOpen={searchOpen} onMobileClose={()=>setSearchOpen(false)} />
      <button className="circle-btn mobile-search-btn" onClick={()=>setSearchOpen(true)} aria-label="Search" title="Search"><Search size={16}/></button>
      <button className="circle-btn" onClick={()=>setAccountOpen(true)} aria-label="Account" title="Account"><UserRound size={16}/></button>
      <button className="bag-pill" onClick={openCart} aria-label={`Open bag, ${count} items`}><ShoppingBag size={14}/> <span className="bag-word">BAG</span> <b key={count} className="bump">{count}</b></button>
    </div>
  </header>
  <main tabIndex={-1} style={{outline:'none'}}>
    {activeTab==='track' ? (
      <section className="shop">
        <BackBar onBack={()=>goBack(handleHome)} crumbs={[{label:'HOME', onClick:handleHome},{label:'MY ORDERS'}]}/>
        <div className="shop-head"><h2>MY ORDERS & TRACKING</h2><button className="btn-ghost" onClick={handleHome}>BACK TO SHOP</button></div>
        {!trackingOrders.length && <div className="empty">No orders yet - <button onClick={handleHome}>Start shopping</button></div>}
        {[...trackingOrders].sort((a,b)=> new Date(b.created_at) - new Date(a.created_at)).map(o=>(
          <div key={o.id} className="order-card">
            <div className="order-card-head">
              <b>Order #{o.id} - {fmt(o.total)} - <span style={{background: o.status==='cancelled' ? '#ff3b30' : o.payment_status==='failed' ? '#F59E0B' : '#121212', color:'#fff', padding:'2px 8px', borderRadius:999}}>{o.cancel_reason ? `Cancelled: ${o.cancel_reason}` : (o.payment_status ? `${o.payment_status.toUpperCase()} / ` : '') + (o.delivery_status || o.status)}</span></b>
              <span style={{fontSize:11}}>{new Date(o.created_at).toLocaleDateString()} • {o.province} {o.postal_code}</span>
            </div>
            <div style={{padding:14}}>
              <TrackProgress order={o} />
              <p style={{fontSize:12}}><MapPin size={12} style={{display:'inline'}}/> <b>Deliver to:</b> {o.delivery_address}, {o.province}, {o.postal_code}</p>
              <p style={{fontSize:12}}><Truck size={12} style={{display:'inline'}}/> <b>Current:</b> {o.current_location} | <Clock size={12} style={{display:'inline'}}/> <b>ETA:</b> {o.eta}</p>
              <div style={{marginTop:14, borderLeft:'3px solid #121212', paddingLeft:14}}>
                {(o.tracking_history||[]).map((h,i)=>(
                  <div key={i} style={{marginBottom:12, position:'relative'}}>
                    <div style={{width:12, height:12, background:'#121212', position:'absolute', left:-21, top:3, borderRadius:'50%'}}></div>
                    <b style={{fontSize:13}}>{h.status}</b> <span style={{fontSize:10, opacity:.6, marginLeft:6}}>{new Date(h.time).toLocaleString()}</span>
                    <p style={{fontSize:11, margin:'4px 0'}}>{h.location} {h.eta ? ` - ETA: ${h.eta}`:''}</p>
                    {h.note && <p style={{fontSize:11, fontStyle:'italic', background:'#fff', border:'1px dashed #121212', borderRadius:10, padding:6, margin:'4px 0 0'}}>"{h.note}"</p>}
                  </div>
                ))}
              </div>
              <div style={{marginTop:14}}>
                {o.items?.map((it, idx)=><div key={idx} style={{fontSize:11, borderTop:'1px solid #ddd', padding:'8px 0', display:'flex', gap:8, alignItems:'center'}}>
                <img src={it.image_url || it.image} alt="" style={{width:48,height:48,objectFit:'cover', border:'1px solid #121212', borderRadius:10}}/><span>{it.name} {it.selected_size ? `(Size: ${it.selected_size})` : ''} {it.selected_color ? `(Colour: ${it.selected_color})` : ''} x {it.quantity} - {fmt(it.price)}</span></div>)}
              </div>
              <div style={{marginTop:12, display:'flex', gap:8, flexWrap:'wrap'}}>
                <button className="btn-ghost" style={{height:36, fontSize:11}} onClick={()=>printInvoice(o,'invoice')}><Printer size={12}/> INVOICE</button>
                <button className="btn-ghost" style={{height:36, fontSize:11}} onClick={()=>printInvoice(o,'delivery')}><FileText size={12}/> DELIVERY NOTE</button>
              </div>
            </div>
          </div>
        ))}
      </section>
        ) : selectedProduct ? (
          <>
          <BackBar onBack={()=>goBack(handleViewEverything)} crumbs={[{label:'HOME', onClick:handleHome},{label:'INDEX', onClick:handleViewEverything},{label:selectedProduct.name}]}/>
          <div className="product-view">
            <div className="product-view-left">
              <Gallery images={pImages} name={selectedProduct.name} onZoom={setLightboxIdx}
                badge={selectedProduct.is_bestseller ? <span className="gal-badge">BESTSELLER</span> : null}/>
              <div className="gallery-meta"><span>{selectedProduct.category} {selectedProduct.on_sale && <b className="sale-chip">SALE</b>}</span><span>{isOutOfStock(selectedProduct) ? 'OUT OF STOCK' : `${selectedProduct.stock} IN STOCK`}</span></div>
            </div>
        <div className="product-view-right">
          <div className="pv-top">
            <span className="pv-cat">{selectedProduct.category}</span>
            <HeartButton size={20} className="pv-heart" active={wishlist.includes(selectedProduct.id)} onToggle={()=>toggleWish(selectedProduct)} />
          </div>
          <h1>{selectedProduct.name}</h1>
          <p className="desc">{selectedProduct.description}</p>
          <div className="price-row" style={{flexDirection:'column', alignItems:'flex-start', gap:4}}>
            {selectedProduct.on_sale ? <>
              <span style={{fontSize:11, fontWeight:700, letterSpacing:1, opacity:.6}}>WAS <span style={{textDecoration:'line-through'}}>{fmt(selectedProduct.price)}</span></span>
              <span style={{fontSize:11, fontWeight:700, letterSpacing:1, color:'#92400E'}}>NOW <strong style={{fontSize:22, color:'#92400E'}}>{fmt(effectivePrice(selectedProduct))}</strong></span>
            </> : <>
              <span style={{fontSize:11, fontWeight:700, letterSpacing:1}}>PRICE</span>
              <strong style={{fontSize:22}}>{fmt(effectivePrice(selectedProduct))}</strong>
            </>}
            <span style={{fontSize:11}}>ZAR • VAT INCL. {selectedProduct.on_sale && <span style={{background:'#F59E0B', color:'#fff', padding:'2px 8px', marginLeft:6, borderRadius:999}}>SAVE {fmt(Number(selectedProduct.price) - Number(effectivePrice(selectedProduct)))}</span>}</span>
          </div>
            {selectedProduct.unit === 'size' && (
              <div id="size-picker" style={{margin:'16px 0'}}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}>
                  <label style={{fontSize:11,fontWeight:700,letterSpacing:1}}>SELECT SIZE *</label>
                  {selectedSize && <span style={{fontSize:11,fontWeight:700,background:'#121212',color:'#fff',padding:'2px 10px',borderRadius:999}}>SELECTED: {selectedSize}</span>}
                </div>
                <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
                  {(selectedProduct.unit_value || 'S,M,L,XL,XXL').split(',').map(s=>{
                    const size = s.trim();
                    return (
                      <button key={size} type="button" onClick={()=>{ setSelectedSize(size); setVariantError(''); }}
                        style={{minWidth:48,height:44,padding:'0 14px',borderRadius:12,border:selectedSize===size?'3px solid #121212':'2px solid #121212',background:selectedSize===size?'#121212':'#FFFCF8',color:selectedSize===size?'#fff':'#121212',fontSize:12,fontWeight:700,cursor:'pointer'}}>
                        {size}
                      </button>
                    )
                  })}
                </div>
                {variantError && <p style={{fontSize:11,color:'#92400E',marginTop:6,fontWeight:700}}>{variantError}</p>}
              </div>
            )}

          {selectedProduct.colors && (
            <div id="colour-picker" style={{margin:'16px 0'}}>
              <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}>
                <label style={{fontSize:11,fontWeight:700,letterSpacing:1}}>SELECT COLOUR *</label>
                {selectedColor && <span style={{fontSize:11,fontWeight:700,background:'#121212',color:'#fff',padding:'2px 10px',borderRadius:999}}>SELECTED: {selectedColor}</span>}
              </div>
              <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
                {selectedProduct.colors.split(',').map(c=>{
                  const col = c.trim();
                  return (
                    <button key={col} type="button" onClick={()=>{ setSelectedColor(col); setVariantError(''); }}
                      style={{display:'flex',alignItems:'center',gap:6,height:44,padding:'0 14px',borderRadius:12,border:selectedColor===col?'3px solid #121212':'2px solid #121212',background:selectedColor===col?'#121212':'#FFFCF8',color:selectedColor===col?'#fff':'#121212',fontSize:12,fontWeight:700,cursor:'pointer'}}>
                      <span style={{width:18,height:18,borderRadius:'50%',background:col.toLowerCase(),border:'1px solid #999',display:'inline-block'}} />
                      {col}
                    </button>
                  )
                })}
              </div>
              {variantError && <p style={{fontSize:11,color:'#92400E',marginTop:6,fontWeight:700}}>{variantError}</p>}
            </div>
          )}

          <div className="buy-row">
            <button className={`btn-black magnetic${justAdded===selectedProduct.id?' btn-confirmed':''}`} disabled={isOutOfStock(selectedProduct)} onClick={()=>{
              if(selectedProduct.unit==='size' && !selectedSize){
              setVariantError('⚠ Please select a size first');
                return;
              }
              if(selectedProduct.colors && !selectedColor){
                setVariantError('⚠ Please select a colour first');
                return;
              }
              add({...selectedProduct, selectedSize: selectedProduct.unit==='size' ? selectedSize : '', selectedColor: selectedProduct.colors ? selectedColor : ''});
            }} style={{opacity: isOutOfStock(selectedProduct)?0.4:1}}>
              <span className="btn-label">
                {isOutOfStock(selectedProduct)
                  ? 'OUT OF STOCK'
                  : justAdded===selectedProduct.id
                    ? <>ADDED TO BAG <svg className="draw-check" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg></>
                    : <>ADD TO BAG — {fmt(effectivePrice(selectedProduct))} <ArrowUpRight size={16}/></>}
              </span>
            </button>
            <button className="btn-ghost" onClick={openCart}>View bag ({count})</button>
          </div>

          {/* MINI ACCESSORIES - under checkout */}
            {products.filter(p => p.id !== selectedProduct.id && p.category?.toLowerCase() === 'accessories').length > 0 && (
              <div style={{marginTop:14, borderTop:'1px solid #E5DDD0', paddingTop:10}}>
                <div style={{fontSize:9, fontWeight:800, letterSpacing:1.2, opacity:0.55, marginBottom:8}}>COMPLETE IT — ACCESSORIES</div>
                <div style={{display:'flex', flexDirection:'column', gap:6}}>
                  {products.filter(p => p.id !== selectedProduct.id && p.category?.toLowerCase() === 'accessories').slice(0, 3).map(p => {
                    const img = getProductImages(p)[0] || p.image_url;
                    return (
                      <div key={p.id} style={{display:'flex', alignItems:'center', gap:8, cursor:'pointer'}} onPointerEnter={()=>prefetchReviews(p)} onClick={()=>openProduct(p)}>
                        <img src={img} alt={p.name} style={{width:36, height:36, objectFit:'cover', border:'1px solid #121212', borderRadius:8, flexShrink:0}} />
                        <div style={{flex:1, minWidth:0}}>
                          <div style={{fontSize:11, fontWeight:700, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}>{p.name}</div>
                          <div style={{fontSize:11, opacity:0.7}}>{fmt(effectivePrice(p))}</div>
                        </div>
                        <button onClick={(e)=>{ e.stopPropagation(); add(p); }} style={{fontSize:10, fontWeight:800, background:'#121212', color:'#fff', border:'none', borderRadius:999, padding:'7px 12px', cursor:'pointer', flexShrink:0}}>+ ADD</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          {/* ===== REVIEWS (capped: 3 at first, "show more" up to 12) ===== */}
          <div className="reviews">
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:6}}>
              <h3 style={{fontFamily:'Anton, sans-serif', fontSize:'clamp(16px, 4vw, 18px)', margin:0, letterSpacing:1, fontWeight:400}}>
                REVIEWS ({reviews.length})
              </h3>
              {reviews.length > 0 && (
                <span style={{fontSize:12, fontWeight:800, whiteSpace:'nowrap'}}>
                  ⭐ {(reviews.reduce((s,r)=>s+Number(r.rating),0)/reviews.length).toFixed(1)} / 5
                </span>
              )}
            </div>

            {/* LEAVE A REVIEW */}
            {user ? (
              <form className="review-form" onSubmit={async(e)=>{
                e.preventDefault();
                if(!reviewComment.trim()){ setReviewMsg('Please write a comment'); return; }
                try{
                  const saved = await api('/reviews',{method:'POST', body:JSON.stringify({
                    product_id: selectedProduct.id,
                    rating: reviewRating,
                    comment: reviewComment
                  })});
                  setReviews(old=>[saved, ...old]);
                  setReviewComment(''); setReviewRating(5);
                  setReviewMsg('✅ Thanks! Your review is live.');
                }catch(err){ setReviewMsg('❌ '+err.message); }
              }}>
                <b style={{fontSize:12}}>LEAVE A REVIEW</b>
                <div style={{display:'flex', gap:4, flexWrap:'wrap', alignItems:'center'}}>
                  {[1,2,3,4,5].map(n=>(
                    <button key={n} type="button" aria-label={`${n} star${n>1?'s':''}`} onClick={()=>setReviewRating(n)} style={{fontSize:24, background:'none', border:'none', cursor:'pointer', padding:0, lineHeight:1}}>
                      {n <= reviewRating ? '⭐' : '☆'}
                    </button>
                  ))}
                  <span style={{fontSize:12, fontWeight:700, marginLeft:6, alignSelf:'center'}}>{reviewRating} / 5</span>
                </div>
                <textarea required value={reviewComment} onChange={e=>setReviewComment(e.target.value)} maxLength={1000} placeholder="What did you think of this product? Fit, quality, delivery..." />
                <button className="btn-black" type="submit" style={{height:40, fontSize:12}}>POST REVIEW</button>
                {reviewMsg && <div style={{fontSize:11, fontWeight:700}}>{reviewMsg}</div>}
              </form>
            ) : (
              <div className="review-signin">
                Please <button onClick={()=>setAccountOpen(true)} style={{background:'none', border:'none', textDecoration:'underline', fontWeight:800, cursor:'pointer'}}>sign in</button> to leave a review.
              </div>
            )}

            {/* REVIEW LIST */}
            <div style={{marginTop:14, display:'flex', flexDirection:'column', gap:10}}>
              {!reviews.length && <p style={{fontSize:12, opacity:.6}}>No reviews yet — be the first to review this product.</p>}
              {shownReviews.map(r=>(
                <div key={r.id} className="review-item">
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:6}}>
                    <b style={{fontSize:12}}>{r.customer_name}</b>
                    <span style={{fontSize:11}}>{'⭐'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</span>
                  </div>
                  <p style={{fontSize:13, margin:'6px 0 4px', lineHeight:1.5}}>{r.comment}</p>
                  <small style={{fontSize:10, opacity:.6}}>{new Date(r.created_at).toLocaleDateString('en-ZA', {day:'numeric', month:'short', year:'numeric'})}</small>
                </div>
              ))}
              {canMoreReviews && (
                <button type="button" className="btn-ghost full" onClick={()=>setReviewsShown(n=>Math.min(n+REVIEWS_STEP, REVIEWS_MAX))}>
                  SHOW MORE REVIEWS ({Math.min(reviews.length, REVIEWS_MAX) - shownReviews.length} more) <ChevronDown size={14}/>
                </button>
              )}
              {reviews.length > REVIEWS_MAX && shownReviews.length >= REVIEWS_MAX && (
                <p style={{fontSize:11, opacity:.6, textAlign:'center', margin:0}}>Showing the {REVIEWS_MAX} most recent of {reviews.length} reviews.</p>
              )}
            </div>
          </div>

          <div className="micro-badges">
            <span><Truck size={14}/> 1-2 DAY DELIVERY</span>
            <span><ShieldCheck size={14}/> PAYFAST SECURE</span>
            <span><RotateCcw size={14}/> 5-DAY RETURNS</span>
          </div>
        </div>
      </div>
      {/* YOU MIGHT LIKE */}
  <div className="more-like">
  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:6, marginBottom:12}}>
    <h3 style={{fontFamily:'Anton, sans-serif', fontSize:'clamp(16px, 4vw, 22px)', margin:0, letterSpacing:1, fontWeight:400}}>YOU MIGHT LIKE</h3>
    <button type="button" className="view-all" onClick={handleViewEverything}>SEE THE FULL INDEX <ArrowUpRight size={13}/></button>
  </div>
  <div className="you-might-like-grid">
            {(() => {
              const sameCat = products.filter(p => p.id !== selectedProduct.id && p.category === selectedProduct.category);
              const others = products.filter(p => p.id !== selectedProduct.id && p.category !== selectedProduct.category);
              const picks = [...sameCat, ...others].slice(0, 4);
              return picks.map(p => {
                const imgs = getProductImages(p);
                return (
                  <div key={p.id} className="mini-product" onPointerEnter={()=>prefetchReviews(p)} onClick={()=>openProduct(p)}>
                    <div style={{aspectRatio:'1/1', overflow:'hidden', background:'#EDE7DF'}}>
                      <img src={imgs[0]} alt={p.name} style={{width:'100%', height:'100%', objectFit:'cover', display:'block'}} />
                    </div>
                    <div style={{padding:8}}>
                      <div style={{fontSize:11, fontWeight:700, textTransform:'uppercase', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}>{p.name}</div>
                      <div style={{fontSize:10, opacity:0.6, margin:'2px 0 4px'}}>{p.category}</div>
                      <div style={{display:'flex', alignItems:'center', gap:5, flexWrap:'wrap'}}>
                        {p.on_sale && <span style={{fontSize:10, textDecoration:'line-through', opacity:0.5}}>{fmt(p.price)}</span>}
                        <strong style={{fontSize:13}}>{fmt(effectivePrice(p))}</strong>
                        {p.on_sale && <span style={{fontSize:8, background:'#F59E0B', color:'#000', padding:'2px 6px', borderRadius:999, fontWeight:800}}>SAVE {fmt(Number(p.price) - Number(effectivePrice(p)))}</span>}
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
        </>
    ) : showAll ? (
      <section className="shop">
        <BackBar onBack={()=>goBack(handleHome)} crumbs={[{label:'HOME', onClick:handleHome},{label:'INDEX'}]}/>
        <div className="shop-head">
          <h2>FULL INDEX <span>({visibleAll.length})</span></h2>
        </div>

        {filterBar}

        {visibleAll.length===0 && (
          <div className="empty-state">
            {savedOnly ? 'Nothing saved yet — tap the heart on any product.' : search.trim() ? `No items match “${search.trim()}”.` : `No items in ${category} — try another filter.`}
            <button type="button" className="btn-ghost" onClick={()=>{ setSearch(''); resetFilters(); }}>CLEAR FILTERS</button>
          </div>
        )}

        <div className="grid all-mode">
          {visibleAll.map((p,i)=>renderCard(p,i,true))}
        </div>
      </section>
    ) : (
      <>
        <section className="hero-grid hero-min">
          {/* The video sits at the very back; the header glass floats over it */}
          <video className="hero-video" autoPlay muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1} poster="https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=1600&q=80">
            <source src="https://videos.pexels.com/video-files/18069234/18069234-uhd_1440_1440_24fps.mp4" type="video/mp4"/>
          </video>
          <div className="hero-shade" aria-hidden="true"/>
          <div className="hero-manifesto">
            <h1 className="reveal-h1" aria-label="Find your kind of good."><span className="mask"><span>FIND</span></span><span className="mask"><span>YOUR</span></span><span className="mask"><span>KIND</span></span><span className="mask"><em>OF GOOD.</em></span></h1>
            <p className="hero-sub">Thirty things worth keeping. Curated in Ellisras, delivered in Lephalale.</p>
            <div className="hero-actions">
              <a href="/?view=index" onClick={e=>{e.preventDefault(); handleViewEverything();}} className="btn-black magnetic">SHOP THE INDEX <ArrowUpRight size={16}/></a>
            </div>
          </div>
        </section>
        <section id="shop" className="shop">
          <div className="shop-head">
            <h2>INDEX <span>({visible.length})</span></h2>
            <button className="view-all" onClick={handleViewEverything}>VIEW EVERYTHING <ArrowUpRight size={14}/></button>
          </div>
          {filterBar}
          {!loading&&!visible.length&&<div className="empty-state">{savedOnly ? 'Nothing saved yet — tap the heart on any product.' : search.trim() ? `NO RESULTS FOR “${search.trim()}”` : 'Nothing here yet.'} <button type="button" className="btn-ghost" onClick={()=>{setSearch(''); resetFilters();}}>CLEAR</button></div>}
          <div className="grid">
            {loading && [0,1,2,3,4,5].map(n=><SkeletonCard key={`sk${n}`}/>)}
            {!loading && visible.map((p,i)=>renderCard(p,i,false))}
          </div>
        </section>
        {recentProducts.length>0 && (
          <Reveal className="recent" as="section">
            <h3>RECENTLY VIEWED</h3>
            <div className="recent-row">
              {recentProducts.map(p=>(
                <button key={p.id} type="button" className="recent-card" onClick={()=>openProduct(p)}>
                  <img src={p.image_url} alt="" loading="lazy"/>
                  <span><b>{p.name}</b><small>{fmt(effectivePrice(p))}</small></span>
                </button>
              ))}
            </div>
          </Reveal>
        )}
        <section id="story" className="manifesto">
          <Reveal><h2>LESS NOISE.<br/>MORE<br/><em>MEANING.</em></h2></Reveal>
          <Reveal delay={120}><p>Urban Cart started with one question: what if we only sold things we'd keep?</p>
          <p>We don't do 10,000 products. We do 30 that matter. Tech that doesn't shout. Homeware that lasts. Everyday stuff that makes the day feel a little more considered.</p>
          <p>Proudly built in Ellisras. <i><s>Shipping everywhere in South Africa.</s></i></p><a onClick={()=>{setTermsTab('Terms of service'); setShowTerms(true);}} className="btn-outline" style={{cursor:'pointer'}}>READ OUR RULES <ArrowUpRight size={14}/></a></Reveal>
        </section>
      </>
    )}
  </main>
  <footer className="footer">
    <div className="foot-links">
      <a className="foot-btn" href='https://www.instagram.com/realurban_cart?mdxt=MTNhdm91Z3Jxb3E2Yw%3D%3D&utm_source=qr' target="_blank" rel="noopener noreferrer">
        <img height='20' width='40' src='https://logos-world.net/wp-content/uploads/2020/04/Instagram-icon-Logo-2016-present.png' alt='Instagram' />
        <span>Stay Updated: Instagram</span>
      </a>
      <a className="foot-btn" href='https://www.facebook.com/profile.php?id=61554440545838' target="_blank" rel="noopener noreferrer">
        <img height='20' width='40' src='https://www.svgrepo.com/show/489934/facebook.svg' alt='Facebook' />
        <span>Stay Updated: Facebook</span>
      </a>
    </div>

    <div className="foot-top">
      <span>© {new Date().getFullYear()} URBAN CART</span>
      <span>Ellisras — Lephalale — SA</span>
      <span>PayFast Secure • 1-2 Day Delivery</span>
    </div>
    <div className="foot-big">URBAN CART</div>
  </footer>

  <BackToTop lift={!!selectedProduct}/>

  {selectedProduct && lightboxIdx!==null && (
    <Lightbox images={pImages} index={Math.min(lightboxIdx, pImages.length-1)} name={selectedProduct.name} onClose={()=>setLightboxIdx(null)} onIndex={setLightboxIdx}/>
  )}

  {notice&&<div className="toast" role="status"><Check size={14}/>{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={12}/></button></div>}

  {cartOpen&&<div className={`overlay${overlayCalm}`} onMouseDown={e=>{if(e.target===e.currentTarget)setCartOpen(false)}}>
    <aside className="drawer">
      <div className="drawer-head"><h2>BAG ({count})</h2><button onClick={()=>setCartOpen(false)} aria-label="Close bag"><X size={16}/></button></div>
      {!cart.length?<div className="empty-bag"><ShoppingBag size={28}/><h3>Bag is empty.</h3><p>Go add some good stuff.</p><button className="btn-black" onClick={()=>setCartOpen(false)}>SHOP NOW</button></div>:
      <>
        <div className="cart-list" data-rubber>{cart.map(p=><div key={`${p.id}-${p.selectedSize||''}-${p.selectedColor||''}`} className="cart-item"><img src={p.image_url} alt={p.name}/><div>
          <h4>{p.name} {p.on_sale&&<span style={{background:'#F59E0B',fontSize:8,padding:'2px 6px',borderRadius:999}}>SALE</span>}</h4>
          {p.unit && p.unit !== 'none' && (
            p.unit === 'size' ? (
              <select value={p.selectedSize || ''} onChange={e=>changeSize(p.id, e.target.value, p.selectedColor, p.selectedSize)} style={{fontSize:11, padding:'4px 6px', border:'1px solid #121212', borderRadius:8, marginTop:4}}>
                {(p.unit_value || '').split(',').map(s => <option key={s.trim()} value={s.trim()}>{s.trim()}</option>)}
              </select>
            ) : (
              <div style={{fontSize:11, opacity:0.6}}>{p.unit_value}{p.unit} • {p.quantity * Number(p.unit_value || 0)}{p.unit} total</div>
            )
          )}
          {p.selectedColor && <div style={{fontSize:11, fontWeight:700, marginTop:4, display:'flex', alignItems:'center', gap:6}}><span style={{width:12,height:12,borderRadius:'50%',background:p.selectedColor.toLowerCase(),border:'1px solid #999',display:'inline-block'}} /> Colour: {p.selectedColor}</div>}
          {p.selectedSize && p.unit==='size' && <div style={{fontSize:11, opacity:.7}}>Size: {p.selectedSize}</div>}
          {p.on_sale ? <div style={{fontSize:11}}><span style={{opacity:.6}}>WAS <span style={{textDecoration:'line-through'}}>{fmt(p.original_price||p.price)}</span></span> <b style={{color:'#92400E'}}>NOW {fmt(effectivePrice(p))}</b></div> : <b>{fmt(effectivePrice(p))}</b>}<div className="qty"><button aria-label="Fewer" onClick={()=>changeQty(p.id,-1, p.selectedSize, p.selectedColor)}><Minus size={10}/></button><span>{p.quantity}</span><button aria-label="More" onClick={()=>changeQty(p.id,1, p.selectedSize, p.selectedColor)}><Plus size={10}/>
          </button></div></div><button className="remove" onClick={() => removeItem(p.id, p.selectedSize || '', p.selectedColor || '')}>REMOVE</button></div>)}
        </div>

        <div className="cart-foot">
          <FreeDeliveryBar total={total} />
          <div className="sum"><span>SUBTOTAL ({count} items)</span><b>{fmt(total)}</b></div>
          <p className="sum-note">{total>=1000 ? '✓ Free delivery unlocked' : 'Delivery R60 in Lephalale — free over R1,000. Final total shown before you pay.'}</p>
          <button className="btn-black full magnetic" onClick={handleCheckoutClick}>CHECKOUT — {fmt(total)} <ArrowUpRight size={14}/></button>
          {!user && <p style={{fontSize:11, color:'#ff3b30', textAlign:'center', marginTop:8}}>⚠ You must sign in to checkout</p>}
          {(() => {
              const picks = products.filter(p =>
                p.category?.toLowerCase() === 'accessories' &&
                !cart.some(c => c.id === p.id) // don't show what's already in bag
              ).slice(0, 3);
              if (!picks.length) return null;
              return (
                <div style={{marginTop:14, borderTop:'1px solid #E5DDD0', paddingTop:10}}>
                  <div style={{fontSize:9, fontWeight:800, letterSpacing:1.2, opacity:0.55, marginBottom:8}}>COMPLETE IT — ACCESSORIES</div>
                  <div style={{display:'flex', flexDirection:'column', gap:6}}>
                    {picks.map(p => {
                      const img = getProductImages(p)[0] || p.image_url;
                      return (
                        <div key={p.id} style={{display:'flex', alignItems:'center', gap:8, cursor:'pointer'}} onClick={()=>{ setCartOpen(false); openProduct(p); }}>
                          <img src={img} alt={p.name} style={{width:36, height:36, objectFit:'cover', border:'1px solid #121212', borderRadius:8, flexShrink:0}} />
                          <div style={{flex:1, minWidth:0}}>
                            <div style={{fontSize:11, fontWeight:700, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}>{p.name}</div>
                            <div style={{fontSize:11, opacity:0.7}}>{fmt(effectivePrice(p))}</div>
                          </div>
                          <button onClick={(e)=>{ e.stopPropagation(); add(p); }} style={{fontSize:10, fontWeight:800, background:'#121212', color:'#fff', border:'none', borderRadius:999, padding:'7px 12px', cursor:'pointer', flexShrink:0}}>+ ADD</button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          <HoldButton className="btn-ghost full" style={{marginTop:8}} onConfirm={clearCart}>HOLD TO CLEAR BAG</HoldButton>
        </div>
      </>}
    </aside>
  </div>}

  {checkoutOpen&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setCheckoutOpen(false)}}>
    <section className="modal" style={{maxWidth:560, width:'94vw'}}>
      <div className="drawer-head"><h2>DELIVERY DETAILS</h2><button onClick={()=>setCheckoutOpen(false)} aria-label="Close checkout"><X size={16}/></button></div>
      {!user && (
        <div style={{background:'#ff3b30', color:'#fff', padding:12, marginBottom:12, borderRadius:12, fontSize:12, fontWeight:700, textAlign:'center'}}>
          PLEASE SIGN IN FIRST - <button onClick={()=>{setCheckoutOpen(false); setAccountOpen(true);}} style={{background:'#fff', color:'#121212', border:'none', borderRadius:999, padding:'4px 12px', fontWeight:700, marginLeft:6, cursor:'pointer'}}>SIGN IN / SIGN UP</button>
        </div>
      )}
      {checkoutError && (
          <div id="checkout-error" style={{background:'#FEE2E2', color:'#991B1B', padding:'12px', borderRadius:'10px', fontSize:'13px', fontWeight:700, marginBottom:'12px'}}>
            ⚠ {checkoutError}
          </div>
        )}
        <style>{`
          .addr-input{width:100%; height:52px; border:1px solid #D6D3D1; border-radius:12px; padding:0 14px; font-size:14px; outline:none; background:#fff}
          .addr-input:focus{border-color:#121212}
          .addr-label{font-size:11px; font-weight:700; color:#6B7280; margin-bottom:4px; display:block}
          .addr-row{display:grid; grid-template-columns:1fr 1fr; gap:12px}
          .type-btn{border:1px solid #D6D3D1; border-radius:12px; padding:12px 6px; background:#fff; cursor:pointer; text-align:center}
          .type-btn.active{border:2px solid #121212; background:#121212; color:#fff}
          .field-hint{display:block; font-size:11px; font-weight:700; margin-top:5px}
          .field-hint.ok{color:#166534}.field-hint.bad{color:#B45309}
        `}</style>
        <form onSubmit={placeOrder} style={{display:'flex', flexDirection:'column', gap:12}}>
          <div><span className="addr-label">Full Name *</span>
          <input required value={form.full_name} onChange={e=>setField('full_name',e.target.value)} placeholder="Full Name" className="addr-input" autoComplete="name"/></div>

          {/* PHONE + OTP */}
          <div><span className="addr-label">Phone number *</span>
          <div style={{display:'flex', gap:10}}>
            <div style={{display:'flex', flex:1, border:'1px solid #D6D3D1', borderRadius:12, height:52, overflow:'hidden', minWidth:0}}>
              <span style={{background:'#F3F4F6', padding:'0 12px', display:'grid', placeItems:'center', fontSize:13, fontWeight:700}}>ZA +27</span>
              <input required type="tel" inputMode="numeric" autoComplete="tel" pattern="[0-9+]*" value={form.phone} onChange={e=>setField('phone',e.target.value.replace(/[^0-9+]/g,''))} placeholder="082 000 0000" style={{flex:1, minWidth:0, border:'none', outline:'none', padding:'0 14px'}}/>
            </div>
            {!phoneVerified ? (
              <button type="button" onClick={sendPhoneOtp} disabled={busy} style={{height:52, padding:'0 14px', borderRadius:12, border:'1px solid #121212', background: phoneOtpSent ? '#121212' : '#fff', color: phoneOtpSent ? '#fff' : '#121212', fontWeight:800, fontSize:12, whiteSpace:'nowrap', cursor:'pointer'}}>
                {phoneOtpSent ? 'Resend OTP' : 'Send OTP'}
              </button>
            ) : (
              <button type="button" disabled style={{height:52, padding:'0 14px', borderRadius:12, border:'1px solid #16A34A', background:'#DCFCE7', color:'#166534', fontWeight:800, fontSize:12}}>✓ Verified</button>
            )}
          </div>
          {form.phone && <small className={`field-hint ${isValidSAphone(form.phone)?'ok':'bad'}`}>{isValidSAphone(form.phone) ? '✓ Looks good' : 'Use a SA number like 082 000 0000'}</small>}

          {phoneOtpSent && !phoneVerified && (
            <div className="otp-row" style={{display:'flex', gap:10, marginTop:10, flexWrap:'wrap'}}>
              <input
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                value={phoneOtp}
                onChange={e=>setPhoneOtp(e.target.value.replace(/[^0-9]/g,'').slice(0,6))}
                placeholder="Enter 6-digit OTP"
                maxLength={6}
                style={{
                  flex:'1 1 180px',
                  minWidth:0,
                  height:52,
                  border:'1px solid #D6D3D1',
                  borderRadius:12,
                  padding:'0 14px',
                  fontSize:16,
                  fontWeight:700,
                  letterSpacing:4,
                  textAlign:'center',
                  outline:'none',
                  background:'#fff',
                  boxSizing:'border-box'
                }}
              />
              <button
                type="button"
                onClick={verifyPhoneOtp}
                disabled={phoneOtp.length!==6}
                style={{
                  flex:'1 1 110px',
                  height:52,
                  minWidth:110,
                  padding:'0 16px',
                  borderRadius:12,
                  background: phoneOtp.length===6 ? '#121212' : '#A8A29E',
                  color:'#fff',
                  fontWeight:800,
                  fontSize:13,
                  cursor: phoneOtp.length===6 ? 'pointer' : 'not-allowed',
                  border:'none',
                  whiteSpace:'nowrap',
                  boxSizing:'border-box'
                }}
              >
                Verify
              </button>
            </div>
          )}
          {otpStatus && <div style={{fontSize:'12px', marginTop:'6px', padding:'8px', background:'#FEF3C7', borderRadius:'6px'}}>{otpStatus}</div>}
          </div>

          <div><span className="addr-label">Email *</span>
          <input required type="email" autoComplete="email" value={form.email} onChange={e=>setField('email',e.target.value)} placeholder="Email" className="addr-input"/></div>
          <div><span className="addr-label">Address type *</span>
          <div style={{display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:10}}>
            {[
              {v:'House', l:'🏠 House'},
              {v:'Complex', l:'🏘️ Complex'},
              {v:'Flat', l:'🏢 Flat'},
            ].map(o=>(
              <button key={o.v} type="button" onClick={()=>setField('address_type',o.v)} className={`type-btn ${form.address_type===o.v?'active':''}`}>
                <div style={{fontSize:13, fontWeight:800}}>{o.l}</div>
                <div style={{fontSize:10, opacity:.6}}>{o.v==='House'?'Standalone':o.v==='Complex'?'Estate / Gated':'Apartment'}</div>
              </button>
            ))}
          </div></div>
          {form.address_type==='Complex' && (
            <>
              <div><span className="addr-label">Complex / Estate Name *</span>
              <input required value={form.complex_name} onChange={e=>setField('complex_name',e.target.value)} placeholder="e.g. Waterfall Estate" className="addr-input"/></div>
              <div><span className="addr-label">Unit number *</span>
              <input required value={form.unit_number} onChange={e=>setField('unit_number',e.target.value)} placeholder="e.g. Unit 12" className="addr-input"/></div>
            </>
          )}
          {form.address_type==='Flat' && (
            <>
              <div><span className="addr-label">Building Name *</span>
              <input required value={form.complex_name} onChange={e=>setField('complex_name',e.target.value)} placeholder="e.g. Main Street Apartments" className="addr-input"/></div>
              <div className="addr-row">
                <div><span className="addr-label">Flat / Unit No. *</span>
                <input required value={form.unit_number} onChange={e=>setField('unit_number',e.target.value)} placeholder="e.g. Flat 56B" className="addr-input"/></div>
                <div><span className="addr-label">Floor (optional)</span>
                <input value={form.floor_number} onChange={e=>setField('floor_number',e.target.value)} placeholder="e.g. 3rd Floor" className="addr-input"/></div>
              </div>
            </>
          )}
          <div style={{position:'relative'}}><span className="addr-label">Address *</span>
          <input value={form.delivery_address} onChange={e=>{setField('delivery_address',e.target.value); searchAddress(e.target.value)}} placeholder="Start typing your street address..." className="addr-input" autoComplete="off"/>
          {addrResults.length>0 && (
            <div className="addr-pop" style={{position:'absolute', top:72, left:0, right:0, background:'#fff', border:'1px solid #D6D3D1', borderRadius:12, boxShadow:'0 8px 24px rgba(0,0,0,.12)', zIndex:50, overflow:'hidden'}}>
              {addrResults.map((r,i)=>(
                <div key={i} onClick={()=>pickAddress(r)} style={{padding:'12px 14px', cursor:'pointer', borderBottom:'1px solid #F3F4F6', fontSize:13}}>
                  {r.display_name}
                </div>
              ))}
            </div>
          )}</div>
          <div><span className="addr-label">Apartment, suite, etc. (optional)</span>
          <input value={form.apt_suite} onChange={e=>setField('apt_suite',e.target.value)} placeholder="Apartment, suite, etc. (optional)" className="addr-input"/></div>
          <div><span className="addr-label">Suburb *</span>
          <input required value={form.suburb} onChange={e=>setField('suburb',e.target.value)} placeholder="Suburb" className="addr-input"/></div>
          <div className="addr-trio" style={{display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:10}}>
            <div><span className="addr-label">City *</span>
            <input required value={form.city} onChange={e=>setField('city',e.target.value)} placeholder="City" className="addr-input"/></div>
            <div><span className="addr-label">Province *</span>
            <select required value={form.province} onChange={e=>setField('province',e.target.value)} className="addr-input" style={{appearance:'none'}}>
              {PROVINCES.map(p=><option key={p} value={p}>{p}</option>)}
            </select></div>
            <div><span className="addr-label">Postal code *</span>
            <input required value={form.postal_code} onChange={e=>setField('postal_code',e.target.value.replace(/[^0-9]/g,'').slice(0,4))} placeholder="Postal code" inputMode="numeric" maxLength={4} className="addr-input"/></div>
          </div>
          <div><span className="addr-label">Delivery instructions (optional)</span>
          <input value={form.access_instructions} onChange={e=>setField('access_instructions',e.target.value)} placeholder={form.address_type==='Complex' ? 'e.g. Gate code 1234, leave at security' : form.address_type==='Flat' ? 'e.g. Intercom 56, call on arrival' : 'e.g. Leave at front door'} className="addr-input"/></div>
          {form.delivery_address && (
            <div style={{background:'#FFFCF8', border:'1px solid #F59E0B', borderRadius:12, padding:'10px 12px', fontSize:12, lineHeight:1.5}}>
              <b>Deliver to:</b><br/>
              {form.complex_name ? form.complex_name + ', ' : ''}{form.unit_number ? 'Unit ' + form.unit_number + ', ' : ''}{form.delivery_address}, {form.suburb}, {form.city}, {form.province} {form.postal_code}
            </div>
          )}
          <div style={{display:'flex', flexWrap:'wrap', gap:8, background:'#fff', border:'1px solid #E5DDD0', borderRadius:12, padding:10}}>
            {[
              ['VISA','https://upload.wikimedia.org/wikipedia/commons/5/5e/Visa_Inc._logo.svg'],
              ['Mastercard','https://upload.wikimedia.org/wikipedia/commons/2/2a/Mastercard-logo.svg'],
              ['Capitec Pay','https://upload.wikimedia.org/wikipedia/commons/6/6d/Capitec_Bank_logo.svg'],
              ['Apple Pay','https://upload.wikimedia.org/wikipedia/commons/b/b0/Apple_Pay_logo.svg'],
              ['Samsung Pay','https://upload.wikimedia.org/wikipedia/commons/0/0c/Samsung_Pay_logo.svg'],
              ['Zapper','https://upload.wikimedia.org/wikipedia/commons/8/8a/Zapper_logo.png'],
              ['Mobicred','https://mobicred.co.za/wp-content/uploads/2021/06/mobicred-logo.png'],
              ['SnapScan','https://snapscan.co.za/wp-content/uploads/2020/02/snapscan-logo.png'],
            ].map(([name, src])=>(
              <div key={name} style={{height:32, minWidth:64, border:'1px solid #E5DDD0', borderRadius:8, display:'flex', alignItems:'center', justifyContent:'center', padding:'4px 8px', background:'#fff'}}>
                <img src={src} alt={name} style={{maxHeight:20, maxWidth:58, objectFit:'contain'}} onError={e=>{e.target.style.display='none'}} />
                <span style={{fontSize:9, fontWeight:800, marginLeft:4}} className="hide-if-logo">{name}</span>
              </div>
            ))}
          </div>

            {/* === LEPHALALE DELIVERY === */}
            {(() => {
              const isLephalale = isLephalaleDelivery;
              return (
                <>
                  <div style={{display:'flex', justifyContent:'space-between', fontWeight:700, borderTop:'2px solid #121212', paddingTop:10, fontSize:13}}>
                    <span>SUBTOTAL ({count} items)</span>
                    <span>{fmt(total)}</span>
                  </div>
                  <div style={{display:'flex', justifyContent:'space-between', fontSize:13, marginTop:6}}>
                    <span>DELIVERY {isLephalale ? '(Lephalale / Ellisras)' : ''}</span>
                    <span>{!isLephalale ? '—' : deliveryFee === 0 ? 'FREE' : fmt(deliveryFee)}</span>
                  </div>
                  {isLephalale && <FreeDeliveryBar total={total} />}
                  {!isLephalale && form.postal_code && (
                    <div style={{fontSize:11, background:'#FEE2E2', padding:'8px 10px', marginTop:6, fontWeight:700, color:'#991B1B', borderRadius:10}}>
                      ⚠ Delivery not available in this area yet — Lephalale / Ellisras only (0555, 0556, 0557). Coming Soon.
                    </div>
                  )}
                  <div style={{display:'flex', justifyContent:'space-between', fontWeight:800, fontSize:15, borderTop:'2px solid #121212', paddingTop:10, marginTop:8}}>
                    <span>TOTAL TO PAY</span>
                    <span>{fmt(grandTotal)}</span>
                  </div>
                </>
              );
            })()}

        {/* Button to progress: the pay button fills like a progress bar while the order is prepared */}
        <button className={`btn-black full${busy?' btn-progress':''}`} disabled={busy || !user || !phoneVerified} type="submit" style={{height:48, opacity: (!phoneVerified || !user) ? 0.5 : 1, cursor: (!phoneVerified || !user) ? 'not-allowed' : 'pointer'}}>
            <span className="btn-label">
              {!user ? 'SIGN IN TO PAY' : !phoneVerified ? 'VERIFY PHONE TO PAY' : busy ? 'PREPARING...' : `PAY ${fmt(grandTotal)} WITH PAYFAST`}
              <ShieldCheck size={14} style={{marginLeft:6}}/>
            </span>
          </button>
          {!phoneVerified && checkoutError && (
            <div style={{background:'#FEF3C7', color:'#92400E', padding:'10px', borderRadius:'8px', fontSize:'12px', fontWeight:700}}>
              ⚠ {checkoutError}
            </div>
          )}
      </form>
    </section>
  </div>}

  {accountOpen&&<div className="overlay centered-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setAccountOpen(false)}}>
    <section className="modal auth-modal">
      <div className="drawer-head"><h2>{user?user.name.toUpperCase():authMode==='login'?'SIGN IN':'CREATE ACCOUNT'}</h2><button onClick={()=>setAccountOpen(false)} aria-label="Close"><X size={16}/></button></div>
      {user?<div className="account">
        <div className="avatar">{user.name[0]}</div><h3>{user.name}</h3><p>{user.email}</p>
        <div className="orders" data-rubber>
          {orders.slice(0,5).map(o=><div key={o.id} className="order-line"><span>#{o.id} • {new Date(o.created_at).toLocaleDateString()} • {o.delivery_status || o.status}</span><b>{fmt(o.total)} — {o.payment_status||o.status}</b></div>)}
          <button className="btn-ghost full" style={{marginTop:8}} onClick={openTrack}>VIEW ALL & TRACK →</button>
          <button className="btn-ghost full" style={{marginTop:8}} onClick={()=>{setAccountOpen(false); openSaved();}}><Heart size={13}/> SAVED ITEMS ({savedCount})</button>
        </div>
        <div className="centered-actions">
          <button className="btn-outline full" onClick={logout}>SIGN OUT</button>
          <input type="password" autoComplete="current-password" className="delete-pw" placeholder="Password (needed to delete account)" value={deletePw} onChange={e=>setDeletePw(e.target.value)} />
          <HoldButton className="btn-ghost full delete-btn" duration={1600} disabled={busy || !deletePw} onConfirm={deleteAccount}>{busy?'DELETING...':'HOLD TO DELETE MY ACCOUNT'}</HoldButton>
        </div>
        {user.role==='admin'&&<button className="btn-black full" style={{marginTop:12}} onClick={()=>{setAccountOpen(false);showAdmin()}}>ADMIN DASHBOARD</button>}
      </div>:<>
        <div className="auth-switch centered-switch">
          <button className={authMode==='login'?'on':''} onClick={()=>{setAuthMode('login'); setAuthError('');}}>LOGIN</button>
          <button className={authMode==='register'?'on':''} onClick={()=>{setAuthMode('register'); setAuthError('');}}>SIGN UP</button>
        </div>
        {authError && <div className="auth-error">{authError}</div>}
        <form onSubmit={submitAuth} className="auth-form">
          {authMode==='register'&&<input autoFocus required placeholder="Full name" autoComplete="name" value={authForm.name} onChange={e=>setAuthForm(f=>({...f,name:e.target.value}))}/>}
          <input autoFocus={authMode==='login'} required type="email" placeholder="Email" autoComplete="email" value={authForm.email} onChange={e=>setAuthForm(f=>({...f,email:e.target.value}))}/>
          <input required type="password" placeholder="Password" autoComplete={authMode==='login'?'current-password':'new-password'} minLength={authMode==='register'?8:undefined} value={authForm.password} onChange={e=>setAuthForm(f=>({...f,password:e.target.value}))}/>
          {authMode==='register' && authForm.password && <small className={`field-hint ${authForm.password.length>=8?'ok':'bad'}`} style={{alignSelf:'flex-start', fontSize:11, fontWeight:700, color: authForm.password.length>=8?'#166534':'#B45309'}}>{authForm.password.length>=8 ? '✓ Strong enough' : `${8-authForm.password.length} more character${8-authForm.password.length>1?'s':''} needed`}</small>}
          {authMode==='login' && (
        <button
          type="button"
          className="forgot-link"
          onClick={()=>{
            setAccountOpen(false);
            setTimeout(()=>{
              setForgotOpen(true);
              setForgotEmail(authForm.email);
              setForgotStatus('');
            },150);
          }}
          style={{cursor:'pointer', background:'none', border:'none', color:'#8a6d3b', textDecoration:'underline', fontSize:'13px', marginTop:'8px', alignSelf:'flex-start'}}
        >
          Forgot password?
        </button>
          )}
          {authMode==='register' && (<div className="terms-box"><label className="terms-check">
            <input type="checkbox" checked={authForm.acceptTerms} onChange={e=>setAuthForm(f=>({...f, acceptTerms:e.target.checked}))}/>
            <span>I agree to the
              <button type="button" onClick={()=>{
              setTermsFromSignup(true);
              setAccountOpen(false);
              setTimeout(()=>{ setTermsTab('Terms of service'); setShowTerms(true); }, 120);
            }}  style={{textDecoration:'underline', background:'none', border:'none', fontWeight:700, cursor:'pointer'}}>Terms & Conditions</button></span></label></div>)}
          <button className="btn-black full" disabled={busy}>{busy?'WAIT...':authMode==='login'?'SIGN IN':'CREATE ACCOUNT'}</button>
        </form>
      </>}
    </section>
  </div>}

  {/* FORGOT PASSWORD MODAL */}
{forgotOpen && (
  <div className="modal-overlay" style={{zIndex:10020, position:'fixed', inset:0, background:'rgba(0,0,0,0.65)', display:'flex', alignItems:'center', justifyContent:'center', padding:16}} onClick={()=>setForgotOpen(false)}>
    <div className="modal-box" onClick={e=>e.stopPropagation()} style={{maxWidth:'420px', width:'100%', background:'#FFFCF8', border:'2px solid #121212', borderRadius:24, boxShadow:'8px 8px 0 #121212', overflow:'hidden'}}>
      <div className="modal-head" style={{background:'#121212', padding:'18px 20px', display:'flex', justifyContent:'space-between', alignItems:'center'}}>
        <h3 style={{margin:0, color:'#E9D9BF', fontFamily:'Anton, sans-serif', fontSize:20, letterSpacing:1, fontWeight:400}}>RESET PASSWORD</h3>
        <button onClick={()=>setForgotOpen(false)} aria-label="Close" style={{background:'#FFFCF8', border:'none', borderRadius:999, width:44, height:44, fontWeight:900, cursor:'pointer', fontSize:14}}>✕</button>
      </div>
      <form onSubmit={handleForgotSubmit} style={{padding:'22px 20px', display:'flex', flexDirection:'column', gap:'14px'}}>
        <p style={{fontSize:'13px', color:'#57534E', lineHeight:'20px', margin:0}}>Enter your email — we'll send you a reset link <b style={{color:'#121212'}}>(expires in 1 hour)</b>. Check inbox & spam.</p>
        <label style={{fontSize:11, fontWeight:700, letterSpacing:1}}>EMAIL ADDRESS *</label>
        <input
          type="email"
          required
          autoFocus
          value={forgotEmail}
          onChange={e=>setForgotEmail(e.target.value)}
          placeholder="your@email.com"
          style={{height:48, padding:'0 14px', border:'2px solid #121212', borderRadius:12, background:'#fff', fontSize:14, fontWeight:600, outline:'none', width:'100%', boxSizing:'border-box'}}
        />
        <button type="submit" style={{height:48, background:'#121212', color:'#FFFCF8', border:'2px solid #121212', borderRadius:12, fontWeight:800, fontSize:13, letterSpacing:1, cursor:'pointer', fontFamily:'Anton, sans-serif'}}>SEND RESET LINK →</button>
        {forgotStatus && <div style={{fontSize:'12px', padding:'10px 12px', background: forgotStatus.includes('✅') ? '#F0FDF4' : '#FEF3C7', border:'1px solid #121212', borderRadius:10, fontWeight:600}}>{forgotStatus}</div>}
        <p style={{fontSize:11, color:'#999', textAlign:'center', margin:0}}>Remember password? <button type="button" onClick={()=>{setForgotOpen(false); setAccountOpen(true);}} style={{background:'none', border:'none', textDecoration:'underline', fontWeight:700, cursor:'pointer'}}>Sign in</button></p>
      </form>
    </div>
  </div>
)}

{/* RESET PASSWORD MODAL */}
{resetOpen && (
  <div className="modal-overlay" style={{zIndex:10021}} onClick={()=>{setResetOpen(false); window.history.replaceState({uc:1, idx:0}, '', '/');}}>
    <div className="modal-box" onClick={e=>e.stopPropagation()} style={{maxWidth:'400px'}}>
      <div className="modal-head">
        <h3>Set New Password</h3>
        <button onClick={()=>{setResetOpen(false); window.history.replaceState({uc:1, idx:0}, '', '/');}} className="icon-x" aria-label="Close">✕</button>
      </div>
      <form onSubmit={handleResetSubmit} style={{padding:'16px', display:'flex', flexDirection:'column', gap:'12px'}}>
        <input
          type="password"
          required
          autoFocus
          minLength={8}
          autoComplete="new-password"
          value={resetPassword}
          onChange={e=>setResetPassword(e.target.value)}
          placeholder="New password (min 8 chars)"
          style={{padding:'12px', border:'1px solid #ddd', borderRadius:'8px'}}
        />
        <button type="submit" className="btn-black">Reset Password</button>
        {resetStatus && <div style={{fontSize:'13px', padding:'8px', background:'#FEF3C7', borderRadius:'6px'}}>{resetStatus}</div>}
      </form>
    </div>
  </div>
)}

{showTerms && (
  <div className="overlay" style={{zIndex:10030}} onMouseDown={e=>{if(e.target===e.currentTarget)closeTerms()}}>
    <section className="modal" style={{maxWidth:520, maxHeight:'85vh', overflow:'auto'}}>
      <div className="drawer-head"><h2>Terms and policies</h2><button onClick={()=>closeTerms()} aria-label="Close"><X size={16}/></button></div>

      <label style={{fontSize:11, fontWeight:700}}>Policy</label>
      <select value={termsTab} onChange={e=>setTermsTab(e.target.value)} style={{width:'100%', height:46, border:'2px solid #121212', borderRadius:12, padding:'0 12px', margin:'6px 0 14px', fontSize:14, fontWeight:600, background:'#fff'}}>
        <option>Shipping</option>
        <option>Refund policy</option>
        <option>Privacy policy</option>
        <option>Terms of service</option>
        <option>Contact</option>
      </select>

      <div style={{fontSize:13, lineHeight:1.7}}>
      {termsTab==='Shipping' && (
        <>
          <ul>
            <li>Orders are processed Monday to Friday within 5 business days</li>
            <li>You will receive a shipping confirmation email with tracking once your order has been dispatched</li>
            <li>Orders placed on weekends or holidays begin processing the next business day</li>
            <li>During peak periods, processing times may be slightly longer</li>
          </ul>
          <h3>Shipping Rates &amp; Delivery Times — South Africa</h3>
          <ul>
            <li>Standard Shipping: <b>R99</b></li>
            <li>Free Shipping: on orders over <b>R1,000</b></li>
            <li>Gauteng: 1-3 business days after processing</li>
            <li>Other Provinces: 2-5 business days</li>
            <li>Rural / Outlying: 3-7 business days</li>
          </ul>
          <p>Dispatched from Warehouse - Lephalale, Limpopo via Courier Guy / Pudo / PostNet.</p>
        </>
      )}

      {termsTab==='Refund policy' && (
        <>
          <p>Governed by the <b>Consumer Protection Act 68 of 2008 (CPA)</b> and <b>Electronic Communications and Transactions Act 25 of 2002 (ECTA)</b>.</p>
          <ul>
            <li><b>Cooling-off:</b> 7 days from delivery to cancel an online purchase in terms of ECTA s44, no reason needed</li>
            <li><b>Defective / not as described:</b> Return within 30 days, full refund in terms of CPA s56</li>
            <li><b>Refund time:</b> Within 14 days after we receive the return</li>
            <li>Items must be unused, in original packaging. Sale items can be returned if defective.</li>
            <li>To start a return, email realurbancart@gmail.com with order #</li>
          </ul>
        </>
      )}

      {termsTab==='Privacy policy' && (
        <>
          <p>We comply with the <b>Protection of Personal Information Act 4 of 2013 (POPIA)</b>.</p>
          <ul>
            <li>We collect: name, email, phone, delivery address, order history, saved items</li>
            <li>Used only to fulfil orders, delivery, PayFast payment, and support</li>
            <li>We never sell your data. PayFast processes card payments securely - we don't store card numbers</li>
            <li>You may request access, correction or deletion of your data at any time</li>
            <li>Contact: realurbancart@gmail.com</li>
          </ul>
        </>
      )}

      {termsTab==='Terms of service' && (
        <ul>
          <li>Prices in ZAR, VAT included. Prices may change without notice</li>
          <li>You must be 18+ or have guardian consent to order</li>
          <li>All orders subject to stock availability and PayFast payment confirmation</li>
          <li>We are not liable for courier delays, wrong address provided, or PayFast failures</li>
          <li>These terms are governed by South African law. Disputes: Lephalale Magistrate's Court</li>
        </ul>
      )}

      {termsTab==='Contact' && (
        <p><b>Urban Cart</b><br/>Lephalale, Limpopo, South Africa<br/>Email: realurbancart@gmail.com<br/>Response within 2 business days</p>
      )}
      </div>

      <p style={{fontSize:11, opacity:.6, marginTop:14}}>Last updated November 2026 | Governed by South African law</p>
      <button className="btn-black full" style={{marginTop:12}} onClick={()=>closeTerms()}>I UNDERSTAND</button>
    </section>
  </div>
)}

  {adminOpen&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setAdminOpen(false)}}>
    <section className="modal wide-modal" style={{maxWidth:980, width:'96vw'}}>
      <div className="drawer-head"><h2>ADMIN — {adminTab.toUpperCase()}</h2><button onClick={()=>setAdminOpen(false)} aria-label="Close admin"><X size={16}/></button></div>
      <div className="auth-switch admin-tabs" style={{display:'flex', gap:6, flexWrap:'wrap', justifyContent:'center'}}>
        <button className={adminTab==='dashboard'?'on':''} onClick={()=>setAdminTab('dashboard')}><TrendingUp size={12} style={{display:'inline'}}/> DASHBOARD</button>
        <button className={adminTab==='orders'?'on':''} onClick={()=>setAdminTab('orders')}>ORDERS ({adminOrders.length})</button>
        <button className={adminTab==='products'?'on':''} onClick={()=>setAdminTab('products')}>PRODUCTS ({products.length})</button>
        <button className={adminTab==='categories'?'on':''} onClick={()=>setAdminTab('categories')}>CATEGORIES ({categories.length})</button>
        <button className={adminTab==='customers'?'on':''} onClick={()=>setAdminTab('customers')}><Users size={12} style={{display:'inline'}}/> CUSTOMERS ({adminUsers.length})</button>
        <button className={adminTab==='staff'?'on':''} onClick={()=>setAdminTab('staff')}><Crown size={12} style={{display:'inline'}}/> STAFF</button>
        <button className={adminTab==='reviews'?'on':''} onClick={()=>setAdminTab('reviews')}>⭐ REVIEWS ({adminReviews.length})</button>
      </div>

      {adminTab==='dashboard' && (
        <div>
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))', gap:10, marginBottom:16}}>
            <div style={{border:'2px solid #121212', padding:12, background:'#FFFCF8'}}><small style={{fontSize:9, fontWeight:700, letterSpacing:1}}>TODAY</small><div style={{fontFamily:'Anton', fontSize:22}}>{fmt(analytics.todayRev)}</div><small>revenue today</small></div>
            <div style={{border:'2px solid #121212', padding:12, background:'#C9A87A'}}><small style={{fontSize:9, fontWeight:700, letterSpacing:1}}>THIS MONTH</small><div style={{fontFamily:'Anton', fontSize:22}}>{fmt(analytics.monthRev)}</div><small>revenue month</small></div>
            <div style={{border:'2px solid #121212', padding:12, background:'#fff'}}><small style={{fontSize:9, fontWeight:700}}>TOTAL REVENUE</small><div style={{fontFamily:'Anton', fontSize:22}}>{fmt(analytics.totalRev)}</div><small>{analytics.totalOrders} orders</small></div>
            <div style={{border:'2px solid #121212', padding:12, background:'#fff'}}><small style={{fontSize:9, fontWeight:700}}>PENDING / FAILED</small><div style={{fontFamily:'Anton', fontSize:22}}>{analytics.pending} / {analytics.failed}</div><small>needs attention</small></div>
          </div>
          <div className="dash-two" style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:12}}>
            <div style={{border:'2px solid #121212', padding:12}}>
              <h3 style={{fontFamily:'Anton', margin:'0 0 10px', fontSize:16, fontWeight:400}}><DollarSign size={14} style={{display:'inline'}}/> BEST SELLERS</h3>
              {!analytics.best.length && <p style={{fontSize:11, opacity:.6}}>No sales yet</p>}
              {analytics.best.map(b=><div key={b.id} style={{display:'flex', justifyContent:'space-between', gap:8, padding:'8px 0', borderBottom:'1px solid #eee', fontSize:11}}><b>{b.name}</b><span>{b.qty} sold • {fmt(b.total)}</span></div>)}
            </div>
            <div style={{border:'2px solid #121212', padding:12}}>
              <h3 style={{fontFamily:'Anton', margin:'0 0 10px', fontSize:16, fontWeight:400}}><Bell size={14} style={{display:'inline'}}/> NEW ORDERS (24h)</h3>
              {adminOrders.filter(o=> (Date.now()-new Date(o.created_at).getTime())<86400000).slice(0,5).map(o=><div key={o.id} style={{display:'flex', justifyContent:'space-between', gap:8, padding:'8px 0', borderBottom:'1px solid #eee', fontSize:11}}><span>#{o.id} {o.customer_name||o.full_name}</span><b>{fmt(o.total)} • {o.payment_status||o.status}</b></div>)}
            </div>
          </div>
        </div>
      )}

      {adminTab==='orders' && (
        <div>
          <div style={{display:'flex', gap:6, flexWrap:'wrap', marginBottom:12}}>
            {['all','new','paid','failed','processing','shipped','delivered','cancelled','refunded'].map(f=><button key={f} onClick={()=>setOrderFilter(f)} style={{height:32, padding:'0 12px', border:'2px solid #121212', borderRadius:999, background: orderFilter===f ? '#121212':'#fff', color: orderFilter===f ? '#fff':'#121212', fontSize:10, fontWeight:700}}>{f.toUpperCase()}</button>)}
          </div>
          <div style={{maxHeight:'65vh', overflow:'auto'}}>
            {filteredOrders.map(o=>(
              <div key={o.id} style={{border:'2px solid #121212', padding:12, marginBottom:10, background: o.status==='cancelled'?'#ffe0e0': o.status==='refunded'?'#e0e7ff' : o.payment_status==='failed' ? '#fef3c7' : '#FFFCF8'}}>
                <div style={{display:'flex', justifyContent:'space-between', flexWrap:'wrap', gap:6}}>
                  <b>#{o.id} {o.customer_name || o.full_name} - {o.email}</b>
                  <div style={{display:'flex', gap:6}}>
                    <span style={{fontSize:10, background:'#121212', color:'#fff', padding:'4px 8px'}}>{(o.payment_status||'paid').toUpperCase()}</span>
                    <span style={{fontSize:10, background: o.status==='cancelled'?'#ff3b30': o.status==='refunded'?'#6366f1':'#121212', color:'#fff', padding:'4px 8px'}}>{o.cancel_reason ? `CANCELLED` : (o.delivery_status || o.status).toUpperCase()}</span>
                  </div>
                </div>
                <p style={{fontSize:11, margin:'6px 0'}}>📍 {o.delivery_address || o.address}, {o.province}, {o.postal_code} | 📞 {o.phone}</p>
                <p style={{fontSize:11}}>Location: {o.current_location} | ETA: {o.eta} | Total: {fmt(o.total)}</p>
                {o.cancel_reason && <p style={{fontSize:11, background:'#fff', border:'1px dashed #ff3b30', padding:6}}>Reason: {o.cancel_reason}</p>}
                <div style={{display:'flex', gap:6, marginTop:8, flexWrap:'wrap'}}>
                  <button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>{setEditingOrder(o); setEditData({delivery_status:o.delivery_status||o.status, current_location:o.current_location||'Warehouse - Lephalale', eta:o.eta||'2-3 days', tracking_note:''});}}>UPDATE TRACKING</button>
                  <select value={toSafeStatus(o.status)} onChange={e=>updateStatus(o.id,e.target.value)} style={{border:'2px solid #121212', fontSize:10, fontWeight:700, height:32}}>
                    {['pending','paid','processing','shipped','delivered','cancelled','refunded'].map(s=><option key={s} value={s}>{s.toUpperCase()}</option>)}
                  </select>
                  <MoreMenu>
                    <HoldButton className="btn-ghost" style={{height:32, fontSize:10, borderColor:'#6366f1', color:'#6366f1'}} duration={1100} onConfirm={()=>issueRefund(o.id)}>HOLD TO REFUND</HoldButton>
                    <button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>printInvoice(o,'invoice')}><Printer size={12}/> INVOICE</button>
                    <button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>printInvoice(o,'delivery')}><FileText size={12}/> DELIVERY</button>
                  </MoreMenu>
                </div>
                <div style={{marginTop:6}}>{o.items?.map((it,idx)=><div key={idx} style={{fontSize:10}}>{it.name} {it.selected_size ? `(Size: ${it.selected_size})` : ''} {it.selected_color ? `(Colour: ${it.selected_color})` : ''} x {it.quantity} - {fmt(it.price)}</div>)}</div>
              </div>
            ))}
          </div>
          {editingOrder && (<div className="overlay" style={{zIndex:10001}} onMouseDown={e=>{if(e.target===e.currentTarget)setEditingOrder(null)}}><section className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:500}}><div className="drawer-head"><h2>UPDATE ORDER #{editingOrder.id}</h2><button onClick={()=>setEditingOrder(null)} aria-label="Close"><X size={16}/></button></div><div style={{display:'flex', flexDirection:'column', gap:10, marginTop:12}}><label style={{fontSize:11, fontWeight:700}}>Delivery Status (human label)</label><select autoFocus value={editData.delivery_status} onChange={e=>setEditData({...editData, delivery_status:e.target.value})} style={{height:42, border:'2px solid #121212'}}><option>Order Placed</option><option>Processing</option><option>Packed</option><option>Shipped</option><option>Out for Delivery</option><option>Delivered</option><option>Delayed</option></select><p style={{fontSize:10, background:'#fef3c7', padding:6, border:'1px solid #121212'}}>Will be mapped to: <b>{toSafeStatus(STATUS_MAP[editData.delivery_status]||editData.delivery_status)}</b> for DB</p><label style={{fontSize:11, fontWeight:700}}>Current Location</label><input value={editData.current_location} onChange={e=>setEditData({...editData, current_location:e.target.value})} style={{height:42, border:'2px solid #121212', padding:'0 12px'}}/><label style={{fontSize:11, fontWeight:700}}>ETA</label><input value={editData.eta} onChange={e=>setEditData({...editData, eta:e.target.value})} style={{height:42, border:'2px solid #121212', padding:'0 12px'}}/><label style={{fontSize:11, fontWeight:700}}>Note to Customer</label><textarea value={editData.tracking_note} onChange={e=>setEditData({...editData, tracking_note:e.target.value})} style={{height:80, border:'2px solid #121212', padding:12}}/><button className={`btn-black full${busy?' btn-progress':''}`} onClick={saveTrackingUpdate} disabled={busy}><span className="btn-label">{busy?'SAVING...':'SAVE UPDATE'}</span></button><button className="btn-ghost full" onClick={()=>setEditingOrder(null)}>CANCEL</button></div></section></div>)}
          {cancelModal && (<div className="overlay" style={{zIndex:10002}} onMouseDown={e=>{if(e.target===e.currentTarget)setCancelModal(null)}}><section className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:500}}><div className="drawer-head"><h2><AlertTriangle size={16} style={{display:'inline'}}/> CANCEL ORDER #{cancelModal}</h2><button onClick={()=>setCancelModal(null)} aria-label="Close"><X size={16}/></button></div><select value={cancelReason} onChange={e=>setCancelReason(e.target.value)} style={{height:42, border:'2px solid #121212', padding:'0 12px', width:'100%'}}><option value="">-- Select reason --</option><option value="Out of stock">Out of stock</option><option value="Customer requested cancellation">Customer requested cancellation</option><option value="Wrong address / unable to deliver">Wrong address / unable to deliver</option><option value="Suspicious / fraud payment">Suspicious / fraud payment</option><option value="Courier cannot reach area">Courier cannot reach area</option><option value="Damaged in warehouse">Damaged in warehouse</option></select><textarea value={cancelReason} onChange={e=>setCancelReason(e.target.value)} placeholder="Detailed reason..." style={{height:100, border:'2px solid #121212', padding:12, width:'100%', marginTop:10}}/><button className="btn-black full" style={{background:'#ff3b30', marginTop:10}} onClick={confirmCancel} disabled={busy}>CONFIRM CANCEL</button><button className="btn-ghost full" style={{marginTop:8}} onClick={()=>{setCancelModal(null); setCancelReason('');}}>KEEP ORDER</button></section></div>)}
        </div>
      )}

      {adminTab==='customers' && (
        <div>
          <input value={userSearch} onChange={e=>setUserSearch(e.target.value)} placeholder="Search customers by name/email/phone" style={{width:'100%', height:44, border:'2px solid #121212', padding:'0 12px', marginBottom:12}}/>
          <div style={{maxHeight:'60vh', overflow:'auto'}}>
            {filteredUsers.map(u=>(
              <div key={u.id} style={{border:'2px solid #121212', padding:12, marginBottom:8, background: u.is_blocked ? '#ffe0e0' : '#FFFCF8', opacity: u.is_blocked ? 0.7 : 1}}>
                <div style={{display:'flex', justifyContent:'space-between', gap:10, flexWrap:'wrap'}}>
                  <div><b>{u.name} {u.role==='admin'&&<span style={{background:'#121212', color:'#C9A87A', padding:'2px 6px', fontSize:8}}>ADMIN</span>} {u.is_blocked&&<span style={{background:'#ff3b30', color:'#fff', padding:'2px 6px', fontSize:8}}>BLOCKED</span>}</b><br/><small>{u.email} • {u.phone||'no phone'}</small></div>
                  <div style={{display:'flex', gap:6, flexWrap:'wrap'}}>
                    <button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>messageUser(u)}><MessageCircle size={12}/> MESSAGE</button>
                    <button className="btn-ghost" style={{height:32, fontSize:10, borderColor: u.is_blocked ? '#121212' : '#ff3b30', color: u.is_blocked ? '#121212' : '#ff3b30'}} onClick={()=>blockUser(u)}><Ban size={12}/> {u.is_blocked?'UNBLOCK':'BLOCK'}</button>
                    <button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>makeAdmin(u)}><Crown size={12}/> {u.role==='admin'?'REMOVE ADMIN':'MAKE ADMIN'}</button>
                  </div>
                </div>
              </div>
            ))}
            {!filteredUsers.length && <div className="empty">No customers yet - users will appear after they sign up. Endpoint: GET /admin/users</div>}
          </div>
        </div>
      )}

      {adminTab==='reviews' && (
        <div>
          <div style={{background:'#FEF3C7', border:'2px solid #121212', padding:10, marginBottom:12, fontSize:11}}>
            <b>⭐ Reviews:</b> You also get an email for every new review. Delete spam / rude reviews here (press and hold DELETE). Deleted reviews disappear from the product page instantly.
          </div>
          <button className="btn-ghost" style={{height:32, fontSize:11, marginBottom:12}} onClick={async()=>{ const rev = await api('/admin/reviews'); setAdminReviews(rev); setNotice('Reviews refreshed'); }}>↻ REFRESH</button>
          <div style={{maxHeight:'60vh', overflow:'auto', display:'flex', flexDirection:'column', gap:8}}>
            {!adminReviews.length && <div className="empty">No reviews yet.</div>}
            {adminReviews.map(r=>(
              <div key={r.id} style={{border:'2px solid #121212', padding:12, background:'#FFFCF8', display:'flex', gap:12}}>
                <img src={r.image_url} alt="" style={{width:56, height:56, objectFit:'cover', border:'1px solid #121212', flexShrink:0}} />
                <div style={{flex:1, minWidth:0}}>
                  <div style={{display:'flex', justifyContent:'space-between', gap:8, flexWrap:'wrap'}}>
                    <b style={{fontSize:12}}>{r.product_name || `Product #${r.product_id}`} — #{r.id}</b>
                    <span style={{fontSize:12}}>{'⭐'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</span>
                  </div>
                  <div style={{fontSize:11, opacity:.7}}>{r.customer_name} • {new Date(r.created_at).toLocaleString('en-ZA')}</div>
                  <p style={{fontSize:13, margin:'6px 0 0', lineHeight:1.5}}>{r.comment}</p>
                </div>
                <HoldButton className="btn-black" style={{background:'#ff3b30', borderColor:'#ff3b30', height:40, alignSelf:'flex-start', fontSize:11}} onConfirm={async()=>{
                  try{
                    await api(`/admin/reviews/${r.id}`, {method:'DELETE'});
                    setAdminReviews(old=>old.filter(x=>x.id!==r.id));
                    setNotice('Review deleted');
                  }catch(err){ setNotice(err.message); }
                }}>HOLD DELETE</HoldButton>
              </div>
            ))}
          </div>
        </div>
      )}

      {adminTab==='staff' && (
        <div>
          <div style={{background:'#fff3cd', border:'2px solid #121212', padding:10, marginBottom:12, fontSize:11}}><b>Staff management:</b> Make trusted users admin. Admins can see this panel. Be careful.</div>
          {adminUsers.filter(u=>u.role==='admin').map(u=><div key={u.id} style={{border:'2px solid #121212', padding:12, marginBottom:8, background:'#FFFCF8', display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, flexWrap:'wrap'}}><div><b>{u.name}</b> — {u.email} <span style={{background:'#121212', color:'#C9A87A', padding:'2px 6px', fontSize:9}}>ADMIN</span></div><button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>makeAdmin(u)}>REMOVE</button></div>)}
          {!adminUsers.filter(u=>u.role==='admin').length && <div className="empty">No admins besides you</div>}
          <h3 style={{fontFamily:'Anton', marginTop:16, fontWeight:400}}>ALL USERS — PROMOTE TO STAFF</h3>
          {filteredUsers.filter(u=>u.role!=='admin').slice(0,20).map(u=><div key={u.id} style={{display:'flex', justifyContent:'space-between', gap:8, padding:'8px 0', borderBottom:'1px solid #ddd', fontSize:11}}><span>{u.name} • {u.email}</span><button className="btn-black" style={{height:28, fontSize:10}} onClick={()=>makeAdmin(u)}>MAKE ADMIN</button></div>)}
        </div>
      )}

      {adminTab==='categories' && (
        <div style={{ background: '#fff', borderRadius: 16, padding: 20, marginBottom: 20 }}>
          <h3 style={{ margin: '0 0 12px' }}>Categories</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap:'wrap' }}>
            <input
              id="cat-input"
              value={catName}
              onChange={e => setCatName(e.target.value)}
              placeholder="New category name, e.g. Earrings"
              style={{ flex: '1 1 200px', padding: '12px 14px', borderRadius: 10, border: '1px solid #E5D5B7' }}
            />
            <button
              onClick={async () => {
                if (!catName.trim()) return;
                try {
                  if (editingCatId) {
                    const updated = await api(`/admin/categories/${editingCatId}`, { method: 'PUT', body: JSON.stringify({ name: catName.trim() }) });
                    setCategories(old => old.map(c => c.id === editingCatId ? updated : c));
                  } else {
                    const created = await api('/admin/categories', { method: 'POST', body: JSON.stringify({ name: catName.trim() }) });
                    setCategories(old => [...old, created]);
                  }
                  setCatName(''); setEditingCatId(null);
                  setNotice('Category saved');
                } catch (e) { setNotice(e.message); }
              }}
              style={{ background: '#121212', color: '#fff', border: 'none', padding: '12px 20px', borderRadius: 10, fontWeight: 700 }}
            >
              {editingCatId ? 'Save Category' : '+ Add Category'}
            </button>
            {editingCatId && <button onClick={() => { setEditingCatId(null); setCatName(''); }}>Cancel</button>}
          </div>

          <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {categories.map(c => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#FFFCF8', border: '1px solid #E5D5B7', padding: '8px 10px', borderRadius: 20 }}>
                <span>{c.name}</span>
                <button onClick={() => { setEditingCatId(c.id); setCatName(c.name); requestFocus('#cat-input','#cat-input','center');}}>Edit</button>
                <button onClick={async () => {
                  if (!confirm(`Delete "${c.name}"? Products in it will become Uncategorized.`)) return;
                  try {
                    await api(`/admin/categories/${c.id}`, { method: 'DELETE' });
                    setCategories(old => old.filter(x => x.id !== c.id));
                    setNotice('Category deleted');
                  } catch (e) { setNotice(e.message); }
                }}>✕</button>
              </div>
            ))}
            {!categories.length && <div style={{ padding: 12, opacity: 0.6 }}>No categories yet — add one above.</div>}
          </div>
        </div>
      )}

      {adminTab==='products' && (
        <div className="pf-wrap">
          <form id="pf-form" onSubmit={editingId? saveEdit : createProduct} className="pf">
            <div className="pf-head">
              <h3>{editingId? `EDIT PRODUCT #${editingId}` : 'CREATE NEW PRODUCT'}</h3>
              {editingId && <button type="button" className="btn-ghost" onClick={resetProdForm}><X size={13}/> CANCEL EDIT</button>}
            </div>

            <section className="pf-card">
              <h4>BASICS</h4>
              <div className="pf-grid">
                <label className="pf-field pf-full"><span>Product name *</span>
                  <input id="pf-name" required placeholder="e.g. Ceramic desk lamp" value={prodForm.name} onChange={e=>setProdForm(f=>({...f,name:e.target.value}))}/></label>
                <label className="pf-field"><span>Category</span>
                  <select value={prodForm.category} onChange={e=>setProdForm(f=>({...f,category:e.target.value}))}>{categoryOptions.filter(c=>c!=='All').map(c=><option key={c}>{c}</option>)}</select></label>
                <label className="pf-field"><span>Price (ZAR) *</span>
                  <input required type="number" step="0.01" min="0" inputMode="decimal" placeholder="0.00" value={prodForm.price} onChange={e=>setProdForm(f=>({...f,price:e.target.value}))}/></label>
                <label className="pf-field"><span>Stock *</span>
                  <input required type="number" min="0" inputMode="numeric" placeholder="0" value={prodForm.stock} onChange={e=>setProdForm(f=>({...f,stock:e.target.value}))}/></label>
                <label className="pf-field pf-full"><span>Description</span>
                  <textarea rows={4} placeholder="What makes it worth keeping?" value={prodForm.description} onChange={e=>setProdForm(f=>({...f,description:e.target.value}))}/></label>
              </div>
            </section>

            <section className="pf-card">
              <h4>PRICING &amp; VISIBILITY</h4>
              <div className="pf-grid">
                <div className="pf-toggle"><Toggle label="On sale" checked={!!prodForm.on_sale} onChange={v=>setProdForm(f=>({...f,on_sale:v}))}/><span><Tag size={12}/> ON SALE</span></div>
                <label className="pf-field"><span>Sale price (ZAR)</span>
                  <input type="number" step="0.01" min="0" inputMode="decimal" placeholder={prodForm.on_sale ? 'Sale price' : 'Turn on sale first'} value={prodForm.sale_price} onChange={e=>setProdForm(f=>({...f,sale_price:e.target.value}))} disabled={!prodForm.on_sale}/></label>
                <div className="pf-toggle"><Toggle label="Bestseller" checked={!!prodForm.is_bestseller} onChange={v=>setProdForm(f=>({...f, is_bestseller: v ? 1 : 0}))}/><span>⭐ BESTSELLER</span></div>
                <div className="pf-toggle"><Toggle label="Active" checked={!!prodForm.is_active} onChange={v=>setProdForm(f=>({...f,is_active:v}))}/><span>{prodForm.is_active ? 'ACTIVE' : 'HIDDEN · out of stock'}</span></div>
              </div>
            </section>

            <section className="pf-card">
              <h4>OPTIONS</h4>
              <div className="pf-grid">
                <label className="pf-field"><span>Measured in</span>
                  <select value={prodForm.unit || 'none'} onChange={e=>setProdForm(f=>({...f, unit:e.target.value}))}>
                    <option value="none">No measurement</option>
                    <option value="kg">Kilograms (kg)</option>
                    <option value="g">Grams (g)</option>
                    <option value="L">Litres (L)</option>
                    <option value="ml">Millilitres (ml)</option>
                    <option value="pcs">Pieces (pcs)</option>
                    <option value="pack">Pack</option>
                    <option value="pair">Pair</option>
                    <option value="size">Size (S,M,L...)</option>
                  </select></label>
                {prodForm.unit !== 'none' && (
                  <label className="pf-field"><span>{prodForm.unit === 'size' ? 'Sizes (comma separated)' : 'Value, e.g. 500'}</span>
                    <input value={prodForm.unit_value || ''} onChange={e=>setProdForm(f=>({...f, unit_value:e.target.value}))} placeholder={prodForm.unit === 'size' ? 'S,M,L,XL' : '500'}/></label>
                )}
                <div className="pf-toggle pf-full"><Toggle label="This product has different colours" checked={!!prodForm.has_colors} onChange={v=>setProdForm(f=>({...f, has_colors:v, colors: v ? f.colors : ''}))}/><span>🎨 HAS DIFFERENT COLOURS</span></div>
                {prodForm.has_colors && (
                  <label className="pf-field pf-full"><span>Colours (comma separated)</span>
                    <input value={prodForm.colors || ''} onChange={e=>setProdForm(f=>({...f, colors:e.target.value}))} placeholder="e.g. Black, White, Beige"/></label>
                )}
              </div>
            </section>

            <section className="pf-card">
              <h4>PHOTOS</h4>
              <p className="pf-hint">The main photo is the shop card. Up to 4 extras appear in the swipe gallery.</p>
              <div className="pf-grid">
                <label className="pf-field pf-full"><span>Main image URL *</span>
                  <div className="pf-img">
                    {prodForm.image_url ? <img src={prodForm.image_url} alt="" onError={e=>{e.currentTarget.style.visibility='hidden'}} onLoad={e=>{e.currentTarget.style.visibility='visible'}}/> : <i/>}
                    <input required placeholder="https://..." value={prodForm.image_url} onChange={e=>setProdForm(f=>({...f,image_url:e.target.value}))}/>
                  </div></label>
                {[0,1,2,3].map(i=>(
                  <label key={i} className="pf-field pf-full"><span>Extra image {i+1}</span>
                    <div className="pf-img">
                      {prodForm.images?.[i] ? <img src={prodForm.images[i]} alt="" onError={e=>{e.currentTarget.style.visibility='hidden'}} onLoad={e=>{e.currentTarget.style.visibility='visible'}}/> : <i/>}
                      <input placeholder="https://... (optional)" value={prodForm.images?.[i]||''} onChange={e=>{
                        const imgs=[...(prodForm.images||['','','',''])]; imgs[i]=e.target.value; setProdForm(f=>({...f,images:imgs}));
                      }}/>
                    </div></label>
                ))}
              </div>
            </section>

            <div className="pf-actions">
              <button type="button" className="btn-ghost" onClick={resetProdForm}>{editingId ? 'CANCEL' : 'CLEAR'}</button>
              <button type="submit" className="btn-black">{editingId ? 'SAVE CHANGES' : 'CREATE PRODUCT'}</button>
            </div>
          </form>

          <h4 className="pf-list-title">ALL PRODUCTS ({products.length})</h4>
          <div className="pf-list">
            {products.map(p=>(
              <div key={p.id} id={`pf-row-${p.id}`} className="pf-row" style={{opacity: isOutOfStock(p)?0.65:1}}>
                <img src={p.image_url} alt=""/>
                <div className="pf-info">
                  <b>{p.name} {p.on_sale&&<span className="pf-badge sale">SALE</span>} {isOutOfStock(p)&&<span className="pf-badge out">OUT</span>}</b>
                  <small>{p.category} • {p.on_sale?`${fmt(p.sale_price)} (was ${fmt(p.price)})`:fmt(p.price)} • Stock {p.stock} • {p.is_active?'Active':'Hidden'}</small>
                </div>
                {/* Hick's law: one main action (EDIT); the rest live behind MORE */}
                <div className="pf-rowact">
                  <button className="btn-ghost" style={{height:34, fontSize:10}} onClick={()=>startEdit(p)}>EDIT</button>
                  <MoreMenu>
                    <button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>quickSaleToggle(p)}><Tag size={12}/> {p.on_sale?'REMOVE SALE':'SALE'}</button>
                    <button className="btn-ghost" style={{height:32, fontSize:10}} onClick={()=>toggleStock(p)}><Archive size={12}/> {isOutOfStock(p)?'RESTOCK':'OUT'}</button>
                    <button className="btn-ghost" style={{height:32, fontSize:10, background: p.is_bestseller ? '#121212' : undefined, color: p.is_bestseller ? '#fff' : undefined}} onClick={async()=>{
                      await api(`/admin/products/${p.id}/bestseller`, {method:'PUT'});
                      const rows = await api('/products');
                      setProducts(rows);
                    }}>{p.is_bestseller ? '★ BESTSELLER' : 'MAKE BESTSELLER'}</button>
                    <HoldButton className="btn-black" style={{height:32, background:'#ff3b30', borderColor:'#ff3b30', fontSize:10}} onConfirm={()=>deleteProduct(p.id)}>HOLD TO DELETE</HoldButton>
                  </MoreMenu>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  </div>}
  {/* COOKIE BANNER */}
    {!cookieConsent && (
      <div className="cookie-bar" role="dialog" aria-label="Cookie notice">
        <span style={{flex:1, minWidth:220}}>
          We use cookies to keep your bag saved and make checkout work. By continuing, you agree to our <span onClick={()=>{ setShowTerms(true); setTermsTab('Privacy policy'); }} style={{textDecoration:'underline', cursor:'pointer', color:'#E9D9BF'}}>Privacy Policy</span>.
        </span>
        <button onClick={()=>{ localStorage.setItem('uc_cookie_consent','yes'); setCookieConsent(true); }} style={{
          background:'#E9D9BF', color:'#121212', border:'none', borderRadius:999,
          padding:'9px 18px', fontWeight:800, fontSize:11, letterSpacing:1, cursor:'pointer', flexShrink:0
        }}>
          GOT IT
        </button>
      </div>
    )}
</div>
}
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
