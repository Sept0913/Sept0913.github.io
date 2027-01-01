const STORAGE_KEY = "travel-notebook-v1";

const state = {
  view: "month",
  cursor: new Date(),
  entries: [],
  dayOrder: {},
  cityGroups: new Map(),
  query: "",
  notified: new Set()
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const els = {
  periodTitle: $("#periodTitle"),
  subtitle: $("#viewSubtitle"),
  stats: $("#stats"),
  views: {
    month: $("#monthView"),
    itinerary: $("#itineraryView"),
    notes: $("#notesView"),
    transport: $("#transportView")
  },
  dialog: $("#entryDialog"),
  form: $("#entryForm"),
  transportFields: $("#transportFields"),
  deleteBtn: $("#deleteBtn"),
  toast: $("#toast"),
};

function uid(){ return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`; }
function parseDate(s){ return new Date(`${s}T00:00:00`); }
function fmtDate(s){
  const d = parseDate(s);
  return d.toLocaleDateString("zh-CN",{month:"short",day:"numeric",weekday:"short"});
}
function fmtDateTime(s){
  if(!s) return "";
  return new Date(s).toLocaleString("zh-CN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
}
function esc(str=""){
  return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
}
function escAttr(str=""){ return esc(str); }
function startOfMonth(d){ return new Date(d.getFullYear(),d.getMonth(),1); }
function endOfMonth(d){ return new Date(d.getFullYear(),d.getMonth()+1,0); }
function addDays(d,n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
function isoLocalDate(d){
  const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), day=String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}
function dayDiff(a,b){ return Math.round((parseDate(b)-parseDate(a))/86400000); }
function modeIcon(mode){ return ({flight:"✈️",train:"🚄",bus:"🚌",ship:"🚢",other:"🚕"})[mode] || "✈️"; }
function modeIconSvg(mode){
  const paths={
    flight:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>',
    train:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="3" width="14" height="14" rx="2"/><path d="M5 11h14M9 3v3M15 3v3M8 14h.01M16 14h.01M7 17l-2 4M17 17l2 4"/></svg>',
    bus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 17h14M5 17V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10"/><path d="M5 11h14"/><circle cx="7" cy="14" r=".8" fill="currentColor"/><circle cx="17" cy="14" r=".8" fill="currentColor"/><path d="M7 17v3M17 17v3"/></svg>',
    ship:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2c1.3 0 1.9.5 2.5 1"/><path d="M19.4 15.5 21 11H3l1.6 4.5"/><path d="M12 11V5"/><path d="M8 8h8"/></svg>',
    other:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>'
  };
  return paths[mode] || paths.other;
}
function statusLabel(s){ return ({planned:"计划中",confirmed:"已确认",checked:"已值机 / 已取票",done:"已完成",changed:"有变更"})[s] || s; }
function typeLabel(t){ return ({trip:"行程",note:"记事",transport:"交通"})[t] || t; }
function typeIcon(e){ return e.type==="transport" ? modeIcon(e.transportMode) : e.type==="note" ? "📝" : "📍"; }
function formatHHMM(s){
  if(!s) return "";
  const d=new Date(s);
  if(isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}
function dayItemMeta(e){
  if(!e || e.type!=="transport") return null;
  return {
    dep:formatHHMM(e.departTime),
    arr:formatHHMM(e.arriveTime),
    number:(e.number||"").trim(),
    from:(e.from||"").trim(),
    to:(e.to||"").trim(),
    mode:e.transportMode||"other",
    status:e.status||""
  };
}
function dayItemTip(e){
  if(!e) return "";
  const lines=[];
  if(e.title) lines.push(e.title);
  if(e.type==="transport"){
    const m=dayItemMeta(e);
    if(m.number) lines.push("班次："+m.number);
    if(e.departTime){
      const t=fmtDateTime(e.departTime);
      lines.push("出发："+t+(m.dep?` (${m.dep})`:""));
    }
    if(e.arriveTime){
      const t=fmtDateTime(e.arriveTime);
      lines.push("到达："+t+(m.arr?` (${m.arr})`:""));
    }
    if(m.from || m.to) lines.push("路线："+(m.from||"起点未填")+" → "+(m.to||"终点未填"));
    if(m.status) lines.push("状态："+statusLabel(m.status));
  }
  if(e.location) lines.push("地点："+e.location);
  if(e.note) lines.push("备注："+e.note);
  return lines.join("\n");
}

function cityForDay(week, dayKey){
  if(!week || !week.segments || !dayKey) return null;
  return week.segments.find(s => s.segmentStart <= dayKey && s.segmentEnd >= dayKey) || null;
}
function renderDayCityBadge(seg){
  if(!seg) return "";
  const customLabel = customTitleOf(seg);
  const label = customLabel || displayCityName(seg.location);
  const citySubtitle = displayCityName(seg.location);
  const isCustom = !!customLabel;
  const tip = isCustom
    ? `${label}（${citySubtitle}）· ${seg.segmentDays} 天 · 点击编辑`
    : `${label} · ${seg.segmentDays} 天 · 点击编辑`;
  const cls = ["day-city-badge"];
  if(seg.important) cls.push("important");
  const annAttr = seg.ann ? ` data-ann="${seg.ann}"` : "";
  return `<button type="button" class="${cls.join(" ")}" data-link-id="${escAttr(seg.id)}" data-group-id="${escAttr(seg.id)}"${annAttr} title="${escAttr(tip)}">
    <span class="day-city-pin" aria-hidden="true"></span>
    <span class="day-city-name">${esc(label)}</span>
    <span class="day-city-days">${seg.segmentDays}天</span>
  </button>`;
}

function rawPeriod(start,end){ return {start,end:end||start}; }
function entryPeriods(e){
  if(e?.type==="trip" && Array.isArray(e.periods) && e.periods.length){
    return e.periods.filter(p=>p?.start && p?.end).map(p=>rawPeriod(p.start,p.end)).sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
  }
  return e?.start ? [rawPeriod(e.start,e.end||e.start)] : [];
}
function mergePeriods(periods){
  const list=periods.filter(p=>p?.start&&p?.end).map(p=>rawPeriod(p.start,p.end)).sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
  const out=[];
  list.forEach(p=>{
    const last=out[out.length-1];
    if(!last){ out.push({...p}); return; }
    const nextAllowed=isoLocalDate(addDays(parseDate(last.end),1));
    if(p.start<=nextAllowed){ if(p.end>last.end) last.end=p.end; }
    else out.push({...p});
  });
  return out;
}
function periodDays(p){ return dayDiff(p.start,p.end)+1; }
function durationDays(e){ return entryPeriods(e).reduce((sum,p)=>sum+periodDays(p),0); }
function intersectsRange(e,startKey,endKey){ return e.end>=startKey && e.start<=endKey; }
function entryIntersectsRange(e,startKey,endKey){ return e?.type==="trip" ? entryPeriods(e).some(p=>intersectsRange(p,startKey,endKey)) : intersectsRange(e,startKey,endKey); }
function entryOccursOnDate(e,key){ return e?.type==="trip" ? entryPeriods(e).some(p=>p.start<=key && p.end>=key) : e.start<=key && e.end>=key; }
function clampStart(a,b){ return a>b?a:b; }
function clampEnd(a,b){ return a<b?a:b; }
function formatPeriod(p){ return p.start===p.end ? fmtDate(p.start) : `${fmtDate(p.start)} → ${fmtDate(p.end)}`; }

function defaultData(){
  const today = new Date();
  const y = today.getFullYear(), m=today.getMonth();
  const d1 = new Date(y,m,Math.max(2,today.getDate()-2));
  const d2 = addDays(d1,3);
  const d3 = addDays(d2,2);
  return [
    {
      id:uid(), type:"trip", title:"城市驻留 · 上海", start:isoLocalDate(d1), end:isoLocalDate(d2),
      location:"上海", category:"work", note:"客户会议、团队晚餐、外滩散步。现在会在月历里显示为真正的连续块，并在右侧标注区同步说明。",
      reminder:"", important:true
    },
    {
      id:uid(), type:"note", title:"出发前检查清单", start:isoLocalDate(d1), end:isoLocalDate(d1),
      location:"", category:"life", note:"电脑充电器\n身份证件\n会议材料\n雨伞", reminder:"", important:false
    },
    {
      id:uid(), type:"transport", title:"高铁去杭州", start:isoLocalDate(d3), end:isoLocalDate(d3),
      location:"上海 → 杭州", category:"travel", note:"提前 30 分钟到站。",
      transportMode:"train", number:"G示例", departTime:`${isoLocalDate(d3)}T09:20`,
      arriveTime:`${isoLocalDate(d3)}T10:08`, from:"上海虹桥站", to:"杭州东站", status:"confirmed",
      reminder:"", important:false
    }
  ];
}

function load(){
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(!raw){
      state.entries=defaultData();
      state.dayOrder={};
    }else{
      const parsed=JSON.parse(raw);
    if(Array.isArray(parsed)){
      // Compatibility with v1-v3, where localStorage contained only the entry array.
      state.entries=parsed;
      state.dayOrder={};
    }else{
      state.entries=Array.isArray(parsed.entries) ? parsed.entries : defaultData();
      state.dayOrder=parsed.dayOrder && typeof parsed.dayOrder === "object" ? parsed.dayOrder : {};
    }
    }
  }catch{
    state.entries=defaultData();
    state.dayOrder={};
  }
  consolidateTripEntries();
  save();
}
function save(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify({version:9,entries:state.entries,dayOrder:state.dayOrder}));
}

function filteredEntries(){
  const q=state.query.trim().toLowerCase();
  if(!q) return state.entries;
  return state.entries.filter(e => JSON.stringify(e).toLowerCase().includes(q));
}
function entriesForDate(key){
  return filteredEntries().filter(e=>entryOccursOnDate(e,key));
}

function normalizeText(value=""){
  return String(value).trim().replace(/\s+/g," ").toLocaleLowerCase("zh-CN");
}
function sortDayItemsForDate(items,date){
  const order=Array.isArray(state.dayOrder[date]) ? state.dayOrder[date] : [];
  const rank=new Map(order.map((id,index)=>[id,index]));
  return [...items].sort((a,b)=>{
    const ar=rank.has(a.id)?rank.get(a.id):Number.MAX_SAFE_INTEGER;
    const br=rank.has(b.id)?rank.get(b.id):Number.MAX_SAFE_INTEGER;
    if(ar!==br) return ar-br;
    const at=(a.departTime||a.reminder||"");
    const bt=(b.departTime||b.reminder||"");
    if(at!==bt) return at.localeCompare(bt);
    return (a.title||"").localeCompare(b.title||"");
  });
}
function matterTitle(e){
  const title=(e.title||"").trim();
  const location=(e.location||"").trim();
  if(!title) return "";
  const generic=["城市驻留",`城市驻留 · ${location}`,`城市驻留·${location}`,location].map(normalizeText);
  return generic.includes(normalizeText(title)) ? "" : title;
}
function displayCityName(value){
  const city=String(value||"").trim();
  return city && city!=="-" && city!=="—" ? city : "未填城市";
}
function isAutoTitleForCity(title, city){
  if(!title) return true;
  const norm=(s)=>String(s).trim().replace(/\s+/g," ").replace(/[·・-]/g,"·");
  return norm(title)===norm(`城市驻留 · ${city||""}`);
}
function customTitleOf(entry){
  return entry && !isAutoTitleForCity(entry.title, entry.location) ? (entry.title||"") : "";
}
function getTripNodes(entry){
  const nodes=Array.isArray(entry?.nodes) ? entry.nodes : [];
  return nodes
    .filter(n=>n && n.date)
    .map(n=>({id:n.id||uid(),date:n.date,time:n.time||"",title:(n.title||"").trim(),note:(n.note||"").trim()}))
    .sort((a,b)=>(`${a.date}T${a.time||"00:00"}`).localeCompare(`${b.date}T${b.time||"00:00"}`)||a.title.localeCompare(b.title));
}
function dedupeTripNodes(nodes){
  const seen=new Set();
  const out=[];
  nodes.forEach(n=>{
    const date=n.date||"";
    const time=n.time||"";
    const title=(n.title||"").trim();
    const note=(n.note||"").trim();
    if(!date || !(title || note || time)) return;
    const key=[date,time,normalizeText(title),normalizeText(note)].join('|');
    if(seen.has(key)) return;
    seen.add(key);
    out.push({id:n.id||uid(),date,time,title,note});
  });
  return out.sort((a,b)=>(`${a.date}T${a.time||"00:00"}`).localeCompare(`${b.date}T${b.time||"00:00"}`)||a.title.localeCompare(b.title));
}
function extractActivitiesFromTrip(entry){
  const list=[];
  if(Array.isArray(entry.activities) && entry.activities.length){
    entry.activities.forEach(a=>{
      const title=(a?.title||"").trim();
      const note=(a?.note||"").trim();
      if(title || note){
        list.push({title,note,start:a?.start||entry.start,end:a?.end||entry.end});
      }
    });
  }else{
    const title=matterTitle(entry);
    const note=(entry.note||"").trim();
    if(title || note){
      list.push({title,note,start:entry.start,end:entry.end});
    }
  }
  getTripNodes(entry).forEach(n=>{
    if(n.title || n.note) list.push({title:n.title,note:n.note,start:n.date,end:n.date});
  });
  const seen=new Set();
  return list.filter(a=>{
    const key=[normalizeText(a.title), normalizeText(a.note), a.start, a.end].join('|');
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function joinUniqueTexts(values){
  const seen=new Set();
  const out=[];
  values.map(v=>(v||"").trim()).filter(Boolean).forEach(v=>{
    const key=normalizeText(v);
    if(seen.has(key)) return;
    seen.add(key);
    out.push(v);
  });
  return out;
}
function consolidateTripEntries(){
  const trips=state.entries.filter(e=>e.type==="trip");
  const others=state.entries.filter(e=>e.type!=="trip");
  const byCity=new Map();
  trips.forEach(e=>{
    const inferred=(e.location||"").trim() || (e.title||"").replace(/^城市驻留\s*[·・-]?\s*/,"").trim();
    const city=displayCityName(inferred);
    const key=normalizeText(city);
    if(!byCity.has(key)) byCity.set(key,{city,entries:[]});
    byCity.get(key).entries.push(e);
  });
  const merged=[];
  [...byCity.values()].forEach(bucket=>{
    const list=bucket.entries.sort((a,b)=>(a.start||"").localeCompare(b.start||"")||(a.end||"").localeCompare(b.end||""));
    const first=list[0];
    const periods=mergePeriods(list.flatMap(entryPeriods));
    if(!periods.length) return;
    const activityObjs=[];
    const nodeObjs=[];
    list.forEach(x=>{
      extractActivitiesFromTrip(x).forEach(a=>activityObjs.push(a));
      getTripNodes(x).forEach(n=>nodeObjs.push(n));
    });
    const finalActivities=[];
    const seen=new Set();
    activityObjs.forEach(a=>{
      const key=[normalizeText(a.title),normalizeText(a.note),a.start,a.end].join('|');
      if(seen.has(key)) return; seen.add(key); finalActivities.push(a);
    });
    const finalNodes=dedupeTripNodes(nodeObjs);
    const noteParts=joinUniqueTexts([...list.map(x=>x.note),...finalActivities.map(a=>a.note),...finalNodes.map(n=>n.note)]);
    const reminderCandidates=list.map(x=>x.reminder).filter(Boolean).sort();
    const customEntry=list.find(x=>x && !isAutoTitleForCity(x.title, bucket.city));
    merged.push({
      id:first.id||uid(), type:"trip", title: customEntry?.title || `城市驻留 · ${bucket.city}`,
      start:periods[0].start, end:periods[periods.length-1].end, periods, location:bucket.city,
      category:first.category||"travel", note:noteParts.join(" / "), reminder:reminderCandidates[0]||"",
      important:list.some(x=>x.important), activities:finalActivities, nodes:finalNodes
    });
  });
  state.entries=[...others,...merged].sort((a,b)=>a.start.localeCompare(b.start)||a.type.localeCompare(b.type)||(a.location||a.title||"").localeCompare(b.location||b.title||""));
}
function buildMatterGroups(cityEntries){
  const map=new Map();
  cityEntries.forEach(e=>{
    extractActivitiesFromTrip(e).forEach(activity=>{
      const title=(activity.title||"").trim();
      if(!title) return;
      const key=normalizeText(title);
      if(!map.has(key)) map.set(key,{id:`matter-${map.size}`,title,entries:[],cities:new Set(),start:activity.start||e.start,end:activity.end||e.end});
      const g=map.get(key);
      g.entries.push({entryId:e.id, location:e.location, start:activity.start||e.start, end:activity.end||e.end, note:activity.note||""});
      if(e.location) g.cities.add(e.location.trim());
      if((activity.start||e.start)<g.start) g.start=activity.start||e.start;
      if((activity.end||e.end)>g.end) g.end=activity.end||e.end;
    });
  });
  return [...map.values()]
    .filter(g=>g.entries.length>1 || g.cities.size>1)
    .map(g=>({...g,cities:[...g.cities]}))
    .sort((a,b)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title));
}

function showToast(msg, opts){
  els.toast.innerHTML="";
  const text=document.createElement("span");
  text.textContent=msg;
  els.toast.appendChild(text);
  if(opts && opts.action && typeof opts.onClick==="function"){
    const btn=document.createElement("button");
    btn.type="button";
    btn.className="toast-action";
    btn.textContent=opts.action;
    btn.onclick=()=>{ clearTimeout(showToast.t); els.toast.classList.remove("show"); opts.onClick(); };
    els.toast.appendChild(btn);
  }
  els.toast.classList.add("show");
  clearTimeout(showToast.t);
  showToast.t=setTimeout(()=>els.toast.classList.remove("show"), opts && opts.action ? 5000 : 2200);
}

function render(){
  $$(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===state.view));
  Object.entries(els.views).forEach(([k,v])=>v.classList.toggle("active",k===state.view));
  const labels={
    month:"城市驻留是主线：同一城市无论日期是否连续，都合并为一条城市记录；月历保留真实日期段；每天的次级日程可拖动排序。",
    itinerary:"按时间线查看行程、地点与每日安排。",
    notes:"只看记事与灵感，像一个按日期组织的笔记本。",
    transport:"集中维护飞机、高铁、巴士等交通信息。"
  };
  els.subtitle.textContent=labels[state.view];

  const d=state.cursor;
  els.periodTitle.textContent=d.toLocaleDateString("zh-CN",{year:"numeric",month:"long"});
  const picker=$("#monthPicker");
  if(picker){
    picker.value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
  }
  renderStats();
  if(state.view==="month") renderMonth();
  if(state.view==="itinerary") renderItinerary();
  if(state.view==="notes") renderNotes();
  if(state.view==="transport") renderTransport();
}

function renderStats(){
  const monthStart=isoLocalDate(startOfMonth(state.cursor));
  const monthEnd=isoLocalDate(endOfMonth(state.cursor));
  const monthEntries=filteredEntries().filter(e=>entryIntersectsRange(e,monthStart,monthEnd));
  const tripDays=new Set();
  monthEntries.filter(e=>e.type==="trip").forEach(e=>entryPeriods(e).filter(p=>intersectsRange(p,monthStart,monthEnd)).forEach(p=>{
    const a=clampStart(p.start,monthStart), b=clampEnd(p.end,monthEnd);
    for(let i=0;i<=dayDiff(a,b);i++) tripDays.add(isoLocalDate(addDays(parseDate(a),i)));
  }));
  const transports=monthEntries.filter(e=>e.type==="transport").length;
  const notes=monthEntries.filter(e=>e.type==="note").length;
  const cities=new Set(monthEntries.filter(e=>e.type==="trip").map(e=>e.location).filter(Boolean)).size;
  els.stats.innerHTML=[
    ["城市驻留天数",tripDays.size,"只统计实际记录的日期"],
    ["城市",cities,"同城只保留一条城市记录"],
    ["交通",transports,"飞机 / 高铁 / 其他"],
    ["事项",notes,"笔记与次级事项"]
  ].map(([a,b,c])=>`<div class="stat-card"><div class="stat-label">${a}</div><div class="stat-value">${b}</div><div class="stat-sub">${c}</div></div>`).join("");
}

function buildMonthModel(){
  const d=state.cursor;
  const first=startOfMonth(d), last=endOfMonth(d);
  const monthStart=isoLocalDate(first), monthEnd=isoLocalDate(last);
  const gridStart=addDays(first,-((first.getDay()+6)%7));
  const all=filteredEntries().filter(e=>entryIntersectsRange(e,monthStart,monthEnd));
  const cityEntries=all.filter(e=>e.type==="trip").sort((a,b)=>a.start.localeCompare(b.start)||(a.location||a.title).localeCompare(b.location||b.title));
  const matterGroups=buildMatterGroups(cityEntries);
  const annotationMap=new Map(); cityEntries.forEach((x,i)=>annotationMap.set(x.id,i+1));
  state.cityGroups=new Map(cityEntries.map(x=>[x.id,x]));

  const weeks=[];
  for(let w=0;w<6;w++){
    const weekStartDate=addDays(gridStart,w*7), weekStart=isoLocalDate(weekStartDate), weekEnd=isoLocalDate(addDays(weekStartDate,6));
    const days=[];
    for(let i=0;i<7;i++){
      const day=addDays(weekStartDate,i), key=isoLocalDate(day);
      days.push({key,day,outside:day.getMonth()!==d.getMonth(),items:sortDayItemsForDate(entriesForDate(key).filter(e=>e.type!=="trip"),key)});
    }
    const segments=[];
    cityEntries.forEach(city=>entryPeriods(city).forEach((p,periodIndex)=>{
      if(!intersectsRange(p,weekStart,weekEnd)) return;
      const segStart=clampStart(p.start,weekStart), segEnd=clampEnd(p.end,weekEnd);
      segments.push({...city,ann:annotationMap.get(city.id),periodIndex,periodStart:p.start,periodEnd:p.end,segmentStart:segStart,segmentEnd:segEnd,segmentDays:periodDays({start:segStart,end:segEnd}),startCol:dayDiff(weekStart,segStart),endCol:dayDiff(weekStart,segEnd),continuesLeft:p.start<weekStart,continuesRight:p.end>weekEnd});
    }));
    segments.sort((a,b)=>a.startCol-b.startCol||b.endCol-a.endCol||a.location.localeCompare(b.location));
    const laneEnds=[];
    segments.forEach(seg=>{ let lane=0; while(lane<laneEnds.length && seg.startCol<=laneEnds[lane]) lane++; seg.lane=lane; laneEnds[lane]=seg.endCol; });
    weeks.push({days,segments,laneCount:Math.max(laneEnds.length,0)});
  }
  const annotations=cityEntries.map(city=>({...city,ann:annotationMap.get(city.id),visiblePeriods:entryPeriods(city).filter(p=>intersectsRange(p,monthStart,monthEnd)).map(p=>({start:clampStart(p.start,monthStart),end:clampEnd(p.end,monthEnd)}))}));
  return {weeks,annotations,matterGroups,monthStart,monthEnd};
}

function renderDayItem(e,dayKey){
  const tip=dayItemTip(e) || "拖动可调整当天顺序";
  const isTransport=e.type==="transport";
  const meta=isTransport ? dayItemMeta(e) : null;
  const classes=["minor-event"];
  if(e.type) classes.push(e.type);
  if(e.important) classes.push("important");
  const cls=classes.join(" ");
  if(isTransport && meta){
    const hasTime=meta.dep || meta.arr;
    const timeText=hasTime ? `${meta.dep||"--:--"}${meta.arr?"→"+meta.arr:""}` : "时间待定";
    const hasRoute=meta.from || meta.to;
    const routeText=hasRoute ? `${meta.from||"起点未填"} → ${meta.to||"终点未填"}` : "路线待定";
    const numHTML=meta.number ? `<span class="m-num">${esc(meta.number)}</span>` : "";
    const titleAttr=escAttr(tip);
    return `<div class="${cls}" draggable="true" data-id="${e.id}" data-date="${dayKey}" title="${titleAttr}">
      <span class="drag-handle" aria-hidden="true">⠿</span>
      <button type="button" class="minor-edit transport-edit" data-id="${e.id}" title="${titleAttr}">
        <span class="m-icon" aria-hidden="true">${modeIconSvg(e.transportMode)}</span>
        <span class="m-body">
          <span class="m-line m-line-1"><span class="m-time">${esc(timeText)}</span>${numHTML}</span>
          <span class="m-line m-line-2"><span class="m-route">${esc(routeText)}</span></span>
        </span>
      </button>
      <span class="order-actions">
        <button type="button" class="order-btn" data-move="-1" data-id="${e.id}" data-date="${dayKey}" aria-label="上移 ${esc(e.title)}">↑</button>
        <button type="button" class="order-btn" data-move="1" data-id="${e.id}" data-date="${dayKey}" aria-label="下移 ${esc(e.title)}">↓</button>
      </span>
    </div>`;
  }
  const titleAttr=escAttr(tip);
  return `<div class="${cls}" draggable="true" data-id="${e.id}" data-date="${dayKey}" title="${titleAttr}">
    <span class="drag-handle" aria-hidden="true">⠿</span>
    <button type="button" class="minor-edit" data-id="${e.id}" title="${titleAttr}">
      <span class="minor-icon">${typeIcon(e)}</span><span class="minor-title">${esc(e.title)}</span>
    </button>
    <span class="order-actions">
      <button type="button" class="order-btn" data-move="-1" data-id="${e.id}" data-date="${dayKey}" aria-label="上移 ${esc(e.title)}">↑</button>
      <button type="button" class="order-btn" data-move="1" data-id="${e.id}" data-date="${dayKey}" aria-label="下移 ${esc(e.title)}">↓</button>
    </span>
  </div>`;
}

const DAY_DETAIL_MODE_LABEL={flight:"航班",train:"高铁 · 火车",bus:"大巴",ship:"轮船",other:"交通"};
const DAY_DETAIL_CATEGORY_LABEL={work:"工作",travel:"旅行",life:"生活",study:"学习",other:"其他"};

function renderDayDetailTransport(e){
  const meta=dayItemMeta(e);
  const from=(meta.from||"").trim();
  const to=(meta.to||"").trim();
  const routeHtml=from || to
    ? '<span class="ddtc-from">'+esc(from||"起点未填")+'</span><span class="ddtc-arrow">→</span><span class="ddtc-to">'+esc(to||"终点未填")+'</span>'
    : '<span class="ddtc-route muted">路线待定</span>';
  const t1=e.departTime ? fmtDateTime(e.departTime) : "";
  const t2=e.arriveTime ? fmtDateTime(e.arriveTime) : "";
  const timeHtml=(t1||t2)
    ? '<span class="ddtc-time">'+esc(t1||"--")+'</span>'+(t1&&t2?'<span class="ddtc-arrow-sm">→</span>':'')+'<span class="ddtc-time">'+esc(t2||"--")+'</span>'
    : '<span class="ddtc-time" style="color:#cbd5e1">时间待定</span>';
  const numHtml=meta.number ? '<span class="ddtc-num">'+esc(meta.number)+'</span>' : '';
  const statusHtml=meta.status ? '<span class="ddtc-status status-'+esc(meta.status)+'">'+esc(statusLabel(meta.status))+'</span>' : '';
  const sepHtml=(timeHtml && numHtml) ? '<span style="color:#cbd5e1">·</span>' : '';
  return '<div class="day-detail-card day-detail-card-transport '+(e.important?'important':'')+'" data-id="'+esc(e.id)+'">'+
    '<div class="ddtc-head">'+
      '<span class="ddtc-icon" aria-hidden="true">'+modeIconSvg(e.transportMode)+'</span>'+
      '<span class="ddtc-mode">'+esc(DAY_DETAIL_MODE_LABEL[e.transportMode]||"交通")+'</span>'+
      statusHtml+
    '</div>'+
    '<div class="ddtc-route">'+routeHtml+'</div>'+
    '<div class="ddtc-meta">'+timeHtml+sepHtml+numHtml+'</div>'+
    '<button type="button" class="ddtc-edit" data-day-detail-edit="'+esc(e.id)+'" aria-label="编辑这条交通">编辑</button>'+
  '</div>';
}

function renderDayDetailNote(e){
  const catLabel=DAY_DETAIL_CATEGORY_LABEL[e.category]||"未分类";
    const noteBody=e.note||"";
  const noteLines=noteBody.split("\n");
  const bodyHtml=noteBody.trim()
    ? '<div class="ddnt-body">'+noteLines.map(l=>esc(l)||"&nbsp;").join("<br/>")+'</div>'
    : '';
  return '<div class="day-detail-card day-detail-card-note" data-id="'+esc(e.id)+'">'+
    '<div class="ddnt-head">'+
      '<span class="ddnt-icon">📝</span>'+
      '<span class="ddnt-cat">'+esc(catLabel)+'</span>'+
      (e.important?'<span class="ddnt-flag">⭐</span>':'')+
    '</div>'+
    '<div class="ddnt-title">'+esc(e.title||"未命名记事")+'</div>'+
    bodyHtml+
    '<button type="button" class="ddtc-edit" data-day-detail-edit="'+esc(e.id)+'" aria-label="编辑这条记事">编辑</button>'+
  '</div>';
}

function renderDayDetailCity(e,dateKey){
  const label=customTitleOf(e) || displayCityName(e.location) || "未命名城市";
  const showSub=customTitleOf(e) && e.location;
  const periods=entryPeriods(e);
  let rangeHtml="";
  if(periods.length){
    const idx=periods.findIndex(p=>p.start<=dateKey && p.end>=dateKey);
    if(idx>=0){
      const p=periods[idx];
      const startL=fmtDate(p.start);
      const endL=fmtDate(p.end);
      const rangeText=startL===endL ? startL : startL+" → "+endL;
      const segLabel=periods.length>1 ? " · 第 "+(idx+1)+"/"+periods.length+" 段" : "";
      rangeHtml='<div class="ddcy-info">所在段：'+esc(rangeText)+esc(segLabel)+'</div>';
    }else{
      const first=periods[0];
      const startL=fmtDate(first.start);
      const endL=fmtDate(first.end);
      rangeHtml='<div class="ddcy-info">首段：'+esc(startL)+(startL!==endL?" → "+esc(endL):"")+'</div>';
    }
  }
  return '<div class="day-detail-card day-detail-card-city" data-id="'+esc(e.id)+'">'+
    '<div class="ddcy-head">'+
      '<span class="ddcy-pin" aria-hidden="true">●</span>'+
      '<span class="ddcy-name">'+esc(label)+'</span>'+
      (e.important?'<span class="ddcy-flag">⭐</span>':'')+
    '</div>'+
    (showSub?'<div class="ddcy-sub">📍 '+esc(displayCityName(e.location))+'</div>':'')+
    rangeHtml+
    '<button type="button" class="ddtc-edit" data-day-detail-edit="'+esc(e.id)+'" aria-label="编辑这条城市驻留">编辑</button>'+
  '</div>';
}

function renderDayDetailContent(dateKey){
  const date=parseDate(dateKey);
  const weekdayLabel="周"+"日一二三四五六".charAt(date.getDay());
  const dateLong=date.toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric",weekday:"long"});
  const all=state.entries.filter(e=>entryOccursOnDate(e,dateKey));
  const trips=all.filter(e=>e.type==="trip");
  const transports=all.filter(e=>e.type==="transport");
  const notes=all.filter(e=>e.type==="note");
  const citySubParts=trips.map(e=>{
    const periods=entryPeriods(e);
    const idx=periods.findIndex(p=>p.start<=dateKey && p.end>=dateKey);
    if(idx<0) return null;
    const allDays=periods.reduce((s,p)=>s+periodDays(p),0);
    const passed=periods.slice(0,idx).reduce((s,p)=>s+periodDays(p),0)+dayDiff(periods[idx].start,dateKey)+1;
    return passed+"/"+allDays+" 天 · "+esc(displayCityName(e.location)||"");
  }).filter(Boolean);
  const citySubHtml=citySubParts.join(" · ");
  const sections=[];
  if(trips.length){
    sections.push('<div class="day-detail-section">'+
      '<div class="day-detail-section-title"><span>城市驻留</span><span class="count">'+esc(trips.length)+'</span></div>'+
      trips.map(t=>renderDayDetailCity(t,dateKey)).join("")+
    '</div>');
  }
  if(transports.length){
    sections.push('<div class="day-detail-section">'+
      '<div class="day-detail-section-title"><span>交通</span><span class="count">'+esc(transports.length)+'</span></div>'+
      transports.map(renderDayDetailTransport).join("")+
    '</div>');
  }
  if(notes.length){
    sections.push('<div class="day-detail-section">'+
      '<div class="day-detail-section-title"><span>记事</span><span class="count">'+esc(notes.length)+'</span></div>'+
      notes.map(renderDayDetailNote).join("")+
    '</div>');
  }
  if(!sections.length){
    sections.push('<div class="day-detail-empty">'+
      '<div class="ico">🗒️</div>'+
      '<div class="ttl">这一天还没有内容</div>'+
      '<p>点击下方按钮添加一条行程、记事或交通记录。</p>'+
    '</div>');
  }
  return {dateLong,citySubHtml,body:sections.join("")};
}

let __activeDayDetailKey=null;
function openDayDetail(dateKey){
  const dlg=$("#dayDetailDialog");
  if(!dlg) return;
  const data=renderDayDetailContent(dateKey);
  $("#dayDetailDate").textContent=data.dateLong;
  $("#dayDetailSub").textContent=data.citySubHtml || ("已选 · "+dateKey);
  $("#dayDetailBody").innerHTML=data.body;
  __activeDayDetailKey=dateKey;
  if(typeof dlg.showModal==="function") dlg.showModal();
  else dlg.setAttribute("open","");
}
function closeDayDetail(){
  const dlg=$("#dayDetailDialog");
  if(!dlg) return;
  if(typeof dlg.close==="function") dlg.close();
  else dlg.removeAttribute("open");
  __activeDayDetailKey=null;
}


function renderSegmentNodes(seg){
  const nodes=getTripNodes(seg).filter(n=>n.date>=seg.segmentStart && n.date<=seg.segmentEnd);
  if(!nodes.length) return "";
  if(seg.segmentDays<=2){
    return `<span class="city-node-count" title="${nodes.length} 个节点">${nodes.length}</span>`;
  }
  const denominator=Math.max(1, dayDiff(seg.segmentStart, seg.segmentEnd));
  const dots=nodes.slice(0,4).map((n,idx)=>{
    const pos=denominator===0 ? 50 : (dayDiff(seg.segmentStart,n.date)/denominator)*100;
    const capped=Math.max(4,Math.min(96,pos));
    const label=`${n.date}${n.time?` ${n.time}`:""} ${n.title||n.note||"节点"}`.trim();
    return `<span class="city-node-dot" style="left:${capped}%;" title="${escAttr(label)}"></span>`;
  }).join("");
  const more=nodes.length>4 ? `<span class="city-node-more">+${nodes.length-4}</span>` : "";
  return `<span class="city-node-track">${dots}${more}</span>`;
}

function renderNodeEditor(nodes=[]){
  const list=$("#nodeList");
  if(!list) return;
  const rows=nodes.length ? nodes : [];
  if(!rows.length){
    list.innerHTML=`<div class="node-empty">还没有时间节点。可以添加如“抵达酒店 / 客户会议 / 离开城市”。</div>`;
  }else{
    list.innerHTML=rows.map(node=>`<div class="node-row" data-node-id="${node.id||uid()}">
      <input class="node-date" type="date" value="${escAttr(node.date||"")}" />
      <input class="node-time" type="time" value="${escAttr(node.time||"")}" />
      <input class="node-title" type="text" value="${escAttr(node.title||"")}" placeholder="节点标题" />
      <input class="node-note" type="text" value="${escAttr(node.note||"")}" placeholder="说明 / 地点" />
      <button type="button" class="node-del">删除</button>
    </div>`).join("");
  }
  bindNodeEditorActions();
}
function bindNodeEditorActions(){
  $$('.node-del').forEach(btn=>btn.onclick=()=>{
    btn.closest('.node-row')?.remove();
    if(!$('#nodeList .node-row')) renderNodeEditor([]);
  });
}
function addNodeEditorRow(node={date:"",time:"",title:"",note:""}){
  const list=$("#nodeList");
  if(!list) return;
  if(list.querySelector('.node-empty')) list.innerHTML='';
  const row=document.createElement('div');
  row.className='node-row';
  row.dataset.nodeId=node.id||uid();
  row.innerHTML=`<input class="node-date" type="date" value="${escAttr(node.date||"")}" />
    <input class="node-time" type="time" value="${escAttr(node.time||"")}" />
    <input class="node-title" type="text" value="${escAttr(node.title||"")}" placeholder="节点标题" />
    <input class="node-note" type="text" value="${escAttr(node.note||"")}" placeholder="说明 / 地点" />
    <button type="button" class="node-del">删除</button>`;
  list.appendChild(row);
  bindNodeEditorActions();
}
function readNodeEditor(){
  return dedupeTripNodes($$('#nodeList .node-row').map(row=>({
    id:row.dataset.nodeId||uid(),
    date:row.querySelector('.node-date')?.value||'',
    time:row.querySelector('.node-time')?.value||'',
    title:(row.querySelector('.node-title')?.value||'').trim(),
    note:(row.querySelector('.node-note')?.value||'').trim()
  })));
}
function renderMonth(){
  if(state.entries.length===0){
    els.views.month.innerHTML=`<div class="month-empty">
      <div class="empty-icon">🗺️</div>
      <h3>这里还没有任何记录</h3>
      <p>新建一条行程、记事或交通记录，它们会自动出现在月历上。<br/>也可以先看看示例数据，再决定怎么开始。</p>
      <div class="month-empty-actions">
        <button type="button" class="primary" id="emptyAddBtn">＋ 新建第一条记录</button>
        <button type="button" class="ghost" id="emptyDemoBtn">载入示例数据</button>
      </div>
    </div>`;
    const addBtn=$("#emptyAddBtn");
    if(addBtn) addBtn.onclick=()=>openNew();
    const demoBtn=$("#emptyDemoBtn");
    if(demoBtn) demoBtn.onclick=()=>{
      if(!confirm("这会用内置示例数据覆盖当前数据，确定吗？")) return;
      state.entries=defaultData();
      state.dayOrder={};
      consolidateTripEntries();
      save(); render(); showToast("已载入示例数据");
    };
    return;
  }
  const { weeks, annotations, matterGroups } = buildMonthModel();
  const today=isoLocalDate(new Date());
  const weekdayHeader = `<div class="month-header">${["周一","周二","周三","周四","周五","周六","周日"].map(x=>`<div>${x}</div>`).join("")}</div>`;
  const weeksHtml = weeks.map((week)=>{
    const laneCount = Math.max(week.laneCount, 1);
    return `<div class="week-block" style="--span-lanes:${laneCount}">
      <div class="week-days">${week.days.map(day=>`
        <div class="day-cell ${day.outside?"outside":""} ${day.key===today?"today":""}" data-date="${day.key}">
          <div class="day-top"><span class="day-num">${day.day.getDate()}</span><button class="day-add" data-add="${day.key}" title="添加记录">＋</button></div>
          <div class="day-single-list" data-date="${day.key}">
            ${day.items.slice(0,3).map(e=>renderDayItem(e,day.key)).join("")}
            ${day.items.length>3 ? `<button type="button" class="minor-overflow" data-date="${day.key}">+ ${day.items.length-3} 更多</button>` : ""}
          </div>
        </div>`).join("")}</div>
      <div class="week-overlay">${week.segments.map(seg=>{
        const customLabel=customTitleOf(seg);
        const label=customLabel || displayCityName(seg.location);
        const shortClass=seg.segmentDays===1 ? "compact one-day" : seg.segmentDays===2 ? "compact two-day" : "";
        const tip=customLabel ? `${label}（${displayCityName(seg.location)}）· ${seg.segmentDays}天 · 点击编辑` : `${label} · ${seg.segmentDays}天 · 点击编辑`;
        return `<button class="city-span ${shortClass} ${seg.continuesLeft?"mid-left":"start-left"} ${seg.continuesRight?"mid-right":"end-right"} ${seg.important?"important":""}" data-group-id="${seg.id}" data-link-id="${seg.id}" style="grid-column:${seg.startCol+1} / ${seg.endCol+2}; grid-row:${seg.lane+1};" title="${esc(tip)}">
          <span class="city-pin">●</span>
          <span class="city-name">${esc(label)}</span>
          <span class="city-days">${esc(seg.segmentDays+"天")}</span>
          ${renderSegmentNodes(seg)}
          <span class="city-index">${seg.ann}</span>
        </button>`;}).join("")}
      </div>
    </div>`;
  }).join("");

  const annotationHtml = annotations.length ? annotations.map(e=>{
    const periodText=e.visiblePeriods.map(formatPeriod);
    const visibleDays=e.visiblePeriods.reduce((sum,p)=>sum+periodDays(p),0);
    const activities=extractActivitiesFromTrip(e);
    const activityTitles=joinUniqueTexts(activities.map(a=>a.title));
    const nodes=getTripNodes(e);
    const matterHtml=activityTitles.length ? `<div class="annotation-matters">${activityTitles.map(x=>`<span class="matter-pill">${esc(x)}</span>`).join("")}</div>` : `<div class="annotation-secondary">城市驻留</div>`;
    const nodeHtml=nodes.length ? `<div class="annotation-nodes"><div class="annotation-subtitle">驻留时间节点</div>${nodes.map(n=>`<div class="annotation-node-item"><span class="annotation-node-date">${esc(n.date)}${n.time?` ${esc(n.time)}`:""}</span><span class="annotation-node-title">${esc(n.title||n.note||"节点")}</span>${n.note && n.title ? `<span class="annotation-node-note">${esc(n.note)}</span>` : ""}</div>`).join("")}</div>` : "";
    const noteText=(e.note||"").trim();
    return `<div class="annotation-card" data-link-id="${e.id}" tabindex="0">
      <span class="annotation-port" data-port-id="${e.id}" aria-hidden="true"></span>
      <div class="annotation-index">${e.ann}</div>
      <div class="annotation-main">
        <div class="annotation-city">${esc(customTitleOf(e) || displayCityName(e.location))}</div>
        ${customTitleOf(e) ? `<div class="annotation-city-sub">📍 ${esc(displayCityName(e.location))}</div>` : ""}
        <div class="annotation-range">本月共 ${visibleDays} 天 · ${e.visiblePeriods.length} 个日期段</div>
        <div class="period-chips">${periodText.map(t=>`<span class="period-chip">${esc(t)}</span>`).join("")}</div>
        <div class="annotation-flags">
          ${e.important?`<span class="merge-badge">⭐ 重要</span>`:""}
        </div>
        ${matterHtml}
        ${nodeHtml}
        ${noteText ? `<div class="annotation-note">${esc(noteText)}</div>` : ""}
        <div class="source-edits"><button type="button" class="source-edit" data-id="${e.id}">编辑驻留</button></div>
      </div>
    </div>`;
  }).join("") : `<div class="empty compact"><div class="empty-icon">🏙️</div><h3>本月还没有城市驻留</h3><p>同一城市的所有日期都会归入同一条城市记录；不连续日期仍保持为独立日期段。</p></div>`;

  const mattersHtml=matterGroups.length ? `<div class="matter-section">
    <div class="annotation-subhead"><b>同事项跨城市聚合</b><span>同名事项自动把涉及城市收在一起</span></div>
    <div class="matter-list">${matterGroups.map(g=>`
      <div class="matter-card">
        <div class="matter-card-title">${esc(g.title)}</div>
        <div class="matter-card-range">${fmtDate(g.start)} → ${fmtDate(g.end)}</div>
        <div class="matter-cities">${g.cities.map(city=>`<span class="city-pill">${esc(city)}</span>`).join("")}</div>
        <div class="source-edits">${g.entries.map(e=>`<button type="button" class="source-edit" data-id="${e.entryId}">${esc(e.location||"编辑")}</button>`).join("")}</div>
      </div>`).join("")}</div>
  </div>` : "";

  els.views.month.innerHTML = `<div class="month-layout" id="monthLayout">
    <svg class="connector-svg" id="cityConnectorSvg" aria-hidden="true"></svg>
    <div class="month-calendar">
      ${weekdayHeader}
      ${weeksHtml}
    </div>
    <div class="connector-gutter" aria-hidden="true"></div>
    <aside class="annotation-panel">
      <div class="annotation-head">
        <div>
          <h3>城市驻留</h3>
          <p>同一城市无论日期是否连续，都只保留一条城市记录；不连续日期会作为多个日期段显示。</p>
        </div>
      </div>
      <div class="annotation-list">${annotationHtml}</div>
      ${mattersHtml}
    </aside>
  </div>`;

  $$('[data-add]').forEach(b=>b.onclick=()=>openNew(b.dataset.add, "trip"));
    $$('.minor-overflow').forEach(b=>b.onclick=()=>{
    const day=state.entries.filter(e=>e.type!=='trip' && entryOccursOnDate(e,b.dataset.date));
    if(!day.length) return;
    const date=b.dataset.date;
    showToast(`${date} 共 ${day.length} 条事项，可在「记事」「交通」视图查看`);
  });
  $$('.minor-edit').forEach(b=>b.onclick=()=>openEdit(b.dataset.id));
  $$('.source-edit').forEach(b=>b.onclick=e=>{e.stopPropagation();openEdit(b.dataset.id);});
  $$('.city-span').forEach(b=>b.onclick=e=>{ e.preventDefault(); if(els.dialog.open) return; openEdit(b.dataset.groupId); });
  $$('.annotation-card').forEach(card=>card.onclick=e=>{ if(!e.target.closest('.source-edit')) openEdit(card.dataset.linkId); });
  $$('.day-cell').forEach(cell=>{
    cell.addEventListener('click',e=>{
      if(e.target.closest('.day-add, .minor-edit, .order-btn, .drag-handle, .minor-overflow, .source-edit, .minor-event')) return;
      const dateKey=cell.dataset.date;
      if(!dateKey) return;
      openDayDetail(dateKey);
    });
  });
  bindLinkedHighlight();
  bindDayScheduleSorting();
  requestAnimationFrame(drawCityConnectors);
}

function focusCityGroup(groupId){
  const card=$(`.annotation-card[data-link-id="${groupId}"]`);
  if(!card) return;
  $$('[data-link-id]').forEach(el=>el.classList.remove('selected-link'));
  $$(`[data-link-id="${groupId}"]`).forEach(el=>el.classList.add('selected-link'));
  card.scrollIntoView({block:"nearest",behavior:"smooth"});
}

function drawCityConnectors(){
  if(state.view!=="month") return;
  const layout=$("#monthLayout"), svg=$("#cityConnectorSvg");
  if(!layout||!svg) return;
  const layoutRect=layout.getBoundingClientRect(), panel=$(".annotation-panel"), calendar=$(".month-calendar"), gutter=$(".connector-gutter");
  if(!panel||!calendar||!gutter) return;
  const panelRect=panel.getBoundingClientRect(), calRect=calendar.getBoundingClientRect(), gutterRect=gutter.getBoundingClientRect();
  if(panelRect.top>calRect.bottom-20 || panelRect.left<calRect.right){ svg.innerHTML=""; svg.style.display="none"; return; }
  svg.style.display="block";
  svg.setAttribute("viewBox",`0 0 ${Math.max(1,layoutRect.width)} ${Math.max(1,layoutRect.height)}`);
  svg.setAttribute("width",layoutRect.width);
  svg.setAttribute("height",layoutRect.height);
  const ids=[...new Set($$(".city-span[data-link-id]").map(el=>el.dataset.linkId))];
  const defs=`<defs><marker id="cityArrowHead" markerWidth="10" markerHeight="10" refX="8.5" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0,0 L10,5 L0,10 Z" fill="#64748b"></path></marker></defs>`;
  const paths=[];
  const gutterLeft=gutterRect.left-layoutRect.left;
  const baseRailX=gutterLeft + gutterRect.width*0.58;
  ids.forEach((id,cityIndex)=>{
    const segments=$$(`.city-span[data-link-id="${id}"]`);
    const port=$(`.annotation-port[data-port-id="${id}"]`);
    if(!segments.length || !port) return;
    const pr=port.getBoundingClientRect();
    const tx=pr.left-layoutRect.left+pr.width/2;
    const ty=pr.top-layoutRect.top+pr.height/2;
    const railX=baseRailX + ((cityIndex%4)-1.5)*6;
    const corridorYs=[];
    segments.forEach((source,segIndex)=>{
      const weekBlock=source.closest(".week-block");
      if(!weekBlock) return;
      const sr=source.getBoundingClientRect();
      const wr=weekBlock.getBoundingClientRect();
      const sx=sr.right-layoutRect.left+2;
      const sy=sr.top-layoutRect.top+sr.height/2;
      const corridorY=wr.bottom-layoutRect.top-6 + (segIndex%2)*2;
      corridorYs.push(corridorY);
      const exitX=calRect.right-layoutRect.left+8;
      const bendX=Math.min(exitX-14,sx+12);
      const d=[
        `M ${sx.toFixed(1)} ${sy.toFixed(1)}`,
        `Q ${(bendX).toFixed(1)} ${(sy).toFixed(1)} ${(bendX).toFixed(1)} ${(Math.min(corridorY, sy+18)).toFixed(1)}`,
        `L ${bendX.toFixed(1)} ${corridorY.toFixed(1)}`,
        `L ${railX.toFixed(1)} ${corridorY.toFixed(1)}`
      ].join(" ");
      paths.push(`<path class="connector-path connector-branch" data-link-id="${id}" d="${d}"/>`);
    });
    if(!corridorYs.length) return;
    const topY=Math.min(...corridorYs), bottomY=Math.max(...corridorYs);
    const trunkToY = Math.min(topY, ty);
    const d=[
      `M ${railX.toFixed(1)} ${topY.toFixed(1)}`,
      `L ${railX.toFixed(1)} ${bottomY.toFixed(1)}`,
      `L ${railX.toFixed(1)} ${ty.toFixed(1)}`,
      `L ${(tx-12).toFixed(1)} ${ty.toFixed(1)}`,
      `L ${tx.toFixed(1)} ${ty.toFixed(1)}`
    ].join(" ");
    paths.push(`<path class="connector-path connector-trunk" data-link-id="${id}" d="${d}" marker-end="url(#cityArrowHead)"/>`);
  });
  svg.innerHTML=defs+paths.join("");
}

function bindLinkedHighlight(){
  const linked = $$('[data-link-id]');
  const setActive = (id, on) => {
    $$(`[data-link-id="${id}"]`).forEach(el=>el.classList.toggle('linked-active', on));
  };
  linked.forEach(el=>{
    const id=el.dataset.linkId;
    el.addEventListener('mouseenter', ()=>setActive(id, true));
    el.addEventListener('mouseleave', ()=>setActive(id, false));
    el.addEventListener('focus', ()=>setActive(id, true));
    el.addEventListener('blur', ()=>setActive(id, false));
  });
}

function bindDayScheduleSorting(){
  let dragging=null;
  const rows=$$('.minor-event[draggable="true"]');
  rows.forEach(row=>{
    row.addEventListener('dragstart',e=>{
      dragging={id:row.dataset.id,date:row.dataset.date,row};
      row.classList.add('dragging');
      if(e.dataTransfer){
        e.dataTransfer.effectAllowed='move';
        e.dataTransfer.setData('text/plain',row.dataset.id);
      }
    });
    row.addEventListener('dragend',()=>{
      row.classList.remove('dragging');
      $$('.day-single-list').forEach(x=>x.classList.remove('drag-over'));
      dragging=null;
    });
  });

  $$('.day-single-list').forEach(list=>{
    list.addEventListener('dragover',e=>{
      if(!dragging || dragging.date!==list.dataset.date) return;
      e.preventDefault();
      list.classList.add('drag-over');
      const target=e.target.closest('.minor-event');
      if(!target || target===dragging.row) return;
      const rect=target.getBoundingClientRect();
      if(e.clientY < rect.top + rect.height/2) list.insertBefore(dragging.row,target);
      else list.insertBefore(dragging.row,target.nextSibling);
    });
    list.addEventListener('dragleave',e=>{
      if(!list.contains(e.relatedTarget)) list.classList.remove('drag-over');
    });
    list.addEventListener('drop',e=>{
      if(!dragging || dragging.date!==list.dataset.date) return;
      e.preventDefault();
      const ids=Array.from(list.querySelectorAll('.minor-event')).map(x=>x.dataset.id);
      state.dayOrder[list.dataset.date]=ids;
      save();
      showToast('已保存当天日程顺序');
      renderMonth();
    });
  });

  $$('.order-btn').forEach(btn=>btn.onclick=e=>{
    e.stopPropagation();
    moveDayItem(btn.dataset.date,btn.dataset.id,Number(btn.dataset.move));
  });
}

function moveDayItem(date,id,direction){
  const items=sortDayItemsForDate(entriesForDate(date).filter(e=>e.type!=="trip"),date);
  const ids=items.map(e=>e.id);
  const from=ids.indexOf(id);
  const to=Math.max(0,Math.min(ids.length-1,from+direction));
  if(from<0 || from===to) return;
  [ids[from],ids[to]]=[ids[to],ids[from]];
  state.dayOrder[date]=ids;
  save();
  renderMonth();
}
function groupByStart(entries){
  const map={};
  entries.forEach(e=>(map[e.start] ||= []).push(e));
  return Object.entries(map).sort(([a],[b])=>a.localeCompare(b));
}

function renderItinerary(){
  const entries=filteredEntries().filter(e=>e.type!=="note").sort((a,b)=>a.start.localeCompare(b.start));
  if(!entries.length){ els.views.itinerary.innerHTML=$("#emptyTpl").innerHTML; return; }
  els.views.itinerary.innerHTML=`<div class="list-page">
    <div class="section-head"><div><h3>行程时间线</h3><p>行程和交通按开始日期排列。</p></div></div>
    <div class="timeline">${groupByStart(entries).map(([date,items])=>`
      <div class="timeline-day">
        <div class="timeline-date"><b>${parseDate(date).getDate()}日</b>${parseDate(date).toLocaleDateString("zh-CN",{month:"short",weekday:"short"})}</div>
        <div class="timeline-items">${items.map(itemCard).join("")}</div>
      </div>`).join("")}
    </div>
  </div>`;
  $$(".card-edit").forEach(b=>b.onclick=()=>openEdit(b.dataset.id));
}

function itemCard(e){
  const ps=entryPeriods(e);
  const range=e.type==="trip" && ps.length>1 ? ps.map(formatPeriod).join(" · ") : (e.start===e.end?fmtDate(e.start):`${fmtDate(e.start)} → ${fmtDate(e.end)}`);
  const transport=e.type==="transport" ? `
    <span class="badge">${modeIcon(e.transportMode)} ${esc(e.number||"未填写班次")}</span>
    <span class="badge">${esc(e.from||"?")} → ${esc(e.to||"?")}</span>
    <span class="badge status-${e.status}">${statusLabel(e.status)}</span>` : "";
  return `<div class="item-card">
    <div>
      <div class="item-title"><span>${e.type==="trip"?"📍":modeIcon(e.transportMode)}</span><span>${esc(e.title)}</span>${e.important?"⭐":""}</div>
      <div class="item-meta"><span class="badge">${range}</span>${e.location?`<span class="badge">📌 ${esc(e.location)}</span>`:""}${transport}${e.reminder?`<span class="badge">🔔 ${fmtDateTime(e.reminder)}</span>`:""}</div>
      ${e.note?`<div class="item-note">${esc(e.note)}</div>`:""}
    </div>
    <button class="card-edit" data-id="${e.id}">编辑</button>
  </div>`;
}

function renderNotes(){
  const entries=filteredEntries().filter(e=>e.type==="note").sort((a,b)=>b.start.localeCompare(a.start));
  if(!entries.length){ els.views.notes.innerHTML=$("#emptyTpl").innerHTML; return; }
  els.views.notes.innerHTML=`<div class="list-page">
    <div class="section-head"><div><h3>记事本日历</h3><p>按日期保存想法、清单、会议记录与旅行手记。</p></div></div>
    <div class="notes-grid">${entries.map(e=>`<button class="note-card card-edit" data-id="${e.id}">
      <div class="date">${fmtDate(e.start)} ${e.location?` · ${esc(e.location)}`:""}</div>
      <h4>${esc(e.title)} ${e.important?"⭐":""}</h4>
      <p>${esc(e.note || "暂无正文")}</p>
    </button>`).join("")}</div>
  </div>`;
  $$(".card-edit").forEach(b=>b.onclick=()=>openEdit(b.dataset.id));
}

function renderTransport(){
  const entries=filteredEntries().filter(e=>e.type==="transport").sort((a,b)=>(a.departTime||a.start).localeCompare(b.departTime||b.start));
  if(!entries.length){ els.views.transport.innerHTML=$("#emptyTpl").innerHTML; return; }
  els.views.transport.innerHTML=`<div class="list-page">
    <div class="section-head"><div><h3>交通信息</h3><p>集中维护航班、车次、出发到达信息与状态。</p></div></div>
    <table class="transport-table">
      <thead><tr><th>方式</th><th>班次</th><th>路线</th><th>出发</th><th>到达</th><th>状态</th><th></th></tr></thead>
      <tbody>${entries.map(e=>`<tr>
        <td><span class="transport-icon">${modeIcon(e.transportMode)}</span></td>
        <td><b>${esc(e.number||e.title)}</b></td>
        <td><span class="route">${esc(e.from||"?")} <span>→</span> ${esc(e.to||"?")}</span></td>
        <td>${fmtDateTime(e.departTime||`${e.start}T00:00`)}</td>
        <td>${e.arriveTime?fmtDateTime(e.arriveTime):"—"}</td>
        <td class="status-${e.status}">${statusLabel(e.status)}</td>
        <td><button class="card-edit" data-id="${e.id}">编辑</button></td>
      </tr>`).join("")}</tbody>
    </table>
  </div>`;
  $$(".card-edit").forEach(b=>b.onclick=()=>openEdit(b.dataset.id));
}

function periodRowHtml(start="", end=""){
  return `<div class="period-row" data-period-row>
    <input type="date" class="period-start" value="${escAttr(start)}" required />
    <span class="period-sep" aria-hidden="true">→</span>
    <input type="date" class="period-end" value="${escAttr(end||start)}" required />
    <button type="button" class="period-del" aria-label="删除该日期段">删除</button>
  </div>`;
}
function renderPeriodsEditor(periods=[]){
  const list=$("#tripPeriodsList");
  if(!list) return;
  if(!periods.length){
    list.innerHTML=`<div class="period-empty">还没有日期段，至少添加一段才能保存。</div>`;
  }else{
    list.innerHTML=periods.map(p=>periodRowHtml(p.start, p.end)).join("");
  }
  bindPeriodEditorActions();
}
function bindPeriodEditorActions(){
  $$("#tripPeriodsList .period-del").forEach(btn=>{
    btn.onclick=()=>{
      btn.closest(".period-row")?.remove();
      if(!$("#tripPeriodsList .period-row")) renderPeriodsEditor([]);
    };
  });
}
function addPeriodRow(start="", end=""){
  const list=$("#tripPeriodsList");
  if(!list) return;
  const empty=list.querySelector(".period-empty");
  if(empty) list.innerHTML="";
  const wrap=document.createElement("div");
  wrap.innerHTML=periodRowHtml(start, end);
  list.appendChild(wrap.firstElementChild);
  bindPeriodEditorActions();
}
function readPeriodsEditor(){
  return dedupePeriods($$("#tripPeriodsList .period-row").map(row=>{
    const start=row.querySelector(".period-start")?.value||"";
    const end=row.querySelector(".period-end")?.value||start;
    return {start, end:end || start};
  }));
}
function dedupePeriods(list){
  const seen=new Set();
  const out=[];
  list.forEach(p=>{
    if(!p.start) return;
    const key=`${p.start}|${p.end}`;
    if(seen.has(key)) return;
    seen.add(key);
    out.push({start:p.start, end:p.end||p.start});
  });
  return out.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
}

function syncTypeFields(){
  const radio = document.querySelector(`input[name="type"]:checked`);
  const type = radio ? radio.value : "trip";
  const isTrip = type === "trip";
  const isTransport = type === "transport";

  const periodsSec = $("#tripPeriodsSection");
  if(periodsSec) periodsSec.classList.toggle("hidden", !isTrip);

  const timelineSec = $("#tripTimelineSection");
  if(timelineSec) timelineSec.classList.toggle("hidden", !isTrip);

  const startLabel = $("#singleStartLabel");
  if(startLabel) startLabel.classList.toggle("hidden", isTrip);
  const endLabel = $("#singleEndLabel");
  if(endLabel) endLabel.classList.toggle("hidden", isTrip);

  if(els.transportFields) els.transportFields.classList.toggle("hidden", !isTransport);

  const help = $("#titleHelp");
  if(help){
    help.textContent = isTrip
      ? "城市驻留标题：留空会自动用「城市驻留 · 城市名」，也可以自己取一个名字。"
      : isTransport
        ? "交通记录建议写「高铁去杭州」之类的简短名称。"
        : "记事标题：给这条笔记起一个名字，方便日后搜索。";
  }
  prefillTransportTimes(type, $("#startDateInput")?.value);
}


function prefillTransportTimes(presetType, date, options={}){
  if(presetType !== "transport") return;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
  const baseDate = date || $("#startDateInput")?.value || isoLocalDate(now);
  const depInput = $("#departTimeInput");
  const arrInput = $("#arriveTimeInput");
  if(depInput && !depInput.value){
    depInput.value = options.departTime || `${baseDate}T${hhmm}`;
  }
  if(arrInput && !arrInput.value){
    if(options.arriveTime){
      arrInput.value = options.arriveTime;
    } else {
      const d = new Date(`${baseDate}T${hhmm}`);
      d.setHours(d.getHours() + 2);
      arrInput.value = `${baseDate}T${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
    }
  }
}


function openNew(date=isoLocalDate(new Date()), presetType="trip", options={}){
  els.form.reset();
  const titleDate=date && /\d{4}-\d{2}-\d{2}/.test(date)
    ? new Date(date+"T00:00:00").toLocaleDateString("zh-CN",{month:"long",day:"numeric"})
    : "";
  $("#dialogTitle").textContent="新建记录"+(titleDate?" · "+titleDate:"");
  $("#entryId").value="";
  $(`input[name="type"][value="${presetType}"]`).checked=true;
  $("#startDateInput").value=date;
  $("#endDateInput").value=date;
  $("#categoryInput").value=presetType==="note"?"life":"travel";
  els.deleteBtn.classList.add("hidden");
  const copyBtn=$("#copyBtn"); if(copyBtn) copyBtn.classList.add("hidden");
  const pi=$("#periodsInfo"); if(pi){ pi.classList.add("hidden"); pi.innerHTML=""; }
  renderPeriodsEditor([{start:date, end:date}]);
  renderNodeEditor([]);
  prefillTransportTimes(presetType, date, options);
  syncTypeFields();
  els.dialog.showModal();
  if(presetType==="transport") setTimeout(()=>$("#fromInput")?.focus(), 30);
}

function openEdit(id){
  const e=state.entries.find(x=>x.id===id);
  if(!e) return;
  $("#dialogTitle").textContent="编辑记录";
  $("#entryId").value=e.id;
  $(`input[name="type"][value="${e.type}"]`).checked=true;
  $("#titleInput").value=e.title||"";
  $("#startDateInput").value=e.start||"";
  $("#endDateInput").value=e.end||e.start||"";
  $("#locationInput").value=e.location||"";
  $("#categoryInput").value=e.category||"other";
  $("#noteInput").value=e.note||"";
  $("#reminderInput").value=e.reminder||"";
  $("#importantInput").checked=!!e.important;
  $("#transportModeInput").value=e.transportMode||"flight";
  $("#numberInput").value=e.number||"";
  $("#departTimeInput").value=e.departTime||"";
  $("#arriveTimeInput").value=e.arriveTime||"";
  $("#fromInput").value=e.from||"";
  $("#toInput").value=e.to||"";
  $("#statusInput").value=e.status||"planned";
  els.deleteBtn.classList.remove("hidden");
  const copyBtn=$("#copyBtn"); if(copyBtn) copyBtn.classList.remove("hidden");
  const periods=e.type==="trip" ? entryPeriods(e) : [];
  if(e.type==="trip"){
    renderPeriodsEditor(periods.length ? periods : [{start:e.start, end:e.end||e.start}]);
  }else{
    renderPeriodsEditor([]);
  }
  const pi=$("#periodsInfo"); if(pi){ pi.classList.add("hidden"); pi.innerHTML=""; }
  renderNodeEditor(e.type==="trip" ? getTripNodes(e) : []);
  syncTypeFields();
  els.dialog.showModal();
}
function handleSave(ev){
  ev.preventDefault();
  const type=$('input[name="type"]:checked').value;
  const id=$("#entryId").value || uid();
  const base={
    id,
    type,
    title:$("#titleInput").value.trim(),
    note:$("#noteInput").value,
    reminder:$("#reminderInput").value,
    important:$("#importantInput").checked,
    location:$("#locationInput").value.trim(),
    category:$("#categoryInput").value
  };
  if(type==="trip"){
    const periods=readPeriodsEditor();
    if(!periods.length){ showToast("请至少添加一个日期段"); return; }
    Object.assign(base,{ periods, start:periods[0].start, end:periods[periods.length-1].end });
  }else{
    Object.assign(base,{
      start:$("#startDateInput").value || isoLocalDate(new Date()),
      end:$("#endDateInput").value || ($("#startDateInput").value || isoLocalDate(new Date()))
    });
  }
  if(type==="transport"){
    Object.assign(base,{
      transportMode:$("#transportModeInput").value,
      number:$("#numberInput").value.trim(),
      departTime:$("#departTimeInput").value,
      arriveTime:$("#arriveTimeInput").value,
      from:$("#fromInput").value.trim(),
      to:$("#toInput").value.trim(),
      status:$("#statusInput").value
    });
  }
  const ix=state.entries.findIndex(e=>e.id===id);
  if(ix>=0){ state.entries[ix]={...state.entries[ix],...base}; }
  else state.entries.unshift(base);
  consolidateTripEntries();
  save();
  els.dialog.close();
  render();
  showToast(ix>=0 ? "已保存" : "已新建");
}

function exportJson(){
  const blob=new Blob([JSON.stringify({version:9,entries:state.entries,dayOrder:state.dayOrder},null,2)],{type:"application/json"});
  downloadBlob(blob, "旅记-"+isoLocalDate(new Date())+".json");
}
function exportICS(){
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//tour-calendar//zh//"];
  state.entries.forEach(e=>{
    if(e.type==="trip"){
      entryPeriods(e).forEach(p=>{
        lines.push("BEGIN:VEVENT");
        lines.push("UID:"+e.id+"@"+p.start);
        lines.push("DTSTART;VALUE=DATE:"+dateToICSDate(p.start));
        lines.push("DTEND;VALUE=DATE:"+dateToICSDate(addDays(parseDate(p.end),1).toISOString().slice(0,10)));
        lines.push("SUMMARY:"+icsEscape(customTitleOf(e) || displayCityName(e.location) || "驻留"));
        if(e.location) lines.push("LOCATION:"+icsEscape(e.location));
        if(e.note) lines.push("DESCRIPTION:"+icsEscape(e.note));
        lines.push("END:VEVENT");
      });
    }else{
      lines.push("BEGIN:VEVENT");
      lines.push("UID:"+e.id+"@"+(e.start||""));
      lines.push("DTSTART;VALUE=DATE:"+dateToICSDate(e.start));
      lines.push("DTEND;VALUE=DATE:"+dateToICSDate(addDays(parseDate(e.end||e.start),1).toISOString().slice(0,10)));
      lines.push("SUMMARY:"+icsEscape(e.title || (e.type==="transport"?(e.number||"交通"):"记事")));
      if(e.location) lines.push("LOCATION:"+icsEscape(e.location));
      if(e.note) lines.push("DESCRIPTION:"+icsEscape(e.note));
      lines.push("END:VEVENT");
    }
  });
  lines.push("END:VCALENDAR");
  downloadBlob(new Blob([lines.join(String.fromCharCode(13,10))],{type:"text/calendar"}),`旅记-${isoLocalDate(new Date())}.ics`);
}
function downloadBlob(blob,name){
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; a.click(); URL.revokeObjectURL(a.href);
}
function dateToICSDate(s){ return s.replaceAll("-",""); }
function dateTimeToICS(s){ return s.replace(/[-:]/g,"").replace(/\..*/,""); }
function icsEscape(s){ return String(s||"").replace(/[,;\\]/g, m => ({",":"\\,", ";":"\\;", "\\":"\\\\"})[m]); }
function importJson(file){
  const r=new FileReader();
  r.onload=()=>{
    try{
      const data=JSON.parse(r.result);
      if(data && Array.isArray(data.entries)){
        state.entries=data.entries;
        state.dayOrder=data.dayOrder||{};
        save();
        render();
        showToast("已导入");
      }
    }catch(e){ showToast("导入失败："+e.message); }
  };
  r.readAsText(file);
}
function requestNotifications(){
  if(!("Notification" in window)){ showToast("当前浏览器不支持通知"); return; }
  Notification.requestPermission().then(p=>{
    if(p==="granted"){ $("#notifyBtn").textContent="🔔 通知已开启"; showToast("已开启浏览器通知"); }
  });
}
function checkReminders(){
  const now=Date.now();
  state.entries.forEach(e=>{
    if(!e.reminder) return;
    const t=parseDate(e.reminder.slice(0,10)+"T"+e.reminder.slice(11,16)+":00").getTime();
    if(t<=now && t>now-30*24*3600*1000 && !state.notified.has(e.id)){
      state.notified.add(e.id);
      save();
      try{ new Notification("旅记提醒", {body:e.title||(e.type==="transport"?(e.number||"交通"):"记事")}); }catch(_){}
    }
  });
}

function bind(){
  // date controls
  $("#prevBtn").onclick=()=>{ state.cursor=new Date(state.cursor.getFullYear(),state.cursor.getMonth()-1,1); render(); };
  $("#nextBtn").onclick=()=>{ state.cursor=new Date(state.cursor.getFullYear(),state.cursor.getMonth()+1,1); render(); };
  $("#todayBtn").onclick=()=>{ state.cursor=new Date(); render(); };

  // sidebar
  $("#addBtn").onclick=()=>openNew();
  $("#quickAddBtn").onclick=()=>openNew();
  $("#notifyBtn").onclick=requestNotifications;
  $("#exportBtn").onclick=exportJson;
  $("#icsBtn").onclick=exportICS;
  $("#importFile").onchange=e=>e.target.files?.[0]&&importJson(e.target.files[0]);

  // search and view nav
  $("#searchInput").oninput=e=>{ state.query=e.target.value; render(); };
  $$("#viewNav .nav-btn").forEach(b=>b.onclick=()=>{state.view=b.dataset.view;render();});

  // 单选切换即时联动 type-fields 显隐
  $$('input[name="type"]').forEach(r=>{
    r.onchange = syncTypeFields;
    r.onclick = syncTypeFields;
  });

  // entry dialog helper buttons
  const addPeriodBtn=$("#addPeriodRowBtn"); if(addPeriodBtn) addPeriodBtn.onclick=()=>{ const existing=readPeriodsEditor(); const lastEnd=existing.length?existing[existing.length-1].end:$("#startDateInput").value||isoLocalDate(new Date()); const next=isoLocalDate(addDays(parseDate(lastEnd),1)); addPeriodRow(next, next); };
  const addNodeBtn=$("#addNodeBtn"); if(addNodeBtn) addNodeBtn.onclick=()=>addNodeEditorRow({date:$("#startDateInput").value||isoLocalDate(new Date())});

  // dialog close
  $("#closeDialogBtn").onclick=()=>els.dialog.close();
  $("#cancelBtn").onclick=()=>els.dialog.close();

  // day-detail dialog (v15+)
  const dayDetailDlg=$("#dayDetailDialog");
  if(dayDetailDlg){
    const dayDetailClose=()=>closeDayDetail();
    $("#closeDayDetailBtn").onclick=dayDetailClose;
    $("#dayDetailCloseBtn").onclick=dayDetailClose;
    const openDayDetailAdd=(kind)=>{
      if(!__activeDayDetailKey) return;
      const k=__activeDayDetailKey;
      closeDayDetail();
      let opts={};
      if(kind==="transport"){
        const n=new Date();
        opts.departTime=k+"T"+String(n.getHours()).padStart(2,"0")+":"+String(n.getMinutes()).padStart(2,"0");
      }
      openNew(k, kind, opts);
    };
    dayDetailDlg.addEventListener("click",e=>{
      const addBtn=e.target.closest("[data-day-detail-add]");
      if(addBtn){ e.stopPropagation(); openDayDetailAdd(addBtn.dataset.dayDetailAdd); return; }
      const editBtn=e.target.closest("[data-day-detail-edit]");
      if(editBtn){ e.stopPropagation(); const id=editBtn.dataset.dayDetailEdit; closeDayDetail(); openEdit(id); return; }
      if(e.target===dayDetailDlg) dayDetailClose();
    });
    dayDetailDlg.addEventListener("cancel",e=>{ e.preventDefault(); dayDetailClose(); });
  }

  // form submit
  els.form.addEventListener("submit",handleSave);

  // keyboard shortcuts
  document.addEventListener("keydown",e=>{
    const inField=e.target && e.target.matches && e.target.matches("input,textarea,select,[contenteditable]");
    const dialogOpen=els.dialog && els.dialog.open;
    if(dialogOpen){
      if((e.ctrlKey||e.metaKey) && (e.key==="s"||e.key==="S")){ e.preventDefault(); els.form.requestSubmit(); }
      return;
    }
    if((e.ctrlKey||e.metaKey) && !e.altKey && !e.shiftKey){
      if(e.key==="n"||e.key==="N"){ e.preventDefault(); openNew(); return; }
      if(e.key==="k"||e.key==="K"){ e.preventDefault(); const s=$("#searchInput"); s.focus(); s.select(); return; }
    }
    if(inField) return;
    if(e.ctrlKey||e.metaKey||e.altKey) return;
    switch(e.key){
      case "n": case "N": e.preventDefault(); openNew(); break;
      case "/": e.preventDefault(); const s=$("#searchInput"); s.focus(); s.select(); break;
      case "ArrowLeft": e.preventDefault(); $("#prevBtn").click(); break;
      case "ArrowRight": e.preventDefault(); $("#nextBtn").click(); break;
      case "t": case "T": e.preventDefault(); $("#todayBtn").click(); break;
    }
  });

  // month picker
  const monthPicker=$("#monthPicker");
  if(monthPicker){
    const today=new Date();
    monthPicker.value=isoLocalDate(today).slice(0,7);
    monthPicker.addEventListener("change",e=>{
      const v=e.target.value;
      if(!v) return;
      const [y,m]=v.split("-").map(Number);
      state.cursor=new Date(y, m-1, 1);
      render();
    });
  }

  // notifications periodic check
  checkReminders();
  setInterval(checkReminders, 60000);
}

// entry point
function initApp(){
  load();      // load() 已经把 state.entries / state.dayOrder 直接写到 state 上
  bind();
  render();
}

if(document.readyState==="loading"){
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}

if("serviceWorker" in navigator){
  window.addEventListener("load", ()=>{ navigator.serviceWorker.register("./sw.js").catch(()=>{}); });
}
