// WearAbout — standalone web app (GitHub Pages + Supabase + Photoroom + Claude).
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { findFaces, maskFaces, restoreFaces, warmFaces } from "./faces.js";

const CONFIGURED = !/YOUR-PROJECT|YOUR-ANON-KEY/.test(SUPABASE_URL + SUPABASE_ANON_KEY);
const sb = CONFIGURED ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

/* ---------- running inside the iPhone app (Capacitor) or a browser ---------- */
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugin = name => NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins[name] : null;
if(NATIVE) document.documentElement.classList.add("native");

/* ---------- constants ---------- */
// Share text, or a picture, through the phone's share sheet. In the iPhone app this uses the native share sheet.
async function shareOut({ text="", title="WearAbout", blob=null, filename="wearabout.png" }){
  if(NATIVE && plugin("Share")){
    let files;
    if(blob){ const FS=plugin("Filesystem"); const data=await base64(blob);
      const w=await FS.writeFile({ path:filename, data, directory:"CACHE" }); files=[w.uri]; }
    try { await plugin("Share").share({ title, text: text||undefined, files }); return "shared"; }
    catch(e){ if(/cancel/i.test(String(e&&e.message||e))) return "cancelled"; throw e; }
  }
  if(blob){ const file=new File([blob],filename,{type:blob.type||"image/png"});
    if(navigator.canShare&&navigator.canShare({files:[file]})){ try{ await navigator.share({files:[file], text:text||undefined}); return "shared"; }catch(e){ if(e&&e.name==="AbortError") return "cancelled"; throw e; } }
    return "unsupported"; }
  if(navigator.share){ try{ await navigator.share({title, text}); return "shared"; }catch(e){ if(e&&e.name==="AbortError") return "cancelled"; throw e; } }
  return "unsupported";
}
const TERMS_VERSION = "2026-11-10";   // bump when the Terms or Privacy Policy change in an important way
const CATS = ["Casual/Hangout","Errands","Office","WFH","Around the House","Active/Workout","Night Out","Work Event","Get Fancy","Travel Day","Festival","Beach/Resort"];
const DIMS = [["occasion_fit","Occasion fit",.30],["cohesion","Cohesion",.20],["proportion","Proportion & fit",.20],["color","Color",.20],["details","Finishing details",.10]];
const DIMS_GOAL = [["occasion_fit","Occasion fit",.25],["cohesion","Cohesion",.20],["proportion","Proportion & fit",.20],["color","Color",.15],["details","Finishing details",.10],["goal","Your goal",.10]];
const dimsFor = goal => goal ? DIMS_GOAL : DIMS;
const BADGES = [["Nailed the occasion","🎯"],["Color play","🎨"],["Great proportions","📐"],["Texture mix","🧶"],["Statement piece","✨"],["Polished details","💎"],["Tonal dressing","🤍"],["Pattern mixing","🌀"],["On goal","🏆"]];
const badgeIcon = n => (BADGES.find(b=>b[0]===n)||[,"🏅"])[1];
const ITEM_TYPES = ["top","bottom","dress","jacket","outerwear","shoes","bag","accessory","belt","hat","scarf","eyewear","other"];
// Closet sections. Accessories gathers the small extras: hats, sunglasses, scarves, belts, sports bras, cover-ups, running belts.
const ACCESSORY_TYPES = ["accessory","hat","eyewear","scarf","belt"];
const CLOSET_GROUPS = [["Tops",["top"]],["Bottoms",["bottom"]],["Dresses",["dress"]],["Jackets",["jacket"]],["Outerwear",["outerwear"]],["Shoes",["shoes"]],["Bags",["bag"]],["Accessories",ACCESSORY_TYPES],["Other",["other"]]];
const BEST = 8;
const TYPE_LABEL = {top:"Tops",bottom:"Bottoms",dress:"Dresses",jacket:"Jackets",outerwear:"Outerwear",shoes:"Shoes",bag:"Bags",accessory:"Accessories",belt:"Belts",hat:"Hats",scarf:"Scarves",eyewear:"Eyewear",other:"Other"};
const CAT_EMOJI = {"Beach/Resort":"🏖️","Travel Day":"✈️","Active/Workout":"🏃","Casual/Hangout":"☕","Errands":"🛍️","WFH":"🏠","Around the House":"🛋️","Office":"💼","Work Event":"🎤","Get Fancy":"🥂","Night Out":"🌙","Festival":"🎪"};
const TAG_SVG = '<svg viewBox="0 0 24 14" width="24" height="14" aria-hidden="true"><path d="M8.4 1H20.6A2.4 2.4 0 0 1 23 3.4v7.2a2.4 2.4 0 0 1-2.4 2.4H8.4C5 13 1.6 9.6 1.6 7S5 1 8.4 1Z" fill="#F2C690"/><circle cx="6.6" cy="7" r="1.3" fill="#FFF7EC"/></svg>';
const ICON = {
  hanger:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.6 6.4A2.4 2.4 0 1 1 12 8.8v1.6"/><path d="M12 10.4 2.8 17.2a.9.9 0 0 0 .5 1.6h17.4a.9.9 0 0 0 .5-1.6Z"/></svg>',
  closet:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="4" y="3" width="16" height="16" rx="1.5"/><path d="M12 3v16M6 19v2M18 19v2"/><path d="M10 10v2M14 10v2" stroke-linecap="round"/></svg>',
  chev:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>',
  bulb:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z"/></svg>',
  star:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z"/></svg>',
  feed:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="3" width="16" height="12" rx="2"/><path d="M4 19h16M4 22h10" stroke-linecap="round"/></svg>',
  people:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.7"/><path d="M17 14.5c2.4 0 4.1 1.5 4.5 4.5"/></svg>',
  bubble:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.2 0-2.3-.2-3.3-.6L4 20l1.3-3.7A7.2 7.2 0 0 1 4 11.5C4 7.4 7.6 4 12 4s8 3.4 8 7.5Z"/></svg>',
  heart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z"/></svg>',
  heartFill:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z"/></svg>',
  chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12Z"/></svg>',
  tag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 12.2V4h8.2l9.3 9.3a1.5 1.5 0 0 1 0 2.1l-6.1 6.1a1.5 1.5 0 0 1-2.1 0Z"/><circle cx="7.5" cy="8.5" r="1.4"/></svg>',
  share:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  more:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 5 8 12l7 7"/></svg>',
};

/* ---------- state ---------- */
const S = { imgOk:{}, imgLoading:{},
  uid:null, email:"", loaded:false,
  profile:null, fits:[], recs:[], out:new Set(), inc:new Set(), people:{}, posts:[], hearts:{},
  urls:{},
  view:"home", filter:{cat:null,best:false},
  flow:null, fitId:null, share:null, confirmDel:false, friendMsg:"", codeIn:"", handleIn:null, goal:"", goalEdit:false, goalIn:null, buyRecs:true, ideasFilter:"all",
  closet:[], closetReady:false, closetSort:"most", closetLayout:(()=>{ try{ return localStorage.getItem("wa_closet_layout")||"rack"; }catch{ return "rack"; } })(), rackMenu:null, rackAdd:false, itemId:null, itemEdit:null, mergeAsk:null, confirmRemove:false, fitBack:"home",
  auth:{step:"email", email:"", code:"", busy:false, msg:""},
};

/* ---------- invites ---------- */
// A friend's invite link looks like .../wearabout/?invite=ABC123. Keep the code until they're signed in.
// The public web address. Inside the iPhone app the page address is local (capacitor://), so links use the website.
const WEB_URL = "https://bossdragon1120.github.io/wearabout/";
const APP_URL = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : WEB_URL;
// Links also carry a private token (&t=...) that makes the friendship mutual right away.
(function captureInvite(){
  const q=new URLSearchParams(location.search), code=q.get("invite"), tok=q.get("t");
  try {
    if(code && /^[A-Za-z0-9]{4,8}$/.test(code)){ localStorage.setItem("wa_invite", code.toUpperCase()); localStorage.removeItem("wa_invite_t"); }
    if(tok && /^[A-Za-z0-9]{16,40}$/.test(tok)) localStorage.setItem("wa_invite_t", tok);
  } catch {}
  if(code||tok){ const u=new URL(location.href); u.searchParams.delete("invite"); u.searchParams.delete("t"); history.replaceState(null,"",u.pathname+u.search+u.hash); }
})();
// Opening from a notification: ?go=feed or ?go=friends.
const START_POST = new URLSearchParams(location.search).get("post");
const START_VIEW = (()=>{ const g=new URLSearchParams(location.search).get("go"); if(g){ const u=new URL(location.href); u.searchParams.delete("go"); u.searchParams.delete("post"); history.replaceState(null,"",u.pathname+u.search+u.hash); } return ["feed","friends","reports"].includes(g)?g:null; })();
const pendingInvite = () => { try{ return localStorage.getItem("wa_invite")||""; }catch{ return ""; } };
const pendingToken = () => { try{ return localStorage.getItem("wa_invite_t")||""; }catch{ return ""; } };
const clearInvite = () => { try{ localStorage.removeItem("wa_invite"); localStorage.removeItem("wa_invite_t"); }catch{} };

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl = u => /^https?:\/\/[^\s"'<>]+$/i.test(String(u||"").trim()) ? String(u).trim() : "";
const google = q => "https://www.google.com/search?q=" + encodeURIComponent(q);
const shopSearch = q => "https://www.google.com/search?tbm=shop&q=" + encodeURIComponent(q);
const fmtScore = n => (Math.round(n*10)%10===0) ? String(Math.round(n)) : Number(n).toFixed(1);
function localDate(d=new Date()){ const p=n=>String(n).padStart(2,"0"); return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate()); }
function addDays(ds,n){ const [y,m,d]=ds.split("-").map(Number); return localDate(new Date(y,m-1,d+n)); }
const longDate = ts => new Date(ts).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
function ago(ts){ const s=(Date.now()-new Date(ts))/1000; if(s<60) return "just now"; if(s<3600) return Math.floor(s/60)+"m ago"; if(s<86400) return Math.floor(s/3600)+"h ago"; if(s<604800) return Math.floor(s/86400)+"d ago"; return longDate(ts); }
let toastT;
function toast(msg, undo, label="Undo"){
  const t=$("#toast"); t.textContent=msg;
  if(undo){ const b=document.createElement("button"); b.className="toast-undo"; b.textContent=label;
    b.onclick=()=>{ t.hidden=true; Promise.resolve(undo()).catch(()=>toast(label==="Undo"?"Couldn't undo. Try again.":"Something went wrong. Try again.")); }; t.append(b); }
  t.hidden=false; clearTimeout(toastT); toastT=setTimeout(()=>t.hidden=true, undo?5000:msg.length>45?3500:2200);
}
const url = (bucket,path) => S.urls[bucket+":"+path] || "";
const me = () => S.uid;
const mutual = () => [...S.out].filter(id=>S.inc.has(id));
function displayName(id){ if(id===S.uid) return "You"; return (S.people[id] && S.people[id].handle) || "A friend"; }
// A friend's photo when they've added one, otherwise their colored initial.
function avatar(id, cls=""){
  const pr=id===S.uid?S.profile:S.people[id], u=pr&&pr.avatar_path&&url("avatars",pr.avatar_path);
  // Show a photo only once it has fully loaded, so it never appears half-drawn; until then, the color circle.
  if(u && S.imgOk[u]) return `<img class="avatar ${cls}" src="${esc(u)}" alt="">`;
  if(u) preloadAvatar(u);
  const name=id===S.uid?((S.profile&&S.profile.handle)||""):displayName(id);
  // No name yet: a neutral person shape instead of a confusing letter.
  if(!name.trim()) return `<span class="avatar noname ${cls}" style="background:${avatarColor(id)}"><svg viewBox="0 0 24 24" width="62%" height="62%" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8.5" r="4.2"/><path d="M3.8 21c.9-4.3 4.2-6.8 8.2-6.8s7.3 2.5 8.2 6.8z"/></svg></span>`;
  return `<span class="avatar ${cls}" style="background:${avatarColor(id)}">${esc(name.slice(0,1).toUpperCase())}</span>`;
}
function preloadAvatar(u){
  if(S.imgLoading[u]) return; S.imgLoading[u]=true;
  const im=new Image(); im.src=u;
  (im.decode?im.decode():new Promise((res,rej)=>{ im.onload=res; im.onerror=rej; }))
    .then(()=>{ S.imgOk[u]=true; clearTimeout(S.avT); S.avT=setTimeout(()=>softRender(["feed","friends","profile","home","share"]),30); })
    .catch(()=>{});   // a broken photo just keeps the color circle
}
function avatarColor(id){ let h=0; for(const c of String(id)) h=(h*31+c.charCodeAt(0))>>>0; return `hsl(${h%360} 42% 46%)`; }

/* ---------- images ---------- */
function loadImage(src){ return new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(new Error("image")); i.src=src; }); }
function toBlob(c,type="image/jpeg",q=.88){ return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error("blob")),type,q)); }
function scaled(img,maxEdge){
  const w=img.naturalWidth||img.width, h=img.naturalHeight||img.height, s=Math.min(1,maxEdge/Math.max(w,h));
  const c=document.createElement("canvas"); c.width=Math.round(w*s); c.height=Math.round(h*s);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height); return c;
}
// Decode a blob into an image, then release the temporary link so memory doesn't pile up.
async function blobImage(blob){ const u=URL.createObjectURL(blob); try { return await loadImage(u); } finally { URL.revokeObjectURL(u); } }
async function jpeg(blobOrImg, maxEdge, q=.88){
  const img = blobOrImg instanceof Blob ? await blobImage(blobOrImg) : blobOrImg;
  return toBlob(scaled(img,maxEdge),"image/jpeg",q);
}
function base64(blob){ return new Promise(r=>{ const fr=new FileReader(); fr.onload=()=>r(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); }); }

/* ---------- Supabase calls ---------- */
async function signUrls(bucket, paths){
  const need=[...new Set(paths.filter(p=>p && !S.urls[bucket+":"+p]))];
  for(let i=0;i<need.length;i+=200){
    const { data } = await sb.storage.from(bucket).createSignedUrls(need.slice(i,i+200), 60*60*6);
    (data||[]).forEach(d=>{ if(d.signedUrl) S.urls[bucket+":"+d.path]=d.signedUrl; });
  }
}
async function callFn(name, payload, asBlob=false){
  const { data:{ session } } = await sb.auth.getSession();
  if(!session) throw new Error("Sign in again.");
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, { method:"POST",
      headers:{ "Content-Type":"application/json", Authorization:`Bearer ${session.access_token}`, apikey:SUPABASE_ANON_KEY },
      body: JSON.stringify(payload) });
  } catch { throw new Error("No connection. Check your signal and try again."); }
  if(!res.ok){ let msg=""; try{ const j=await res.json(); msg=j.error||j.message||j.msg||""; }catch{}
    throw new Error((msg||"Something went wrong. Try again.")+` (code ${res.status})`); }
  return asBlob ? res.blob() : res.json();
}
// Photo links are signed for 6 hours; start fresh after 5 so a long-open app never shows broken images.
function freshUrls(){ if(S.urlsAt && Date.now()-S.urlsAt <= 5*3600e3) return false; S.urls={}; S.urlsAt=Date.now(); S.socialAt=0; S.palettes={}; return true; }
async function loadMine(){
  freshUrls();
  const [f,r,p,g,c,ph] = await Promise.all([
    sb.from("fits").select("*").order("created_at",{ascending:false}).limit(1000),
    sb.from("saved_recs").select("*").order("created_at",{ascending:false}),
    sb.from("profiles").select("*").eq("id",S.uid).maybeSingle(),
    sb.from("user_settings").select("*").eq("user_id",S.uid).maybeSingle(),
    sb.from("closet_items").select("*").order("created_at",{ascending:true}),
    sb.from("contacts").select("phone").eq("user_id",S.uid).maybeSingle(),
  ]);
  S.fits=f.data||[]; S.recs=r.data||[]; S.profile=p.data||null; S.goal=(g.data&&g.data.style_goal)||"";
  S.buyRecs=!(g.data && g.data.buy_recs===false);
  // 18+ and Terms: before the database has the column, don't block anyone.
  S.termsReady=!!(g.data ? ("terms_accepted_at" in g.data) : await sb.from("user_settings").select("terms_accepted_at").limit(1).then(r=>!r.error));
  S.termsOk=!S.termsReady || !!(g.data&&g.data.terms_accepted_at);
  if(S.termsReady && !S.termsOk){ let pend=null; try{ pend=localStorage.getItem("wa_agree_pending"); }catch{}
    if(pend){ S.termsOk=true; acceptTerms(); } }
  // AI consent (App Store rule): before the database has the column, treat everyone as agreed so nothing breaks.
  S.consentReady=!!(g.data ? ("ai_consent_at" in g.data) : await sb.from("user_settings").select("ai_consent_at").limit(1).then(r=>!r.error));
  S.aiConsent=!S.consentReady || !!(g.data&&g.data.ai_consent_at); S.aiConsentAt=(g.data&&g.data.ai_consent_at)||null;
  sb.from("moderators").select("user_id").eq("user_id",S.uid).maybeSingle().then(r=>{ S.isMod=!r.error&&!!r.data; if(S.isMod) loadReports(); });
  sb.from("blocks").select("blocked,blocked_name").then(r=>{ S.blocksReady=!r.error; S.blocks=r.data||[]; softRender(["profile"]); });
  S.notifyReady=!!(g.data ? ("notify_posts" in g.data) : await sb.from("user_settings").select("notify_posts").limit(1).then(r=>!r.error));
  S.notify={posts:!(g.data&&g.data.notify_posts===false), friends:!(g.data&&g.data.notify_friends===false)};
  S.closetReady=!c.error; S.closet=c.data||[];
  S.chatReady=!ph.error; S.myPhone=(ph.data&&ph.data.phone)||"";
  S.avatarReady=!!(S.profile && "avatar_path" in S.profile);
  if(S.profile&&S.profile.avatar_path) signUrls("avatars",[S.profile.avatar_path]).then(()=>softRender(["friends","profile","feed"])).catch(()=>{});
  await signUrls("fits", [...S.fits.map(x=>x.thumb_path), ...S.closet.map(c=>c.crop_path).filter(Boolean)]);
  S.mineAt=Date.now();
}
async function loadSocial(){
  // Links went stale: re-sign your own thumbnails and close-ups too, so other tabs don't go blank.
  if(freshUrls()) signUrls("fits", [...S.fits.map(x=>x.thumb_path), ...S.closet.map(c=>c.crop_path).filter(Boolean)]).then(()=>softRender(["home","closet","item","saved"])).catch(()=>{});
  // Friendships and posts don't depend on each other, so fetch them together, then names, hearts and photos together.
  const [{ data:fr }, { data:posts }, asks] = await Promise.all([
    sb.from("friendships").select("user_id,friend_id,created_at"),
    sb.from("posts").select("*").order("created_at",{ascending:false}).limit(60),
    sb.from("piece_asks").select("*").order("created_at",{ascending:false}).limit(500),
  ]);
  // "Love this piece?" asks: yours, and ones about your posts (until 012 is run, the feature stays hidden).
  S.asksReady=!asks.error; S.asks=asks.data||[];
  S.out=new Set((fr||[]).filter(x=>x.user_id===S.uid).map(x=>x.friend_id));
  S.inc=new Set((fr||[]).filter(x=>x.friend_id===S.uid).map(x=>x.user_id));
  const ids=[...new Set([...S.out,...S.inc])];   // re-read names and photos each time, since friends can change them
  const list=posts||[];
  const chatters=[...new Set(list.filter(p=>chatOpen(p)&&p.user_id!==S.uid).map(p=>p.user_id))];
  const [pr, h, , ct, cm] = await Promise.all([
    ids.length ? sb.from("profiles").select((S.avatarReady?"id,handle,avatar_path":"id,handle")+(S.asksReady?",allow_asks":"")).in("id",ids) : {data:[]},
    list.length ? sb.from("hearts").select("post_id,user_id").in("post_id",list.map(p=>p.id)) : {data:[]},
    signUrls("posts", list.flatMap(p=>[p.image_path, ...(p.plugs||[]).map(g=>g.img).filter(Boolean), ...(p.pieces||[]).map(g=>g.img).filter(Boolean)])),
    chatters.length ? sb.from("contacts").select("user_id,phone").in("user_id",chatters) : {data:[]},
    list.length ? sb.from("comments").select("id,post_id,user_id,body,created_at").in("post_id",list.map(p=>p.id)).order("created_at",{ascending:true}).limit(1000) : {data:[]},
  ]);
  // Comments on looks (until 014 is run, the feature stays hidden).
  S.commentsReady=!(cm&&cm.error); S.comments={}; (cm&&cm.data||[]).forEach(c=>(S.comments[c.post_id]||(S.comments[c.post_id]=[])).push(c));
  S.phones={}; (ct&&ct.data||[]).forEach(x=>S.phones[x.user_id]=x.phone);
  (pr.data||[]).forEach(p=>S.people[p.id]=p);
  if(S.avatarReady) await signUrls("avatars", Object.values(S.people).map(p=>p.avatar_path).filter(Boolean));
  const hearts={};
  (h.data||[]).forEach(x=>{ const e=hearts[x.post_id]||(hearts[x.post_id]={count:0,mine:false}); e.count++; if(x.user_id===S.uid) e.mine=true; });
  { const hid=hiddenPosts(); S.posts=list.filter(p=>!hid.has(p.id)); } S.hearts=hearts; S.socialAt=Date.now();
  if(S.postCount===undefined||S.postCount===0){ const { count } = await sb.from("posts").select("id",{count:"exact",head:true}).eq("user_id",S.uid); S.postCount=count||0; }
  // When each friendship became mutual (the later of the two sides), for the "new friend" dot.
  const since={}; (fr||[]).forEach(x=>{ const other=x.user_id===S.uid?x.friend_id:x.user_id; since[other]=since[other]&&since[other]>x.created_at?since[other]:x.created_at; });
  S.friendSince=since; updateBadges();
}

/* ---------- what's new (tab dots) ---------- */
// Per phone: when you last looked at the Feed and Friends tabs. New posts or new friends since then get a dot.
function seenGet(){ try{ return JSON.parse(localStorage.getItem("wa_seen_"+S.uid)||"null"); }catch{ return null; } }
function seenSet(k){ const s=seenGet()||{}; s[k]=new Date().toISOString(); try{ localStorage.setItem("wa_seen_"+S.uid, JSON.stringify(s)); }catch{} }
function updateBadges(){
  if(!S.uid) return;
  let seen=seenGet(); if(!seen){ seenSet("feed"); seenSet("friends"); seen=seenGet()||{}; }   // first time on this phone: nothing is "new"
  const m=new Set(mutual());
  S.dotFeed = S.view!=="feed" && S.posts.some(p=>p.user_id!==S.uid && p.created_at>(seen.feed||""));
  const newFriends=[...m].filter(id=>(S.friendSince||{})[id]>(seen.friends||""));
  const newRequests=[...S.inc].filter(id=>!S.out.has(id) && (S.friendSince||{})[id]>(seen.friends||""));
  S.dotFriends = S.view!=="friends" && (newFriends.length+newRequests.length)>0;
  // Once per visit, say who's new.
  if(newFriends.length && S.view!=="friends" && !S.toldFriends){ S.toldFriends=true;
    const names=newFriends.map(id=>firstName(id)); toast(names.length===1?`You and ${names[0]} are now friends 💛`:`${names.length} new friends on WearAbout 💛`); }
  renderTabs();
}

/* ---------- streak ---------- */
function streakInfo(){
  const today=localDate(), key="wa_streak_"+S.uid;
  // Before your fits load, use what we knew last time, so the Fits banner doesn't flash purple and then turn light.
  if(!S.loaded){ try{ const c=JSON.parse(localStorage.getItem(key)||"null");
    if(c&&c.date===today) return {n:c.n, loggedToday:c.loggedToday};
    if(c&&c.date===addDays(today,-1)) return {n:c.loggedToday?c.n:0, loggedToday:false}; }catch{} return {n:0, loggedToday:false, unknown:true}; }
  const days=new Set(S.fits.map(f=>f.local_date));
  let d=days.has(today)?today:addDays(today,-1), n=0;
  while(days.has(d)){ n++; d=addDays(d,-1); }
  const r={n, loggedToday:days.has(today)};
  try{ localStorage.setItem(key, JSON.stringify({date:today, ...r})); }catch{}
  return r;
}


/* ---------- screen updates ---------- */
// Update the screen in place instead of rebuilding it: photos don't flash, an open breakdown stays open,
// sideways-scrolled chip rows keep their place, and the field you're typing in keeps focus and the keyboard.
const keyOf = n => n.nodeType===1 ? (n.id || n.getAttribute("data-key") || null) : null;
function syncAttrs(from, to){
  for(const a of [...from.attributes]) if(!to.hasAttribute(a.name) && !(from.tagName==="DETAILS" && a.name==="open")) from.removeAttribute(a.name);
  for(const a of [...to.attributes]) if(from.getAttribute(a.name)!==a.value && !(from.tagName==="DETAILS" && a.name==="open")) from.setAttribute(a.name, a.value);
}
function morphEl(from, to){
  if(from.isEqualNode(to)) return;
  const tag=from.tagName, typing = from===document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(tag);
  syncAttrs(from, to);
  if(tag==="INPUT"){
    if(!typing && from.type!=="file") from.value = to.getAttribute("value") ?? "";
    if(from.type==="checkbox"||from.type==="radio") from.checked = to.hasAttribute("checked");
    return;
  }
  if(tag==="TEXTAREA"){ if(!typing) from.value = to.textContent; return; }
  if(tag==="CANVAS") return;                       // drawn by code, keep its pixels
  morphChildren(from, to);
  if(tag==="SELECT" && !typing){ const i=[...to.options].findIndex(o=>o.hasAttribute("selected")); from.selectedIndex = i<0?0:i; }
}
function morphChildren(from, to){
  const keyed=new Map(); for(const c of from.childNodes){ const k=keyOf(c); if(k) keyed.set(k,c); }
  let cur=from.firstChild;
  for(const next of [...to.childNodes]){
    const k=keyOf(next); let match=null;
    if(k){ match=keyed.get(k); if(match && match.tagName!==next.tagName) match=null; }
    else if(cur && !keyOf(cur) && cur.nodeType===next.nodeType && cur.nodeName===next.nodeName) match=cur;
    if(match){
      if(match!==cur) from.insertBefore(match, cur);
      if(match.nodeType===1) morphEl(match, next); else if(match.nodeValue!==next.nodeValue) match.nodeValue=next.nodeValue;
      cur=match.nextSibling;
    } else from.insertBefore(next, cur);
  }
  while(cur){ const n=cur.nextSibling; from.removeChild(cur); cur=n; }
}
function setHTML(el, html){
  if(!el.firstChild){ el.innerHTML=html; return; }
  const t=document.createElement("template"); t.innerHTML=html; morphChildren(el, t.content);
}

/* ---------- render ---------- */
function render(){
  const m=$("#main"), signedIn=!!S.uid;
  $("#appbar").hidden=!signedIn;
  if(!CONFIGURED){ setHTML(m,`<div class="auth"><div class="mark">Wear<span>About</span></div><div class="note">Almost there. Add your Supabase address and key to <b>config.js</b> (see the README), then reload.</div></div>`); return; }
  if(!signedIn){ setHTML(m, viewAuth()); return; }
  if(S.loaded && !S.termsOk){ $("#appbar").hidden=true; if(heroObs){ heroObs.disconnect(); heroObs=null; } const fab=$("#fab"); if(fab) fab.hidden=true; S.renderedView="gate"; setHTML(m, viewGate()); return; }
  renderTabs();
  const v=S.view;
  const prev=S.renderedView; S.renderedView=v+"|"+(S.flow?S.flow.step:"")+"|"+(S.fitId||"")+"|"+(S.itemId||"");
  if(prev!==S.renderedView){ S.dimOpen=null; S.dimsShow=false; S.itemsEdit=false; }   // each fit's score opens with all notes closed
  const html = v==="flow"?(S.flow&&S.flow.step==="result"?viewResult():viewFlow()) : v==="fit"?viewFit() : v==="share"?viewShare() : v==="feed"?viewFeed() : v==="saved"?viewSaved() : v==="friends"?viewFriends() : v==="profile"?viewProfile() : v==="reports"?viewReports() : v==="closet"?viewCloset() : v==="item"?viewItem() : viewHome();
  const sheets = consentSheet() + (v==="feed" ? reportSheet()+blockSheet()+answerSheet() : "") + (v==="home" ? milestoneSheet() : "");
  // A different screen starts fresh (so old open panels don't carry over); the same screen updates in place.
  if(prev!==S.renderedView) m.innerHTML=html+sheets; else setHTML(m, html+sheets);
  if(v==="share") drawShare();
  if(S.avatarEdit&&S.avatarEdit.img) drawAvatar();
  watchHero();
}
function softRender(views){
  const a=document.activeElement, typing=a && a.closest && a.closest("#main") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  if(views.includes(S.view) && !typing && !S.dragging) render();
}
// A floating camera button on Fits, shown once the big "Add your fit" card has scrolled out of view.
let heroObs=null;
function watchHero(){
  const fab=$("#fab"); if(!fab) return;
  const hero=$("#logHero"), show=v=>{ fab.hidden=!v; };
  if(heroObs){ heroObs.disconnect(); heroObs=null; }
  if(S.view!=="home" || !hero){ show(false); return; }
  heroObs=new IntersectionObserver(([e])=>show(!e.isIntersecting), {rootMargin:"-60px 0px 0px 0px"}); heroObs.observe(hero);
}
function renderTabs(){
  const homeish=["home","fit","flow","share"].includes(S.view);
  const on=id=>id==="home"?homeish:id==="closet"?["closet","item"].includes(S.view):id==="friends"?["friends","profile","reports"].includes(S.view):S.view===id;
  const dot=id=>(id==="feed"&&S.dotFeed)||(id==="friends"&&(S.dotFriends||(S.isMod&&(S.modReports||[]).length>0)));
  const t=(id,label,icon)=>`<button class="tab ${on(id)?"on":""}" data-act="nav" data-view="${id}" aria-current="${on(id)?"page":"false"}" ${dot(id)?`aria-label="${label}, something new"`:""}>${icon}<span>${label}</span>${dot(id)?`<i class="tabdot" aria-hidden="true"></i>`:""}</button>`;
  setHTML($("#tabs"), t("home","Fits",ICON.hanger)+t("feed","Feed",ICON.feed)+t("closet","Closet",ICON.closet)+t("saved","Recs",ICON.bulb)+t("friends","Friends",ICON.people));
}

/* --- sign in --- */
function viewAuth(){
  const a=S.auth;
  return `<form class="auth" id="authForm" novalidate>
    <div class="mark">Wear<span>About</span></div>
    <p class="lead">Snap your outfit, get a style score, and share your best fits with friends. Your closet builds itself as you go.</p>
    ${pendingInvite()?`<div class="note">You've been invited by a friend. Sign in and you'll be connected automatically.</div>`:""}
    ${a.step==="email" ? `
      <div class="field"><label for="authEmail">Email</label>
        <input class="input" id="authEmail" type="email" autocomplete="email" inputmode="email" value="${esc(a.email)}" placeholder="you@example.com" required></div>
      <label class="agree"><input type="checkbox" id="authAgree" ${a.agree?"checked":""}><span>I'm 18 or older, and I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
      <button class="btn primary block" type="submit" ${a.busy?"disabled":""}>${a.busy?"Sending…":"Email me a sign-in code"}</button>`
    : `
      <p>We sent a code to <b>${esc(a.email)}</b>. Enter it here. If the email has a sign-in link instead, tapping it signs you in too.</p>
      <div class="field"><label for="authCode">Sign-in code</label>
        <input class="input codeinput" id="authCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" value="${esc(a.code)}" required></div>
      <button class="btn primary block" type="submit" ${a.busy?"disabled":""}>${a.busy?"Checking…":"Sign in"}</button>
      <button class="link" type="button" data-act="authBack">Use a different email</button>`}
    ${a.msg?`<p class="small">${esc(a.msg)}</p>`:""}
  </form>`;
}
async function submitAuth(){
  const a=S.auth; if(a.busy) return;
  a.msg=""; a.busy=true; render();
  try{
    if(a.step==="email"){
      const email=a.email.trim(); if(!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a valid email address.");
      if(!a.agree) throw new Error("Please confirm you're 18 or older and agree to the Terms and Privacy Policy.");
      try{ localStorage.setItem("wa_agree_pending", TERMS_VERSION); }catch{}
      // If the email arrives as a link instead of a code, send it back to this exact app address.
      const { error } = await sb.auth.signInWithOtp({ email, options:{ shouldCreateUser:true, emailRedirectTo: APP_URL } });
      if(error) throw error;
      a.email=email; a.step="code";
    } else {
      const token=a.code.replace(/\D/g,""); if(token.length<6) throw new Error("Enter the code from the email.");
      const { error } = await sb.auth.verifyOtp({ email:a.email, token, type:"email" });
      if(error) throw new Error("That code didn't work. Check it or request a new one.");
    }
  }catch(e){ a.msg=e.message||"Something went wrong. Try again."; }
  a.busy=false; render();
  if(a.step==="code") setTimeout(()=>$("#authCode")?.focus(),0);
}

/* --- home --- */
const badgeChips = list => (list&&list.length) ? `<div class="badges">${list.map(n=>`<span class="bdg">${badgeIcon(n)} ${esc(n)}</span>`).join("")}</div>` : "";
const GOAL_IDEAS = ["Executive","Polished","Minimalist","Classic","Sporty","Streetwear","Artsy","Edgy","Feminine","Romantic","Bohemian","Preppy","More color"];
function goalRow(){
  if(S.goalEdit) return `<div class="goalrow editing"><label for="goalIn" class="small" style="font-weight:600">Your style goal</label>
    <div class="row" style="flex-wrap:nowrap"><input class="input" id="goalIn" maxlength="40" value="${esc(S.goalIn ?? S.goal)}" placeholder="e.g. more executive, sportier, more color"><button class="btn sm primary" data-act="saveGoal">Save</button></div>
    <div class="chipgrid goalideas">${GOAL_IDEAS.map(g=>`<button class="chip ${String(S.goalIn ?? S.goal).toLowerCase()===g.toLowerCase()?"on":""}" data-act="pickGoal" data-goal="${esc(g)}">${esc(g)}</button>`).join("")}</div>
    <p class="small muted">Counts for 10% of each new fit's score.${S.goal?` <button class="link small" data-act="clearGoal">Remove goal</button>`:""}</p></div>`;
  return `<div class="goalrow">🧭 <span>${S.goal?`<b>${esc(S.goal)}</b>`:"Not set"}</span><button class="link small" data-act="editGoal">${S.goal?"Edit":"Set one"}</button></div>`;
}
/* --- getting people to the first fit and the first post (no names: people may not set a real one) --- */
// Home headline, a different one each day.
const HOME_LINES = ["Fit check! What’s the look today?","Okay, show us the fit 👀","Today’s fit, please ✨","What’s the occasion?"];
const FIRST_FIT_LINES = ["Don’t be shy. Flaunt it.","Mirror selfie? Perfect. That’s all it takes.","Day one of your streak is one photo away."];
const pick = (list, key) => list[(S.pickSeed ?? (S.pickSeed=Math.floor(Math.random()*1000)) ) % list.length];
function firstPostLine(){
  const friendPosted=S.posts.some(p=>p.user_id!==S.uid);
  const x=S.fits[0], occ=x && {"Night Out":"night out","Get Fancy":"dressed-up","Festival":"festival","Travel Day":"travel day","Beach/Resort":"beach","Work Event":"work event"}[x.category];
  const lines=["Your friends haven’t seen your style yet."];
  if(occ) lines.push(`That ${occ} fit deserves an audience ${CAT_EMOJI[x.category]||"✨"}`);
  if(friendPosted) return "Your friends are posting. Share yours and say hi 👋";
  return pick(lines);
}
const neverPosted = () => S.postCount===0 && !S.posts.some(p=>p.user_id===S.uid);
// New accounts: a short 3-card intro, then name and photo, then the first fit.
const INTRO=[
  {art:`<div class="ia ia-snap"><div class="ia-photo">${'<svg viewBox="0 0 60 90" aria-hidden="true"><circle cx="30" cy="18" r="10"/><path d="M14 38q16-10 32 0l-3 26H17Z"/><path d="M18 64h10l-1 24h-8Zm14 0h10l-1 24h-8Z"/></svg>'}</div>
    <span class="ia-chip c1">White tee</span><span class="ia-chip c2">Denim jacket</span><span class="ia-chip c3">Sneakers</span></div>`,
   title:"Snap today’s fit", text:"One photo a day. We give it a clean backdrop, and every piece you wear lands in your closet."},
  {art:`<div class="ia ia-score"><div class="ia-ring"><b>8.6</b><span>style</span></div><span class="ia-chip c1">Great color balance</span><span class="ia-chip c2">Try a belt</span></div>`,
   title:"Get a style score", text:"Quick feedback on what’s working, with tips toward your style goal. Your score is just for you."},
  {art:`<div class="ia ia-share"><div class="ia-post"><div class="ia-postimg">${ICON.heart}</div><div class="ia-band">Let’s catch up ☕</div></div><div class="ia-faces"><i></i><i></i><i></i></div></div>`,
   title:"Share with close friends", text:"Only friends you invite see your fits. Heart them, and chat about the ones you love."},
];
const introKey=()=>"wa_intro_"+S.uid;
const needsIntro=()=>{ if(S.introDone||!S.loaded||S.fits.length) return false; if(S.inIntro) return true;
  try{ if(localStorage.getItem(introKey())) return false; }catch{}
  if(String(S.profile?.handle||"").trim()) return false; // existing accounts skip it
  return S.inIntro=true; };
function introCards(){
  const i=S.introI||0, last=i===INTRO.length-1;
  return `<div class="intro"><div class="intro-track" id="introTrack">${INTRO.map((c,k)=>`<section class="intro-card" data-key="ic${k}">${c.art}<h2>${c.title}</h2><p>${c.text}</p></section>`).join("")}</div>
    <div class="intro-dots" aria-hidden="true">${INTRO.map((_,k)=>`<span class="${k===i?"on":""}"></span>`).join("")}</div>
    <button class="btn primary block lg" data-act="introNext" id="introNext">${last?"Get started":"Next"}</button>
    <button class="link small ${last?"invisible":""}" data-act="introDone" id="introSkip">Skip</button></div>`;
}
function introSync(){
  const tr=$("#introTrack"); if(!tr) return;
  const i=Math.round(tr.scrollLeft/tr.clientWidth); if(i===S.introI) return; S.introI=i;
  document.querySelectorAll(".intro-dots span").forEach((d,k)=>d.classList.toggle("on",k===i));
  const last=i===INTRO.length-1; $("#introNext").textContent=last?"Get started":"Next"; $("#introSkip").classList.toggle("invisible",last);
}
document.addEventListener("scroll", e=>{ if(e.target.id==="introTrack") introSync(); }, true);
// New accounts: set your name and photo right after signing in, before the first fit.
const setupKey=()=>"wa_setup_"+S.uid;
// Once shown it stays up until you tap Continue or Skip (your name autosaves while you type).
const needsSetup=()=>{ if(S.setupDone||!S.loaded||!S.profile) return false; if(S.inSetup) return true;
  if(String(S.profile.handle||"").trim()) return false;
  try{ if(localStorage.getItem(setupKey())) return false; }catch{}
  return S.inSetup=true; };
function setupCard(){
  const p=S.profile;
  return `<div class="welcome setup"><p class="welcome-kicker">Welcome to WearAbout</p><h2>First, how will friends know it's you?</h2>
    <div class="profilecard">
      ${S.avatarReady?`<button class="avatarbtn" data-act="avatarMenu" aria-label="${p.avatar_path?"Change your photo":"Add a photo"}">${avatar(S.uid,"xl")}<span class="camerabadge" aria-hidden="true">📷</span></button>
        <button class="link small" data-act="avatarMenu">${p.avatar_path?"Change photo":"Add a photo (optional)"}</button>`:""}
      <div class="field namefield"><label for="handleIn">Your name</label>
        <input class="input" id="handleIn" maxlength="30" autocomplete="given-name" enterkeyhint="done" value="${esc(S.handleIn ?? p.handle ?? "")}" placeholder="Your first name">
        <span class="small muted" id="nameStatus" aria-live="polite">${S.nameStatus||"Only your friends see this."}</span></div>
    </div>
    <button class="btn primary block lg" data-act="finishSetup">Continue</button><button class="link small" data-act="skipSetup">Skip for now</button>
    ${avatarSheet()}</div>`;
}
function welcomeCard(){
  return `<div class="welcome"><p class="welcome-kicker">Welcome to WearAbout</p><h2>${esc(pick(FIRST_FIT_LINES))}</h2>
    <button class="btn primary block lg" data-act="log">📸 Snap today’s fit</button><button class="link small" data-act="skipWelcome">Skip for now</button></div>`;
}
function firstPostCard(){
  return `<div class="nudge"><span class="nudge-text"><b>${esc(firstPostLine())}</b><span class="small muted">One tap to share. Your score always stays private.</span></span>
    <button class="btn sm primary" data-act="shareLatest">Share it</button><button class="iconbtn" data-act="dismissNudge" aria-label="Not now">${ICON.x}</button></div>`;
}
/* --- "Remember this?": a great look from the archives, once a day, before you add today's --- */
const TB_KEY = () => "wa_throwback_"+S.uid;
const dayNum = (d=new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset()*6e4) / 864e5);
function throwbackFit(){
  if(!S.loaded || !S.fits.length) return null;
  try { if(Number(localStorage.getItem(TB_KEY()))===dayNum()) return null; } catch {}
  const now=Date.now(), great=S.fits.filter(x=>(x.score??0)>=BEST && x.thumb_path);
  let pool=great.filter(x=>now-new Date(x.created_at)>14*864e5);
  if(!pool.length) pool=great.filter(x=>now-new Date(x.created_at)>3*864e5);
  if(!pool.length) return null;
  // "On this day" if there is one (same date in an earlier month), otherwise a different one each day.
  const today=new Date().getDate(), same=pool.filter(x=>new Date(x.created_at).getDate()===today);
  const list=same.length?same:pool;
  return list[dayNum()%list.length];
}
function agoLong(ts){ const d=Math.round((Date.now()-new Date(ts))/864e5);
  if(d<14) return d+" days ago"; if(d<60) return Math.round(d/7)+" weeks ago"; if(d<365) { const m=Math.round(d/30.4); return m+" month"+(m>1?"s":"")+" ago"; }
  const y=Math.round(d/365); return y+" year"+(y>1?"s":"")+" ago"; }
const TB_LINES=["Remember this look?","Still thinking about this one","This one was a moment","A fit worth repeating?"];
function throwbackCard(st){
  if(st.loggedToday) return "";
  const x=throwbackFit(); if(!x) return "";
  const line=TB_LINES[dayNum()%TB_LINES.length], d=new Date(x.created_at), onThisDay=d.getDate()===new Date().getDate();
  return `<div class="throwback" data-key="tb-${esc(x.id)}" data-id="${esc(x.id)}">
    <button class="tb-open" data-act="tbOpen" data-id="${esc(x.id)}" aria-label="Open this fit from ${esc(longDate(x.created_at))}">
      <img src="${esc(url("fits",x.thumb_path))}" alt="">
      <span class="tb-body"><span class="tb-kick">📼 From the archives</span><b>${esc(line)}</b>
        <span class="small muted">${esc(onThisDay?agoLong(x.created_at)+" today":agoLong(x.created_at))} · ${CAT_EMOJI[x.category]||""} ${esc(x.category)} · ⭐ ${fmtScore(x.score)}</span></span></button>
    <button class="iconbtn tb-x" data-act="tbDismiss" aria-label="Dismiss">${ICON.x}</button>
    <span class="tb-hint small muted" aria-hidden="true">swipe aside ›</span></div>`;
}
function dismissThrowback(el){
  try { localStorage.setItem(TB_KEY(), String(dayNum())); } catch {}
  if(el){ el.style.transition="transform .25s ease-in, opacity .25s"; el.style.transform=`translateX(${(el._dx||0)<0?-110:110}%)`; el.style.opacity="0"; setTimeout(render,240); }
  else render();
}
function viewHome(){
  const st=streakInfo(), f=S.filter;
  const flash = S.homeFlash && Date.now()<S.homeFlash.until ? S.homeFlash.text : null;
  // The hero: a big question and a big button. Its words change with your day.
  const kicker = st.n ? `🔥 ${st.n}-day streak` : "Start your streak";
  const headline = st.loggedToday ? "Today’s fit is in ✓" : st.n ? HOME_LINES[Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5) % HOME_LINES.length] : "Show us today’s look";
  const sub = flash || (st.loggedToday ? "Changed outfits? Add another anytime." : st.n ? "Log it to keep your streak going." : "One photo starts your streak.");
  if(needsIntro()) return introCards();
  if(needsSetup()) return setupCard();
  if(S.loaded && !S.fits.length && !S.welcomeSkipped) return welcomeCard();
  const nudge = S.loaded && S.fits.length && mutual().length && neverPosted() && !S.nudgeDismissed;
  // Right after a save, let the save message have the moment; the nudge shows next time you're here.
  const offer = S.shareOffer && S.fits.find(x=>x.id===S.shareOffer);
  let out=`${installBanner()}${throwbackCard(st)}<div class="logbanner hero ${flash?"flash":""} ${st.loggedToday?"done":""} ${st.unknown?"pending":""}" id="logHero">
      <span class="hero-kicker">${kicker}</span>
      <b class="hero-title">${headline}</b>
      <span class="lb-sub">${sub}</span>
      <button class="btn primary block lg hero-btn" data-act="log" ${S.opening?"disabled":""}>${S.opening?"Opening your photo…":`📸 ${st.loggedToday?"Add another fit":"Add your fit"}`}</button></div>
    ${nudge && !S.nudgeHold ? firstPostCard() : ""}
    ${offer?`<div class="offer"><span>Love this one? Show your friends.</span><button class="btn sm primary" data-act="shareOffer">Share it</button><button class="iconbtn" data-act="dismissOffer" aria-label="Not now">${ICON.x}</button></div>`:""}
    <div class="countrow"><span class="count">${S.fits.length}</span><span class="countlbl">Outfit${S.fits.length===1?"":"s"} logged</span></div>
    <div class="chips" role="toolbar" aria-label="Filters" style="margin-top:12px">
      <button class="chip best ${f.best?"on":""}" data-act="filterBest" aria-pressed="${f.best}">⭐ Best</button>
      ${CATS.map(c=>`<button class="chip ${f.cat===c?"on":""}" data-act="filterCat" data-cat="${esc(c)}" aria-pressed="${f.cat===c}">${TAG_SVG}${esc(c)}</button>`).join("")}
    </div>`;
  const list=S.fits.filter(x=>(!f.cat||x.category===f.cat)&&(!f.best||(x.score??0)>=BEST));
  if(!S.loaded) out+=`<div class="note plain" style="margin-top:22px">Loading your fits…</div>`;
  else if(!S.fits.length) out+=`<div class="empty" style="margin-top:22px"><b>No fits yet</b><p class="small muted">Snap what you're wearing. WearAbout guesses the occasion, puts you on a fresh backdrop, scores it, and suggests one tweak and maybe one buy.</p></div>`;
  else if(!list.length) out+=`<div class="empty" style="margin-top:22px"><p class="small muted">No fits match ${f.best?"Best":""}${f.best&&f.cat?" + ":""}${esc(f.cat||"")} yet.</p></div>`;
  else out+=`<div class="grid" style="margin-top:16px">${list.map(x=>{ const d=longDate(x.created_at); return `<button class="card ${S.justSaved===x.id?"fresh":""}" data-key="fit-${esc(x.id)}" data-act="openFit" data-id="${esc(x.id)}">
      <img src="${esc(url("fits",x.thumb_path))}" alt="${esc(x.category)} fit, ${esc(d)}" loading="lazy">
      <span class="cbody"><span class="cdate">${esc(d)}</span><span class="pills">${x.score!=null?`<span class="spill">⭐ ${fmtScore(x.score)}/10</span>`:""}<span class="cpill">${CAT_EMOJI[x.category]||""} ${esc(x.category)}</span>${(x.analysis?.badges||[]).length?`<span class="bpill" title="${esc(x.analysis.badges.join(", "))}">${x.analysis.badges.map(badgeIcon).join("")}</span>`:""}</span></span></button>`; }).join("")}</div>`;
  return out;
}

/* --- logging flow --- */
function viewFlow(){
  const f=S.flow; if(!f) return "";
  let out=`<button class="back" data-act="cancelFlow">${ICON.back} Cancel</button>`;
  if(f.step==="occasion"){
    out+=`<div class="stack">
      <div class="photowrap"><img class="photo" src="${f.origUrl}" alt="Your outfit photo"><button class="changephoto" data-act="changePhoto" aria-label="Change photo"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 21v-5h-5"/></svg>Change</button></div>
      <div class="stack" style="gap:8px"><h2>What's it for?</h2>
        <p class="small muted guessline">${f.guessing?"Reading your outfit…":f.guess?`${f.guessConf==="low"?"Maybe":"Looks like"} <b>${esc(f.guess)}</b>. Tap to change.`:f.guessErr?"Couldn't tell. Pick one below.":"Pick the occasion."}</p></div>
      <div class="chipgrid">${CATS.map(c=>`<button class="chip ${f.cat===c?"on":""} ${f.guess===c&&f.cat!==c?"guess":""}" data-act="pickCat" data-cat="${esc(c)}">${CAT_EMOJI[c]} ${esc(c)}</button>`).join("")}</div>
      <div class="field"><label for="detail">Caption (optional)</label>
        <input class="input" id="detail" maxlength="60" placeholder="Where you're headed: Fleet Week, dinner date…" value="${esc(f.detail)}">
        <p class="small muted">Helps your score and backdrop, and fills in your post if you share.</p></div>
      <label class="keepbg"><input type="checkbox" id="keepBg" ${f.keepBg?"checked":""}> Keep my own background</label>
      <button class="btn primary block" data-act="runStyle" ${f.cat&&!f.waiting?"":"disabled"}>${f.waiting?"Covering your face for privacy…":f.keepBg?"Reveal my score":"Choose a backdrop"}</button></div>`;
  } else {
    const a=f.analysis;
    const tiles=f.keepBg?[["original","Original"]]:[["original","Original"],["studio","Studio"],["themed","Themed"]];
    const modes=["studio","themed"], ready=modes.filter(m=>f.compState[m]==="ok").length, failed=modes.filter(m=>f.compState[m]==="failed"), pending=modes.length-ready-failed.length;
    const errText=[...new Set(failed.map(m=>(f.errs||{})[m]).filter(Boolean))].join(" ");
    const bgStatus = f.keepBg ? "" : `<div class="status"><span class="dot ${pending?"live":failed.length?"":"ok"}"></span><span>${
      pending ? `Building your backdrops… ${ready} of 2 ready` :
      failed.length===2 ? `Backdrops didn't work this time. You can save the original.` :
      failed.length ? `${failed[0]==="studio"?"Studio":"Themed"} backdrop didn't work. The others are ready.` : "Backdrops ready."}${errText?`<br><small class="muted">${esc(errText)}</small>`:""}</span></div>`;
    out+=`<div class="stack">
      <div><h2>${f.keepBg?"Your fit":"Pick a backdrop"}</h2><p class="small muted">${CAT_EMOJI[f.cat]||""} ${esc(f.cat)}${f.detail?" · "+esc(f.detail):""}</p></div>
      <div class="bgpick" style="grid-template-columns:repeat(${tiles.length},minmax(0,1fr))${f.keepBg?";max-width:300px":""}">${tiles.map(([k,l])=>bgTile(k,l)).join("")}</div>
      ${bgStatus}
      <button class="btn primary block" data-act="reveal" ${f.bg&&f.comps[f.bg]?"":"disabled"}>Reveal my score</button>
    </div>`;
  }
  return out;
}
function viewResult(){
  const f=S.flow, a=f.analysis, ok=f.bg&&f.comps[f.bg]&&a!=="loading"&&!f.saving;
  let out=`<button class="back" data-act="backToBackdrop">${ICON.back} ${f.keepBg?"Change occasion":"Change backdrop"}</button><div class="stack" style="gap:18px">
    <img class="fitimg" src="${f.comps[f.bg].url}" alt="Your fit">
    <span class="cpill" style="align-self:flex-start">${CAT_EMOJI[f.cat]||""} ${esc(f.cat)}${f.detail?" · "+esc(f.detail):""}</span>`;
  if(a==="loading") out+=`<div class="status"><span class="dot live"></span><span>Scoring your fit and picking recs…</span></div>`;
  else if(!a||a.score==null) out+=`<div class="note plain">Couldn't score this fit: ${esc(f.analysisErr||"")} <button class="link" data-act="retryAnalysis">Try again</button><br><span class="small">You can still save it. It counts for your streak.</span></div>`;
  else out+=scoreBlock(a, a.score, f.cat, f.recFb||{}, "flowRecFb");
  out+=`<div class="savebar"><button class="btn primary" data-act="saveFit" ${ok?"":"disabled"}>${f.saving&&!f.shareAfter?"Saving…":"Save"}</button><button class="btn" data-act="saveShare" ${ok?"":"disabled"}>${f.saving&&f.shareAfter?"Saving…":"Save & share"}</button></div></div>`;
  return out;
}
/* --- Voice: hear the stylist's note in the WearAbout voice (ElevenLabs, through our function). If that's off,
   out of credits or fails, the phone's own voice reads it instead. Clips are cached, so replays are instant. --- */
const player=new Audio(); player.preload="auto";
const voiceClips=new Map();
// A blank sound played right inside the tap, so iPhones let the real clip start a moment later.
const SILENT=(()=>{ const b=new Uint8Array(46), v=new DataView(b.buffer), w=(o,t)=>[...t].forEach((c,i)=>b[o+i]=c.charCodeAt(0));
  w(0,"RIFF"); v.setUint32(4,38,true); w(8,"WAVE"); w(12,"fmt "); v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
  v.setUint32(24,8000,true); v.setUint32(28,16000,true); v.setUint16(32,2,true); v.setUint16(34,16,true); w(36,"data"); v.setUint32(40,2,true);
  return "data:audio/wav;base64,"+btoa(String.fromCharCode(...b)); })();
const voiceKey=t=>{ let h=0; for(const c of t) h=(h*31+c.charCodeAt(0))|0; return "v"+(h>>>0).toString(36); };
function hearBtn(text){
  if(!text) return "";
  const k=voiceKey(text), st=S.voice&&S.voice.key===k?S.voice.state:"";
  return `<button class="hear ${st}" data-act="hear" data-k="${k}" data-text="${esc(text)}" aria-label="${st==="playing"?"Stop":"Hear your stylist read this"}">${st==="loading"?"<span class=\"dots\"></span> Getting the voice…":st==="playing"?"⏹ Stop":"🔊 Hear your stylist"}</button>`;
}
function stopVoice(){ try{ player.pause(); }catch{} try{ speechSynthesis.cancel(); }catch{} S.voice=null; }
function phoneVoice(text,k){
  try {
    if(!("speechSynthesis" in window)) throw new Error("no voice");
    const u=new SpeechSynthesisUtterance(text); u.rate=1.02; u.lang="en-US";
    const vs=speechSynthesis.getVoices(), pick=vs.find(v=>/en[-_]US/i.test(v.lang)&&/Samantha|Ava|Allison|Google US English|female/i.test(v.name))||vs.find(v=>/^en/i.test(v.lang));
    if(pick) u.voice=pick;
    u.onend=u.onerror=()=>{ if(S.voice&&S.voice.key===k){ S.voice=null; render(); } };
    S.voice={key:k,state:"playing"}; render(); speechSynthesis.speak(u);
  } catch { S.voice=null; render(); toast("Couldn't play the voice on this device."); }
}
async function hear(text,k){
  if(S.voice&&S.voice.key===k){ stopVoice(); render(); return; }
  stopVoice();
  // Unlock audio inside the tap (iPhone rule), then fetch the clip.
  player.src=SILENT; player.play().catch(()=>{});
  let url=voiceClips.get(text);
  if(!url){
    S.voice={key:k,state:"loading"}; render();
    try { url=URL.createObjectURL(await callFn("wear-about",{action:"speak", text},true)); voiceClips.set(text,url); }
    catch(e){ console.warn("voice",e.message); if(S.voice&&S.voice.key===k) phoneVoice(text,k); return; }
    if(!S.voice||S.voice.key!==k) return;   // tapped stop or another note meanwhile
  }
  player.src=url; S.voice={key:k,state:"playing"}; render();
  try { await player.play(); } catch(e){ console.warn("play",e.message); phoneVoice(text,k); }
}
player.addEventListener("ended",()=>{ if(S.voice&&S.voice.state==="playing"){ S.voice=null; render(); } });

// A playful hello from the stylist before the note: spoken only, never shown. Big scores get the hype lines;
// everyone else gets a warm one. Picked from the note itself, so one fit always gets the same opener (and its saved clip).
const OPEN_HYPE=["Love to see it!","Hot dang!","Okay, have you thought about modeling? Because this look is runway ready.","Oh, you ate this.","Stop it, I love this.","Main character energy!","Okay, I see you!","This is a whole moment.","Chef's kiss.","Somebody call a photographer!","Now we're talking!","Obsessed!"];
const OPEN_WARM=["Love that you showed up today!","Ooh, fun one!","Okay, I like where this is going.","Look at you go!","Good energy today!","Another day, another fit. Love it.","I'm into this.","You've got a great base here.","Nice! Let's make it even better.","Okay, let's talk about this look."];
function opener(score,note){ const list=score>=7.5?OPEN_HYPE:OPEN_WARM; let h=0; for(const c of note) h=(h*31+c.charCodeAt(0))>>>0; return list[h%list.length]; }
const spoken=(score,note)=>note?`${opener(score,note)} ${note}`:"";

// Was the stylist's note helpful? A thumbs up or down (and, on a down, an optional reason) saved with the fit.
const NOTE_WHY=[["generic","Too generic"],["wrong","Not accurate"],["style","Not my style"],["tone","Tone felt off"],["other","Other"]];
function noteThumbs(fb,act){
  const v=fb.note, why=fb.note_why;
  return `<span class="thumbs" role="group" aria-label="Was the stylist's note helpful?"><button class="thumb ${v==="up"?"on":""}" data-act="${act}" data-kind="note" data-val="up" aria-pressed="${v==="up"}" aria-label="Helpful">👍</button><button class="thumb ${v==="down"?"on":""}" data-act="${act}" data-kind="note" data-val="down" aria-pressed="${v==="down"}" aria-label="Not helpful">👎</button></span>
    ${v==="up"?`<span class="small muted thanks">Thanks! Your stylist will keep it up.</span>`:""}
    ${v==="down"?`<div class="notewhy"><span class="small muted">What was off?</span>${NOTE_WHY.map(([k,l])=>`<button class="chip ${why===k?"on":""}" data-act="${act}" data-kind="note_why" data-val="${k}" aria-pressed="${why===k}">${l}</button>`).join("")}
      ${why==="other"?`<input class="input noteother" id="noteOther" data-act-src="${act}" maxlength="200" placeholder="What would you change? (optional)" value="${esc(fb.note_text||"")}" enterkeyhint="done">`:""}</div>`:""}`;
}

async function saveNoteText(el){
  const v=String(el.value||"").trim().slice(0,200);
  if(el.dataset.actSrc==="flowRecFb"){ const f=S.flow; if(f) f.recFb={...(f.recFb||{}),note_text:v}; return; }
  const x=curFit(); if(!x) return; if((x.rec_fb||{}).note_text===v) return;
  x.rec_fb={...(x.rec_fb||{}),note_text:v};
  const { error } = await sb.from("fits").update({rec_fb:x.rec_fb}).eq("id",x.id); if(error) toast("Couldn't save that."); else if(v) toast("Thanks for the feedback");
}
document.addEventListener("change",e=>{ if(e.target.id==="noteOther") saveNoteText(e.target); });
document.addEventListener("keydown",e=>{ if(e.target.id==="noteOther"&&e.key==="Enter"){ e.preventDefault(); e.target.blur(); } });

// Score, badges, review, a one-line breakdown that expands, and the two recs.
function scoreBlock(an, score, cat, fb, recAct){
  const dims=dimsFor(an.goal).filter(([k])=>an.dims[k]);
  const name=k=>k==="goal"?"Your goal":(dims.find(d=>d[0]===k)||[,k])[1];
  const best=dims.reduce((m,d)=>!m||an.dims[d[0]].score>an.dims[m].score?d[0]:m,null);
  const low=an.low&&an.dims[an.low]?an.low:null;
  const short=l=>({"Proportion & fit":"Proportion","Finishing details":"Details","Occasion fit":"Occasion"})[l]||l;
  return `<div class="scoreRow"><div class="score">${fmtScore(score)}<small>/10</small></div><div class="scoreside"><div class="small muted">${score>=BEST?"⭐ In your Best fits":"Style score for "+esc(cat)} · only you see this</div>${badgeChips(an.badges)}</div></div>
    ${an.nudge||an.praise?`<div class="stylistnote">${an.praise?`<p class="review">${esc(an.praise)}</p>`:""}${an.nudge?`<p class="nudge"><span aria-hidden="true">✨</span> <span><b>One change:</b> ${esc(an.nudge)}</span></p>`:""}</div><div class="noteacts">${hearBtn(spoken(score,`${an.praise||""} ${an.nudge||""}`.trim()))}${noteThumbs(fb,recAct)}</div>`
      :an.review?`<p class="review">${esc(an.review)}</p><div class="noteacts">${hearBtn(spoken(score,an.review))}${noteThumbs(fb,recAct)}</div>`:""}
    ${!S.dimsShow?`<div class="dimcols" role="list" aria-label="Score breakdown">${dims.map(([k,label])=>{ const v=Number(an.dims[k].score);
        return `<button class="dcol ${k===low?"low":""}" role="listitem" data-act="dimPeek" data-k="${esc(k)}" aria-label="${esc(k==="goal"?"Your goal":short(label))} ${v.toFixed(1)} out of 10. Show notes"><b>${v%1?v.toFixed(1):v.toFixed(0)}</b><span class="dtrack"><i style="height:${Math.max(8,v*10)}%"></i></span><span class="dl">${esc(k==="goal"?"Goal":short(label))}</span></button>`; }).join("")}</div>`:`
    <div class="dimswrap" role="list">
      <div class="minibars">${dims.map(([k,label,w])=>{ const d=an.dims[k], open=S.dimOpen===k;
        return `<div class="mbwrap ${open?"open":""}" role="listitem"><button class="mb ${k===low?"low":""}" data-act="dimOpen" data-k="${esc(k)}" aria-expanded="${open}"><span class="ml">${esc(k==="goal"?"Your goal":short(label))}</span><span class="mbar"><i style="width:${d.score*10}%"></i></span><span class="mv">${Number(d.score).toFixed(1)}</span><span class="mchev" aria-hidden="true">›</span></button>
          ${open?`<div class="mnote"><p class="small">${d.gap?(d.of&&d.passed===d.of?`<b>Perfect 10 ✓</b> ${esc(d.note||"")}`:`<b>To get to 10:</b> ${esc(d.note||"Nothing specific noted.")}`):esc(d.note||"No notes for this one.")}</p><span class="muted small">${k==="goal"?`Toward ${esc(an.goal)} · `:""}${d.of?`${d.passed} of ${d.of} stylist checks · `:""}${Math.round(w*100)}% of your score</span></div>`:""}</div>`; }).join("")}</div>
      <div class="mfoot"><span class="small muted">${low?`Room to grow: <b>${esc(name(low))}</b>`:best?`Strongest: <b>${esc(name(best))}</b>`:""}</span><button class="link small muted" data-act="dimsToggle" aria-expanded="true">Hide breakdown</button></div></div>`}
    <div class="stack" style="gap:10px"><h3>Level it up</h3><div class="recgrid">
      ${an.tweak?recCard("tweak","Tweak",an.tweak.title,an.tweak.detail,fb.tweak,recAct):""}
      ${an.buy?recCard("buy","Buy",an.buy.item,an.buy.why,fb.buy,recAct):an.buyOff?"":`<div class="rec"><span class="kind">Buy</span><b>No need to buy anything for this look!</b></div>`}
    </div></div>`;
}
function bgTile(key,label){
  const f=S.flow, c=f.comps[key], st=f.compState[key];
  const inner = c ? `<img src="${c.url}" alt="${label} option">` :
    st==="failed" ? `<div class="ph">Couldn't make this one</div>` : `<div class="ph loading" aria-label="${label} backdrop loading"></div>`;
  return `<button class="bgopt ${f.bg===key?"on":""}" data-act="pickBg" data-bg="${key}" ${c?"":"disabled"} aria-pressed="${f.bg===key}">${inner}<span>${label}</span></button>`;
}
async function startFlow(file){
  // "Change photo" on the occasion step: keep the occasion you picked yourself, your details and the backdrop choice.
  const prev = S.replacing && S.flow && S.flow.step==="occasion" ? S.flow : null; S.replacing=false;
  if(!file) return;
  // Big phone photos take a moment to read: show it on the button so the tap clearly worked.
  if(!prev){ S.opening=true; softRender(["home"]); }
  let img; try { img=await blobImage(file); } catch { S.opening=false; render(); toast("That file isn't a photo WearAbout can read."); return; }
  // The original stays on the phone and in your private storage. The copies sent to the AI services have faces covered.
  const origCanvas=scaled(img,1600), origBlob=await toBlob(origCanvas,"image/jpeg",.88), origUrl=URL.createObjectURL(origBlob);
  if(S.flow && S.flow.origUrl) URL.revokeObjectURL(S.flow.origUrl);
  const keepCat = prev && prev.cat && prev.cat!==prev.guess ? prev.cat : null;
  const f={step:"occasion", origBlob, origUrl, origCanvas, b64:null, aiB64:null, faces:[], guess:null, guessConf:null, guessing:true, guessErr:null, cat:keepCat, detail:prev?prev.detail:"", keepBg:prev?!!prev.keepBg:false,
    analysis:null, analysisErr:"", comps:{}, compState:{}, bg:null, bgErr:"", saving:false};
  f.ready=(async()=>{
    try { f.faces=await findFaces(origCanvas); } catch(e){ f.faceErr=e.message; console.warn("faces",e.message); }
    const safe=f.faces.length?maskFaces(origCanvas,f.faces,1600):origCanvas; f.masked=safe;
    f.b64=await base64(await toBlob(safe,"image/jpeg",.88));
    // Claude shrinks anything bigger than about 1.2 megapixels anyway, so send it a lighter copy.
    f.aiB64=await base64(await toBlob(scaled(safe,1280),"image/jpeg",.85));
    f.guessB64=await base64(await toBlob(scaled(safe,800),"image/jpeg",.8));
    f.isReady=true;
  })();
  S.opening=false; S.flow=f; S.view="flow"; render(); scrollTo(0,0);
  try {
    await f.ready;
    const r=await callFn("wear-about",{action:"guess", image:f.guessB64});
    if(r.category){ f.guess=r.category; f.guessConf=r.confidence; if(!f.cat) f.cat=r.category; } else f.guessErr="Couldn't tell the occasion.";
  } catch(e){ f.guessErr=e.message; }
  f.guessing=false; if(S.flow===f && f.step==="occasion") render();
  // Head start: when the occasion guess is confident, start scoring right away while you look over the occasion.
  // If you keep it (most people do), the score is ready sooner; if you change the occasion or add details, it re-scores on Continue.
  if(S.flow===f && f.step==="occasion" && f.cat && f.guess===f.cat && f.guessConf!=="low" && !f.analysis) runAnalysis(f);
}
function runStyle(){
  const f=S.flow;
  // Wait until the face-covered copies are ready (normally done long before you tap Continue).
  if(!f.isReady){ f.waiting=true; render(); f.ready.then(()=>{ f.waiting=false; if(S.flow===f) runStyle(); }); return; }
  f.step=f.keepBg?"result":"style";
  f.comps.original={blob:f.origBlob,url:f.origUrl}; f.compState.original="ok";
  if(f.keepBg) f.bg="original";
  render(); scrollTo(0,0);
  if(!f.keepBg) for(const mode of ["studio","themed"]){
    // Studio doesn't depend on the occasion; themed does. Only rebuild what actually changed (each one costs a Photoroom credit).
    const key=mode==="studio"?"studio":`${f.cat}|${f.detail}`;
    if((f.compKey||{})[mode]===key && f.compState[mode]!=="failed") continue;
    (f.compKey||(f.compKey={}))[mode]=key;
    if(f.comps[mode]){ URL.revokeObjectURL(f.comps[mode].url); delete f.comps[mode]; if(f.bg===mode) f.bg="original"; }
    f.compState[mode]="loading"; if(f.errs) delete f.errs[mode];
    callFn("wear-about",{action:"backdrop", mode, image:f.b64, category:f.cat, detail:f.detail},true)
      .then(async blob=>{
        if(!f.faces.length) return jpeg(blob,1440,.9);
        // Put your real face back over the covered one.
        const back=restoreFaces(await blobImage(blob), f.origCanvas, f.masked, f.faces);
        if(!back) throw new Error("Couldn't line your face back up on this backdrop. Pick another, or keep your own background.");
        return jpeg(back,1440,.9); })
      .then(blob=>{ if(f.compKey[mode]!==key) return; f.comps[mode]={blob,url:URL.createObjectURL(blob)}; f.compState[mode]="ok"; if(!f.bg||(f.bg==="original"&&!f.pickedBg)) f.bg=mode; })
      .catch(e=>{ if(f.compKey[mode]!==key) return; f.compState[mode]="failed"; f.bgErr=e.message; (f.errs||(f.errs={}))[mode]=e.message; console.error("backdrop",mode,e.message); if(!f.bg && f.compState.studio==="failed" && f.compState.themed==="failed") f.bg="original"; })
      .finally(()=>{ if(S.flow===f && S.view==="flow") render(); });
  }
  // Same occasion, details, goal and buy setting as last time: keep the score instead of paying for a new one.
  const key=[f.cat,f.detail,S.goal||"",S.buyRecs].join("|");
  if(f.analysisKey===key && f.analysis && (f.analysis==="loading" || f.analysis.score!=null)) return;
  runAnalysis(f);
}
async function runAnalysis(f){
  const key=[f.cat,f.detail,S.goal||"",S.buyRecs].join("|"); f.analysisKey=key;
  f.analysis="loading"; f.recFb={}; if(S.flow===f) render();
  let out, err="";
  try { out=await callFn("wear-about",{action:"analyze", image:f.aiB64||f.b64, category:f.cat, detail:f.detail, goal:S.goal||"", closet:closetForAI(), buy:S.buyRecs}); }
  catch(e){ out={score:null}; err=e.message; }
  if(f.analysisKey!==key) return;   // a newer request replaced this one
  f.analysis=out; f.analysisErr=err;
  if(S.flow===f && S.view==="flow") render();
}
async function saveFit(share=false){
  const f=S.flow; f.saving=true; f.shareAfter=share; render();
  try {
    const id=crypto.randomUUID(), base=`${S.uid}/${id}`, a=f.analysis&&f.analysis.score!=null?f.analysis:null;
    const main=f.comps[f.bg].blob, thumb=await jpeg(main,420,.8);
    const up=(path,blob)=>sb.storage.from("fits").upload(path,blob,{contentType:"image/jpeg",upsert:false}).then(r=>{ if(r.error) throw r.error; });
    const sameAsOrig = f.bg==="original";
    await Promise.all([up(base+".jpg",main), up(base+"-thumb.jpg",thumb), sameAsOrig?null:up(base+"-orig.jpg",f.origBlob)]);
    const row={id, local_date:localDate(), category:f.cat, detail:f.detail||"", bg_choice:f.bg,
      image_path:base+".jpg", thumb_path:base+"-thumb.jpg", orig_path:sameAsOrig?base+".jpg":base+"-orig.jpg",
      score:a?a.score:null, analysis:a?{dims:a.dims,low:a.low,review:a.review,praise:a.praise||"",nudge:a.nudge||"",tweak:a.tweak,buy:a.buy,buyOff:!!a.buyOff,badges:a.badges||[],goal:a.goal||""}:null, items:a?a.items:[],
      rec_fb:a?(f.recFb||{}):{}};
    const known=new Set(S.closet.map(c=>c.id));
    row.items = await linkItems(row.items);
    const added=new Set(row.items.map(i=>i.item_id).filter(id=>id && !known.has(id))).size;
    const { data, error } = await sb.from("fits").insert(row).select().single();
    if(error) throw error;
    makeCrops(data, f.origBlob).catch(e=>console.error("crops",e));
    S.urls["fits:"+row.image_path]=f.comps[f.bg].url; S.urls["fits:"+row.thumb_path]=URL.createObjectURL(thumb);
    Promise.all(["tweak","buy"].filter(kind=>a && (f.recFb||{})[kind]==="up").map(kind=>saveIdea(data, kind).catch(console.error)))
      .then(()=>softRender(["saved"]));
    S.fits=[data,...S.fits]; S.flow=null; S.fitId=id; S.fitBack="home"; S.confirmDel=false;
    const n=streakInfo().n, newNote=added?` · ${added} new piece${added===1?"":"s"} in your Closet`:"";
    const savedMsg=(n>1?`Saved · ${n}-day streak`:"Saved · streak started")+newNote;
    const firstFit = S.fits.length===1, nudging = mutual().length && neverPosted() && !S.nudgeDismissed;
    if(!share){
      // Land on Fits: the new card glows, and the streak banner itself carries the save message,
      // so nothing floats over the page. A strong score with friends to show gets a "Share it" line under the banner.
      // The banner title already shows the streak, so the message just confirms the save.
      S.homeFlash={ text: firstFit ? "🎉 First fit logged. Welcome to WearAbout!" : (n>1?"Saved ✓":"Saved ✓ · streak started")+newNote, until: Date.now()+5000 };
      S.shareOffer = !firstFit && a && a.score>=7.5 && mutual().length && !nudging ? id : null;
      S.nudgeHold = true;   // no share nudge popping in during this visit
      S.view="home"; S.filter={cat:null,best:false}; S.justSaved=id; render(); scrollTo(0,0); S.justSaved=null;
      setTimeout(()=>{ if(S.homeFlash && Date.now()>=S.homeFlash.until){ S.homeFlash=null; softRender(["home"]); } }, 5100);
    }
    if(firstFit) celebrate();
    // Sharing: hold the message until you post or back out, so it never sits on top of the share screen.
    if(!share){ /* message shown in the banner */ }
    else { S.shareBack="home"; S.savedMsg=savedMsg; await openShare(main);
      if(S.view!=="share"){ S.view="home"; render(); toast(savedMsg); S.savedMsg=null; } }   // photo didn't load: still land on Fits
  } catch(e){ console.error(e); f.saving=false; render(); toast("Couldn't save. Check your connection and try again."); }
}

/* --- fit detail --- */
const curFit=()=>S.fits.find(x=>x.id===S.fitId);
function viewFit(){
  const backTo=S.fitBack==="item"&&S.itemId?"item":S.fitBack==="saved"?"saved":"home", backLbl=backTo==="item"?"Closet item":backTo==="saved"?"Recs":"Fits";
  const x=curFit(); if(!x) return `<button class="back" data-act="nav" data-view="${backTo}">${ICON.back} ${backLbl}</button><p class="muted">This fit isn't available.</p>`;
  const an=x.analysis, fb=x.rec_fb||{};
  let out=`<button class="back" data-act="nav" data-view="${backTo}">${ICON.back} ${backLbl}</button><div class="stack" style="gap:20px">
    <img class="fitimg" src="${esc(url("fits",x.image_path)||url("fits",x.thumb_path))}" alt="${esc(x.category)} fit">
    <div class="row"><span class="cpill">${CAT_EMOJI[x.category]||""} ${esc(x.category)}${x.detail?" · "+esc(x.detail):""}</span><span class="spacer"></span><span class="small muted">${new Date(x.created_at).toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"})}</span></div>`;
  if(x.score!=null && an){
    out+=scoreBlock(an, x.score, x.category, fb, "recFb");
  } else out+=`<div class="note plain">This fit was saved without a score.</div>`;
  if(S.isMod) out+=evalPanel(x);
  const items=x.items||[];
  if(!S.itemsEdit && !S.itemsDirty) out+=`<div class="stack" style="gap:8px"><div class="row"><h3>In this outfit</h3><span class="spacer"></span><button class="link small" data-act="itemsEdit">Edit</button></div>
    ${items.length?`<div class="itemchips">${items.map(it=>`<span class="ichip ${S.closetReady&&it.item_id===null&&it.label?"new":""}">${esc(it.label)}</span>`).join("")}</div>`:`<p class="small muted" style="margin:0">No items listed. Tap Edit to add them.</p>`}</div>`;
  else out+=`<div class="stack" style="gap:10px"><div class="row"><h3>In this outfit</h3><span class="spacer"></span><span class="small muted">Jewelry not listed</span></div>
    <div class="items">${(x.items||[]).map((it,i)=>`<div class="item">
      <input class="input" data-item-i="${i}" aria-label="Item ${i+1} label" value="${esc(it.label)}">
      <select data-item-type="${i}" aria-label="Item ${i+1} type">${ITEM_TYPES.map(t=>`<option ${t===it.type?"selected":""}>${t}</option>`).join("")}</select>
      <button class="iconbtn" data-act="removeItem" data-i="${i}" aria-label="Remove item">${ICON.x}</button>
      ${S.closetReady&&it.item_id===null&&it.label?`<span class="notcloset small muted">Not in closet${it.clear===false?" (not fully visible)":""} · <button class="link small" data-act="addToCloset" data-i="${i}">Add to closet</button></span>`:""}</div>`).join("")||`<p class="small muted">No items listed.</p>`}</div>
    <div class="row"><button class="btn sm" data-act="addItem">Add item</button><button class="btn sm primary" data-act="saveItems" id="saveItemsBtn" ${S.itemsDirty?"":"hidden"}>Save changes</button><span class="spacer"></span><button class="link small muted" data-act="itemsEdit">Done</button></div></div>`;
  out+=`<div class="row" style="gap:10px"><button class="btn" data-act="share">Share with friends</button><span class="spacer"></span><button class="btn ghost sm" data-act="deleteFit">Delete fit</button></div>
    ${S.confirmDel?`<div class="confirm"><span class="small" style="flex:1;min-width:160px">Delete this fit for good? It also leaves your streak history.</span><button class="btn sm" data-act="cancelDelete">Keep</button><button class="btn sm primary" data-act="confirmDelete">Delete</button></div>`:""}
  </div>`;
  return out;
}
/* --- consistency eval (team only): score this photo 5 times with identical inputs and see what moves --- */
const EVAL_DIMS={occasion_fit:"Occasion fit",cohesion:"Cohesion",proportion:"Proportion",color:"Color",details:"Details",goal:"Goal"};
function evalStats(r){
  const ok=r.runs.filter(x=>x.ok), n=ok.length, scores=ok.map(x=>x.score);
  if(!n) return {n};
  const mean=scores.reduce((a,b)=>a+b,0)/n, sd=Math.sqrt(scores.reduce((a,b)=>a+(b-mean)**2,0)/n);
  const flaky=[]; let total=0, same=0;
  for(const [k,list] of Object.entries(r.rubric)) list.forEach((text,i)=>{
    const yes=ok.filter(x=>(x.checks[k]||[])[i]===1).length; total++;
    if(yes===0||yes===n) same++; else flaky.push({dim:EVAL_DIMS[k]||k,text,yes});
  });
  return {n, scores, min:Math.min(...scores), max:Math.max(...scores), mean, sd, total, same, flaky};
}
function evalPanel(x){
  const st=(S.evals||{})[x.id]||{};
  let h=`<div class="evalbox"><div class="row"><b>🧪 Consistency test</b><span class="spacer"></span><span class="small muted">Team only</span></div>
    <p class="small muted" style="margin:4px 0 10px">Scores this photo ${st.n||5} times with the same occasion, closet and settings, to see how much the score moves when nothing changes.</p>`;
  if(st.busy) h+=`<p class="small">${esc(st.stage||"Starting…")} <span class="muted">${Math.round((Date.now()-st.t0)/1000)}s</span></p>`;
  else h+=`<button class="btn sm" data-act="evalRun">${st.res?"Run again":"Run 5 scorings"}</button>`;
  if(st.err) h+=`<p class="small" style="color:var(--bad,#c0392b)">${esc(st.err)}</p>`;
  if(st.res){ try {
    const s=evalStats(st.res), fails=st.res.runs.filter(r=>!r.ok).length;
    if(!s.n) h+=`<p class="small">Every run failed: ${esc(st.res.runs[0].error||"")}</p>`;
    else h+=`<div class="evalres">
      <div class="evalnums"><div><b>${s.min.toFixed(1)}–${s.max.toFixed(1)}</b><span>score range over ${s.n} runs${x.score!=null?` (saved: ${Number(x.score).toFixed(1)})`:""}</span></div>
      <div><b>±${s.sd.toFixed(2)}</b><span>typical wobble (standard deviation)</span></div>
      <div><b>${s.same}/${s.total}</b><span>checks answered the same every run</span></div></div>
      <p class="small" style="margin:8px 0 4px"><b>Scores:</b> ${s.scores.map(v=>v.toFixed(1)).join(" · ")}${fails?` · ${fails} failed`:""}</p>
      ${s.flaky.length?`<p class="small" style="margin:8px 0 4px"><b>Checks that flipped</b></p><ul class="evalflaky">${s.flaky.map(f=>`<li><span class="small muted">${esc(f.dim)}</span> ${esc(f.text)} <b class="small">${f.yes} of ${s.n} said yes</b></li>`).join("")}</ul>`:`<p class="small">Every check got the same answer in every run.</p>`}
    </div>`;
  } catch(e){ console.error("eval panel",e); h+=`<p class="small">The results came back in a shape the app couldn't read.</p>`; } }
  return h+`</div>`;
}
// Give up on a step that hangs, with a message that says which step it was.
const within=(ms,p,msg)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error(msg)),ms))]);
async function evalRun(){
  const x=curFit(); if(!x||S.isMod!==true) return;
  S.evals=S.evals||{}; const st=S.evals[x.id]={busy:true,n:5,t0:Date.now(),stage:"Getting your original photo…"};
  // Tick the elapsed time so a slow test looks alive, not frozen.
  const tick=setInterval(()=>{ if(S.view==="fit"&&S.fitId===x.id) render(); },1000); render();
  try {
    // Rebuild exactly what the app sends when scoring: the original photo, faces covered on the phone, 1280px JPEG.
    const { data: blob, error } = await within(30000, sb.storage.from("fits").download(x.orig_path||x.image_path), "Couldn't download the original photo."); if(error) throw error;
    st.stage="Covering faces on your phone…";
    const img=await blobImage(blob), canvas=scaled(img,1600);
    // Same rule as scoring: cover any face found. If the face check itself fails, send nothing.
    let faces; try { faces=await within(20000, findFaces(canvas), "face check timed out"); } catch(e){ console.warn("faces",e.message); st.err="The face check on your phone didn't finish, so the photo wasn't sent. Try again."; throw null; }
    const safe=faces.length?maskFaces(canvas,faces,1600):canvas;
    const image=await base64(await toBlob(scaled(safe,1280),"image/jpeg",.85));
    st.stage="Scoring 5 times on the server (usually 15–30s)…";
    const res=await within(150000, callFn("wear-about",{action:"evalRepeat", n:5, image, category:x.category, detail:x.detail||"", goal:S.goal||"", closet:closetForAI(), buy:S.buyRecs, fit_id:x.id, label:"baseline"}), "The server took over 2½ minutes. Check the wear-about Logs for “eval” lines.");
    // An older deployed function doesn't know this test and scores the photo once instead.
    if(!res || !Array.isArray(res.runs)) throw new Error("The server doesn't have the consistency test yet: deploy the latest wear-about function, then try again.");
    st.res=res;
  } catch(e){ if(e) st.err=e.message||"The test didn't finish."; }
  clearInterval(tick); st.busy=false; render();
}
function recCard(kind,label,title,detail,state,act="recFb"){
  return `<div class="rec"><span class="kind">${label}</span><b>${esc(title)}</b>${detail?`<p class="small muted">${esc(detail)}</p>`:""}
    <div class="acts"><button class="iconbtn ${state==="up"?"on":""}" data-act="${act}" data-kind="${kind}" data-val="up" aria-label="Save this rec" aria-pressed="${state==="up"}">${state==="up"?ICON.heartFill:ICON.heart}</button>
    <button class="iconbtn ${state==="down"?"off":""}" data-act="${act}" data-kind="${kind}" data-val="down" aria-label="Not for me" aria-pressed="${state==="down"}">${ICON.x}</button>
    ${state==="up"?`<span class="small muted" style="align-self:center">${act==="flowRecFb"?"Saving to Recs":"In Recs"}</span>`:""}</div></div>`;
}
async function openFit(id, from="home"){
  S.itemsDirty=false; S.fitBack=from; S.fitId=id; S.view="fit"; S.confirmDel=false; render(); scrollTo(0,0);
  const x=curFit(); if(x && !url("fits",x.image_path)){ await signUrls("fits",[x.image_path]); if(S.fitId===id && S.view==="fit") render(); }
}
function ideaFor(x,kind){
  const an=x.analysis;
  return kind==="buy" ? {title:an.buy.item, detail:an.buy.why, query:an.buy.search} : {title:an.tweak.title, detail:an.tweak.detail, query:an.tweak.title+" outfit styling"};
}
async function saveIdea(x,kind){
  const { data, error } = await sb.from("saved_recs").upsert({fit_id:x.id, kind, category:x.category, ...ideaFor(x,kind)},{onConflict:"fit_id,kind"}).select().single();
  if(error) throw error; S.recs=[data,...S.recs.filter(z=>z.id!==data.id)];
}
async function recFeedback(kind,val){
  const x=curFit(); if(!x||!x.analysis) return;
  const next=(x.rec_fb||{})[kind]===val?null:val; x.rec_fb={...(x.rec_fb||{}),[kind]:next};
  if(kind==="note" && next!=="down") delete x.rec_fb.note_why;
  render();
  try {
    const r1=await sb.from("fits").update({rec_fb:x.rec_fb}).eq("id",x.id); if(r1.error) throw r1.error;
    if(kind==="note"||kind==="note_why") return;
    if(next==="up"){
      await saveIdea(x,kind); toast("Added to Recs");
    } else {
      await sb.from("saved_recs").delete().eq("fit_id",x.id).eq("kind",kind);
      S.recs=S.recs.filter(z=>!(z.fit_id===x.id&&z.kind===kind));
    }
  } catch { toast("Couldn't update that rec."); }
}

/* --- share --- */
// The closet close-up for a plugged item, if it has one.
function plugCrop(it){
  const piece=it && it.item_id && S.closet.find(c=>c.id===it.item_id);
  if(!piece || !piece.crop_path || !url("fits",piece.crop_path)) return null;
  return piece.crop_path;
}
/* --- chat invitations on posts --- */
const CHAT_HOURS=24;
// A ready-made, natural line to invite a chat, so there's nothing to type. Picked from the caption when
// it mentions something specific, otherwise from the occasion. You can tap another or write your own.
// Lines turn the invitation outward: a quick note on what you're up to, then a question about them.
const OCC_LINE={"Casual/Hangout":"How's your week going? Tell me!","Errands":"Running around today. What are you up to?","Office":"Coffee break? Tell me about your day","WFH":"Working from home. How's your day going?","Around the House":"Cozy day at home. What are you up to?","Active/Workout":"Just worked out! What's keeping you moving?","Night Out":"Out tonight! What are you up to?","Work Event":"At an event. How's your week been?","Get Fancy":"All dressed up! What's new with you?","Travel Day":"On the move. Where are you these days?","Festival":"At the festival! What are you listening to lately?","Beach/Resort":"Beach day! What's your next adventure?"};
const CAPTION_LINES=[[/\b(happy hour|wine|cocktails?|drinks)\b/,"Happy hour! What are you sipping on? 🍷"],[/\b(concert|show|band|gig|festival|tour)\b/,"At a show! What are you listening to? 🎶"],[/\b(game|match|stadium|giants|warriors|niners|49ers)\b/,"At the game! Who are you rooting for?"],[/\b(brunch)\b/,"Brunch! What's new with you?"],[/\b(wedding)\b/,"Wedding day! Tell me your news"],[/\b(birthday|bday)\b/,"Birthday plans! What's new with you?"],[/\b(dinner)\b/,"Dinner out! Any good spots lately?"],[/\b(date night|date)\b/,"Date night! What's new with you?"],[/\b(interview)\b/,"Big interview today! How's work for you?"],[/\b(trip|flight|vacation|travel)\b/,"Traveling! Where should I go next?"],[/\b(fleet week|airshow|air show)\b/,"Fleet Week! Are you out watching too? ✈️"]];
function chatLines(x){
  const cap=normLabel(x.detail||""), out=[];
  const hit=CAPTION_LINES.find(([re])=>re.test(cap)); if(hit) out.push(hit[1]);
  // Just two: one that fits this outfit or occasion, and an easy general one.
  if(!out.length) out.push(OCC_LINE[x.category]||"");
  out.push("Let's catch up! What's new with you?");
  return [...new Set(out.filter(Boolean))].slice(0,2);
}
const chatOpen = p => !!(p && p.chat_topic && p.chat_until && new Date(p.chat_until) > new Date());
const cleanPhone = v => { const t=String(v||"").trim(), d=t.replace(/\D/g,""); return d.length>=7&&d.length<=15 ? (t.startsWith("+")?"+":"")+d : ""; };
const firstName = id => displayName(id).split(/\s+/)[0];
function chatLinks(p){
  const phone=S.phones&&S.phones[p.user_id]; if(!phone) return null;
  const occ={"Casual/Hangout":"","Active/Workout":"workout ","Beach/Resort":"beach ","Get Fancy":"dressed-up ","Travel Day":"travel ","Work Event":"work event ","Night Out":"night out ","Errands":"","WFH":"WFH ","Around the House":"lounge ","Office":"office ","Festival":"festival "}[p.category] ?? "";
  const msg=`Hi ${firstName(p.user_id)}! Loved your ${occ}fit ${CAT_EMOJI[p.category]||"💛"} How's it going?`;
  const sep=/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)?"&":"?";
  return { text:`sms:${phone}${sep}body=${encodeURIComponent(msg)}`, call:`tel:${phone}` };
}
function untilTime(ts){ return new Date(ts).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}); }
function viewShare(){
  const sh=S.share, x=curFit(); if(!sh||!x) return "";
  return `<button class="back" data-act="cancelShare">${ICON.back} Back</button><div class="stack">
    <h2>Share your fit</h2>
    ${neverPosted()?`<div class="note">Your first post! Friends see your photo. Your score always stays private.</div>`:""}
    <canvas class="shareCanvas" id="shareCanvas" width="720" height="960" aria-label="Post preview"></canvas>
    <div class="field"><label for="caption">${CAT_EMOJI[x.category]||""} ${esc(x.category)} · what are you up to? <span class="muted" style="font-weight:400">(optional)</span></label>
      <input class="input" id="caption" maxlength="140" value="${esc(sh.caption)}" placeholder="Brunch with the girls, first day at the new job…" autocapitalize="sentences">
      <p class="small muted">Friends see it above your photo.</p></div>
    ${S.chatReady?`<div class="chatpanel ${sh.chat?"on":""}">
      <label class="switchrow" for="chatOn"><span><b>💬 Up for a chat?</b><span class="small muted">Friends can text or call you for the next ${CHAT_HOURS} hours. Add a line about what's up, if you like.</span></span>
        <input type="checkbox" id="chatOn" class="switch" role="switch" ${sh.chat?"checked":""}></label>
      ${sh.chat?`<div class="chips">${chatLines(x).map(l=>`<button class="chip ${l===sh.chatTopic?"on":""}" data-act="chatLine" data-line="${esc(l)}">${esc(l)}</button>`).join("")}</div>
        <div class="field"><label for="chatTopic" class="small">Or write your own (optional)</label><input class="input" id="chatTopic" maxlength="60" value="${esc(sh.chatTopic)}"></div>
        ${S.myPhone?`<p class="small muted">Friends will reach you at ${esc(S.myPhone)}. <button class="link small" data-act="nav" data-view="friends">Change</button></p>`
        :`<div class="field"><label for="chatPhone">Your phone number</label><input class="input" id="chatPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${esc(sh.phone)}" placeholder="(555) 123-4567"><p class="small muted">Only your mutual friends can see it, and only to text or call you. You can remove it anytime on the Friends tab.</p></div>`}`:""}
    </div>`:""}
    <div class="chatpanel plugask ${sh.plugAsk==="yes"?"on":""}">
      <label class="switchrow" for="plugOn"><span><b>💛 Plug a piece you love?</b><span class="small muted">Optional. Friends see it with a Shop it button.</span></span>
        <input type="checkbox" id="plugOn" class="switch" role="switch" data-act="plugAsk" ${sh.plugAsk==="yes"?"checked":""}></label>
      ${sh.plugAsk==="yes"?`<div class="stack" style="gap:8px">${(x.items||[]).length?`<p class="small muted" style="margin:0">Pick one:</p>`:""}
      ${!(x.items||[]).length?`<p class="small muted" style="margin:0">No pieces were picked up from this photo yet. <button class="link small" data-act="sharePieces">Add pieces</button> on the fit page, then come back to plug one.</p>`:""}
      ${(x.items||[]).length?x.items.map((it,i)=>{ const p=sh.plugs[i]; return `<div class="plug">
        <label class="ck"><input type="checkbox" data-plug-on="${i}" ${p?"checked":""}>${plugCrop(it)?`<img class="plugthumb" src="${esc(url("fits",plugCrop(it)))}" alt="">`:""} ${esc(it.label)}</label>
        ${p?`<input class="input" data-plug-i="${i}" data-field="brand" maxlength="40" placeholder="Brand (optional)" value="${esc(p.brand)}" autocapitalize="words">
        <textarea class="input" data-plug-i="${i}" data-field="review" maxlength="160" placeholder="Why you love it (optional)">${esc(p.review)}</textarea>
        <p class="small muted">Friends get a Shop it button that searches for ${esc([p.brand, it.label].filter(Boolean).join(" "))}.${plugCrop(it)?" They'll see this close-up too.":""}</p>`:""}</div>`; }).join(""):""}</div>`:""}
    </div>
    <p class="small muted">All optional. Only mutual friends see your post. Your score stays private, and friends can only react with hearts.</p>
    <button class="btn primary block" data-act="postShare" ${sh.posting?"disabled":""}>${sh.posting?"Posting…":"Post to friends"}</button>
  </div>`;
}
async function openShare(blob){
  const x=curFit(); if(!x) return;
  if(!blob){ const { data, error } = await sb.storage.from("fits").download(x.image_path);
    if(error){ toast("Couldn't load this photo."); return; } blob=data; }
  let img; try { img=await blobImage(blob); } catch { toast("Couldn't load this photo."); return; }
  S.share={img, caption:x.detail||"", plugs:{}, posting:false, chat:false, chatTopic:"", phone:""};
  S.view="share"; render(); scrollTo(0,0);
  if(!S.chatReady){ const ph=await sb.from("contacts").select("phone").eq("user_id",S.uid).maybeSingle();
    if(!ph.error){ S.chatReady=true; S.myPhone=(ph.data&&ph.data.phone)||""; softRender(["share"]); } }
}
function drawShare(){
  const c=$("#shareCanvas"); if(!c||!S.share) return; const ctx=c.getContext("2d"), {img}=S.share, W=c.width, H=c.height;
  const s=Math.max(W/img.width,H/img.height), w=img.width*s, h=img.height*s; ctx.drawImage(img,(W-w)/2,(H-h)/2,w,h);
}
async function postShare(){
  const sh=S.share, x=curFit(); if(!sh||!x) return;
  const plugs=[];
  for(const [i,p] of Object.entries(sh.plugs)){ const it=x.items[i]; if(!it) continue;
    plugs.push({label:it.label, brand:String(p.brand||"").trim().slice(0,40), review:String(p.review||"").trim().slice(0,160), _crop:plugCrop(it)}); }
  // The line about what's up is optional; without one, friends just see "Up for a chat".
  const topic=String(sh.chatTopic||"").trim().slice(0,60)||"Up for a chat";
  if(sh.chat){
    if(!S.myPhone && !cleanPhone(sh.phone)){ toast("Add a phone number so friends can reach you."); return; }
  }
  sh.posting=true; render();
  try {
    if(sh.chat && !S.myPhone){ const phone=cleanPhone(sh.phone);
      const { error } = await sb.from("contacts").upsert({user_id:S.uid, phone, updated_at:new Date().toISOString()}); if(error) throw error; S.myPhone=phone; }
    drawShare(); const blob=await toBlob($("#shareCanvas"),"image/jpeg",.85);
    const id=crypto.randomUUID(), path=`${S.uid}/${id}.jpg`;
    const u=await sb.storage.from("posts").upload(path,blob,{contentType:"image/jpeg"}); if(u.error) throw u.error;
    // Close-ups live in your private photos, so copy them into this post. A failed copy just means a text-only piece.
    const copyCrop=async(crop,name)=>{ if(!crop) return null;
      try { const d=await sb.storage.from("fits").download(crop); if(d.error) throw d.error;
        const ip=`${S.uid}/${id}-${name}.jpg`, r=await sb.storage.from("posts").upload(ip,d.data,{contentType:"image/jpeg"}); if(r.error) throw r.error;
        S.urls["posts:"+ip]=url("fits",crop); return ip; } catch(e){ console.error("piece photo",e); return null; } };
    // Every piece goes along (for "Love this piece?"), unless you've turned asks off or 012 isn't run yet.
    const pieces = S.asksReady && S.profile?.allow_asks!==false ? (x.items||[]).slice(0,12).map(it=>({label:String(it.label||"").slice(0,40), type:it.type||"", _crop:plugCrop(it)})) : [];
    await Promise.all([
      ...pieces.map(async (g,i)=>{ g.img=await copyCrop(g._crop,"p"+i); delete g._crop; if(!g.img) delete g.img; }),
      ...plugs.map(async (g,i)=>{ const crop=g._crop; delete g._crop;
        const same=pieces.findIndex(q=>q.label===g.label); if(same<0){ const ip=await copyCrop(crop,"plug"+i); if(ip) g.img=ip; } }),
    ]);
    plugs.forEach(g=>{ if(!g.img){ const q=pieces.find(q=>q.label===g.label); if(q&&q.img) g.img=q.img; } });
    const { error } = await sb.from("posts").insert({id, fit_id:x.id, category:x.category, detail:"", caption:String(sh.caption||"").trim().slice(0,140), plugs, ...(pieces.length?{pieces}:{}), badges:(x.analysis&&x.analysis.badges)||[], image_path:path,
      ...(sh.chat?{chat_topic:topic, chat_until:new Date(Date.now()+CHAT_HOURS*3600e3).toISOString()}:{})});
    if(error) throw error;
    S.urls["posts:"+path]=URL.createObjectURL(blob);
    S.postCount=(S.postCount||0)+1; S.share=null; S.view="feed"; await loadSocial(); render(); scrollTo(0,0); toast(sh.chat ? `Posted · friends can reach you until ${untilTime(Date.now()+CHAT_HOURS*3600e3)} tomorrow 💬` : S.savedMsg ? S.savedMsg.replace(/^Saved/,"Posted") : "Posted to friends"); S.savedMsg=null;
  } catch(e){ console.error(e); sh.posting=false; render(); toast("Couldn't post. Try again."); }
}

/* --- feed --- */
// Posts you reported stay hidden from your feed on this device.
function hiddenPosts(){ try{ return new Set(JSON.parse(localStorage.getItem("wa_hidden_"+S.uid)||"[]")); }catch{ return new Set(); } }
function hidePost(id){ const h=hiddenPosts(); h.add(id); try{ localStorage.setItem("wa_hidden_"+S.uid, JSON.stringify([...h].slice(-300))); }catch{} S.posts=S.posts.filter(p=>p.id!==id); }
function viewFeed(){
  const n=mutual().length;
  let out=`<div class="stack"><div class="row"><h2>Feed</h2><span class="spacer"></span><button class="link small" data-act="nav" data-view="friends">${n} friend${n===1?"":"s"}</button></div>`;
  if(!S.posts.length) out+=`<div class="empty"><b>Nothing here yet</b><p class="small muted">Share a fit from its page, or add friends with your friend code. Mutual friends' posts show up here.</p><button class="btn sm" data-act="nav" data-view="friends">Add friends</button></div>`;
  for(const p of S.posts){
    const h=S.hearts[p.id]||{count:0,mine:false}, name=displayName(p.user_id);
    out+=`<article class="post" data-key="post-${esc(p.id)}"><div class="head">${avatar(p.user_id)}
      <div class="headtext"><b>${esc(name)}</b><span class="small muted">${esc(ago(p.created_at))}</span></div><span class="spacer"></span><span class="cpill">${CAT_EMOJI[p.category]||""} ${esc(p.category)}</span></div>
      ${p.caption||p.detail?`<p class="hook ${S.hookOpen&&S.hookOpen.has(p.id)?"open":""}" data-act="hookMore" data-id="${esc(p.id)}">${esc(p.caption||p.detail)}</p>`:""}
      <div class="photo-wrap" ${S.asksReady&&(p.pieces||[]).length?`data-act="postOpen" data-id="${esc(p.id)}" data-kind="pieces" role="button" aria-label="See the pieces in this outfit"`:""}><img class="main" src="${esc(url("posts",p.image_path))}" alt="${esc(name)}'s ${esc(p.category)} fit" loading="lazy">${S.asksReady&&(p.pieces||[]).length?(()=>{ const w=p.user_id===S.uid?unansweredAsks(p.id).length:0;
        return `<button class="eyesov" data-act="postOpen" data-id="${esc(p.id)}" data-kind="pieces" aria-label="${w?w+" friends asked about your pieces":"See the pieces"}"><span aria-hidden="true">👀</span>${w?`<span class="pcount">${w}</span>`:""}</button>`; })():""}</div>
      ${postActions(p,h)}
      </article>`;
  }
  return out+"</div>";
}
// Plugs, framed as a friend's genuine pick: their words first, then the piece, then a light Shop link.
function lovesRow(p){ return (p.plugs||[]).map(loveCard).join(""); }   // the plug, plus pieces answered publicly
function loveCard(g){
  if(!g) return "";
  const shop=safeUrl(g.link)||google([g.brand,g.label].filter(Boolean).join(" ")), pimg=g.img&&url("posts",g.img);
  return `<a class="love" href="${esc(shop)}" target="_blank" rel="noopener noreferrer">${pimg?`<img src="${esc(pimg)}" alt="" loading="lazy">`:`<span class="lovenoimg">💛</span>`}
    <span class="lovetext">${g.review?`<span class="lovequote">“${esc(g.review)}”</span>`:""}<span class="lovepiece">${g.brand?`<b>${esc(g.brand)}</b> · `:""}${esc(g.label)}</span><span class="loveshop">💛 Favorite · Shop it ↗</span></span></a>`;
}
// Under each photo: one row of icons (heart, chat, favorite, and ••• on your own posts) and one quiet line.
// Tapping chat, the favorite, or ••• opens its details right below; tapping again closes it.
function postActions(p,h){
  const id=esc(p.id), mine=p.user_id===S.uid, open=S.postOpen&&S.postOpen.id===p.id?S.postOpen.kind:"";
  const chat=chatOpen(p)&&(mine||chatLinks(p)), fav=(p.plugs||[])[0];
  const pieces=S.asksReady?(p.pieces||[]):[], waiting=mine?unansweredAsks(p.id).length:0;
  const btn=(kind,icon,label,on)=>`<button class="pbtn ${on?"lit":""} ${open===kind?"open":""}" data-act="postOpen" data-id="${id}" data-kind="${kind}" aria-expanded="${open===kind}" aria-label="${label}">${icon}</button>`;
  // Chat and the favorite piece are labeled pills (the favorite shows a tiny picture of the piece).
  const pill=(kind,cls,inner,label)=>`<button class="ppill ${cls} ${open===kind?"open":""}" data-act="postOpen" data-id="${id}" data-kind="${kind}" aria-expanded="${open===kind}" aria-label="${label}">${inner}</button>`;
  const favImg=fav&&fav.img&&url("posts",fav.img), favName=fav&&(fav.label||fav.brand||"Favorite");
  let panel="";
  if(open==="chat"&&chat){
    const l=!mine&&chatLinks(p);
    panel=`<div class="ppanel chatp"><div class="cp-top"><b>💬 ${esc(p.chat_topic)}</b><span class="small muted">${mine?"Your friends can text or call you":"Open to chat"} until ${esc(untilTime(p.chat_until))}</span></div>
      <div class="cp-acts">${mine?`<button class="btn sm ghost" data-act="endChat" data-id="${id}">End invitation</button>`:`<a class="btn sm primary" href="${esc(l.text)}">Text</a><a class="btn sm ghost" href="${esc(l.call)}">Call</a>`}</div></div>`;
  }
  if(open==="fav"&&fav) panel=`<div class="ppanel">${lovesRow(p)}</div>`;
  if(open==="pieces"&&pieces.length) panel=piecesPanel(p);
  if(open==="comments"&&S.commentsReady) panel=commentsPanel(p);
  else if(S.commentsReady&&!panel) panel=commentPeek(p);
  if(open==="more") panel=mine?`<div class="ppanel morep"><button class="link small danger" data-act="removePost" data-id="${id}">Remove post</button></div>`
    :`<div class="ppanel morep"><button class="link small" data-act="reportPost" data-id="${id}">Report post</button><button class="link small danger" data-act="blockAsk" data-id="${esc(p.user_id)}">Block ${esc(displayName(p.user_id))}</button></div>`;
  return `<div class="pacts">
      <button class="pbtn heartbtn ${h.mine?"on":""}" data-act="heart" data-id="${id}" aria-pressed="${h.mine}" aria-label="${h.mine?"Unheart":"Heart"} this fit">${h.mine?ICON.heartFill:ICON.heart}${h.count?`<span>${h.count}</span>`:""}</button>
      ${S.commentsReady?commentBtn(p,open):""}
      ${chat?pill("chat","chatpill",`<span class="pp-ic" aria-hidden="true">💬</span><span class="pp-t">${esc(p.chat_topic)}</span>`,mine?"Your chat invitation":"Chat: "+p.chat_topic):""}
      ${fav?pill("fav","favpill",`${favImg?`<img src="${esc(favImg)}" alt="">`:`<span class="pp-ic" aria-hidden="true">💛</span>`}<span class="pp-t">Fave</span>`,"Favorite piece: "+favName):""}
      <span class="spacer"></span>${pieces.length?`<button class="pbtn piecesbtn ${open==="pieces"?"open":""} ${waiting?"lit":""}" data-act="postOpen" data-id="${id}" data-kind="pieces" aria-expanded="${open==="pieces"}" aria-label="${mine?(waiting?waiting+" friends asked about your pieces":"Pieces in this outfit"):"Love a piece? See the pieces"}"><span aria-hidden="true">👀</span>${waiting?`<span class="pcount">${waiting}</span>`:""}</button>`:""}${btn("more",ICON.more,"More options",false)}</div>${panel}`;
}
/* --- Comments on a look --- */
const commentsOn = id => (S.comments&&S.comments[id])||[];
function commentBtn(p,open){
  const n=commentsOn(p.id).length, id=esc(p.id);
  return `<button class="pbtn combtn ${open==="comments"?"open":""}" data-act="postOpen" data-id="${id}" data-kind="comments" aria-expanded="${open==="comments"}" aria-label="${n?n+" comment"+(n>1?"s":""):"Comment"}">${ICON.bubble}${n?`<span>${n}</span>`:""}</button>`;
}
const canDelComment = (p,c) => c.user_id===S.uid || p.user_id===S.uid;
const comLine = (p,c,full) => `<div class="com ${c._pending?"pending":""}"><p><b>${esc(displayName(c.user_id))}</b> ${esc(c.body)}</p>${full?`<span class="small muted">${esc(ago(c.created_at))}</span>${canDelComment(p,c)&&!c._pending?`<button class="link small muted" data-act="comDel" data-id="${esc(String(c.id))}" data-post="${esc(p.id)}" aria-label="Delete comment">Delete</button>`:""}`:""}</div>`;
// Under the post, the two newest comments; tap to see them all and add yours.
function commentPeek(p){
  const list=commentsOn(p.id); if(!list.length) return "";
  return `<div class="compeek" data-act="postOpen" data-id="${esc(p.id)}" data-kind="comments" role="button">
    ${list.length>2?`<span class="small muted">View all ${list.length} comments</span>`:""}${list.slice(-2).map(c=>comLine(p,c,false)).join("")}</div>`;
}
function commentsPanel(p){
  const list=commentsOn(p.id), draft=(S.comDraft&&S.comDraft[p.id])||"", mine=p.user_id===S.uid;
  return `<div class="ppanel comp">
    ${list.length?`<div class="comlist">${list.map(c=>comLine(p,c,true)).join("")}</div>`:`<p class="small muted">${mine?"No comments yet. Your friends can say something nice here.":"Be the first to say something nice 💛"}</p>`}
    <div class="comform"><input class="input" id="commentIn" data-post="${esc(p.id)}" maxlength="300" value="${esc(draft)}" placeholder="${mine?"Reply to your friends…":"Add a comment…"}" autocomplete="off" enterkeyhint="send" autocapitalize="sentences">
    <button class="btn sm primary" data-act="comSend" data-post="${esc(p.id)}" ${draft.trim()?"":"disabled"}>Post</button></div></div>`;
}
async function sendComment(postId){
  const body=String((S.comDraft&&S.comDraft[postId])||"").trim().slice(0,300); if(!body) return;
  const tmp={id:"tmp"+Date.now(), post_id:postId, user_id:S.uid, body, created_at:new Date().toISOString(), _pending:true};
  (S.comments[postId]||(S.comments[postId]=[])).push(tmp); S.comDraft[postId]=""; render();
  { const inp=$("#commentIn"); if(inp) inp.value=""; }
  const { data, error } = await sb.from("comments").insert({post_id:postId, body}).select("id,post_id,user_id,body,created_at").single();
  const arr=S.comments[postId]||[], i=arr.indexOf(tmp);
  if(error||!data){ console.error(error); if(i>=0) arr.splice(i,1); S.comDraft[postId]=body; toast("Couldn't post your comment. Try again."); }
  else if(i>=0) arr[i]={...tmp, ...data, _pending:false};
  render();
  const inp=$("#commentIn"); if(inp){ inp.value=S.comDraft[postId]||""; const b=inp.parentElement.querySelector("button"); if(b) b.disabled=!inp.value.trim(); }
}
/* --- "Love this piece?": ask a friend where a piece is from --- */
const asksFor = (postId,piece) => (S.asks||[]).filter(a=>a.post_id===postId&&(piece===undefined||a.piece===piece));
const unansweredAsks = postId => asksFor(postId).filter(a=>!a.answered_at);
const plugFor = (p,label) => (p.plugs||[]).find(g=>g.label===label);
function piecesPanel(p){
  const mine=p.user_id===S.uid, allow=(S.people[p.user_id]||{}).allow_asks!==false, who=esc(firstName(p.user_id));
  const cards=(p.pieces||[]).map((q,i)=>{
    const img=q.img&&url("posts",q.img), pub=plugFor(p,q.label), asks=asksFor(p.id,i);
    let act="";
    if(pub) act=`<a class="pcact shop" href="${esc(safeUrl(pub.link)||google([pub.brand,pub.label].filter(Boolean).join(" ")))}" target="_blank" rel="noopener noreferrer">${pub.brand?esc(pub.brand)+" · ":""}Shop it ↗</a>`;
    else if(mine){ const open=asks.filter(a=>!a.answered_at).length;
      act=open?`<button class="pcact primary" data-act="answerOpen" data-id="${esc(p.id)}" data-i="${i}">${open} asked · Answer</button>`
        : asks.length?`<span class="pcact done">Answered ✓</span>`:`<span class="pcact quiet">No asks yet</span>`; }
    else { const a=asks.find(x=>x.asker===S.uid);
      if(a&&a.answered_at) act=`<a class="pcact shop" href="${esc(google([a.answer_brand,q.label].filter(Boolean).join(" ")))}" target="_blank" rel="noopener noreferrer">${a.answer_brand?esc(a.answer_brand)+" · ":""}Shop it ↗</a>${a.answer_note?`<span class="pcnote">“${esc(a.answer_note)}”</span>`:""}`;
      else if(a) act=`<span class="pcact done">Asked ✓</span>`;
      else if(allow) act=`<button class="pcact primary" data-act="askPiece" data-id="${esc(p.id)}" data-i="${i}">💜 Where's it from?</button>`;
      // Every piece gets a quick way to shop the look, even before you know the brand.
      if(!(a&&a.answered_at)) act+=`<a class="pcact similar" href="${esc(shopSearch(q.label))}" target="_blank" rel="noopener noreferrer">Shop similar ↗</a>`; }
    // A piece the poster plugged (or answered publicly) gets a gold outline and a 💛 badge.
    return `<div class="pcard ${pub?"plugged":""}">${pub?`<span class="pcfave">💛 Fave</span>`:""}${img?`<img src="${esc(img)}" alt="" loading="lazy">`:`<span class="pcnoimg" aria-hidden="true">👕</span>`}<span class="pclabel">${esc(q.label)}</span>${act}</div>`;
  }).join("");
  const hint=mine?"Friends can tap a piece to ask where it's from.":allow?`Love something ${who} is wearing? Ask where it's from.`:`The pieces in ${who}'s outfit.`;
  return `<div class="ppanel"><p class="small muted" style="margin:0 0 8px">${hint}</p><div class="pgrid">${cards}</div></div>`;
}
function answerSheet(){
  const a=S.answer; if(!a) return "";
  const p=S.posts.find(x=>x.id===a.postId), q=p&&(p.pieces||[])[a.piece]; if(!q) return "";
  const askers=[...new Set(unansweredAsks(p.id).filter(x=>x.piece===a.piece).map(x=>firstName(x.asker)))];
  const names=askers.length>2?`${askers.slice(0,2).join(", ")} and ${askers.length-2} more`:askers.join(" and ");
  const img=q.img&&url("posts",q.img);
  return `<div class="sheetback" data-act="answerClose"></div><div class="sheet answersheet" role="dialog" aria-label="Answer">
    <div class="row" style="gap:12px">${img?`<img class="anthumb" src="${esc(img)}" alt="">`:""}<div><h3 style="margin:0">Your ${esc(q.label.toLowerCase())}</h3><p class="small muted" style="margin:2px 0 0">${esc(names||"A friend")} ${askers.length>1?"want":"wants"} to know where it's from.</p></div></div>
    <div class="field"><label for="ansBrand">Brand or store</label><input class="input" id="ansBrand" maxlength="40" autocapitalize="words" value="${esc(a.brand||"")}" placeholder="e.g. Everlane"></div>
    <div class="field"><label for="ansNote">Why you love it (optional)</label><input class="input" id="ansNote" maxlength="160" value="${esc(a.note||"")}" placeholder="So comfy, I wear them everywhere"></div>
    <button class="btn primary block" data-act="answerSend" data-public="1" ${a.busy?"disabled":""}>Add to my post</button>
    <button class="link small" data-act="answerSend" data-public="0" ${a.busy?"disabled":""}>Just tell ${esc(names||"them")}</button></div>`;
}
function openPostPieces(id){
  S.view="feed"; S.postOpen={id, kind:"pieces"}; render();
  setTimeout(()=>{ const el=document.querySelector(`[data-key="post-${CSS.escape(id)}"]`); if(el) el.scrollIntoView({behavior:"smooth",block:"center"}); },200);
}
// (Old layout, kept for reference: the chat invitation as a dark band under the photo.)
function chatOverlay(p){
  if(!chatOpen(p)) return "";
  const until=`<span class="ovuntil">until ${esc(untilTime(p.chat_until))}</span>`;
  if(p.user_id===S.uid) return `<div class="chatov"><span class="ovline">💬 ${esc(p.chat_topic)}<span class="ovsub">until ${esc(untilTime(p.chat_until))}</span></span><span class="ovacts">${until}<button class="ovbtn ghost" data-act="endChat" data-id="${esc(p.id)}">End</button></span></div>`;
  const l=chatLinks(p); if(!l) return "";
  return `<div class="chatov"><span class="ovline">💬 ${esc(p.chat_topic)}<span class="ovsub">until ${esc(untilTime(p.chat_until))}</span></span><span class="ovacts">${until}<a class="ovbtn" href="${esc(l.text)}">Text</a><a class="ovbtn ghost" href="${esc(l.call)}">Call</a></span></div>`;
}
async function endChat(id){
  const p=S.posts.find(x=>x.id===id); if(!p) return; const prev=p.chat_until;
  p.chat_until=new Date().toISOString(); render();
  const { error } = await sb.from("posts").update({chat_until:p.chat_until}).eq("id",id);
  if(error){ p.chat_until=prev; render(); toast("Couldn't end the chat invitation."); return; }
  toast("Chat invitation ended");
}
async function toggleHeart(id){
  const h=S.hearts[id]||(S.hearts[id]={count:0,mine:false}); const was=h.mine;
  h.mine=!was; h.count+=was?-1:1; render();
  const r = was ? await sb.from("hearts").delete().eq("post_id",id).eq("user_id",S.uid) : await sb.from("hearts").insert({post_id:id});
  if(r.error){ h.mine=was; h.count+=was?1:-1; render(); toast("Couldn't save that heart."); }
}

/* --- ideas (hearted recs) --- */
/* --- Recs: a recap of the feedback you keep getting, then saved recs grouped into rails --- */
// A color word in the rec ("navy trousers", "gold hoops") tints its card.
const REC_COLORS=[["black","#2B2A29"],["charcoal","#3F3F44"],["white","#F4F2EE"],["ivory","#F3EBDD"],["cream","#EFE4CC"],["beige","#D9C4A3"],["camel","#C08A50"],["tan","#C49A6C"],["cognac","#9A5A2E"],["brown","#7A5233"],["chocolate","#5A3A26"],["navy","#22325C"],["denim","#4D6C99"],["blue","#3E73C8"],["red","#C8342F"],["burgundy","#7A1F33"],["wine","#7A1F33"],["pink","#E58FAE"],["blush","#EDB9B5"],["green","#3E8B57"],["olive","#6E7140"],["sage","#9DB08C"],["yellow","#E8C13B"],["mustard","#C99A2A"],["orange","#E07A32"],["rust","#B5532A"],["purple","#7B55C7"],["lilac","#BCA6E0"],["lavender","#BCA6E0"],["gray","#8F8E8C"],["grey","#8F8E8C"],["silver","#B9BCC2"],["gold","#C9A646"],["leopard","#C49A5A"],["tortoiseshell","#7A4B2A"],["tortoise","#7A4B2A"],["nude","#D9AE94"],["straw","#D9BE84"],["khaki","#BBA77E"],["emerald","#1F7A55"],["cobalt","#2E5BD0"],["teal","#2F8F8A"],["coral","#EE7A63"],["mint","#A8DCC2"],["ecru","#E8DFC9"],["taupe","#9C8B7A"],["indigo","#3B3F8F"],["plum","#6B2F5B"],["magenta","#C2348A"],["fuchsia","#C2348A"]];
const recColor = r => { const t=`${r.title||""} ${r.detail||""}`.toLowerCase(); const hit=REC_COLORS.find(([w])=>new RegExp(`\\b${w}\\b`).test(String(r.title||"").toLowerCase()))||REC_COLORS.find(([w])=>new RegExp(`\\b${w}\\b`).test(t)); return hit&&hit[1]; };
// Saved recs sort into the same groups as the closet, by the words in the rec.
const REC_TYPES=[["shoes",/boot|sneaker|trainer|heel|pump|stiletto|slingback|sandal|slide|ballet|\bflats?\b|mule|shoe|loafer|oxford|brogue/],
  ["bag",/\bbag|tote|purse|crossbody|satchel|clutch|backpack|wallet/],
  ["accessory",/sunglass|earring|hoop|studs?\b|bracelet|bangle|necklace|pendant|chain|pearl|\bring\b|watch\b|scarf|bandana|\bcap\b|beanie|\bhat\b|beret|glove|sock|\bbelt|jewel/],
  ["outerwear",/coat|trench|parka|puffer/],["jacket",/jacket|blazer|cardigan|shacket|overshirt|\bvest/],["dress",/dress|jumpsuit|romper/],
  ["bottom",/jean|pant|trouser|chino|legging|skirt|shorts/],["top",/shirt|\btee\b|t-shirt|\btop\b|tank|cami|bodysuit|polo|blouse|sweater|knit|jumper|turtleneck|hoodie|tuck|sleeve/]];
function recType(r){
  for(const text of [String(r.title||"").toLowerCase(), `${r.title||""} ${r.detail||""}`.toLowerCase()]){ const hit=REC_TYPES.find(([,re])=>re.test(text)); if(hit) return hit[0]; }
  return "other";
}
const scoredFits=()=>S.fits.filter(x=>x.analysis&&x.analysis.dims&&x.score!=null).slice(0,20);
function recapCard(){
  const fits=scoredFits();
  if(fits.length<3) return `<div class="recap empty"><span class="rc-kick">📊 Your style recap</span><b>Score ${3-fits.length} more fit${3-fits.length===1?"":"s"} to unlock it</b>
    <span class="small muted">We'll show the part of your look with the most room to grow.</span>
    <span class="rc-prog"><i style="width:${fits.length/3*100}%"></i></span></div>`;
  // Straight from your scores: no AI call.
  const dims=DIMS.map(([k,label])=>{ const v=fits.map(x=>x.analysis.dims[k]&&x.analysis.dims[k].score).filter(n=>n!=null); return {k,label,avg:v.length?v.reduce((a,b)=>a+b,0)/v.length:null,
    lows:fits.filter(x=>x.analysis.low===k).length}; }).filter(d=>d.avg!=null);
  const weakest=dims.reduce((m,d)=>!m||d.avg<m.avg?d:m,null), avg=fits.reduce((a,x)=>a+x.score,0)/fits.length;
  return `<div class="recap">
    <div class="row"><span class="rc-kick">📊 Your style recap</span><span class="spacer"></span><span class="small muted">${fits.length} fits · avg ${fmtScore(avg)}</span></div>
    ${weakest?`<div class="rc-lever"><span class="rc-emo" aria-hidden="true">${({occasion_fit:"🎯",cohesion:"🧩",proportion:"📐",color:"🎨",details:"💎"})[weakest.k]||"✨"}<i>↑</i></span><span class="rc-ll">📈 Work on this next</span><b class="rc-lv">${esc(weakest.label)}</b>
      <span class="small">Your lowest-scoring area: <b>${fmtScore(weakest.avg)}</b> vs. <b>${fmtScore(avg)}</b> overall. Small changes here will raise your scores the most.</span>
      ${hearBtn(`Work on this next: ${weakest.label}. It's your lowest-scoring area, averaging ${fmtScore(weakest.avg)}, compared with ${fmtScore(avg)} overall. Small changes here will raise your scores the most.`)}</div>`:""}
  </div>`;
}
function viewSaved(){
  const list=S.recs.filter(r=>S.ideasFilter==="all"||r.kind===S.ideasFilter);
  const nbuy=S.recs.filter(r=>r.kind==="buy").length;
  let out=`<div class="stack"><div class="row"><h2>Recs</h2><span class="spacer"></span>${nbuy?`<button class="btn sm" data-act="shareBuys">${ICON.share} Share wishlist</button>`:""}</div>
    ${recapCard()}
    <div class="row" style="margin-top:4px"><h3 style="margin:0">Saved recs</h3></div>
    <div class="chips" role="toolbar" aria-label="Filter ideas">${[["all","All"],["tweak","Tweaks"],["buy","Buys"]].map(([k,l])=>`<button class="chip ${S.ideasFilter===k?"on":""}" data-act="ideasFilter" data-f="${k}" aria-pressed="${S.ideasFilter===k}">${l} · ${k==="all"?S.recs.length:S.recs.filter(r=>r.kind===k).length}</button>`).join("")}</div>`;
  if(!S.recs.length) out+=`<div class="empty"><b>No saved recs yet</b><p class="small muted">Heart a tweak or buy rec on any fit and it lands here, sorted by type.</p></div>`;
  else if(!list.length) out+=`<div class="empty"><p class="small muted">No ${S.ideasFilter==="buy"?"buy":"tweak"} ideas saved yet.</p></div>`;
  // The original card list, grouped like the closet (Tops, Bottoms, Dresses…).
    const recCardHtml=r=>{ const f=S.fits.find(x=>x.id===r.fit_id), open=S.openRec===r.id, c=recColor(r);
      return `<div class="reccard ${r.kind} ${open?"open":""} ${c?"tinted":""}" data-key="rec-${esc(r.id)}" ${c?`style="--rc:${c}"`:""}>
        <button class="rechead" data-act="toggleRec" data-id="${esc(r.id)}" aria-expanded="${open}">
          <span class="recswatch" aria-hidden="true"></span>
          <span class="rectext"><span class="reckind">${r.kind==="buy"?"Buy":"Tweak"}${r.category?` · ${esc(r.category)}`:""}</span><b>${esc(r.title)}</b></span>
          <span class="recchev" aria-hidden="true">${open?"−":"+"}</span></button>
        ${open?`<div class="recbody">${r.detail?`<p class="small">${esc(r.detail)}</p>`:""}
          <div class="row"><a class="btn sm primary" href="${esc(google(r.query||r.title))}" target="_blank" rel="noopener noreferrer">${r.kind==="buy"?"Find it on Google":"See it on Google"}</a>
          ${f?`<button class="btn sm" data-act="openFit" data-id="${esc(f.id)}" data-from="saved">See the fit</button>`:""}
          <span class="spacer"></span><button class="link small muted" data-act="removeRec" data-id="${esc(r.id)}">Remove</button></div></div>`:""}
      </div>`; };
  for(const [label,types] of CLOSET_GROUPS){ const rs=list.filter(r=>types.includes(recType(r))); if(!rs.length) continue;
    out+=`<section class="recgroup"><div class="rg-head"><b>${esc(label)}</b><span class="muted small">${rs.length}</span></div><div class="recstack">${rs.map(recCardHtml).join("")}</div></section>`; }
  out+=`<label class="switchrow" for="buyRecs" style="margin-top:8px"><span><b>Buy recommendations</b><span class="small muted">${S.buyRecs?"Each new fit gets one thing to buy, plus a tweak.":"Off. New fits only get a styling tweak."}</span></span>
      <input type="checkbox" id="buyRecs" class="switch" role="switch" ${S.buyRecs?"checked":""}></label>`;
  out+=wishSheet();
  return out+"</div>";
}

/* --- wishlist card: a picture of your saved buys to send to friends --- */
const WISH_NOTES=["Gift ideas, if you're wondering 🎁","Help me pick?","Shopping date? 🛍️"];
const wishItems=()=>S.buyShare?S.recs.filter(r=>r.kind==="buy"&&S.buyShare.sel.has(r.id)):[];
function wishSheet(){
  const b=S.buyShare; if(!b) return "";
  const buys=S.recs.filter(r=>r.kind==="buy"), n=b.sel.size;
  return `<div class="sheetback" data-act="wishClose"></div><div class="sheet wishsheet" role="dialog" aria-label="Share your wishlist">
    <div class="row"><h3 style="margin:0">Share your wishlist</h3><span class="spacer"></span><button class="iconbtn" data-act="wishClose" aria-label="Close">${ICON.x}</button></div>
    <div class="wishprev">${!n?`<div class="wishprev-wait" id="wishPrev">Pick the items to share below</div>`:b.preview?`<img id="wishPrev" src="${b.preview}" alt="Preview of your wishlist card">`:`<div class="wishprev-wait" id="wishPrev">Making your card…</div>`}</div>
    <div class="field"><label for="wishNoteIn">Add a note</label>
      <input class="input" id="wishNoteIn" maxlength="60" value="${esc(b.note)}" placeholder="Say something to your friends">
      <div class="chips wishnotes">${WISH_NOTES.map(t=>`<button class="chip ${b.note===t?"on":""}" data-act="wishNote" data-note="${esc(t)}">${esc(t)}</button>`).join("")}</div></div>
    ${buys.length>1?`<div class="field"><span class="small" style="font-weight:600">Pick what to share</span><div class="wishpick">${buys.map(r=>`<button class="wishitem ${b.sel.has(r.id)?"on":""}" data-act="wishToggle" data-id="${esc(r.id)}" aria-pressed="${b.sel.has(r.id)}"><span class="wcheck" aria-hidden="true">${b.sel.has(r.id)?"✓":""}</span>${esc(r.title)}</button>`).join("")}</div></div>`:""}
    <button class="btn primary block lg" data-act="wishSend" ${n?"":"disabled"}>${ICON.share} ${n?`Share${n>1?` ${n} items`:""}`:"Pick items to share"}</button></div>`;
}
const loadImg=src=>new Promise(res=>{ if(!src) return res(null); const im=new Image(); im.crossOrigin="anonymous"; im.onload=()=>res(im); im.onerror=()=>res(null); im.src=src; });
function wrapText(ctx,text,maxW,maxLines){
  const words=String(text).split(/\s+/), lines=[]; let line="";
  for(const w of words){ const t=line?line+" "+w:w; if(ctx.measureText(t).width>maxW&&line){ lines.push(line); line=w; } else line=t; }
  if(line) lines.push(line);
  if(lines.length>maxLines){ lines.length=maxLines; let l=lines[maxLines-1]; while(l&&ctx.measureText(l+"…").width>maxW) l=l.slice(0,-1); lines[maxLines-1]=l.trimEnd()+"…"; }
  return lines;
}
async function wishCanvas(){
  const items=wishItems(), W=1080, c=document.createElement("canvas");
  // Fewer items → bigger rows and a square card; more items → a taller 4:5 card.
  const nShow=Math.min(items.length,items.length>5?4:5), rowFit=nShow<=2?230:nShow===3?210:190, note0=(S.buyShare?.note||"").trim();
  const H=Math.max(1080,Math.min(1350,(note0?420:350)+nShow*(rowFit+18)+(items.length>nShow?60:0)+150)); c.width=W; c.height=H;
  const x=c.getContext("2d"); try{ await document.fonts.ready; }catch{}
  const DISP="Montserrat, 'Helvetica Neue', Arial, sans-serif", BODY="-apple-system, 'Helvetica Neue', Arial, sans-serif";
  const g=x.createLinearGradient(0,0,W,H); g.addColorStop(0,"#F7F1E8"); g.addColorStop(1,"#ECE6FA"); x.fillStyle=g; x.fillRect(0,0,W,H);
  const rr=(X,Y,w,h,r)=>{ x.beginPath(); x.roundRect?x.roundRect(X,Y,w,h,r):x.rect(X,Y,w,h); };
  // header
  const name=String(S.profile?.handle||"").trim().split(/\s+/)[0];
  x.fillStyle="#5B3FD0"; x.font=`800 30px ${DISP}`; x.fillText("🛍️  WISHLIST",80,120);
  x.fillStyle="#1E1C1A"; x.font=`800 76px ${DISP}`;
  const title=name?`${name}’s wishlist`:"My wishlist"; let y=210;
  for(const l of wrapText(x,title,W-160,2)){ x.fillText(l,80,y); y+=86; }
  const note=(S.buyShare?.note||"").trim();
  if(note){ x.fillStyle="#5A5550"; x.font=`italic 500 40px ${BODY}`; for(const l of wrapText(x,note,W-160,2)){ x.fillText(l,80,y+6); y+=52; } y+=10; }
  y+=24;
  // items: one card per row, with the look it goes with
  const show=items.slice(0,items.length>5?4:5), more=items.length-show.length;
  const rowH=Math.min(rowFit,Math.floor((H-y-150-(more?60:0))/Math.max(show.length,1))-18);
  const thumbs=await Promise.all(show.map(r=>{ const f=S.fits.find(z=>z.id===r.fit_id); return loadImg(f&&url("fits",f.thumb_path)); }));
  show.forEach((r,k)=>{
    const top=y+k*(rowH+18);
    x.save(); x.shadowColor="rgba(40,30,20,.10)"; x.shadowBlur=24; x.shadowOffsetY=6; x.fillStyle="#FFFFFF"; rr(80,top,W-160,rowH,28); x.fill(); x.restore();
    const tw=Math.round(rowH*0.78), th=rowH-28, tx=94, ty=top+14;
    x.save(); rr(tx,ty,tw,th,18); x.clip();
    const im=thumbs[k];
    if(im){ const s=Math.max(tw/im.width,th/im.height), iw=im.width*s, ih=im.height*s; x.drawImage(im,tx+(tw-iw)/2,ty+(th-ih)/2,iw,ih); }
    else { x.fillStyle="#F1E9DC"; x.fillRect(tx,ty,tw,th); x.font=`${Math.round(th*.4)}px ${BODY}`; x.textAlign="center"; x.textBaseline="middle"; x.fillText("🛍️",tx+tw/2,ty+th/2); x.textAlign="left"; x.textBaseline="alphabetic"; }
    x.restore();
    const tx2=tx+tw+32, maxW=W-80-32-tx2;
    x.fillStyle="#1E1C1A"; x.font=`700 ${rowH>200?46:rowH>160?42:36}px ${BODY}`;
    const lines=wrapText(x,r.title,maxW,2), lh=rowH>160?50:44, sub=r.category?`for my ${r.category.toLowerCase()} looks`:"";
    let ty2=top+rowH/2-((lines.length*lh+(sub?40:0))/2)+lh-10;
    for(const l of lines){ x.fillText(l,tx2,ty2); ty2+=lh; }
    if(sub){ x.fillStyle="#8C8882"; x.font=`500 30px ${BODY}`; x.fillText(wrapText(x,sub,maxW,1)[0],tx2,ty2+2); }
  });
  if(more){ x.fillStyle="#5A5550"; x.font=`600 34px ${BODY}`; x.fillText(`+ ${more} more`,96,y+show.length*(rowH+18)+40); }
  // footer
  x.fillStyle="#8C8882"; x.font=`600 28px ${BODY}`; x.textAlign="center"; x.fillText("Made with WearAbout",W/2,H-64); x.textAlign="left";
  return c;
}
async function wishPreview(){
  const b=S.buyShare; if(!b) return; const my=(S.wishSeq=(S.wishSeq||0)+1);
  if(!b.sel.size){ b.preview=""; S.wishSeq++; return; }
  const c=await wishCanvas(); if(my!==S.wishSeq||S.buyShare!==b) return;
  try{ b.preview=c.toDataURL("image/jpeg",.7); }catch{ b.preview=""; }   // a tainted canvas (no image permission) just skips the preview
  const el=$("#wishPrev"); if(el&&el.tagName==="IMG") el.src=b.preview; else render();
}
async function sendWishlist(){
  // Just the picture card. The note and items are already on it.
  const b=S.buyShare, items=wishItems(); if(!b||!items.length) return;
  let blob=null; try{ const c=await wishCanvas(); blob=await new Promise(r=>c.toBlob(r,"image/png")); }catch{}
  if(!blob){ toast("Couldn't make the card. Try again."); return; }
  const file=new File([blob],"wishlist.png",{type:"image/png"});
  try{
    const r=await shareOut({ blob, filename:"wishlist.png" }); if(r==="cancelled") return; if(r==="shared"){ S.buyShare=null; render(); return; }
  }catch(e){ if(e&&e.name==="AbortError") return; }
  // No way to share a picture here (e.g. a computer): save it instead.
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="wishlist.png"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  S.buyShare=null; render(); toast("Wishlist card saved to your downloads");
}

async function setBuyRecs(on){
  const prev=S.buyRecs; S.buyRecs=on; render();
  const { error } = await sb.from("user_settings").upsert({user_id:S.uid, buy_recs:on, updated_at:new Date().toISOString()});
  if(error){ S.buyRecs=prev; render(); toast(/buy_recs/.test(error.message||"")?"This needs a quick database update (003_buy_recs.sql).":"Couldn't save that. Try again."); return; }
  toast(on?"Buy recommendations on":"Buy recommendations off");
}

/* --- friends --- */
function viewFriends(){
  const m=mutual(), pending=[...S.out].filter(id=>!S.inc.has(id)), incoming=[...S.inc].filter(id=>!S.out.has(id)), p=S.profile;
  // Compact rows: name and a short note on one line, so a long friends list fits on the screen.
  const person=(id,extra,action="")=>`<div class="person">${avatar(id)}<div class="pline"><b>${esc(displayName(id))}</b>${extra?`<span class="small muted">${extra}</span>`:""}</div>${action}</div>`;
  const lastPost=id=>{ const x=S.posts.find(q=>q.user_id===id); return x?`shared ${esc(ago(x.created_at))}`:""; };
  const missing = p && (!String(p.handle||"").trim() || (S.avatarReady && !p.avatar_path));
  return `<div class="stack"><div class="row"><h2>Friends</h2><span class="spacer"></span><button class="btn sm primary" data-act="invite" ${p?"":"disabled"}>Invite friends</button></div>
    <button class="merow ${missing?"missing":""}" data-act="nav" data-view="profile">${avatar(S.uid)}<span class="pline"><b>${esc(String(p&&p.handle||"").trim()||"You")}</b><span class="small ${missing?"":"muted"}">${missing?(!String(p&&p.handle||"").trim()?"Add your name and photo":"Add a profile photo"):"Profile, friend code and settings"}</span></span><span class="chev" aria-hidden="true">›</span></button>
    ${incoming.length?`<div class="panel"><h3>Added you</h3>${incoming.map(id=>person(id,"wants to be friends",`<button class="btn sm primary" data-act="addBack" data-uid="${esc(id)}">Add back</button>`)).join("")}</div>`:""}
    ${(S.suggest||[]).length?`<div class="panel suggs"><h3>People you may know</h3>${S.suggest.slice(0,6).map(x=>person(x.id,
        x.mutuals>1?`${x.mutuals} friends in common`:`Friends with ${esc(x.via||"a friend")}`,
        `<button class="btn sm primary" data-act="suggAdd" data-uid="${esc(x.id)}">Add</button><button class="xbtn" data-act="suggHide" data-uid="${esc(x.id)}" aria-label="Not now">×</button>`)).join("")}</div>`:""}
    <div class="panel"><h3>Your friends · ${m.length}</h3>${m.length?m.map(id=>person(id,lastPost(id))).join(""):`<p class="small muted">No friends yet. Tap <b>Invite friends</b>: when they sign up from your link, you're friends right away.</p>`}</div>
    ${pending.length?`<div class="panel"><h3>Waiting on them</h3>${pending.map(id=>person(id,"hasn't added you back")).join("")}</div>`:""}
    <div class="panel"><h3>Add a friend by code</h3>
      <div class="row" style="flex-wrap:nowrap"><input class="input" id="codeIn" maxlength="8" value="${esc(S.codeIn)}" placeholder="Their code" autocapitalize="characters" style="text-transform:uppercase"><button class="btn sm primary" data-act="addFriend">Add</button></div>
      ${S.friendMsg?`<p class="small">${esc(S.friendMsg)}</p>`:""}
      <p class="small muted">With a code, you each add the other's. An invite link does both at once.</p>
    </div>
  </div>`;
}
/* --- your profile (its own page, from the top of Friends) --- */
/* --- 18+ and Terms acceptance --- */
async function acceptTerms(){
  const { error } = await sb.from("user_settings").upsert({user_id:S.uid, terms_accepted_at:new Date().toISOString(), terms_version:TERMS_VERSION, updated_at:new Date().toISOString()});
  if(error){ console.error(error); return false; }
  try{ localStorage.removeItem("wa_agree_pending"); }catch{} return true;
}
// Shown once to anyone signed in who hasn't confirmed yet (e.g. accounts made before this was added).
function viewGate(){
  return `<div class="auth gate"><div class="mark">Wear<span>About</span></div>
    <h2>One quick thing</h2>
    <p>WearAbout is for adults. Please confirm your age and agree to our Terms and Privacy Policy to keep going.</p>
    <label class="agree"><input type="checkbox" id="gateAgree" ${S.gateAgree?"checked":""}><span>I'm 18 or older, and I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
    <button class="btn primary block" id="gateBtn" data-act="gateYes" ${S.gateAgree?"":"disabled"}>Continue</button>
    <button class="link small" data-act="signOut">I'm under 18 · Sign out</button></div>`;
}
/* --- App Store requirements: AI consent, report, block, delete account --- */
function consentSheet(){
  if(!S.consentAsk) return "";
  return `<div class="sheetback" data-act="consentNo"></div><div class="sheet consentsheet" role="dialog" aria-label="Photo analysis">
    <h3>Before your first fit</h3>
    <p>To score your outfit, find the pieces for your closet, and make backdrops, WearAbout sends each fit photo you add to two services:</p>
    <ul class="consentlist"><li><b>Anthropic</b> (Claude AI) looks at the photo to score the outfit and list the pieces.</li>
      <li><b>Photoroom</b> removes the background to make your backdrops.</li></ul>
    <p class="small">🙈 <b>Your face stays private.</b> Faces are covered on your phone before a photo is sent, and put back afterward.</p>
    <p class="small muted">They process your photo only to do this for you. Your photos and scores stay private unless you post to friends. You can turn this off any time in Profile. <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a></p>
    <button class="btn primary block" data-act="consentYes">Agree and add a photo</button>
    <button class="link small" data-act="consentNo">Not now</button></div>`;
}
const REPORT_REASONS=["Inappropriate or offensive","Harassment or bullying","Spam or a scam","Involves a child or is illegal","Something else"];
function reportSheet(){
  const r=S.report; if(!r) return "";
  const p=S.posts.find(z=>z.id===r.id);
  if(r.done) return `<div class="sheetback" data-act="reportClose"></div><div class="sheet" role="dialog" aria-label="Report sent">
    <h3>Thanks for telling us</h3><p>We'll review this post within 24 hours and remove it if it breaks our rules. It's hidden from your feed now.</p>
    ${r.who?`<button class="btn block" data-act="blockAsk" data-id="${esc(r.who)}">Also block ${esc(displayName(r.who))}</button>`:""}
    <button class="btn primary block" data-act="reportClose">Done</button></div>`;
  return `<div class="sheetback" data-act="reportClose"></div><div class="sheet" role="dialog" aria-label="Report post">
    <h3>Report this post</h3><p class="small muted">${p?esc(displayName(p.user_id))+" won't know you reported it.":""}</p>
    <div class="reasonlist">${REPORT_REASONS.map(x=>`<button class="reason ${r.reason===x?"on":""}" data-act="reportReason" data-r="${esc(x)}">${esc(x)}</button>`).join("")}</div>
    <div class="field"><label for="reportDetails" class="small">Anything else? (optional)</label><textarea class="input" id="reportDetails" maxlength="300">${esc(r.details||"")}</textarea></div>
    <button class="btn primary block" data-act="reportSend" ${r.reason&&!r.busy?"":"disabled"}>${r.busy?"Sending…":"Send report"}</button>
    <button class="link small" data-act="reportClose">Cancel</button></div>`;
}
function blockSheet(){
  const id=S.blockAsk; if(!id) return "";
  const name=esc(displayName(id));
  return `<div class="sheetback" data-act="blockClose"></div><div class="sheet" role="dialog" aria-label="Block">
    <h3>Block ${name}?</h3><p>You'll stop being friends, you won't see each other's posts, and ${name} can't add you again. They won't be told.</p>
    <button class="btn dangerfill block" data-act="blockYes">Block ${name}</button>
    <button class="link small" data-act="blockClose">Cancel</button></div>`;
}
function deleteSheet(){
  const d=S.delAcct; if(!d) return "";
  const ok=String(d.typed||"").trim().toUpperCase()==="DELETE";
  return `<div class="sheetback" data-act="deleteClose"></div><div class="sheet" role="dialog" aria-label="Delete account">
    <h3>Delete your account?</h3>
    <p>This permanently deletes your fits, photos, closet, recs, posts, friends and profile. It can't be undone.</p>
    <div class="field"><label for="deleteTyped">Type DELETE to confirm</label><input class="input" id="deleteTyped" autocapitalize="characters" autocomplete="off" value="${esc(d.typed||"")}"></div>
    <button class="btn dangerfill block" data-act="deleteYes" id="deleteYesBtn" ${ok&&!d.busy?"":"disabled"}>${d.busy?"Deleting…":"Delete my account"}</button>
    <button class="link small" data-act="deleteClose">Cancel</button></div>`;
}
function privacyPanel(){
  const blocks=S.blocks||[];
  return `<div class="panel privpanel"><h3>Privacy & data</h3>
    ${S.consentReady?`<div class="prow"><span><b>Photo analysis</b><span class="small muted">${S.aiConsent?`On${S.aiConsentAt?" since "+esc(new Date(S.aiConsentAt).toLocaleDateString()):""}. Fit photos go to Anthropic and Photoroom for your score, closet and backdrops.`:"Off. We'll ask before your next fit."}</span></span>
      ${S.aiConsent?`<button class="link small" data-act="consentWithdraw">Turn off</button>`:""}</div>`:""}
    ${S.asksReady?`<label class="switchrow" for="allowAsksIn"><span><b>Let friends ask about my pieces</b><span class="small muted">Friends can tap a piece in your post and ask where it's from.</span></span><input type="checkbox" id="allowAsksIn" class="switch" role="switch" data-act="allowAsks" ${S.profile&&S.profile.allow_asks===false?"":"checked"}></label>`:""}
    ${S.suggestReady?`<label class="switchrow" for="suggestMeIn"><span><b>Show me in friend suggestions</b><span class="small muted">Friends of your friends can see your name and photo and add you. Your fits and posts stay friends-only.</span></span><input type="checkbox" id="suggestMeIn" class="switch" role="switch" data-act="suggestMe" ${S.profile&&S.profile.suggest_me===false?"":"checked"}></label>`:""}
    ${S.blocksReady?`<div class="prow"><span><b>Blocked</b><span class="small muted">${blocks.length?"":"No one."}</span></span></div>
      ${blocks.map(b=>`<div class="person"><span class="pline"><b>${esc(b.blocked_name||"Someone")}</b></span><button class="link small" data-act="unblock" data-id="${esc(b.blocked)}">Unblock</button></div>`).join("")}`:""}
    <div class="prow links"><a class="link small" href="support.html" target="_blank" rel="noopener">Help & support</a><a class="link small" href="privacy.html" target="_blank" rel="noopener">Privacy policy</a><a class="link small" href="terms.html" target="_blank" rel="noopener">Terms of use</a></div>
    <p class="small muted" style="margin:4px 0 0">Stylist voice by ElevenLabs.</p>
  </div>`;
}
/* --- reviewing reports (moderators only) --- */
// What to do after taking down illegal content: report to NCMEC's CyberTipline (required by 18 U.S.C. 2258A).
function ncmecPanel(x){
  const u=x.user||{};
  return `<div class="panel ncmec"><h3>Report this to NCMEC now</h3>
    <p class="small">The post is down, the account is banned, and a private copy is locked in your Supabase <b>evidence</b> storage. US law requires you to report child sexual abuse material to NCMEC as soon as you reasonably can, and to keep the copy for at least one year.</p>
    <ol class="steps small"><li>Open <a href="https://report.cybertip.org/" target="_blank" rel="noopener">NCMEC's CyberTipline</a> and choose to report as an online service provider (they'll set up a provider account for future reports), or call 1-800-843-5678.</li>
      <li>Include the details below. Don't attach or forward the image yourself unless NCMEC asks you to through their system.</li>
      <li>Don't delete the evidence copy or the account record. If law enforcement contacts you, email them from WearAboutApp@gmail.com and keep a record.</li></ol>
    <div class="ncmecfacts small">
      <div><b>Report #</b> ${esc(String(x.report_id))}</div>
      <div><b>Posted</b> ${esc(x.posted_at?new Date(x.posted_at).toLocaleString():"unknown")}</div>
      <div><b>Reported</b> ${esc(x.reported_at?new Date(x.reported_at).toLocaleString():"unknown")}</div>
      <div><b>Account name</b> ${esc(u.name||"unknown")}</div>
      <div><b>Account email</b> ${esc(u.email||"unknown")}</div>
      <div><b>Account ID</b> ${esc(u.id||"unknown")}</div>
      <div><b>Account created</b> ${esc(u.joined?new Date(u.joined).toLocaleString():"unknown")}</div>
      ${x.caption?`<div><b>Caption</b> ${esc(x.caption)}</div>`:""}
      <div><b>Evidence file</b> ${esc((x.evidence||[]).join(", ")||"none (photo was already gone)")}</div>
    </div>
    <button class="link small" data-act="ncmecDone" data-id="${esc(String(x.report_id))}">I've reported it</button></div>`;
}
async function modResolve(id,decision){
  S.modBusy=id; render();
  try{ const res=await callFn("wear-about",{action:"modResolve", id, decision});
    if(res&&res.illegal) (S.modIllegalDone||(S.modIllegalDone=[])).unshift(res.illegal);
    S.modReports=(S.modReports||[]).filter(r=>r.id!==id); toast(decision==="dismiss"?"Marked as fine":decision==="remove"?"Post removed":decision==="illegal"?"Taken down and preserved. Report it to NCMEC next.":"Banned and posts removed");
    loadReports(); S.socialAt=0; }
  catch(e){ toast(e.message||"Couldn't do that. Try again."); }
  S.modBusy=null; render();
}
async function loadReports(){
  if(!S.isMod) return; S.modLoading=true; softRender(["reports","profile"]);
  try{ const r=await callFn("wear-about",{action:"modList"}); S.modReports=r.reports||[]; S.modErr=""; }
  catch(e){ S.modErr=e.message||"Couldn't load reports."; }
  S.modLoading=false; render();
}
function viewReports(){
  const list=S.modReports||[];
  let out=`<button class="back" data-act="nav" data-view="profile">${ICON.back} Profile</button><div class="stack"><div class="row"><h2>Reports</h2><span class="spacer"></span><button class="link small" data-act="modRefresh">Refresh</button></div>
    <p class="small muted" style="margin:0">Review each report within 24 hours. Remove anything that breaks the rules; ban people who post abusive or illegal content.</p>`;
  if(S.modErr) out+=`<div class="note">${esc(S.modErr)}</div>`;
  for(const x of (S.modIllegalDone||[])) out+=ncmecPanel(x);
  if(S.modLoading&&!list.length) out+=`<p class="muted">Loading…</p>`;
  else if(!list.length) out+=`<div class="empty"><b>All clear</b><p class="small muted">No reports waiting.</p></div>`;
  for(const r of list){
    const busy=S.modBusy===r.id;
    out+=`<div class="panel modcard" data-key="rep-${r.id}">
      ${r.image&&r.post_live?`<img class="modimg" src="${esc(r.image)}" alt="Reported post">`:`<div class="modimg gone">${r.post_live?"No photo":"Post already removed"}</div>`}
      <div class="modbody"><b>${esc(r.reason)}</b>${r.details?`<p class="small">“${esc(r.details)}”</p>`:""}
        <p class="small muted">${esc(r.reported_name)}'s post · reported by ${esc(r.reporter_name)} · ${esc(ago(r.created_at))}${r.reported_count>1?` · <b class="warn">${r.reported_count} reports on this person</b>`:""}</p>
        <div class="modacts"><button class="btn sm" data-act="modDecide" data-id="${r.id}" data-d="dismiss" ${busy?"disabled":""}>It's fine</button>
          ${r.post_live?`<button class="btn sm primary" data-act="modDecide" data-id="${r.id}" data-d="remove" ${busy?"disabled":""}>Remove post</button>`:""}
          <button class="btn sm dangerfill" data-act="modDecide" data-id="${r.id}" data-d="ban" ${busy?"disabled":""}>Ban ${esc(r.reported_name)}</button>
          <button class="link small danger" data-act="modDecide" data-id="${r.id}" data-d="illegal" ${busy?"disabled":""}>Illegal content…</button></div>
        ${S.modConfirm===r.id?`<div class="note small">Banning removes all of ${esc(r.reported_name)}'s posts and blocks them from signing in. <button class="link small danger" data-act="modBan" data-id="${r.id}">Yes, ban</button> <button class="link small" data-act="modCancel">Cancel</button></div>`:""}
        ${S.modIllegalAsk===r.id?`<div class="note small"><b>Only for child sexual abuse material or other clearly illegal content.</b> This takes the post down, bans the account, and locks a private copy as evidence instead of deleting it. You'll then need to report it to NCMEC. Don't download, share or screenshot the image.
          <div style="margin-top:8px"><button class="btn sm dangerfill" data-act="modIllegal" data-id="${r.id}">Take down and preserve</button> <button class="link small" data-act="modCancel">Cancel</button></div></div>`:""}
      </div></div>`;
  }
  return out+`</div>`;
}
function viewProfile(){
  const p=S.profile;
  return `<button class="back" data-act="nav" data-view="friends">${ICON.back} Friends</button><div class="stack"><h2>Profile</h2>
    <div class="panel">
      <div class="profilecard">
        ${S.avatarReady?`<button class="avatarbtn" data-act="avatarMenu" aria-label="${p&&p.avatar_path?"Change your photo":"Add a photo"}">${avatar(S.uid,"xl")}<span class="camerabadge" aria-hidden="true">📷</span></button>
          <button class="link small" data-act="avatarMenu">${p&&p.avatar_path?"Change photo":"Add a photo"}</button>`:""}
        <div class="field namefield"><label for="handleIn">Your name</label>
          <input class="input" id="handleIn" maxlength="30" autocomplete="given-name" enterkeyhint="done" value="${esc(S.handleIn ?? (p&&p.handle) ?? "")}" placeholder="Your first name">
          <span class="small muted" id="nameStatus" aria-live="polite">${S.nameStatus||"This is how friends see you. It saves as you type."}</span></div>
      </div>
      ${p?`<div class="field"><span class="small" style="font-weight:600">Friend code</span><div class="row" style="flex-wrap:nowrap"><span class="code codesm">${esc(p.friend_code)}</span><span class="spacer"></span><button class="btn sm" data-act="copyCode">Copy</button></div></div>`:`<p class="small muted">Loading…</p>`}
      ${S.chatReady?`<div class="field"><label for="phoneIn">Your number</label>
        <div class="row" style="flex-wrap:nowrap"><input class="input" id="phoneIn" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${esc(S.phoneIn ?? S.myPhone)}" placeholder="(555) 123-4567"><button class="btn sm" data-act="savePhone">Save</button></div>
        <p class="small muted">Used only when you invite friends to chat about a fit. Only mutual friends can see it.${S.myPhone?` <button class="link small" data-act="removePhone">Remove my number</button>`:""}</p></div>`:""}
    </div>
    <div class="panel goalpanel"><h3>Style goal</h3><p class="small muted" style="margin:0">Your score leans toward the look you're going for.</p>${goalRow()}</div>
    ${S.notifyReady?notifyPanel():""}
    ${S.isMod?`<button class="merow modrow" data-act="nav" data-view="reports"><span class="pline"><b>🛡️ Reports to review</b><span class="small muted">${(S.modReports||[]).length?`${(S.modReports||[]).length} waiting`:"All clear"}</span></span>${(S.modReports||[]).length?`<span class="modcount">${(S.modReports||[]).length}</span>`:""}<span class="chev" aria-hidden="true">›</span></button>`:""}
    ${privacyPanel()}
    ${avatarSheet()}${deleteSheet()}
    <p class="small muted" style="text-align:center">Signed in as ${esc(S.email)}</p>
    <button class="btn ghost sm signout" data-act="signOut">Sign out</button>
    <button class="link small danger deleteacct" data-act="deleteOpen">Delete account</button>
  </div>`;
}
/* --- "add to home screen" reminder: only on a phone, only in a browser tab --- */
const isAndroid = () => /Android/.test(navigator.userAgent);
addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); S.installEvt=e; softRender(["home"]); });
addEventListener("appinstalled", ()=>{ S.installEvt=null; softRender(["home"]); });
function installBanner(){
  if(NATIVE || !(isIOS()||isAndroid()) || standalone() || !S.loaded) return "";
  try{ const t=+localStorage.getItem("wa_install_hide")||0; if(Date.now()-t<7*864e5) return ""; }catch{}
  return `<div class="installbar"><span class="ib-icon" aria-hidden="true"><img src="icons/icon-192.png?v=2" alt=""></span>
    <span class="ib-text"><b>Add to your home screen</b><span class="small muted">${isIOS()?"Full screen, with notifications":"Opens like an app"}</span></span>
    ${S.installEvt?`<button class="btn sm primary" data-act="installNow">Install</button>`:`<button class="btn sm primary" data-act="installHow">How?</button>`}
    <button class="iconbtn sm" data-act="installHide" aria-label="Not now">${ICON.x}</button></div>${installSheet()}`;
}
function installSheet(){
  if(!S.installHow) return "";
  const ios=isIOS(), inChrome=/CriOS/.test(navigator.userAgent);
  const steps = ios ? [
      inChrome?"Tap <b>Share</b> (the square with an arrow) at the top right.":"Tap <b>Share</b> (the square with an arrow) at the bottom of Safari. Don't see it? Tap <b>•••</b> first.",
      "Scroll down and tap <b>Add to Home Screen</b>.",
      "If you see <b>Open as Web App</b>, keep it on. Then tap <b>Add</b>.",
      "Open WearAbout from the new icon and <b>sign in once more</b>. It doesn't carry over from the browser."]
    : ["Tap <b>⋮</b> at the top right of Chrome.","Choose <b>Install app</b> or <b>Add to Home screen</b>.","Open WearAbout from the new icon and sign in."];
  return `<div class="sheetback" data-act="installClose"></div><div class="sheet" role="dialog" aria-label="Add to home screen">
    <h3>Add to your home screen</h3>
    <ol class="steps">${steps.map(t=>`<li>${t}</li>`).join("")}</ol>
    <p class="small muted">From then on, open WearAbout from the icon. It opens full screen, like any app.</p>
    <button class="btn primary block" data-act="installClose">Got it</button></div>`;
}
/* --- phone notifications --- */
const pushSupported = () => NATIVE ? !!plugin("PushNotifications") : ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;
function notifyPanel(){
  if(!S.pushState){ S.pushState="checking"; checkPush(); } const st=S.pushState;
  let main;
  if(!pushSupported()) main = isIOS()&&!standalone()
    ? `<p class="small muted">To get notifications on iPhone, open WearAbout from its Home Screen icon (Share › Add to Home Screen), then turn them on here.</p>`
    : `<p class="small muted">This browser can't show notifications.</p>`;
  else if(st==="denied") main=`<p class="small muted">Notifications are blocked for WearAbout. Turn them on in your phone's Settings › Notifications › WearAbout.</p>`;
  else if(st==="on") main=`<div class="row"><span class="small">🔔 Notifications are on for this phone.</span><span class="spacer"></span><button class="link small" data-act="pushOff">Turn off</button></div>`;
  else main=`<p class="small muted">Get a heads-up when friends post or join.</p><button class="btn sm primary" data-act="pushOn" ${S.pushBusy?"disabled":""}>${S.pushBusy?"Turning on…":"Turn on notifications"}</button>`;
  const sw=(id,label,on)=>`<label class="switchrow" for="${id}"><span><b>${label}</b></span><input type="checkbox" id="${id}" class="switch" role="switch" ${on?"checked":""}></label>`;
  return `<div class="panel"><h3>Notifications</h3>${main}
    ${st==="on"?sw("notifyPosts","Friend posts",S.notify.posts)+sw("notifyFriends","New friends",S.notify.friends):""}
    <p class="small muted">At most one per friend a day. In the app, a dot on Feed and Friends shows what's new.</p></div>`;
}
// In the iPhone app, notifications go through Apple (APNs). The phone's address is saved as "apns:<token>".
let nativePushWired=false;
function wireNativePush(){
  const P=plugin("PushNotifications"); if(!P||nativePushWired) return; nativePushWired=true;
  P.addListener("registration", async t=>{
    const endpoint="apns:"+t.value; localStorage.setItem("wa_apns",endpoint);
    const { error } = await sb.from("push_subs").upsert({ endpoint, p256dh:"", auth:"" });
    if(error) console.error(error); else if(S.pushBusy||S.pushState!=="on"){ S.pushState="on"; S.pushBusy=false; render(); toast("Notifications on 🔔"); }
  });
  P.addListener("registrationError", e=>{ console.error("push",e); S.pushBusy=false; render(); toast("Couldn't turn on notifications. Try again."); });
  P.addListener("pushNotificationActionPerformed", a=>{
    const url=a&&a.notification&&a.notification.data&&a.notification.data.url; const g=url?new URL(url,location.href).searchParams.get("go"):null;
    if(g==="reports"){ S.view="reports"; render(); loadReports(); }
    else if(["feed","friends"].includes(g)){ const pid=new URL(url,location.href).searchParams.get("post"); S.view=g; seenSet(g); render(); scrollTo(0,0); loadSocial().then(()=>{ softRender([g]); if(pid) openPostPieces(pid); }).catch(()=>{}); }
  });
}
async function checkPush(){
  if(NATIVE){ const P=plugin("PushNotifications"); if(!P){ S.pushState="unsupported"; return; } wireNativePush();
    try{ const st=await P.checkPermissions(); S.pushState=st.receive==="denied"?"denied":(st.receive==="granted"&&localStorage.getItem("wa_apns"))?"on":"off";
      if(S.pushState==="on") P.register(); }   // refresh the token each launch
    catch{ S.pushState="off"; } softRender(["friends","profile"]); return; }
  if(!pushSupported()){ S.pushState="unsupported"; return; }
  if(Notification.permission==="denied"){ S.pushState="denied"; softRender(["friends","profile"]); return; }
  try { const reg=await navigator.serviceWorker.ready; const sub=await reg.pushManager.getSubscription(); S.pushState=sub?"on":"off"; }
  catch { S.pushState="off"; }
  softRender(["friends","profile"]);
}
async function pushOn(){
  if(S.pushBusy) return; S.pushBusy=true; render();
  if(NATIVE){ const P=plugin("PushNotifications"); wireNativePush();
    try{ const st=await P.requestPermissions(); if(st.receive!=="granted"){ S.pushState=st.receive==="denied"?"denied":"off"; S.pushBusy=false; render(); return; }
      await P.register(); }   // the "registration" listener saves the address and finishes
    catch(e){ console.error(e); S.pushBusy=false; render(); toast("Couldn't turn on notifications. Try again."); }
    return; }
  try {
    const perm=await Notification.requestPermission();
    if(perm!=="granted"){ S.pushState=perm==="denied"?"denied":"off"; return; }
    const { key } = await callFn("wear-about",{action:"pushkey"});
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((key.length+3)%4)),c=>c.charCodeAt(0)) });
    const j=sub.toJSON();
    const { error } = await sb.from("push_subs").upsert({ endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth });
    if(error) throw error;
    S.pushState="on"; toast("Notifications on 🔔");
  } catch(e){ console.error(e); toast("Couldn't turn on notifications. Try again."); }
  finally { S.pushBusy=false; render(); }
}
async function pushOff(){
  if(NATIVE){ const ep=localStorage.getItem("wa_apns"); if(ep) await sb.from("push_subs").delete().eq("endpoint",ep); localStorage.removeItem("wa_apns");
    S.pushState="off"; render(); toast("Notifications off for this phone"); return; }
  try { const reg=await navigator.serviceWorker.ready; const sub=await reg.pushManager.getSubscription();
    if(sub){ await sb.from("push_subs").delete().eq("endpoint",sub.endpoint); await sub.unsubscribe(); } } catch(e){ console.error(e); }
  S.pushState="off"; render(); toast("Notifications off for this phone");
}
async function setNotify(kind,on){
  const prev=S.notify[kind]; S.notify[kind]=on; render();
  const { error } = await sb.from("user_settings").upsert({user_id:S.uid, [kind==="posts"?"notify_posts":"notify_friends"]:on, updated_at:new Date().toISOString()});
  if(error){ S.notify[kind]=prev; render(); toast("Couldn't save that. Try again."); }
}

/* --- profile photo --- */
// Pick a photo (or one of your fits), drag and zoom to frame your face in the circle, save.
function avatarSheet(){
  const a=S.avatarEdit; if(!a) return "";
  const has=S.profile&&S.profile.avatar_path;
  if(a.cropChoosing){ const piece=S.closet.find(x=>x.id===a.pieceId), st=closetStats()[a.pieceId]||{fits:[]};
    const list=st.fits.map(id=>S.fits.find(f=>f.id===id)).filter(Boolean);
    return `<div class="sheetback" data-act="avatarCancel"></div><div class="sheet" role="dialog" aria-label="Choose a fit for the close-up">
    <h3>Close-up from which fit?</h3><p class="small muted">Pick one where ${esc(piece?piece.label:"this piece")} is easy to see. You'll frame it next.</p>
    <div class="mpick">${list.map(f=>`<button class="mcand" data-act="cropFit" data-id="${esc(f.id)}"><img src="${esc(url("fits",f.thumb_path))}" alt="" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px"><span class="small muted">${esc(shortDay(f.local_date))}</span></button>`).join("")}</div>
    <button class="btn block" data-act="avatarCancel">Cancel</button></div>`; }
  if(a.menu) return `<div class="sheetback" data-act="avatarCancel"></div><div class="sheet" role="dialog" aria-label="Profile photo">
    <h3>Profile photo</h3>
    <button class="btn primary block lg" data-act="avatarPick">📷 Take or choose a photo</button>
    ${S.fits.length?`<button class="btn block lg" data-act="avatarFromFits">👗 Use one of my fits</button>`:""}
    ${has?`<button class="btn block ghost danger" data-act="avatarRemove">Remove photo</button>`:""}
    <button class="link small" data-act="avatarCancel" style="align-self:center">Cancel</button></div>`;
  if(a.choosing) return `<div class="sheetback" data-act="avatarCancel"></div><div class="sheet" role="dialog" aria-label="Choose a fit photo">
    <h3>Choose a fit</h3><p class="small muted">Pick one where your face is easy to see.</p>
    <div class="mpick">${S.fits.slice(0,12).map(f=>`<button class="mcand" data-act="avatarFit" data-id="${esc(f.id)}"><img src="${esc(url("fits",f.thumb_path))}" alt="" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px"></button>`).join("")}</div>
    <button class="btn block" data-act="avatarCancel">Cancel</button></div>`;
  if(a.loading) return `<div class="sheetback"></div><div class="sheet" role="dialog" aria-label="Loading photo"><h3>Frame your photo</h3><div class="avatarCanvas loadingbox"><span class="small muted">Loading photo…</span></div></div>`;
  return `<div class="sheetback" data-act="avatarCancel"></div><div class="sheet" role="dialog" aria-label="Frame your photo">
    <h3>${a.mode==="crop"?"Frame the close-up":"Frame your photo"}</h3><p class="small muted">Drag to move. Pinch, or use − and +, to zoom.</p>
    <canvas id="avatarCanvas" class="avatarCanvas" width="560" height="560" aria-label="Your photo inside the circle"></canvas>
    <div class="zoomrow"><button class="zoombtn" data-act="avatarZoomOut" aria-label="Zoom out">−</button>
      <input type="range" id="avatarZoom" min="100" max="500" step="1" value="${Math.round(a.zoom*100)}" aria-label="Zoom">
      <button class="zoombtn" data-act="avatarZoomIn" aria-label="Zoom in">+</button></div>
    <div class="row" style="flex-wrap:nowrap"><button class="btn block" data-act="avatarCancel" ${a.busy?"disabled":""}>Cancel</button><button class="btn primary block" data-act="avatarSave" ${a.busy?"disabled":""}>${a.busy?"Saving…":a.mode==="crop"?"Use close-up":"Use photo"}</button></div></div>`;
}
// Zoom while keeping the point at (px,py) (canvas units) under your fingers.
function zoomAvatar(z, px=280, py=280){
  const a=S.avatarEdit; if(!a||!a.img) return;
  const nz=Math.min(5,Math.max(1,z)), k=nz/a.zoom; a.cx=px+(a.cx-px)*k; a.cy=py+(a.cy-py)*k; a.zoom=nz;
  drawAvatar(); const r=$("#avatarZoom"); if(r) r.value=Math.round(nz*100);
}
function drawAvatar(){
  const a=S.avatarEdit, c=$("#avatarCanvas"); if(!a||!a.img||!c) return;
  const ctx=c.getContext("2d"), W=c.width, img=a.img, base=Math.max(W/img.naturalWidth, W/img.naturalHeight), s=base*a.zoom;
  // keep the photo covering the circle
  const w=img.naturalWidth*s, h=img.naturalHeight*s;
  a.cx=Math.min(w/2, Math.max(W-w/2, a.cx)); a.cy=Math.min(h/2, Math.max(W-h/2, a.cy));
  ctx.clearRect(0,0,W,W); ctx.drawImage(img, a.cx-w/2, a.cy-h/2, w, h);
  ctx.save(); ctx.fillStyle="rgba(0,0,0,.45)"; ctx.beginPath(); ctx.rect(0,0,W,W);
  if(a.mode==="crop"){ const m=10, r=36, x0=m, y0=m, x1=W-m, y1=W-m;   // rounded square, like the closet thumbnails
    ctx.moveTo(x0+r,y0); ctx.arcTo(x0,y0,x0,y1,r); ctx.arcTo(x0,y1,x1,y1,r); ctx.arcTo(x1,y1,x1,y0,r); ctx.arcTo(x1,y0,x0,y0,r); ctx.closePath(); }
  else ctx.arc(W/2,W/2,W/2-6,0,Math.PI*2,true);
  ctx.fill("evenodd"); ctx.restore();
}
async function openAvatarEditor(blob, guessFace){
  let img; try { img=await blobImage(blob); } catch { S.avatarEdit=null; render(); toast("That photo couldn't be opened. Try a different one."); return; }
  const W=560, base=Math.max(W/img.naturalWidth, W/img.naturalHeight);
  // From a full-length fit, start zoomed toward the top middle, where a face usually is.
  // The circle should span about 38% of the photo's width; the point ~14% from the top sits in the middle.
  const zoom=guessFace?Math.min(4,Math.max(1, W/(0.38*img.naturalWidth*base))):1;
  const h=img.naturalHeight*base*zoom;
  S.avatarEdit={img, zoom, cx:W/2, cy:guessFace ? W/2 + h*(0.5-0.14) : W/2};
  render(); drawAvatar();
}
async function openCropEditor(fit, pieceId){
  S.avatarEdit={loading:true, mode:"crop"}; render();
  const d=await sb.storage.from("fits").download(fit.orig_path||fit.image_path);
  let img; try { if(d.error) throw d.error; img=await blobImage(d.data); } catch { S.avatarEdit=null; render(); toast("Couldn't load that photo. Try again."); return; }
  const W=560, nw=img.naturalWidth, nh=img.naturalHeight, base=Math.max(W/nw, W/nh);
  const it=(fit.items||[]).find(i=>i.item_id===pieceId), box=it&&Array.isArray(it.box)&&it.box.length===4?it.box:null;
  let zoom=1, px=nw/2, py=nh/2;
  if(box){ const [l,t,r,b]=box, side=Math.max((r-l)*nw,(b-t)*nh)*1.12; px=(l+r)/2*nw; py=(t+b)/2*nh; zoom=Math.min(5,Math.max(1, W/(side*base))); }
  const s=base*zoom;
  S.avatarEdit={img, zoom, mode:"crop", pieceId, cx:W/2+nw*s/2-px*s, cy:W/2+nh*s/2-py*s};
  render(); drawAvatar();
}
async function saveCrop(){
  const a=S.avatarEdit, piece=a&&S.closet.find(x=>x.id===a.pieceId); if(!a||!piece||a.busy) return; a.busy=true; render(); drawAvatar();
  try {
    const W=560, N=320, out=document.createElement("canvas"); out.width=out.height=N;
    const s=Math.max(W/a.img.naturalWidth, W/a.img.naturalHeight)*a.zoom*(N/W), w=a.img.naturalWidth*s, h=a.img.naturalHeight*s;
    out.getContext("2d").drawImage(a.img, a.cx*(N/W)-w/2, a.cy*(N/W)-h/2, w, h);
    const swatch=isPatterned(piece.label)?multiColor(out,0,0,N,N):dominantColor(out,0,0,N,N,pieceHex({label:piece.label}));
    const blob=await toBlob(out,"image/jpeg",.85), path=`${S.uid}/items/${piece.id}-${Date.now().toString(36)}.jpg`, old=piece.crop_path;
    const up=await sb.storage.from("fits").upload(path,blob,{contentType:"image/jpeg"}); if(up.error) throw up.error;
    const { error } = await sb.from("closet_items").update({crop_path:path, swatch}).eq("id",piece.id); if(error) throw error;
    if(old && old.includes("/items/")) sb.storage.from("fits").remove([old]);
    piece.crop_path=path; piece.swatch=swatch; S.urls["fits:"+path]=URL.createObjectURL(blob);
    if(S.palettes) delete S.palettes[piece.id]; if(S.swatchSeen) delete S.swatchSeen[piece.id];
    S.avatarEdit=null; render(); toast("Close-up updated");
  } catch(e){ console.error(e); a.busy=false; render(); drawAvatar(); toast("Couldn't save the close-up. Try again."); }
}
async function saveAvatar(){
  const a=S.avatarEdit; if(!a||a.busy) return;
  if(a.mode==="crop") return saveCrop();
  a.busy=true; render(); drawAvatar();
  try {
    const W=560, out=document.createElement("canvas"); out.width=out.height=400;
    const s=Math.max(W/a.img.naturalWidth, W/a.img.naturalHeight)*a.zoom*(400/W), w=a.img.naturalWidth*s, h=a.img.naturalHeight*s;
    out.getContext("2d").drawImage(a.img, a.cx*(400/W)-w/2, a.cy*(400/W)-h/2, w, h);
    const blob=await toBlob(out,"image/jpeg",.88), path=`${S.uid}/${crypto.randomUUID()}.jpg`, old=S.profile&&S.profile.avatar_path;
    const up=await sb.storage.from("avatars").upload(path,blob,{contentType:"image/jpeg"}); if(up.error) throw up.error;
    const { error } = await sb.from("profiles").update({avatar_path:path}).eq("id",S.uid); if(error) throw error;
    if(old) sb.storage.from("avatars").remove([old]);
    S.profile={...S.profile, avatar_path:path}; S.urls["avatars:"+path]=URL.createObjectURL(blob);
    S.avatarEdit=null; render(); toast("Photo saved");
  } catch(e){ console.error(e); a.busy=false; render(); drawAvatar(); toast("Couldn't save your photo. Try again."); }
}
/* --- Milestones: celebrate 10 outfits logged (then 25, 50, 100) once, and invite a friend along --- */
const MILESTONES=[10,25,50,100];
const MS_KEY=()=>"wa_milestone_"+S.uid;
function milestoneDue(){
  if(!S.loaded||!S.uid||S.flow) return 0;
  const n=S.fits.length, hit=[...MILESTONES].reverse().find(m=>n>=m); if(!hit) return 0;
  let seen=0; try { seen=Number(localStorage.getItem(MS_KEY()))||0; } catch {}
  return hit>seen?hit:0;
}
function milestoneSheet(){
  const m=milestoneDue(); if(!m) return "";
  if(S.msShown!==m){ S.msShown=m; setTimeout(celebrate,250); }
  const closet=S.closet.length, line={10:"You're building a real habit.",25:"Your style story is taking shape.",50:"That's serious dedication.",100:"That's legendary."}[m];
  return `<div class="sheetback" data-act="msClose"></div><div class="sheet mssheet" role="dialog" aria-label="${m} outfits logged">
    <div class="ms-badge" aria-hidden="true"><span>${m}</span></div>
    <h3>🎉 ${m} outfits logged!</h3>
    <p>${line}${closet?` Your closet has ${closet} piece${closet===1?"":"s"} in it now.`:""}</p>
    <p class="ms-ask"><b>Style is more fun with friends.</b> Want to invite someone to log their looks with you?</p>
    <button class="btn primary block lg" data-act="msInvite">${ICON.share} Invite a friend</button>
    <button class="link small muted" data-act="msClose">Maybe later</button></div>`;
}
function msDone(){ const m=milestoneDue(); if(m) try { localStorage.setItem(MS_KEY(), String(m)); } catch {} S.msShown=0; }
// A short confetti burst for the first fit. Skipped for people who prefer less motion.
function celebrate(){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box=document.createElement("div"); box.className="confetti"; box.setAttribute("aria-hidden","true");
  const colors=["#5B3FD0","#C99B52","#ff5a6e","#3FA47A","#4A8FE7"];
  for(let i=0;i<60;i++){ const s=document.createElement("i");
    s.style.cssText=`left:${Math.random()*100}%;background:${colors[i%colors.length]};animation-delay:${Math.random()*0.25}s;animation-duration:${1.1+Math.random()*0.9}s;transform:rotate(${Math.random()*360}deg)`;
    box.append(s); }
  document.body.append(box); setTimeout(()=>box.remove(), 2600);
}
// Your name saves on its own: a moment after you stop typing, when you leave the field, or when you tap Done.
function setNameStatus(text){ S.nameStatus=text; const el=$("#nameStatus"); if(el) el.textContent=text; }
async function saveName(){
  clearTimeout(S.nameT);
  if(S.handleIn==null) return;
  const handle=String(S.handleIn).trim().slice(0,30);
  if(handle===(S.profile?.handle||"")){ setNameStatus(handle?"Saved ✓":"This is how friends see you. It saves as you type."); return; }
  const { error } = await sb.from("profiles").update({handle}).eq("id",S.uid);
  if(error){ setNameStatus("Couldn't save. Check your connection and try again."); return; }
  S.profile={...S.profile,handle}; setNameStatus(handle?"Saved ✓":"Name removed");
  const av=document.querySelector(".avatarbtn .avatar"); if(av && av.tagName==="SPAN") av.outerHTML=avatar(S.uid,"xl");
}
/* --- People you may know: friends of your friends (after 013 is run) --- */
const suggKey=()=>"wa_sugg_hide_"+S.uid;
function suggHidden(){ try{ return JSON.parse(localStorage.getItem(suggKey())||"[]"); }catch{ return []; } }
async function loadSuggest(){
  const r=await sb.rpc("friend_suggestions"); if(r.error){ S.suggestReady=false; S.suggest=[]; return; }
  S.suggestReady=true; const hide=suggHidden();
  S.suggest=(r.data||[]).filter(x=>!hide.includes(x.id) && !S.out.has(x.id) && !S.inc.has(x.id));
  for(const x of S.suggest) S.people[x.id]={...(S.people[x.id]||{}), id:x.id, handle:x.handle, avatar_path:x.avatar_path};
  if(S.avatarReady) await signUrls("avatars", S.suggest.map(x=>x.avatar_path).filter(Boolean));
}
async function addFriend(id){
  const { error } = await sb.from("friendships").insert({friend_id:id});
  if(error && error.code!=="23505") throw error;
  S.out.add(id); await loadSocial();
}

/* --- closet (built from logged fits) --- */
const normLabel = s => String(s||"").toLowerCase().replace(/\s+/g," ").trim();
function closetStats(){
  // For each closet piece: how many fits it appears in, the latest date, and that fit's photo.
  const st={};
  for(const f of S.fits){ // newest first
    const seen=new Set();
    for(const it of (f.items||[])){
      if(!it.item_id || seen.has(it.item_id)) continue; seen.add(it.item_id);
      const e=st[it.item_id]||(st[it.item_id]={count:0,last:null,thumb:null,fits:[]});
      e.count++; e.fits.push(f.id); if(!e.last){ e.last=f.local_date; e.thumb=f.thumb_path; }
    }
  }
  return st;
}
function closetForAI(){
  if(!S.closetReady) return [];
  const st=closetStats();
  return [...S.closet].sort((a,b)=>String((st[b.id]||{}).last||"").localeCompare(String((st[a.id]||{}).last||"")))
    .slice(0,250).map(c=>({id:c.id,label:c.label,type:c.type}));
}
// Give every item in a fit a closet piece: the one Claude matched, or a new one.
async function linkItems(items){
  if(!S.closetReady || !items || !items.length) return items||[];
  const ids=new Set(S.closet.map(c=>c.id)), fresh=[];
  const out=items.map(it=>{
    if(it.item_id===null) return it;                       // user removed it from the closet on purpose
    if(it.item_id && ids.has(it.item_id)) return it;
    const match = it.match && ids.has(it.match) ? it.match : null;
    if(match){ const {match:_, ...rest}=it; return {...rest, item_id:match}; }
    // Only clearly visible pieces become new closet entries; the rest stay on the fit only.
    if(it.clear!==true){ const {match:_, ...rest}=it; return {...rest, item_id:null}; }
    const id=crypto.randomUUID(); fresh.push({id, label:String(it.label).slice(0,80)||"Item", type:ITEM_TYPES.includes(it.type)?it.type:"other", brand:it.brand||null});
    const {match:_, ...rest}=it; return {...rest, item_id:id};
  });
  if(fresh.length){
    const { error } = await sb.from("closet_items").insert(fresh);
    if(error){ console.error(error); return items.map(({match, ...rest})=>rest); }
    S.closet=[...S.closet, ...fresh];
  }
  return out;
}
// Fits logged before the Closet existed: group their items by name and type, once.
async function backfillCloset(){
  if(!S.closetReady) return;
  const byKey=new Map(S.closet.map(c=>[normLabel(c.label)+"|"+c.type, c.id])), fresh=[], changed=[];
  for(const f of S.fits){
    let dirty=false;
    const items=(f.items||[]).map(it=>{
      if(it.item_id!==undefined || !it.label) return it;
      const key=normLabel(it.label)+"|"+(it.type||"other");
      let id=byKey.get(key);
      if(!id){ id=crypto.randomUUID(); byKey.set(key,id); fresh.push({id, label:String(it.label).slice(0,80), type:ITEM_TYPES.includes(it.type)?it.type:"other", brand:it.brand||null}); }
      dirty=true; return {...it, item_id:id};
    });
    if(dirty){ f.items=items; changed.push(f); }
  }
  if(!changed.length) return;
  for(let i=0;i<fresh.length;i+=200){ const { error } = await sb.from("closet_items").insert(fresh.slice(i,i+200)); if(error) throw error; }
  S.closet=[...S.closet, ...fresh];
  for(let i=0;i<changed.length;i+=8) await Promise.all(changed.slice(i,i+8).map(f=>sb.from("fits").update({items:f.items}).eq("id",f.id)));
}
const isHex = v => /^#[0-9a-f]{6}$/i.test(String(v||""));
// A swatch is one color ("#aabbcc") or, for patterns and mixes, two or three ("#aabbcc,#112233").
const swatchList = v => String(v||"").split(",").filter(isHex).slice(0,3);
const isSwatch = v => swatchList(v).length>0 && swatchList(v).length===String(v).split(",").length;
const isMulti = v => isSwatch(v) && swatchList(v).length>1;
function swatchCss(v){ const l=swatchList(v); if(l.length<2) return l[0]||"transparent";
  const step=360/l.length; return `conic-gradient(${l.map((h,i)=>`${h} ${i*step}deg ${(i+1)*step}deg`).join(",")})`; }
const PATTERN_WORDS=/\b(stripe[sd]?|striped|floral|plaid|check(ed)?|checkered|gingham|houndstooth|print(ed)?|leopard|zebra|snake|animal|paisley|polka|dot(s|ted)?|multi(colou?r(ed)?)?|tie-?dye|camo(uflage)?|argyle|fair ?isle|color-?block(ed)?|patchwork|tartan|ombre)\b/;
const isPatterned = label => PATTERN_WORDS.test(normLabel(label));
function pieceThumb(c,e){
  const crop=c.crop_path&&url("fits",c.crop_path);
  return `<span class="pthumb ${crop?"crop":""}"><img src="${esc(crop||url("fits",e.thumb))}" alt="" loading="lazy">${isSwatch(c.swatch)?`<span class="swatch" style="background:${swatchCss(c.swatch)}"></span>`:""}</span>`;
}
// Cut a close-up of each clearly visible piece from the real photo, and measure its main color from the pixels.
async function makeCrops(fit, photoBlob){
  if(!S.closetReady || !photoBlob) return;
  const todo=(fit.items||[]).filter(it=>it.item_id && Array.isArray(it.box) && it.clear===true)
    .map(it=>({it, piece:S.closet.find(c=>c.id===it.item_id)})).filter(x=>x.piece && !x.piece.crop_path);
  if(!todo.length) return;
  const img=await blobImage(photoBlob), W=img.naturalWidth, H=img.naturalHeight;
  // Cut all the close-ups first (quick), then upload them side by side, refreshing the screen as each one lands,
  // so a share screen opened right after saving fills in its close-ups as they arrive.
  const jobs=[];
  for(const {it,piece} of todo){
    const [l,t,r,b]=it.box, pad=.06;
    const x0=Math.max(0,(l-pad*(r-l))*W), y0=Math.max(0,(t-pad*(b-t))*H), x1=Math.min(W,(r+pad*(r-l))*W), y1=Math.min(H,(b+pad*(b-t))*H);
    const cw=x1-x0, ch=y1-y0; if(Math.max(cw,ch)<48||Math.min(cw,ch)<6) continue;   // thin is fine (belts); the crop is square anyway
    // square-ish thumbnail, piece centered
    const side=Math.max(cw,ch), sx=Math.max(0,Math.min(W-side,x0+cw/2-side/2)), sy=Math.max(0,Math.min(H-side,y0+ch/2-side/2)), s2=Math.min(side,W,H);
    const c=document.createElement("canvas"); c.width=c.height=320;
    const ctx=c.getContext("2d"); ctx.fillStyle="#F2F1EE"; ctx.fillRect(0,0,320,320); ctx.drawImage(img,sx,sy,s2,s2,0,0,320,320);
    jobs.push({piece, swatch:isPatterned(it.label)?multiColor(img,x0,y0,cw,ch):dominantColor(img,x0,y0,cw,ch,pieceHex(it)), blob:await toBlob(c,"image/jpeg",.85)});
  }
  let schemaMissing=false;
  await Promise.all(jobs.map(async ({piece,swatch,blob})=>{
    const path=`${S.uid}/items/${piece.id}.jpg`;
    const up=await sb.storage.from("fits").upload(path,blob,{contentType:"image/jpeg",upsert:true}); if(up.error){ console.error(up.error); return; }
    if(schemaMissing) return;
    const { error } = await sb.from("closet_items").update({crop_path:path, swatch}).eq("id",piece.id);
    if(error){ console.error(error); if(/crop_path|swatch/.test(error.message||"")) schemaMissing=true; return; }
    piece.crop_path=path; piece.swatch=swatch; S.urls["fits:"+path]=URL.createObjectURL(blob);
    softRender(["closet","item","share"]);
  }));
}
// Pieces that never got a close-up or a color dot (their first fit was unclear, saved before close-ups existed,
// or an upload failed): quietly fill them in from the newest fit where the piece was clearly visible.
async function fillCloseups(){
  if(!S.closetReady || S.filling) return; S.filling=true;
  try {
    const byFit=new Map();
    for(const piece of S.closet.filter(c=>!c.crop_path)){
      const fit=S.fits.find(f=>(f.items||[]).some(it=>it.item_id===piece.id && Array.isArray(it.box) && it.clear===true) && (f.orig_path||f.image_path));
      if(fit) byFit.set(fit.id, fit);
    }
    for(const fit of [...byFit.values()].slice(0,6)){   // a few photos per visit keeps data use small
      const d=await sb.storage.from("fits").download(fit.orig_path||fit.image_path); if(d.error){ console.warn("fill",d.error); continue; }
      await makeCrops(fit, d.data);
    }
    // Close-ups with no dot: measure it from the close-up itself.
    for(const piece of S.closet.filter(c=>c.crop_path && !isSwatch(c.swatch)).slice(0,12)){
      const d=await sb.storage.from("fits").download(piece.crop_path); if(d.error) continue;
      const img=await blobImage(d.data), W=img.naturalWidth, H=img.naturalHeight;
      const swatch=isPatterned(piece.label)?multiColor(img,0,0,W,H):dominantColor(img,0,0,W,H,pieceHex({label:piece.label}));
      if(!swatch) continue;
      const { error } = await sb.from("closet_items").update({swatch}).eq("id",piece.id); if(!error){ piece.swatch=swatch; softRender(["closet","item"]); }
    }
  } catch(e){ console.warn("fill",e); }
  S.filling=false;
}
// Most common color in the middle of the piece, ignoring the edges where background creeps in.
// The main colors in part of an image: color groups covering at least 4% of it, biggest first.
function colorsIn(img,x,y,w,h,minShare=.04){
  // 64×64 real pixels (no smoothing), so stripes and prints keep their own colors instead of blurring together.
  const N=64, c=document.createElement("canvas"); c.width=c.height=N; const ctx=c.getContext("2d",{willReadFrequently:true});
  ctx.imageSmoothingEnabled=false; ctx.drawImage(img,x,y,Math.max(1,w),Math.max(1,h),0,0,N,N);
  const d=ctx.getImageData(0,0,N,N).data, bins=new Map(), total=N*N;
  for(let i=0;i<d.length;i+=4){ const k=(d[i]>>5)<<6|(d[i+1]>>5)<<3|(d[i+2]>>5); const e=bins.get(k)||{n:0,r:0,g:0,b:0}; e.n++; e.r+=d[i]; e.g+=d[i+1]; e.b+=d[i+2]; bins.set(k,e); }
  const hx=v=>Math.round(v).toString(16).padStart(2,"0");
  // Group similar shades together (fabric texture and light falloff spread one color over many shades), then rank the groups.
  const groups=[];
  for(const e of [...bins.values()].sort((a,b)=>b.n-a.n)){
    const rgb=[e.r/e.n,e.g/e.n,e.b/e.n];
    const g=groups.find(g=>Math.hypot(g.r/g.n-rgb[0],g.g/g.n-rgb[1],g.b/g.n-rgb[2])<56);
    if(g){ g.n+=e.n; g.r+=e.r; g.g+=e.g; g.b+=e.b; } else groups.push({n:e.n,r:e.r,g:e.g,b:e.b});
  }
  const out=[];
  for(const g of groups.sort((a,b)=>b.n-a.n)){
    if(g.n<minShare*total && out.length) break;   // always keep at least the most common color
    const rgb=[g.r/g.n,g.g/g.n,g.b/g.n];
    out.push({rgb, hex:"#"+rgb.map(hx).join(""), share:g.n/total});
  }
  return out;
}
const hexRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const colorDist=(a,b)=>{ const [x,y]=[hexRgb(a),hexRgb(b)]; return Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]); };
// The piece's main color, measured from the middle of its box. When the name says a color ("white shirt"),
// pick the measured color closest to it, so a white shirt under a black blazer gets a white dot, not black.
// Patterns and mixes: the two or three main colors of the piece.
function multiColor(img,x,y,w,h){
  const cols=colorsIn(img,x+w*.2,y+h*.2,w*.6,h*.6,.08).slice(0,3).map(c=>c.hex);
  return cols.length>1 ? cols.join(",") : cols[0]||null;
}
function dominantColor(img,x,y,w,h,hint){
  const cols=colorsIn(img,x+w*.25,y+h*.25,w*.5,h*.5); if(!cols.length) return null;
  if(hint){ const best=cols.reduce((m,c)=>!m||colorDist(c.hex,hint)<colorDist(m.hex,hint)?c:m,null); if(colorDist(best.hex,hint)<170) return best.hex; }
  return cols[0].hex;
}
function shortDay(ds){ if(!ds) return ""; const [y,m,d]=ds.split("-").map(Number); return new Date(y,m-1,d).toLocaleDateString(undefined,{month:"short",day:"numeric"}); }

/* --- Closet as a closet: a row (rail) per kind of piece, swipe left and right through each row --- */
// Rows people can add. Group rows match a type; finer rows match words in the piece's name; a few rows are about wear.
const RACK_ROWS = [
  ...CLOSET_GROUPS.map(([title,types])=>({id:"g:"+title, title, types})),
  {id:"k:tees", title:"Tees", types:["top"], words:["tee","t-shirt","tshirt"]},
  {id:"k:sweaters", title:"Sweaters", types:["top"], words:["sweater","knit","pullover","jumper","turtleneck","cardigan"]},
  {id:"k:jeans", title:"Jeans", types:["bottom"], words:["jean","denim"]},
  {id:"k:pants", title:"Pants", types:["bottom"], words:["trouser","pant","chino","slacks","jogger"]},
  {id:"k:shorts", title:"Shorts", types:["bottom"], words:["short"]},
  {id:"k:skirts", title:"Skirts", types:["bottom"], words:["skirt"]},
  {id:"k:blazers", title:"Blazers", types:["jacket","outerwear"], words:["blazer"]},
  {id:"k:sneakers", title:"Sneakers", types:["shoes"], words:["sneaker","trainer"]},
  {id:"k:sandals", title:"Sandals", types:["shoes"], words:["sandal","slide"]},
  {id:"k:boots", title:"Boots", types:["shoes"], words:["boot"]},
  {id:"k:heels", title:"Heels", types:["shoes"], words:["heel","pump","stiletto","mule"]},
  {id:"w:most", title:"Most worn", special:"most"},
  {id:"w:lately", title:"Not worn lately", special:"lately"},
  {id:"w:new", title:"Newest", special:"new"},
];
const rackKey=()=>"wa_rack_"+S.uid;
function rackRows(live){
  let ids=null; try{ ids=JSON.parse(localStorage.getItem(rackKey())||"null"); }catch{}
  if(!Array.isArray(ids)){   // first time: a row for each kind of piece you have
    ids=RACK_ROWS.filter(r=>r.types && r.id.startsWith("g:") && live.some(c=>rowHas(r,c))).map(r=>r.id);
  }
  return ids.map(id=>RACK_ROWS.find(r=>r.id===id)).filter(Boolean);
}
function rackSave(ids){ try{ localStorage.setItem(rackKey(), JSON.stringify(ids)); }catch{} }
function rowHas(r,c){
  const type=ITEM_TYPES.includes(c.type)?c.type:"other";
  if(!r.types.includes(type)) return false;
  if(!r.words) return true;
  const name=" "+normLabel(c.label)+" "; return r.words.some(w=>name.includes(w));
}
function rowPieces(r, sorted, st){
  if(r.special==="most") return [...sorted].sort((a,b)=>st[b.id].count-st[a.id].count).slice(0,15);
  if(r.special==="new") return [...sorted].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,15);
  if(r.special==="lately"){ const cut=new Date(Date.now()-30*864e5).toISOString().slice(0,10);
    return sorted.filter(c=>String(st[c.id].last)<cut).sort((a,b)=>String(st[a.id].last).localeCompare(String(st[b.id].last))); }
  return sorted.filter(c=>rowHas(r,c));
}
function viewRack(sorted, st){
  const rows=rackRows(sorted), ids=rows.map(r=>r.id);
  let out=`<p class="small muted">Swipe a row to browse. Tap a piece to edit, merge or remove it.</p>`;
  if(!rows.length) out+=`<div class="empty"><b>No rows yet</b><p class="small muted">Add a row to hang your pieces.</p></div>`;
  rows.forEach((r,i)=>{
    const items=rowPieces(r, sorted, st), menu=S.rackMenu===r.id;
    out+=`<section class="rack" data-key="rack-${esc(r.id)}"><div class="rackhd"><h3>${esc(r.title)} <span class="muted">${items.length}</span></h3>
      <button class="rackmore" data-act="rackMenu" data-row="${esc(r.id)}" aria-expanded="${menu}" aria-label="Options for ${esc(r.title)}">${ICON.more}</button></div>
      ${menu?`<div class="rackmenu"><button class="chip" data-act="rackMove" data-row="${esc(r.id)}" data-d="-1" ${i===0?"disabled":""}>↑ Move up</button><button class="chip" data-act="rackMove" data-row="${esc(r.id)}" data-d="1" ${i===rows.length-1?"disabled":""}>↓ Move down</button><button class="chip danger" data-act="rackRemove" data-row="${esc(r.id)}">Remove row</button></div>`:""}
      <div class="rail" data-key="rail-${esc(r.id)}">${items.length?items.map(c=>{ const e=st[c.id]; return `<button class="rtile" data-act="openItem" data-id="${esc(c.id)}">${pieceThumb(c,e)}<b>${esc(c.label)}</b><span class="small muted">Worn ${e.count}×</span></button>`; }).join(""):`<p class="small muted railempty">Nothing here yet. New fits fill it in.</p>`}</div></section>`;
  });
  const avail=RACK_ROWS.filter(r=>!ids.includes(r.id));
  if(S.rackAdd) out+=`<div class="rackadd"><div class="row" style="justify-content:space-between;align-items:center"><b>Add a row</b><button class="link small" data-act="rackAddToggle">Done</button></div>
    <div class="chips">${avail.map(r=>{ const n=rowPieces(r, sorted, st).length; return `<button class="chip" data-act="rackAdd" data-row="${esc(r.id)}">+ ${esc(r.title)}${n?` <span class="muted">${n}</span>`:""}</button>`; }).join("")||`<span class="small muted">Every row is already showing.</span>`}</div></div>`;
  else out+=`<button class="btn block addrow" data-act="rackAddToggle">+ Add a row</button>`;
  return out;
}
function viewCloset(){
  if(!S.closetReady) return `<div class="stack"><h2>Closet</h2><div class="note">The Closet needs one quick database update. Run <b>002_closet.sql</b> in Supabase's SQL Editor, then reopen the app.</div></div>`;
  const st=closetStats(), live=S.closet.filter(c=>st[c.id]);
  const sorters={
    most:(a,b)=>(st[b.id].count-st[a.id].count)||String(st[b.id].last).localeCompare(String(st[a.id].last)),
    recent:(a,b)=>String(st[b.id].last).localeCompare(String(st[a.id].last)),
    least:(a,b)=>(st[a.id].count-st[b.id].count)||String(st[a.id].last).localeCompare(String(st[b.id].last)),
  };
  if(S.closetSort==="smart"){ const keys=new Map(live.map(c=>[c.id,smartKey(c)])); sorters.smart=(a,b)=>cmpKeys(keys.get(a.id),keys.get(b.id))||sorters.most(a,b); }
  const sorted=[...live].sort(sorters[S.closetSort]||sorters.most);
  let out=`<div class="stack"><div class="countrow" style="margin-top:0"><span class="count">${live.length}</span><span class="countlbl">Piece${live.length===1?"":"s"} in your closet</span>${S.loaded&&live.length?`<div class="seg layoutseg" role="group" aria-label="Closet layout"><button class="${S.closetLayout!=="list"?"on":""}" data-act="closetLayout" data-l="rack" aria-pressed="${S.closetLayout!=="list"}">Rows</button><button class="${S.closetLayout==="list"?"on":""}" data-act="closetLayout" data-l="list" aria-pressed="${S.closetLayout==="list"}">List</button></div>`:""}</div>
    <p class="small muted" style="margin-top:-6px">Built from your logged fits. Each new fit adds or matches pieces automatically.</p>
    <div class="chips sortrow" role="toolbar" aria-label="Sort">${[["smart","✨ Smart"],["most","Most worn"],["least","Least worn"],["recent","Recent"]].map(([k,l])=>`<button class="chip ${S.closetSort===k?"on":""}" data-act="closetSort" data-sort="${k}" aria-pressed="${S.closetSort===k}">${l}</button>`).join("")}</div>`;
  if(!S.loaded) out+=`<div class="note plain">Loading your closet…</div>`;
  else if(live.length && S.closetLayout==="list") out+=`<p class="small muted">Swipe left to remove. Hold a piece and drag it onto its twin to merge.</p>`;
  if(S.loaded && live.length && S.closetLayout!=="list") out+=viewRack(sorted, st);
  else if(S.loaded && !live.length) out+=`<div class="empty"><b>Your closet fills itself</b><p class="small muted">Log a fit and every piece WearAbout spots (except jewelry) shows up here, with how often you wear it.</p></div>`;
  else for(const [title,types] of CLOSET_GROUPS){
    const group=sorted.filter(c=>types.includes(ITEM_TYPES.includes(c.type)?c.type:"other")); if(!group.length) continue;
    out+=`<section class="cgroup"><h3>${title} · ${group.length}</h3>${group.map(c=>{ const e=st[c.id]; return `<div class="swipe" data-key="piece-${esc(c.id)}"><button class="swipe-del" data-act="swipeRemove" data-id="${esc(c.id)}" tabindex="-1">Remove</button><button class="citem" data-act="openItem" data-id="${esc(c.id)}">
      ${pieceThumb(c,e)}<span class="ctext"><b>${esc(c.label)}</b><span class="small muted">Worn ${e.count}× · last ${esc(shortDay(e.last))}</span></span>${ICON.chev}</button></div>`; }).join("")}</section>`;
  }
  return out+mergeSheet()+"</div>";
}

/* --- smart sort: within each type, group by kind of piece, then by color, then most worn --- */
// Kinds are read from the piece's name, in the order you'd hang them. Anything unrecognized goes last.
const KINDS = {
  top:[["tank","cami","camisole","tube"],["tee","t-shirt","tshirt"],["polo"],["bodysuit"],["blouse"],["shirt","button-down","button-up","oxford"],["sweater","knit","pullover","jumper","turtleneck"],["sweatshirt","hoodie","crewneck"]],
  bottom:[["jean","denim"],["trouser","pant","chino","slacks"],["legging"],["jogger","sweatpant","track"],["short"],["skirt"]],
  dress:[["mini"],["midi"],["maxi"],["jumpsuit","romper"]],
  jacket:[["blazer"],["denim","jean"],["leather","moto","biker"],["bomber"],["shacket","overshirt"],["cardigan"]],
  outerwear:[["trench"],["coat","overcoat"],["puffer","down"],["parka"],["vest","gilet"]],
  shoes:[["sneaker","trainer"],["loafer","flat","ballet"],["sandal","slide"],["mule","clog"],["boot"],["heel","pump","stiletto"]],
  bag:[["tote"],["shoulder"],["crossbody"],["clutch"],["backpack"],["belt bag","fanny"]],
  accessory:[["hat","cap","beanie","visor","beret","bucket"],["sunglass","glasses","eyewear","frames"],["scarf","bandana"],["running belt","waist pack"],["belt"],["sports bra","bralette","bra"],["cover-up","coverup","sarong","kaftan","caftan","pareo"],["glove","mitten"],["sock","tights"],["headband","scrunchie","hair","clip"]],
};
// Color words in names, mapped to a representative color. Longer words are checked first ("light wash" before "wash").
const COLOR_WORDS = {white:"#fafafa",ivory:"#f6f1e3",cream:"#f1e8d2",ecru:"#ece3cf",oatmeal:"#e3d7c1",beige:"#dccbab",sand:"#d8c39d",khaki:"#c3b091",tan:"#c4a27a",camel:"#b98b52",cognac:"#9a4f22",brown:"#6f4a2f",chocolate:"#4a2c1d",
  "light gray":"#cfcfcf","light grey":"#cfcfcf",gray:"#8f8f8f",grey:"#8f8f8f",heather:"#a5a5a5",charcoal:"#3f4247",black:"#161616",
  "light wash":"#a9bcd4","medium wash":"#6b87ad","dark wash":"#2f4060",indigo:"#2e3a6b",denim:"#56739c",navy:"#1e2a4a",
  red:"#c4302b",burgundy:"#6d1a2b",maroon:"#6a1b24",wine:"#6b1f33",rust:"#a8481f",orange:"#e07a2e",coral:"#f07d6a",terracotta:"#c06a46",
  mustard:"#d4a52c",yellow:"#f0d24a",gold:"#c9a646",olive:"#6b6b2e",sage:"#9caf88",green:"#3f8a4a",emerald:"#1f7a54",forest:"#24452f",teal:"#2a7f7f",
  "light blue":"#a8c8e8","sky blue":"#8ec5ea",blue:"#2f5fb3",cobalt:"#1f4fbf",lavender:"#b9a7d6",lilac:"#c8a2c8",purple:"#6b3fa0",plum:"#5e2b4f",
  blush:"#e8b4b0",pink:"#e88aa8",fuchsia:"#c4307a",magenta:"#c4307a",silver:"#c0c0c4"};
const COLOR_KEYS = Object.keys(COLOR_WORDS).sort((a,b)=>b.length-a.length);
function colorRank(hex){
  // Neutrals first, light to dark; then colors around the wheel (red, orange, yellow, green, blue, purple, pink).
  const n=parseInt(hex.slice(1),16), r=(n>>16&255)/255, g=(n>>8&255)/255, b=(n&255)/255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2, d=mx-mn, sat=d===0?0:d/(1-Math.abs(2*l-1));
  if(sat<0.15 || d<0.06){ const warm=r>b+0.04; return [0, warm&&l>0.3?0:1, -l]; }   // whites/creams/tans/browns, then grays/black
  let h = mx===r ? ((g-b)/d)%6 : mx===g ? (b-r)/d+2 : (r-g)/d+4; h=(h*60+360)%360;
  return [1, (h+15)%360, -l];   // start just before red so reds stay together
}
function smartKey(c){
  const name=" "+normLabel(c.label)+" ";
  const kinds=KINDS[ACCESSORY_TYPES.includes(c.type)?"accessory":c.type]||[];
  let kind=kinds.findIndex(words=>words.some(w=>name.includes(w))); if(kind<0) kind=kinds.length;
  const word=COLOR_KEYS.find(w=>new RegExp(`\\b${w}\\b`).test(name));
  if(isPatterned(c.label) || (!word && isMulti(c.swatch))) return [kind, 2, 0, 0];   // patterns after solid colors
  const hex = word ? COLOR_WORDS[word] : swatchList(c.swatch)[0] || null;
  return [kind, ...(hex?colorRank(hex):[3,0,0])];
}
function cmpKeys(a,b){ for(let i=0;i<a.length;i++){ if(a[i]!==b[i]) return a[i]<b[i]?-1:1; } return 0; }

// Color choices for a piece: the colors in its close-up first, then (on request) a set of everyday colors.
const COMMON_COLORS=["#fafafa","#f1e8d2","#dccbab","#c4a27a","#6f4a2f","#8f8f8f","#3f4247","#161616","#1e2a4a","#56739c","#a8c8e8","#2f5fb3","#3f8a4a","#6b6b2e","#c4302b","#6d1a2b","#e88aa8","#e8b4b0","#f0d24a","#e07a2e","#6b3fa0"];
function swatchChoices(c){
  const fromPhoto=(S.palettes&&S.palettes[c.id])||[];
  if(c.crop_path && !(S.palettes&&c.id in S.palettes)) loadPalette(c);
  // Remember the dot it had when you opened the piece, so changing it never loses the original option.
  const seen=(S.swatchSeen||(S.swatchSeen={})); if(!(c.id in seen)) seen[c.id]=isSwatch(c.swatch)?c.swatch:null;
  // A multicolor option made from the close-up's top colors, for patterns and mixes.
  const multi=fromPhoto.length>1?[fromPhoto.slice(0,3).join(",")]:[];
  const list=[...(seen[c.id]?[seen[c.id]]:[]), ...(isSwatch(c.swatch)?[c.swatch]:[]), ...multi, ...fromPhoto, ...(S.moreColors||!fromPhoto.length?COMMON_COLORS:[])];
  return list.filter((h,i)=>list.findIndex(x=>x.toLowerCase()===h.toLowerCase())===i).slice(0,30);
}
async function loadPalette(c){
  (S.palettes||(S.palettes={}))[c.id]=[];
  try {
    const d=await sb.storage.from("fits").download(c.crop_path); if(d.error) throw d.error;
    const img=await blobImage(d.data);
    S.palettes[c.id]=colorsIn(img,img.naturalWidth*.1,img.naturalHeight*.1,img.naturalWidth*.8,img.naturalHeight*.8,.02).slice(0,6).map(x=>x.hex);
    softRender(["item"]);
  } catch(e){ console.warn("palette",e); }
}
async function setSwatch(hex){
  const c=curItem(); if(!c||!isSwatch(hex)) return; const prev=c.swatch;
  c.swatch=hex; render();
  const { error } = await sb.from("closet_items").update({swatch:hex}).eq("id",c.id);
  if(error){ c.swatch=prev; render(); toast("Couldn't change the color."); return; }
  toast("Color updated");
}
const curItem=()=>S.closet.find(c=>c.id===S.itemId);
function viewItem(){
  const c=curItem(); if(!c) return `<button class="back" data-act="nav" data-view="closet">${ICON.back} Closet</button><p class="muted">This piece isn't in your closet anymore.</p>`;
  const stAll=closetStats(), e=stAll[c.id]||{count:0,fits:[]}, ed=S.itemEdit||{};
  const fits=e.fits.map(id=>S.fits.find(f=>f.id===id)).filter(Boolean);
  const others=S.closet.filter(o=>o.id!==c.id && stAll[o.id]).map(o=>[o,likeness(c,o)]).sort((a,b)=>b[1]-a[1]||a[0].label.localeCompare(b[0].label)).map(x=>x[0]);
  return `${avatarSheet()}<button class="back" data-act="nav" data-view="closet">${ICON.back} Closet</button><div class="stack" style="gap:18px">
    ${c.crop_path&&url("fits",c.crop_path)?`<div class="crophero"><img src="${esc(url("fits",c.crop_path))}" alt="${esc(c.label)}">${isSwatch(c.swatch)?`<span class="swatch lg" style="background:${swatchCss(c.swatch)}" title="${isMulti(c.swatch)?"Main colors":"Main color"}"></span>`:""}</div>`:""}
    ${fits.length?`<button class="link small" style="align-self:center" data-act="cropPick" data-id="${esc(c.id)}">${c.crop_path?"Change close-up":"Add a close-up"}</button>`:""}
    <div><span class="tag">${esc(TYPE_LABEL[c.type]||"Other")}</span><h2 style="margin-top:4px">${esc(c.label)}</h2>
      <p class="small muted">Worn ${e.count}× · last ${esc(shortDay(e.last))}</p></div>
    <div class="grid g3">${fits.map(x=>`<button class="card" data-key="ifit-${esc(x.id)}" data-act="openFit" data-id="${esc(x.id)}" data-from="item"><img src="${esc(url("fits",x.thumb_path))}" alt="${esc(x.category)} fit" loading="lazy"><span class="cbody"><span class="cdate">${esc(longDate(x.created_at))}</span><span class="pills"><span class="cpill">${CAT_EMOJI[x.category]||""} ${esc(x.category)}</span></span></span></button>`).join("")}</div>
    <div class="panel"><h3>Edit</h3>
      <div class="field"><label for="itemLabel">Name</label><input class="input" id="itemLabel" maxlength="80" value="${esc(ed.label ?? c.label)}"></div>
      <div class="field"><label for="itemType">Type</label><select class="input" id="itemType">${ITEM_TYPES.map(t=>`<option value="${t}" ${t===(ed.type??c.type)?"selected":""}>${TYPE_LABEL[t]}</option>`).join("")}</select></div>
      <div class="field"><span class="small" style="font-weight:600">Color</span>
        <div class="swpick">${swatchChoices(c).map(h=>`<button class="swopt ${c.swatch&&h.toLowerCase()===String(c.swatch).toLowerCase()?"on":""}" data-act="setSwatch" data-hex="${h}" style="background:${swatchCss(h)}" aria-label="${isMulti(h)?"Use multicolor":"Use color "+h}"></button>`).join("")}
          ${S.moreColors?"":`<button class="link small" data-act="moreColors">More colors</button>`}</div>
        <p class="small muted">${S.palettes&&S.palettes[c.id]&&S.palettes[c.id].length?"First colors are measured from the close-up. ":""}Tap to change the dot.</p></div>
      <button class="btn sm primary" data-act="saveItem">Save</button></div>
    ${others.length?`<div class="panel"><h3>Duplicate?</h3><p class="small muted">Tap the piece this is the same as. Closest matches first.</p>
      <div class="mpick">${others.slice(0, S.mergeAll?others.length:9).map(o=>`<button class="mcand" data-act="mergeAsk" data-from="${esc(c.id)}" data-to="${esc(o.id)}">${pieceThumb(o,stAll[o.id])}<span class="small">${esc(o.label)}</span></button>`).join("")}</div>
      ${!S.mergeAll&&others.length>9?`<button class="link small" data-act="mergeAll">Show all ${others.length}</button>`:""}</div>`:""}
    <div class="row"><span class="spacer"></span><button class="btn ghost sm" data-act="removeItemAsk">Remove from closet</button></div>
    ${mergeSheet()}
    ${S.confirmRemove?`<div class="confirm"><span class="small" style="flex:1;min-width:160px">Remove this piece? Your fits stay as they are; it just won't be tracked in your closet.</span><button class="btn sm" data-act="removeItemCancel">Keep</button><button class="btn sm primary" data-act="removeItemConfirm">Remove</button></div>`:""}
  </div>`;
}
async function updateFitsItems(fn){
  const changed=[];
  for(const f of S.fits){ const before=JSON.stringify(f.items||[]); const items=fn(f.items||[]); if(JSON.stringify(items)!==before){ f.items=items; changed.push(f); } }
  for(let i=0;i<changed.length;i+=8){
    const res=await Promise.all(changed.slice(i,i+8).map(f=>sb.from("fits").update({items:f.items}).eq("id",f.id)));
    const bad=res.find(r=>r.error); if(bad) throw bad.error;
  }
}
// Keep every fit's copy of a piece's name and type the same as the Closet's.
async function syncFitLabels(ids){
  const pieces=new Map(S.closet.filter(c=>ids.includes(c.id)).map(c=>[c.id,c]));
  await updateFitsItems(items=>items.map(i=>{ const c=pieces.get(i.item_id); return c && (i.label!==c.label || i.type!==c.type) ? {...i, label:c.label, type:c.type} : i; }));
}
async function saveClosetItem(){
  const c=curItem(); if(!c) return; const ed=S.itemEdit||{};
  const label=String(ed.label ?? c.label).trim().slice(0,80), type=ed.type ?? c.type;
  if(!label){ toast("Give it a name first."); return; }
  const { error } = await sb.from("closet_items").update({label,type}).eq("id",c.id);
  if(error){ toast("Couldn't save. Try again."); return; }
  c.label=label; c.type=type; S.itemEdit=null; render();
  try { await syncFitLabels([c.id]); toast("Saved · updated on your fits too"); } catch(e){ console.error(e); toast("Saved in your Closet, but couldn't update every fit."); }
}
// How alike two pieces look on paper: same type counts most, then shared words in the name, then color.
function pieceHex(c){ const name=" "+normLabel(c.label)+" "; const w=COLOR_KEYS.find(k=>new RegExp(`\\b${k}\\b`).test(name)); return w?COLOR_WORDS[w]:swatchList(c.swatch)[0]||null; }
const STOP=new Set(["the","and","with","a","an","of","in","top","pair"]);
const words=c=>new Set(normLabel(c.label).split(/[^a-z0-9]+/).filter(w=>w.length>2&&!STOP.has(w)));
function likeness(a,b){
  let s=a.type===b.type?10:0;
  const wa=words(a), wb=words(b); for(const w of wa) if(wb.has(w)) s+=3;
  const ha=pieceHex(a), hb=pieceHex(b);
  if(ha&&hb){ const n=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)); const [x,y]=[n(ha),n(hb)]; s+=4*(1-Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2])/441); }
  return s;
}
// Confirm before merging: both close-ups side by side, and you pick which name stays.
function mergeSheet(){
  const m=S.mergeAsk; if(!m) return "";
  const a=S.closet.find(c=>c.id===m.from), b=S.closet.find(c=>c.id===m.to); if(!a||!b) return "";
  const st=closetStats();
  return `<div class="sheetback" data-act="mergeCancel"></div><div class="sheet" role="dialog" aria-label="Merge pieces">
    <h3>Same piece?</h3><p class="small muted">Their fits combine into one piece. Tap the name to keep.</p>
    <div class="mpair">${[b,a].map(c=>`<button class="mopt ${m.keep===c.id?"on":""}" data-act="mergeKeep" data-id="${esc(c.id)}" aria-pressed="${m.keep===c.id}">${pieceThumb(c,st[c.id]||{})}<b class="small">${esc(c.label)}</b><span class="small muted">Worn ${(st[c.id]||{count:0}).count}×</span></button>`).join("")}</div>
    <div class="row" style="flex-wrap:nowrap"><button class="btn block" data-act="mergeCancel" ${m.busy?"disabled":""}>Cancel</button><button class="btn primary block" data-act="mergeConfirm" ${m.busy?"disabled":""}>${m.busy?"Merging…":"Merge"}</button></div></div>`;
}
async function mergePieces(){
  const m=S.mergeAsk; if(!m||m.busy) return;
  const keep=S.closet.find(c=>c.id===m.keep), gone=S.closet.find(c=>c.id===(m.keep===m.to?m.from:m.to)); if(!keep||!gone) return;
  m.busy=true; render();
  try {
    await updateFitsItems(items=>{
      const hasKeep=items.some(i=>i.item_id===keep.id);
      return items.flatMap(i=> i.item_id!==gone.id ? [i] : hasKeep ? [] : [{...i,item_id:keep.id}]);
    });
    // Keep the close-up if only the merged-away piece had one.
    if(!keep.crop_path && gone.crop_path){
      const { error } = await sb.from("closet_items").update({crop_path:gone.crop_path, swatch:gone.swatch||null}).eq("id",keep.id);
      if(!error){ keep.crop_path=gone.crop_path; keep.swatch=gone.swatch; }
    }
    const { error } = await sb.from("closet_items").delete().eq("id",gone.id); if(error) throw error;
    S.closet=S.closet.filter(x=>x.id!==gone.id); S.mergeAsk=null;
    if(S.view==="item"){ S.itemId=keep.id; S.itemEdit=null; S.mergeAll=false; S.renderedView=null; render(); scrollTo(0,0); } else render();
    toast("Merged");
  } catch(e){ console.error(e); if(S.mergeAsk) S.mergeAsk.busy=false; render(); toast("Couldn't merge. Try again."); }
}
async function removeClosetItem(id=S.itemId){
  const c=S.closet.find(x=>x.id===id); if(!c) return;
  const before=S.fits.filter(f=>(f.items||[]).some(i=>i.item_id===id)).map(f=>({f, items:JSON.parse(JSON.stringify(f.items))}));
  try {
    await updateFitsItems(items=>items.map(i=>i.item_id===c.id?{...i,item_id:null}:i));
    const { error } = await sb.from("closet_items").delete().eq("id",c.id); if(error) throw error;
    S.closet=S.closet.filter(x=>x.id!==c.id); S.view="closet"; S.confirmRemove=false; render();
    toast("Removed from closet", async()=>{
      const r=await sb.from("closet_items").insert({id:c.id,label:c.label,type:c.type,brand:c.brand||null,crop_path:c.crop_path||null,swatch:c.swatch||null}); if(r.error) throw r.error;
      for(const b of before){ b.f.items=b.items; await sb.from("fits").update({items:b.items}).eq("id",b.f.id); }
      S.closet=[...S.closet,c]; render(); toast("Restored");
    });
  } catch(e){ console.error(e); toast("Couldn't remove. Try again."); }
}
// The photo inside the avatar circle: one finger drags, two fingers pinch to zoom.
const apts=new Map(); let agest=null;
function canvasPt(e){ const c=$("#avatarCanvas"), r=c.getBoundingClientRect(), k=560/r.width; return {x:(e.clientX-r.left)*k, y:(e.clientY-r.top)*k}; }
function startGesture(){
  const a=S.avatarEdit, pts=[...apts.values()]; if(!a||!pts.length){ agest=null; return; }
  if(pts.length===1) agest={kind:"pan", p:pts[0], cx:a.cx, cy:a.cy};
  else { const [p1,p2]=pts; agest={kind:"pinch", d:Math.hypot(p1.x-p2.x,p1.y-p2.y)||1, mid:{x:(p1.x+p2.x)/2,y:(p1.y+p2.y)/2}, zoom:a.zoom, cx:a.cx, cy:a.cy}; }
}
document.addEventListener("pointerdown",e=>{ if(e.target.id!=="avatarCanvas"||!S.avatarEdit||!S.avatarEdit.img) return;
  e.preventDefault(); e.target.setPointerCapture(e.pointerId); apts.set(e.pointerId, canvasPt(e)); startGesture(); });
document.addEventListener("pointermove",e=>{ if(!apts.has(e.pointerId)||!agest) return; const a=S.avatarEdit; if(!a){ apts.clear(); agest=null; return; }
  apts.set(e.pointerId, canvasPt(e)); const pts=[...apts.values()];
  if(agest.kind==="pan"){ a.cx=agest.cx+(pts[0].x-agest.p.x); a.cy=agest.cy+(pts[0].y-agest.p.y); drawAvatar(); return; }
  if(pts.length<2) return;
  const [p1,p2]=pts, d=Math.hypot(p1.x-p2.x,p1.y-p2.y), mid={x:(p1.x+p2.x)/2,y:(p1.y+p2.y)/2};
  const z=Math.min(5,Math.max(1,agest.zoom*d/agest.d)), k=z/agest.zoom;
  a.zoom=z; a.cx=mid.x+(agest.cx-agest.mid.x)*k; a.cy=mid.y+(agest.cy-agest.mid.y)*k;   // zoom around your fingers, and follow them
  drawAvatar(); const r=$("#avatarZoom"); if(r) r.value=Math.round(z*100); });
const endPt=e=>{ if(!apts.has(e.pointerId)) return; apts.delete(e.pointerId); startGesture(); };
document.addEventListener("pointerup",endPt); document.addEventListener("pointercancel",endPt);
document.addEventListener("wheel",e=>{ if(e.target.id!=="avatarCanvas"||!S.avatarEdit||!S.avatarEdit.img) return; e.preventDefault();
  const p=canvasPt(e); zoomAvatar(S.avatarEdit.zoom*Math.exp(-e.deltaY/400), p.x, p.y); },{passive:false});
// Swipe left on a closet row to reveal Remove.
let sw=null;
const hideDel=row=>setTimeout(()=>{ if(!row.classList.contains("open")) row.parentElement.classList.remove("show"); },220);
const closeSwipes=keep=>document.querySelectorAll(".swipe .citem.open").forEach(r=>{ if(r!==keep){ r.classList.remove("open"); hideDel(r); } });
// Press and hold a closet row, then drag it onto another to merge them.
let drag=null, holdT=null;
function startDrag(row, x, y){
  const r=row.getBoundingClientRect(), ghost=row.cloneNode(true);
  ghost.classList.add("dragghost"); ghost.style.cssText=`position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;margin:0;pointer-events:none;z-index:50`;
  document.body.append(ghost); row.parentElement.classList.add("dragging");
  drag={row, id:row.dataset.id, ghost, ox:x-r.left, oy:y-r.top, x, y, target:null, raf:0};
  S.dragging=true; if(navigator.vibrate) navigator.vibrate(12);
  const tick=()=>{ if(!drag) return; const edge=72, h=innerHeight;   // scroll the list when you hold near the top or bottom
    if(drag.y<edge+70) scrollBy(0,-Math.ceil((edge+70-drag.y)/6)); else if(drag.y>h-edge) scrollBy(0,Math.ceil((drag.y-(h-edge))/6));
    pickTarget(); drag.raf=requestAnimationFrame(tick); };
  drag.raf=requestAnimationFrame(tick);
}
function pickTarget(){
  const el=document.elementFromPoint(drag.x, drag.y), row=el&&el.closest(".swipe .citem");
  const t=row&&row.dataset.id!==drag.id?row:null;
  if(t!==drag.target){ drag.target?.parentElement.classList.remove("droptarget"); t?.parentElement.classList.add("droptarget"); drag.target=t; }
}
function endDrag(drop){
  if(!drag) return; cancelAnimationFrame(drag.raf);
  const {row,ghost,target,id}=drag; ghost.remove(); row.parentElement.classList.remove("dragging"); target?.parentElement.classList.remove("droptarget");
  row.dataset.swiped="1"; setTimeout(()=>{ delete row.dataset.swiped; },350);   // don't open the piece after letting go
  drag=null; S.dragging=false;
  if(drop && target){ S.mergeAsk={from:id, to:target.dataset.id, keep:target.dataset.id}; render(); }
}
document.addEventListener("touchstart",e=>{
  const row=e.target.closest(".swipe .citem");
  if(!row){ if(!e.target.closest(".swipe-del")) closeSwipes(null); return; }
  closeSwipes(row);
  const t=e.touches[0]; sw={row, x:t.clientX, y:t.clientY, dx:0, base:row.classList.contains("open")?-96:0, dir:null};
  row.style.transition="none";
  clearTimeout(holdT);
  if(!row.classList.contains("open") && S.closet.length>1) holdT=setTimeout(()=>{ if(sw && !sw.dir){ const s0=sw; sw=null; s0.row.style.transition=""; startDrag(s0.row, s0.x, s0.y); } },450);
},{passive:true});
document.addEventListener("touchmove",e=>{
  if(drag){ e.preventDefault(); const t=e.touches[0]; drag.x=t.clientX; drag.y=t.clientY;
    drag.ghost.style.left=(t.clientX-drag.ox)+"px"; drag.ghost.style.top=(t.clientY-drag.oy)+"px"; return; }
  if(!sw) return; const t=e.touches[0], dx=t.clientX-sw.x, dy=t.clientY-sw.y;
  if(!sw.dir){ if(Math.abs(dx)<8&&Math.abs(dy)<8) return; clearTimeout(holdT); sw.dir=Math.abs(dx)>Math.abs(dy)?"h":"v"; }
  if(sw.dir!=="h") return;
  e.preventDefault(); sw.row.parentElement.classList.add("show"); sw.dx=Math.min(0,Math.max(-120,sw.base+dx)); sw.row.style.transform=`translateX(${sw.dx}px)`;
},{passive:false});
document.addEventListener("touchcancel",()=>{ clearTimeout(holdT); endDrag(false); });
document.addEventListener("touchend",()=>{
  clearTimeout(holdT); if(drag){ endDrag(true); return; }
  if(!sw) return; const {row,dir}=sw; row.style.transition="";
  if(dir==="h"){ row.classList.toggle("open", sw.dx<-48); row.style.transform=""; hideDel(row); row.dataset.swiped="1"; setTimeout(()=>{ delete row.dataset.swiped; },350); }
  sw=null;
});

// Swipe the "Remember this?" card aside to dismiss it for today.
let tbs=null;
document.addEventListener("touchstart",e=>{ const c=e.target.closest(".throwback"); if(!c) return; const t=e.touches[0]; tbs={c,x:t.clientX,y:t.clientY,dir:null}; c.style.transition="none"; },{passive:true});
document.addEventListener("touchmove",e=>{ if(!tbs) return; const t=e.touches[0], dx=t.clientX-tbs.x, dy=t.clientY-tbs.y;
  if(!tbs.dir){ if(Math.abs(dx)<8&&Math.abs(dy)<8) return; tbs.dir=Math.abs(dx)>Math.abs(dy)?"h":"v"; }
  if(tbs.dir!=="h") return; e.preventDefault(); tbs.c._dx=dx; tbs.c.style.transform=`translateX(${dx}px) rotate(${dx/40}deg)`; tbs.c.style.opacity=String(Math.max(.3,1-Math.abs(dx)/320)); },{passive:false});
document.addEventListener("touchend",()=>{ if(!tbs) return; const {c,dir}=tbs; tbs=null; if(dir!=="h") { c.style.transition=""; return; }
  c.dataset.swiped="1"; setTimeout(()=>{ delete c.dataset.swiped; },350);
  if(Math.abs(c._dx||0)>90) dismissThrowback(c); else { c.style.transition=""; c.style.transform=""; c.style.opacity=""; c._dx=0; } });
/* ---------- actions ---------- */
const ACT = {
  nav:t=>{ if(S.voice) stopVoice(); S.nameStatus=""; S.nudgeHold=false; S.shareOffer=null; S.homeFlash=null; S.view=t.dataset.view; if(S.view==="feed"){ seenSet("feed"); S.dotFeed=false; } if(S.view==="friends"){ seenSet("friends"); S.dotFriends=false; } if(S.view==="reports") loadReports(); S.share=null; S.flow=null; S.savedMsg=null; S.mergeAsk=null; S.avatarEdit=null; S.confirmDel=false; render(); scrollTo(0,0);
    if((S.view==="feed"||S.view==="friends") && Date.now()-(S.socialAt||0)>30e3) loadSocial().then(()=>softRender(["feed","friends"])).then(()=>S.view==="friends"&&loadSuggest()).then(()=>softRender(["friends"])).catch(()=>{}); },
  log:()=>{ if(!S.aiConsent){ S.consentAsk=true; render(); return; } warmFaces(); S.replacing=false; const i=$("#photoIn"); i.value=""; i.click(); },
  consentYes:()=>{ S.aiConsent=true; S.consentAsk=false; S.aiConsentAt=new Date().toISOString(); warmFaces();
    // Open the photo picker right away (it must happen inside the tap), then save the agreement.
    const i=$("#photoIn"); if(i){ S.replacing=false; i.value=""; i.click(); }
    sb.from("user_settings").upsert({user_id:S.uid, ai_consent_at:S.aiConsentAt, updated_at:new Date().toISOString()}).then(({error})=>{ if(error){ console.error(error); toast("Couldn't save your choice. Try again."); S.aiConsent=false; } });
    render(); },
  consentNo:()=>{ S.consentAsk=false; render(); },
  consentWithdraw:async()=>{ const { error } = await sb.from("user_settings").upsert({user_id:S.uid, ai_consent_at:null, updated_at:new Date().toISOString()});
    if(error){ toast("Couldn't update that. Try again."); return; } S.aiConsent=false; S.aiConsentAt=null; render(); toast("Turned off. We'll ask again before your next fit."); },
  changePhoto:()=>{ S.replacing=true; const i=$("#photoIn"); i.value=""; i.click(); },
  filterBest:()=>{ S.filter.best=!S.filter.best; render(); },
  filterCat:t=>{ const c=t.dataset.cat||null; S.filter.cat=S.filter.cat===c?null:c; render(); },
  openFit:t=>openFit(t.dataset.id, t.dataset.from||"home"),
  tbOpen:t=>{ const c=t.closest(".throwback"); if(c&&c.dataset.swiped) return; openFit(t.dataset.id,"home"); },
  tbDismiss:t=>dismissThrowback(t.closest(".throwback")),
  addToCloset:async t=>{ const x=curFit(); const it=x&&x.items[t.dataset.i]; if(!it) return;
    try { const [linked]=await linkItems([{...it, item_id:undefined, clear:true}]); x.items[t.dataset.i]=linked;
      const { error } = await sb.from("fits").update({items:x.items}).eq("id",x.id); if(error) throw error; render(); toast("Added to closet"); }
    catch(e){ console.error(e); toast("Couldn't add it. Try again."); } },
  closetSort:t=>{ S.closetSort=t.dataset.sort; render(); },
  closetLayout:t=>{ S.closetLayout=t.dataset.l; try{ localStorage.setItem("wa_closet_layout", S.closetLayout); }catch{} S.rackMenu=null; S.rackAdd=false; render(); },
  rackMenu:t=>{ S.rackMenu=S.rackMenu===t.dataset.row?null:t.dataset.row; render(); },
  rackMove:t=>{ const ids=rackRows(S.closet).map(r=>r.id), i=ids.indexOf(t.dataset.row), j=i+Number(t.dataset.d); if(i<0||j<0||j>=ids.length) return;
    [ids[i],ids[j]]=[ids[j],ids[i]]; rackSave(ids); render(); },
  rackRemove:t=>{ rackSave(rackRows(S.closet).map(r=>r.id).filter(id=>id!==t.dataset.row)); S.rackMenu=null; render(); toast("Row removed. Add it back any time."); },
  rackAddToggle:()=>{ S.rackAdd=!S.rackAdd; S.rackMenu=null; render(); },
  rackAdd:t=>{ const ids=rackRows(S.closet).map(r=>r.id); if(!ids.includes(t.dataset.row)) ids.push(t.dataset.row); rackSave(ids); render(); },
  openItem:t=>{ S.itemId=t.dataset.id; S.itemEdit=null; S.mergeAll=false; S.mergeAsk=null; S.moreColors=false; S.avatarEdit=null; S.confirmRemove=false; S.view="item"; render(); scrollTo(0,0); },
  saveItem:()=>saveClosetItem(),
  mergeAsk:t=>{ S.mergeAsk={from:t.dataset.from, to:t.dataset.to, keep:t.dataset.to}; render(); },
  mergeKeep:t=>{ if(S.mergeAsk&&!S.mergeAsk.busy){ S.mergeAsk.keep=t.dataset.id; render(); } },
  mergeCancel:()=>{ if(S.mergeAsk&&!S.mergeAsk.busy){ S.mergeAsk=null; render(); } },
  mergeConfirm:()=>mergePieces(),
  mergeAll:()=>{ S.mergeAll=true; render(); },
  setSwatch:t=>setSwatch(t.dataset.hex),
  moreColors:()=>{ S.moreColors=true; render(); },
  removeItemAsk:()=>{ S.confirmRemove=true; render(); },
  removeItemCancel:()=>{ S.confirmRemove=false; render(); },
  removeItemConfirm:()=>removeClosetItem(S.itemId),
  swipeRemove:t=>removeClosetItem(t.dataset.id),
  cancelFlow:()=>{ const f=S.flow; if(f){ URL.revokeObjectURL(f.origUrl); Object.values(f.comps||{}).forEach(c=>c.url!==f.origUrl&&URL.revokeObjectURL(c.url)); } S.flow=null; S.view="home"; render(); },
  pickCat:t=>{ if(!S.flow) return; S.flow.cat=t.dataset.cat; render(); },
  runStyle:()=>{ if(S.flow) runStyle(); },
  retryAnalysis:()=>{ if(S.flow) runAnalysis(S.flow); },
  pickBg:t=>{ if(!S.flow) return; S.flow.bg=t.dataset.bg; S.flow.pickedBg=true; render(); },
  saveFit:()=>saveFit(false),
  saveShare:()=>saveFit(true),
  recFb:t=>recFeedback(t.dataset.kind,t.dataset.val),
  flowRecFb:t=>{ const f=S.flow; if(!f) return; const k=t.dataset.kind, v=t.dataset.val; f.recFb={...(f.recFb||{}),[k]:(f.recFb||{})[k]===v?null:v}; if(k==="note"&&f.recFb.note!=="down") delete f.recFb.note_why; render(); },
  reveal:()=>{ const f=S.flow; if(!f) return; f.step="result"; render(); scrollTo(0,0); },
  backToBackdrop:()=>{ const f=S.flow; if(!f) return; f.step=f.keepBg?"occasion":"style"; render(); scrollTo(0,0); },
  addItem:()=>{ const x=curFit(); x.items=[...(x.items||[]),{label:"",type:"other",brand:null,clear:true}]; S.itemsDirty=true; render(); const ins=document.querySelectorAll("[data-item-i]"); ins[ins.length-1]?.focus(); },
  removeItem:t=>{ const x=curFit(); x.items=x.items.filter((_,i)=>i!=t.dataset.i); S.itemsDirty=true; render(); },
  saveItems:async()=>{ const x=curFit(); x.items=(x.items||[]).filter(i=>i.label.trim()).map(i=>({...i,label:i.label.trim().slice(0,80)}));
    try { x.items=await linkItems(x.items); } catch(e){ console.error(e); }
    const { error } = await sb.from("fits").update({items:x.items}).eq("id",x.id);
    if(error){ toast("Couldn't save labels."); render(); return; }
    S.itemsDirty=false;
    // A piece renamed or retyped here is renamed in the Closet too, and in every other fit it appears in.
    const changed=(x.items||[]).filter(i=>{ const c=i.item_id&&S.closet.find(p=>p.id===i.item_id); return c && (c.label!==i.label || (ITEM_TYPES.includes(i.type) && c.type!==i.type)); });
    try {
      for(const i of changed){ const c=S.closet.find(p=>p.id===i.item_id), type=ITEM_TYPES.includes(i.type)?i.type:c.type;
        const r=await sb.from("closet_items").update({label:i.label, type}).eq("id",c.id); if(r.error) throw r.error; c.label=i.label; c.type=type; }
      if(changed.length) await syncFitLabels(changed.map(i=>i.item_id));
      toast(changed.length?"Saved · updated in your Closet too":"Labels saved");
    } catch(e){ console.error(e); toast("Saved here, but couldn't update your Closet. Try again."); }
    render(); },
  share:()=>{ S.shareBack="fit"; openShare(); },
  cancelShare:()=>{ S.share=null; S.view=S.shareBack||"fit"; S.shareBack=null; render(); scrollTo(0,0); if(S.savedMsg){ toast(S.savedMsg); S.savedMsg=null; } },
  postShare:()=>postShare(),
  deleteFit:()=>{ S.confirmDel=true; render(); },
  evalRun:()=>evalRun(),
  cancelDelete:()=>{ S.confirmDel=false; render(); },
  confirmDelete:async()=>{ const x=curFit(); if(!x) return;
    const { error } = await sb.from("fits").delete().eq("id",x.id);
    if(error){ toast("Couldn't delete. Try again."); return; }
    sb.storage.from("fits").remove([x.image_path,x.thumb_path,x.orig_path].filter(Boolean));
    S.fits=S.fits.filter(f=>f.id!==x.id); S.recs=S.recs.filter(r=>r.fit_id!==x.id); S.view="home"; S.confirmDel=false; render(); toast("Fit deleted"); },
  heart:t=>toggleHeart(t.dataset.id),
  comSend:t=>sendComment(t.dataset.post),
  comDel:async t=>{ const arr=S.comments[t.dataset.post]||[], i=arr.findIndex(c=>String(c.id)===t.dataset.id); if(i<0) return;
    const [c]=arr.splice(i,1); render();
    const { error } = await sb.from("comments").delete().eq("id",c.id);
    if(error){ console.error(error); arr.splice(i,0,c); toast("Couldn't delete. Try again."); render(); } },
  pushOn:()=>pushOn(),
  introNext:()=>{ const tr=$("#introTrack"), i=S.introI||0;
    if(i>=INTRO.length-1||!tr) return ACT.introDone();
    tr.scrollTo({left:(i+1)*tr.clientWidth, behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"}); },
  introDone:()=>{ S.introDone=true; S.inIntro=false; try{ localStorage.setItem(introKey(),"1"); }catch{} render(); scrollTo(0,0); },
  finishSetup:async()=>{
    if(!String(S.handleIn??S.profile?.handle??"").trim()){ setNameStatus("Add your first name, or skip for now."); $("#handleIn")?.focus(); return; }
    clearTimeout(S.nameT); await saveName(); if(!String(S.profile?.handle||"").trim()) return; ACT.skipSetup(); },
  skipSetup:()=>{ S.setupDone=true; S.inSetup=false; try{ localStorage.setItem(setupKey(),"1"); }catch{} render(); scrollTo(0,0); },
  skipWelcome:()=>{ S.welcomeSkipped=true; render(); },
  dismissNudge:()=>{ S.nudgeDismissed=true; render(); },
  shareOffer:()=>{ const x=S.fits.find(f=>f.id===S.shareOffer); S.shareOffer=null; if(!x) return; S.fitId=x.id; S.shareBack="home"; openShare(); },
  dismissOffer:()=>{ S.shareOffer=null; render(); },
  shareLatest:()=>{ const x=S.fits[0]; if(!x) return; S.fitId=x.id; S.shareBack="home"; openShare(); },
  pushOff:()=>pushOff(),
  avatarPick:()=>{ S.avatarEdit=null; render(); const i=$("#avatarIn"); i.value=""; i.click(); },
  avatarFromFits:()=>{ S.avatarEdit={choosing:true}; render(); },
  avatarFit:async t=>{ const f=S.fits.find(x=>x.id===t.dataset.id); if(!f) return;
    S.avatarEdit={loading:true}; render();
    const d=await sb.storage.from("fits").download(f.orig_path||f.image_path); if(d.error){ S.avatarEdit=null; render(); toast("Couldn't load that photo. Try again."); return; }
    openAvatarEditor(d.data, true); },
  goProfile:()=>{ S.view="profile"; render(); scrollTo(0,0); },
  cropPick:t=>{ S.avatarEdit={cropChoosing:true, pieceId:t.dataset.id}; render(); },
  cropFit:t=>{ const a=S.avatarEdit, f=S.fits.find(x=>x.id===t.dataset.id); if(a&&f) openCropEditor(f, a.pieceId); },
  avatarMenu:()=>{ S.avatarEdit={menu:true}; render(); },
  avatarRemove:async()=>{ const old=S.profile&&S.profile.avatar_path; S.avatarEdit=null;
    const { error } = await sb.from("profiles").update({avatar_path:null}).eq("id",S.uid);
    if(error){ render(); toast("Couldn't remove your photo."); return; }
    if(old) sb.storage.from("avatars").remove([old]); S.profile={...S.profile,avatar_path:null}; render(); toast("Photo removed"); },
  avatarZoomIn:()=>{ const a=S.avatarEdit; if(a) zoomAvatar(a.zoom*1.2); },
  avatarZoomOut:()=>{ const a=S.avatarEdit; if(a) zoomAvatar(a.zoom/1.2); },
  avatarCancel:()=>{ if(S.avatarEdit&&S.avatarEdit.busy) return; S.avatarEdit=null; render(); },
  avatarSave:()=>saveAvatar(),
  hookMore:t=>{ const o=S.hookOpen||(S.hookOpen=new Set()); o.has(t.dataset.id)?o.delete(t.dataset.id):o.add(t.dataset.id); render(); },
  chatLine:t=>{ if(S.share){ S.share.chatTopic=S.share.chatTopic===t.dataset.line?"":t.dataset.line; render(); } },
  endChat:t=>endChat(t.dataset.id),
  // Score breakdown: open one category's note at a time; tap again to close.
  dimOpen:t=>{ const k=t.dataset.k; S.dimOpen=S.dimOpen===k?null:k; render(); },
  sharePieces:()=>{ const x=curFit(); S.share=null; S.view="fit"; S.fitBack=S.fitBack||"home"; render(); setTimeout(()=>document.querySelector(".items, [data-act=addItem]")?.scrollIntoView({behavior:"smooth",block:"center"}),100); },
  plugAsk:t=>{ const sh=S.share; if(!sh) return; sh.plugAsk=t.checked?"yes":"no"; if(sh.plugAsk!=="yes") sh.plugs={}; render(); },
  postOpen:t=>{ const o=S.postOpen, k=t.dataset.kind; S.postOpen=o&&o.id===t.dataset.id&&o.kind===k?null:{id:t.dataset.id,kind:k}; render();
    // Opening the pieces from the 👀 or the photo: glide down so they're on screen.
    if(S.postOpen&&k==="pieces") requestAnimationFrame(()=>{ const el=document.querySelector(`[data-key="post-${CSS.escape(t.dataset.id)}"] .pgrid`)?.closest(".ppanel"); if(!el) return;
      const r=el.getBoundingClientRect(), tabs=($("#appbar")?.getBoundingClientRect().bottom)||0;
      if(r.bottom>innerHeight-8||r.top<tabs) el.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth", block:r.height>innerHeight-tabs-24?"start":"end"}); }); },
  savePhone:async()=>{ const phone=cleanPhone(S.phoneIn ?? S.myPhone); if(!phone){ toast("That doesn't look like a phone number."); return; }
    const { error } = await sb.from("contacts").upsert({user_id:S.uid, phone, updated_at:new Date().toISOString()});
    if(error){ toast("Couldn't save your number."); return; } S.myPhone=phone; S.phoneIn=null; render(); toast("Number saved"); },
  removePhone:async()=>{ const { error } = await sb.from("contacts").delete().eq("user_id",S.uid);
    if(error){ toast("Couldn't remove your number."); return; } S.myPhone=""; S.phoneIn=null; render(); toast("Number removed. Chat invitations are off until you add it again."); },
  removePost:async t=>{ const p=S.posts.find(z=>z.id===t.dataset.id); const { error } = await sb.from("posts").delete().eq("id",t.dataset.id);
    if(error){ toast("Couldn't remove the post."); return; } if(p) sb.storage.from("posts").remove([p.image_path, ...(p.plugs||[]).map(g=>g.img).filter(Boolean)]);
    S.posts=S.posts.filter(z=>z.id!==t.dataset.id); render(); toast("Post removed"); },
  hear:t=>hear(t.dataset.text,t.dataset.k),
  dimPeek:t=>{ S.dimsShow=true; S.dimOpen=t.dataset.k; render(); },
  dimsToggle:()=>{ S.dimsShow=!S.dimsShow; if(!S.dimsShow) S.dimOpen=null; render(); },
  itemsEdit:()=>{ S.itemsEdit=!S.itemsEdit; render(); },
  toggleRec:t=>{ S.openRec = S.openRec===t.dataset.id ? null : t.dataset.id; render(); },
  removeRec:async t=>{ const r=S.recs.find(z=>z.id===t.dataset.id); if(!r) return;
    const { error } = await sb.from("saved_recs").delete().eq("id",r.id); if(error){ toast("Couldn't remove it."); return; }
    S.recs=S.recs.filter(z=>z.id!==r.id); if(S.openRec===r.id) S.openRec=null;
    const f=S.fits.find(x=>x.id===r.fit_id); if(f&&(f.rec_fb||{})[r.kind]==="up"){ f.rec_fb={...f.rec_fb,[r.kind]:null}; sb.from("fits").update({rec_fb:f.rec_fb}).eq("id",f.id); }
    render(); },
  msClose:()=>{ msDone(); render(); },
  msInvite:()=>{ msDone(); render(); ACT.invite(); },
  invite:async()=>{
    const code=S.profile&&S.profile.friend_code; if(!code) return;
    // A fresh private token per invite; saved in the background so the share sheet opens right away.
    const tok=[...crypto.getRandomValues(new Uint8Array(15))].map(b=>"abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b%56]).join("")+"x";
    sb.from("invites").insert({token:tok}).then(({error})=>{ if(error) console.warn("invite token not saved (006_invites.sql not run?)", error.message); });
    const name=(S.profile.handle||"").trim(), link=`${APP_URL}?invite=${code}&t=${tok}`;
    const text=`👋 Hi! ${name?"It's "+name+". ":""}I've been logging my outfits on WearAbout and I'd love for you to join me 💛 Snap your fit, get a style score, and share your best looks with friends. Sign up here: ${link} (my friend code is ${code}) ✨`;
    try { const r=await shareOut({title:"WearAbout", text}); if(r!=="unsupported") return; } catch(e){ console.error(e); }
    try { await navigator.clipboard.writeText(text); toast("Invite copied. Paste it into a message."); } catch { toast("Your link: "+link); }
  },
  // Send your saved buys as a plain list with a search link for each, e.g. to a friend or as gift ideas.
  // Share your wishlist as a picture card (plus a short message), after picking items and adding a note.
  shareBuys:()=>{ const buys=S.recs.filter(r=>r.kind==="buy"); if(!buys.length) return;
    S.buyShare={sel:new Set(buys.length===1?[buys[0].id]:[]), note:"", preview:""}; render(); wishPreview(); },
  installHow:()=>{ S.installHow=true; render(); },
  installClose:()=>{ S.installHow=false; render(); },
  installHide:()=>{ try{ localStorage.setItem("wa_install_hide",String(Date.now())); }catch{} S.installHow=false; render(); },
  installNow:async()=>{ const e=S.installEvt; if(!e) return ACT.installHow(); S.installEvt=null; try{ e.prompt(); await e.userChoice; }catch{} render(); },
  wishClose:()=>{ S.buyShare=null; render(); },
  wishToggle:t=>{ const b=S.buyShare, id=t.dataset.id; if(!b) return; b.sel.has(id)?b.sel.delete(id):b.sel.add(id); render(); wishPreview(); },
  wishNote:t=>{ const b=S.buyShare; if(!b) return; b.note=b.note===t.dataset.note?"":t.dataset.note; render(); wishPreview(); },
  wishSend:()=>sendWishlist(),
  copyCode:async()=>{ const c=S.profile&&S.profile.friend_code; try{ await navigator.clipboard.writeText(c); toast("Code copied"); }catch{ toast("Your code is "+c); } },
  addFriend:async()=>{ const code=S.codeIn.trim().toUpperCase(); if(!code) return;
    try { const { data, error } = await sb.rpc("find_by_code",{code}); if(error) throw error; const hit=(data||[])[0];
      if(!hit) S.friendMsg="No one has that code. Check it with your friend; they need to sign up first.";
      else if(hit.id===S.uid) S.friendMsg="That's your own code.";
      else { S.people[hit.id]={id:hit.id,handle:hit.handle}; await addFriend(hit.id); S.codeIn="";
        S.friendMsg = S.inc.has(hit.id) ? "You're now friends." : "Added. Once they add your code too, you'll see each other's fits."; }
    } catch { S.friendMsg="Couldn't add that friend. Try again."; }
    render(); },
  addBack:async t=>{ try{ await addFriend(t.dataset.uid); toast("You're now friends"); }catch{ toast("Couldn't add them back."); } render(); },
  signOut:async()=>{ await sb.auth.signOut(); },
  modRefresh:()=>loadReports(),
  modDecide:t=>{ const id=+t.dataset.id; S.modConfirm=null; S.modIllegalAsk=null;
    if(t.dataset.d==="ban"){ S.modConfirm=id; render(); return; }
    if(t.dataset.d==="illegal"){ S.modIllegalAsk=id; render(); return; }
    modResolve(id,t.dataset.d); },
  modIllegal:t=>{ S.modIllegalAsk=null; modResolve(+t.dataset.id,"illegal"); },
  ncmecDone:t=>{ S.modIllegalDone=(S.modIllegalDone||[]).filter(x=>String(x.report_id)!==t.dataset.id); render(); },
  modBan:t=>{ S.modConfirm=null; modResolve(+t.dataset.id,"ban"); },
  modCancel:()=>{ S.modConfirm=null; S.modIllegalAsk=null; render(); },
  askPiece:async t=>{ const post_id=t.dataset.id, piece=+t.dataset.i; t.disabled=true;
    const { data, error } = await sb.from("piece_asks").insert({post_id, piece}).select().single();
    if(error){ console.error(error); t.disabled=false; toast("Couldn't send that. Try again."); return; }
    (S.asks=S.asks||[]).unshift({post_id, piece, asker:S.uid, created_at:new Date().toISOString(), ...(data||{})});
    const p=S.posts.find(x=>x.id===post_id); render(); toast(`Asked! We'll let you know when ${p?firstName(p.user_id):"they"} answer${p?"s":""}.`); },
  answerOpen:t=>{ S.answer={postId:t.dataset.id, piece:+t.dataset.i, brand:"", note:""}; render(); },
  answerClose:()=>{ S.answer=null; render(); },
  answerSend:async t=>{ const a=S.answer; if(!a||a.busy) return; const pub=t.dataset.public==="1";
    const brand=String(a.brand||"").trim().slice(0,40), note=String(a.note||"").trim().slice(0,160);
    if(!brand){ toast("Add the brand or store first."); $("#ansBrand")?.focus(); return; }
    const p=S.posts.find(x=>x.id===a.postId), q=p&&p.pieces[a.piece]; if(!q) return;
    a.busy=true; render();
    try {
      if(pub){ const plugs=[...(p.plugs||[]).filter(g=>g.label!==q.label), {label:q.label, brand, review:note, ...(q.img?{img:q.img}:{})}];
        const { error } = await sb.from("posts").update({plugs}).eq("id",p.id); if(error) throw error; p.plugs=plugs; }
      const now=new Date().toISOString();
      const { error } = await sb.from("piece_asks").update({answered_at:now, answer_brand:brand, answer_note:note||null, answer_public:pub}).eq("post_id",p.id).eq("piece",a.piece).is("answered_at",null);
      if(error) throw error;
      asksFor(p.id,a.piece).forEach(x=>{ if(!x.answered_at) Object.assign(x,{answered_at:now, answer_brand:brand, answer_note:note, answer_public:pub}); });
      S.answer=null; render(); toast(pub?"Added to your post 💛":"Sent 💛");
    } catch(e){ console.error(e); a.busy=false; render(); toast("Couldn't send that. Try again."); } },
  suggestMe:async t=>{ const on=t.checked, prev=S.profile.suggest_me; S.profile.suggest_me=on; render();
    const { error } = await sb.from("profiles").update({suggest_me:on}).eq("id",S.uid);
    if(error){ S.profile.suggest_me=prev; render(); toast("Couldn't save that. Try again."); } },
  suggAdd:async t=>{ const id=t.dataset.uid; t.disabled=true;
    try{ await addFriend(id); S.suggest=(S.suggest||[]).filter(x=>x.id!==id); render();
      toast(`Sent! Once ${firstName(id)} adds you back, you'll see each other's fits.`); }
    catch(e){ console.error(e); t.disabled=false; toast("Couldn't add them. Try again."); } },
  suggHide:t=>{ const id=t.dataset.uid, h=suggHidden(); if(!h.includes(id)) h.push(id); try{ localStorage.setItem(suggKey(), JSON.stringify(h.slice(-200))); }catch{}
    S.suggest=(S.suggest||[]).filter(x=>x.id!==id); render(); },
  allowAsks:async t=>{ const on=t.checked, prev=S.profile.allow_asks; S.profile.allow_asks=on; render();
    const { error } = await sb.from("profiles").update({allow_asks:on}).eq("id",S.uid);
    if(error){ S.profile.allow_asks=prev; render(); toast("Couldn't save that. Try again."); } },
  gateYes:async()=>{ if(!S.gateAgree) return; S.termsOk=true; render(); if(!(await acceptTerms())){ S.termsOk=false; render(); toast("Couldn't save that. Try again."); } },
  reportPost:t=>{ const p=S.posts.find(z=>z.id===t.dataset.id); S.report={id:t.dataset.id, who:p&&p.user_id, reason:"", details:""}; S.postOpen=null; render(); },
  reportReason:t=>{ if(!S.report) return; S.report.reason=t.dataset.r; render(); },
  reportClose:()=>{ S.report=null; render(); },
  reportSend:async()=>{ const r=S.report; if(!r||!r.reason||r.busy) return; const p=S.posts.find(z=>z.id===r.id);
    r.busy=true; render();
    const { error } = await sb.from("reports").insert({post_id:r.id, reported_user:p?p.user_id:null, reason:r.reason, details:String(r.details||"").slice(0,300), image_path:p?p.image_path:null});
    r.busy=false;
    if(error){ console.error(error); toast("Couldn't send the report. Try again."); render(); return; }
    hidePost(r.id); r.done=true; render(); },
  blockAsk:t=>{ S.blockAsk=t.dataset.id; S.postOpen=null; if(S.report) S.report=null; render(); },
  blockClose:()=>{ S.blockAsk=null; render(); },
  blockYes:async()=>{ const id=S.blockAsk; if(!id) return; const name=displayName(id);
    const { error } = await sb.rpc("block_user",{who:id});
    if(error){ console.error(error); toast("Couldn't block. Try again."); return; }
    S.blockAsk=null; S.posts=S.posts.filter(p=>p.user_id!==id);
    (S.blocks=S.blocks||[]).push({blocked:id, blocked_name:name}); S.socialAt=0;
    render(); toast(`Blocked ${name}`); loadSocial&&loadSocial().then(()=>softRender(["feed","friends"])).catch(()=>{}); },
  unblock:async t=>{ const id=t.dataset.id; const { error } = await sb.from("blocks").delete().eq("blocker",S.uid).eq("blocked",id);
    if(error){ toast("Couldn't unblock. Try again."); return; } S.blocks=(S.blocks||[]).filter(b=>b.blocked!==id); render(); toast("Unblocked. You can add each other again."); },
  deleteOpen:()=>{ S.delAcct={typed:""}; render(); },
  deleteClose:()=>{ S.delAcct=null; render(); },
  deleteYes:async()=>{ const d=S.delAcct; if(!d||d.busy||String(d.typed||"").trim().toUpperCase()!=="DELETE") return;
    d.busy=true; render();
    try{ await callFn("wear-about",{action:"deleteAccount"}); }
    catch(e){ d.busy=false; render(); toast(e.message||"Couldn't delete your account."); return; }
    try{ localStorage.clear(); }catch{}
    S.delAcct=null; try{ await sb.auth.signOut(); }catch{} toast("Your account and everything in it has been deleted."); },
  ideasFilter:t=>{ S.ideasFilter=t.dataset.f; render(); },
  pickGoal:t=>{ S.goalIn=t.dataset.goal; render(); },
  editGoal:()=>{ S.goalEdit=true; S.goalIn=null; render(); setTimeout(()=>$("#goalIn")?.focus(),0); },
  saveGoal:async()=>{ const goal=String(S.goalIn ?? S.goal).trim().slice(0,40);
    const { error } = await sb.from("user_settings").upsert({user_id:S.uid, style_goal:goal, updated_at:new Date().toISOString()});
    if(error){ toast("Couldn't save your goal."); return; } S.goal=goal; S.goalEdit=false; render(); toast(goal?"Style goal saved":"Style goal removed"); },
  clearGoal:async()=>{ S.goalIn=""; await ACT.saveGoal(); },
  authBack:()=>{ S.auth={step:"email",email:S.auth.email,code:"",busy:false,msg:""}; render(); },
};
document.addEventListener("focusout", e=>{ if(e.target.id==="handleIn") saveName(); });
document.addEventListener("keydown", e=>{ if(e.target.id==="handleIn" && e.key==="Enter"){ e.preventDefault(); e.target.blur(); }
  if(e.target.id==="commentIn" && e.key==="Enter" && !e.isComposing){ e.preventDefault(); sendComment(e.target.dataset.post); } });
document.addEventListener("click", e=>{
  // A message only confirms what you just did: once you tap anything else, it goes away.
  if(!e.target.closest("#toast")){ const t=$("#toast"); if(t && !t.hidden){ t.hidden=true; clearTimeout(toastT); } }
  else if(!e.target.closest(".toast-undo")){ e.target.closest("#toast").hidden=true; return; }
  const ci=e.target.closest(".swipe .citem");
  if(ci && (ci.dataset.swiped || ci.classList.contains("open"))){ ci.classList.remove("open"); hideDel(ci); return; }
  const t=e.target.closest("[data-act]"); if(!t||t.disabled) return; const f=ACT[t.dataset.act]; if(f) f(t,e);
});
document.addEventListener("submit", e=>{ if(e.target.id==="authForm"){ e.preventDefault(); submitAuth(); } });
document.addEventListener("input", e=>{
  const t=e.target;
  if(t.id==="authEmail") S.auth.email=t.value;
  else if(t.id==="authAgree") S.auth.agree=t.checked;
  else if(t.id==="gateAgree"){ S.gateAgree=t.checked; const b=$("#gateBtn"); if(b) b.disabled=!t.checked; }
  else if(t.id==="authCode") S.auth.code=t.value;
  else if(t.id==="detail"&&S.flow) S.flow.detail=t.value;
  else if(t.dataset.itemI!=null){ curFit().items[t.dataset.itemI].label=t.value; S.itemsDirty=true; const b=$("#saveItemsBtn"); if(b) b.hidden=false; }
  else if(t.id==="caption"&&S.share) S.share.caption=t.value;
  else if(t.id==="commentIn"){ (S.comDraft||(S.comDraft={}))[t.dataset.post]=t.value; const b=t.parentElement.querySelector("button"); if(b) b.disabled=!t.value.trim(); }
  else if(t.id==="chatTopic"&&S.share) S.share.chatTopic=t.value;
  else if(t.id==="chatPhone"&&S.share) S.share.phone=t.value;
  else if(t.id==="phoneIn") S.phoneIn=t.value;
  else if(t.dataset.plugI!=null&&S.share){ S.share.plugs[t.dataset.plugI][t.dataset.field]=t.value;
    if(t.dataset.field==="brand"){ const it=curFit()?.items?.[t.dataset.plugI]; const hint=t.parentElement?.querySelector("p.small"); if(hint&&it) hint.textContent=`Friends get a Shop it button that searches for ${[t.value.trim(),it.label].filter(Boolean).join(" ")}.`; } }
  else if(t.id==="codeIn") S.codeIn=t.value;
  else if(t.id==="avatarZoom"&&S.avatarEdit){ zoomAvatar(Number(t.value)/100); }
  else if(t.id==="handleIn"){ S.handleIn=t.value; clearTimeout(S.nameT); S.nameT=setTimeout(saveName, 900); setNameStatus("…"); }
  else if(t.id==="goalIn") S.goalIn=t.value;
  else if(t.id==="reportDetails"&&S.report) S.report.details=t.value;
  else if(t.id==="ansBrand"&&S.answer) S.answer.brand=t.value;
  else if(t.id==="ansNote"&&S.answer) S.answer.note=t.value;
  else if(t.id==="deleteTyped"&&S.delAcct){ S.delAcct.typed=t.value; const b=$("#deleteYesBtn"); if(b) b.disabled=String(t.value).trim().toUpperCase()!=="DELETE"; }
  else if(t.id==="wishNoteIn"&&S.buyShare){ S.buyShare.note=t.value; clearTimeout(S.wishT); S.wishT=setTimeout(wishPreview,300); }
  else if(t.id==="itemLabel") (S.itemEdit||(S.itemEdit={})).label=t.value;
});
document.addEventListener("change", e=>{
  const t=e.target;
  if(t.id==="photoIn") startFlow(t.files&&t.files[0]);
  else if(t.id==="avatarIn"){ const f=t.files&&t.files[0]; if(f){ S.avatarEdit={loading:true}; render(); openAvatarEditor(f,false); } }
  else if(t.dataset.itemType!=null){ curFit().items[t.dataset.itemType].type=t.value; S.itemsDirty=true; const b=$("#saveItemsBtn"); if(b) b.hidden=false; }
  else if(t.id==="keepBg"&&S.flow){ S.flow.keepBg=t.checked; render(); }
  else if(t.id==="buyRecs") setBuyRecs(t.checked);
  else if(t.id==="notifyPosts") setNotify("posts",t.checked);
  else if(t.id==="notifyFriends") setNotify("friends",t.checked);
  else if(t.id==="itemType") (S.itemEdit||(S.itemEdit={})).type=t.value;
  else if(t.id==="chatOn"&&S.share){ S.share.chat=t.checked; render(); }
  else if(t.dataset.plugOn!=null&&S.share){ const i=t.dataset.plugOn;   // one piece per post: picking another switches to it
    S.share.plugs = t.checked ? {[i]:{brand:(curFit()?.items?.[i]?.brand)||"",review:""}} : {}; render(); }
});

/* ---------- boot ---------- */
async function onSession(session){
  const uid=session?.user?.id||null;
  if(S.booted && uid===S.uid) return;
  S.booted=true;
  S.uid=uid; S.email=session?.user?.email||""; S.loaded=false; S.urls={};
  S.fits=[]; S.recs=[]; S.posts=[]; S.out=new Set(); S.inc=new Set(); S.people={}; S.profile=null; S.closet=[]; S.closetReady=false; S.view="home"; S.socialAt=0; S.mineAt=0;
  // Switching accounts: nothing typed or loaded for the last person carries over.
  Object.assign(S,{flow:null, share:null, fitId:null, itemId:null, hearts:{}, phones:{}, myPhone:"", chatReady:false, palettes:{}, swatchSeen:{}, codeIn:"", handleIn:null, phoneIn:null, friendMsg:"",
    goalIn:null, goalEdit:false, itemEdit:null, mergeAsk:null, savedMsg:null, shareBack:null, itemsDirty:false, avatarEdit:null, nameStatus:"", setupDone:false, inSetup:false, introDone:false, inIntro:false, introI:0, dotFeed:false, dotFriends:false, postCount:undefined, welcomeSkipped:false, nudgeDismissed:false, toldFriends:false, friendSince:{}, pushState:null, notifyReady:false, hookOpen:new Set(), filter:{cat:null,best:false}, renderedView:null, urlsAt:Date.now()});
  if(!uid){ S.auth={step:"email",email:S.auth.email,code:"",busy:false,msg:""}; render(); return; }
  render();
  try { await loadMine(); } catch(e){ console.error(e); toast("Couldn't load your fits. Close and reopen the app to try again."); }
  S.loaded=true; if(START_VIEW && !S.startedFromLink){ S.startedFromLink=true; S.view=START_VIEW; seenSet(START_VIEW); if(START_POST) openPostPieces(START_POST); } render();
  backfillCloset().then(()=>softRender(["closet","item","fit"])).then(()=>fillCloseups()).catch(console.error);
  loadSocial().then(()=>acceptInvite()).then(()=>softRender(["feed","friends","home"])).then(()=>loadSuggest()).then(()=>softRender(["friends"])).catch(console.error);
}
async function acceptInvite(){
  const code=pendingInvite(), tok=pendingToken(); if(!(code||tok) || !S.uid) return;
  try {
    const { data, error } = await sb.rpc("find_by_code",{code}); if(error) throw error;
    const hit=(data||[])[0];
    if(hit && hit.id===S.uid) return;   // your own invite link: keep it for whoever signs in next (e.g. a friend on this phone)
    // A real invite link: both sides at once, so you're friends immediately.
    if(tok){ const r=await sb.rpc("accept_invite",{t:tok});
      const who=!r.error && (r.data||[])[0];
      if(who){ clearInvite(); S.people[who.id]={id:who.id,handle:who.handle}; await loadSocial();
        toast(`You and ${who.handle||"your friend"} are now friends 💛`); return; } }
    clearInvite();
    if(!hit || S.out.has(hit.id)) return;
    S.people[hit.id]={id:hit.id,handle:hit.handle}; await addFriend(hit.id);
    toast(S.inc.has(hit.id) ? `You and ${hit.handle||"your friend"} are now friends` : `You added ${hit.handle||"your friend"}. Once they add you back, you'll see each other's fits.`);
  } catch(e){ console.error("invite",e); }
}
if("serviceWorker" in navigator){
  if(!NATIVE) navigator.serviceWorker.register("sw.js").catch(()=>{});
  // A notification tapped while the app is already open: jump to that screen.
  navigator.serviceWorker.addEventListener("message", e=>{ const g=e.data&&e.data.go; if(S.uid && g==="reports"){ S.view="reports"; render(); scrollTo(0,0); loadReports(); return; }
    if(S.uid && ["feed","friends"].includes(g)){ S.view=g; seenSet(g); S.share=null; S.flow=null; render(); scrollTo(0,0); loadSocial().then(()=>{ softRender([g]); if(e.data.post) openPostPieces(e.data.post); }).catch(()=>{}); } });
}
if(sb){
  sb.auth.onAuthStateChange((_ev,session)=>{ setTimeout(()=>onSession(session),0); });
  sb.auth.getSession().then(({data})=>onSession(data.session));
} else render();
// Coming back to the app: refresh at most once a minute, and only on list screens (not mid-log or mid-edit).
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState!=="visible"||!S.uid||!S.loaded||S.refreshing) return;
  if((S.view==="feed"||S.view==="friends") && Date.now()-(S.socialAt||0)>30e3){ loadSocial().then(()=>softRender(["feed","friends"])).catch(()=>{}); return; }
  if(!["home","saved","closet"].includes(S.view) || Date.now()-(S.mineAt||0)<60e3) return;
  S.refreshing=true; loadMine().then(()=>softRender(["home","saved","closet"])).catch(()=>{}).finally(()=>{ S.refreshing=false; });
});
