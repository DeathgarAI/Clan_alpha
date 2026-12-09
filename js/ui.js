"use strict";
/* ============================ ИНТЕРФЕЙС ============================ */
const D={};
function markAll(){["status","ruler","obj","people","craft","tech","world","rod","settle","tabs"].forEach(k=>D[k]=1)}
const chronVisible=()=>window.innerWidth>1280||(S&&S.ui.tab==="log");
let pointerHeld=false,lastDecisionKey="";
document.addEventListener("pointerdown",()=>pointerHeld=true);
document.addEventListener("pointerup",()=>pointerHeld=false);
document.addEventListener("pointercancel",()=>pointerHeld=false);
function appendLogNode(e){
 const list=$("logList");if(!list)return;
 if(S.ui.logFilter!=="all"&&e.cat!==S.ui.logFilter)return;
 const d=document.createElement("div");d.className="log-entry c-"+e.cat;
 d.innerHTML=`<span class="li">${e.icon}</span><span><span class="lt">Год ${e.y} · ${SEASONS[e.s]}</span>${e.html}</span>`;
 list.prepend(d);while(list.children.length>200)list.lastChild.remove();
}
function rebuildLog(){const l=$("logList");l.innerHTML="";const f=S.ui.logFilter;const arr=S.log.filter(e=>f==="all"||e.cat===f).slice(-120);for(let i=arr.length-1;i>=0;i--){const e=arr[i];const d=document.createElement("div");d.className="log-entry c-"+e.cat;d.style.animation="none";d.innerHTML=`<span class="li">${e.icon}</span><span><span class="lt">Год ${e.y} · ${SEASONS[e.s]}</span>${e.html}</span>`;l.append(d)}}
function renderAll(){if(!S)return;renderStatus();renderRuler();renderMini();renderObjs();if(D.tabs){renderTabs();D.tabs=0}renderDecision();renderPanel(false)}
function renderStatus(){
 const f=foodUnits(),trend=S.trend.food||0,house=popTotal(),cap=housingCap(),idle=assigned();
 $("hSet").textContent=S.setName;
 $("eraBadge").innerHTML=`${ERAS[S.era][1]} ${ERAS[S.era][0]}`;
 $("stageBadge").innerHTML=`${STAGES[Math.min(S.stage,10)][2]} ${S.stage<STAGES.length?STAGES[S.stage][0]:"Предел-"+(S.stage-10)}`;
 $("dateTxt").innerHTML=`Год ${Math.floor(S.tick/4)+1} · ${SEASON_I[S.tick%4]} ${SEASONS[S.tick%4]}`;
 const stabCls=S.stability>55?"m-ok":S.stability>30?"m-warn":"m-bad";
 let quick="";
 Object.keys(S.seen).filter(k=>RES[k]&&RES[k][3]!=="food"&&stock(k)>=1).sort((a,b)=>stock(b)-stock(a)).slice(0,6).forEach(k=>{quick+=`<span class="stat" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}">${RES[k][1]} <b>${fmt(stock(k))}</b></span>`});
 $("status").innerHTML=`
 <span class="stat" data-tip="Под властью с вассалами: ${fmt(realmPop())}">👥 <b>${fmt(popTotal())}</b><span class="hint">${S.demo.a+alive().filter(p=>age(p)>=12&&age(p)<70).length} раб.</span></span>
 <span class="stat" data-tip="Потребность ${(S.trend.need||0).toFixed(1)}/сез · производство ${(S.trend.foodIn||0).toFixed(1)} · порча ${(S.trend.spoil||0).toFixed(1)}">🍖 <b>${fmt(f)}</b><span class="${trend>=0?"trend-up":"trend-down"}">${fmt1(trend)}</span></span>
 <span class="stat" data-tip="Народ множит мудрость: ×${knMult().toFixed(2)}">📚 <b>${fmt(S.knowledge)}</b><span class="trend-up">${fmt1(S.trend.kn||0)}</span></span>
 <span class="stat" data-tip="Ниже 30 — ропот и бунт">⚖️ <span class="meter ${stabCls}"><i style="width:${S.stability}%"></i></span><b>${Math.round(S.stability)}</b></span>
 <span class="stat ${house>cap?"bad":""}" data-tip="Жильё ${fmt(house)}/${fmt(cap)}">🏠 <b>${fmt(house)}/${fmt(cap)}</b></span>
 <span class="stat" data-tip="Мощь / оборона. Война даёт воинам ×2.5 опыта">⚔️ <b>${militaryPower().toFixed(1)}/${defensePower().toFixed(1)}</b>${warHeat()>1?' <span class="bad">🔥</span>':""}</span>
 <span class="stat" data-tip="Праздные: ${idle.abstractFree} безымянных, ${idle.namedIdle} жителей">💤 <b>${idle.abstractFree+idle.namedIdle}</b></span>${quick}`;
}
function renderRuler(){
 const r=ruler(),el=$("rulerCard");
 if(!r){el.innerHTML=`<div class="hint">Трон пуст…</div>`;return}
 const a=age(r),sp=spouseOf(r),kids=kidsOf(r.id),reign=Math.floor(S.tick/4)-S.reignStart+1,dyn=rulingDyn();
 const hCls=r.health>60?"m-ok":r.health>30?"m-warn":"m-bad";
 const heir=heirCandidates()[0];
 el.innerHTML=`
 <div class="r-top"><div class="portrait">${esc(r.name[0]||"?")}</div>
 <div><div class="r-name">${esc(r.name)}</div><div class="hint">${S.stage<STAGES.length?STAGES[S.stage][1]:"Владыка Предела"} · ${a} лет · правит ${reign} г.</div>
 ${dyn?`<span class="tag" style="color:${dyn.color};border-color:${dyn.color}">🏛️ ${dyn.name}</span>`:`<span class="tag">Безымянный род</span>`}</div></div>
 <div class="kv"><span>❤️ Здоровье</span><span class="meter ${hCls}" style="width:110px"><i style="width:${r.health}%"></i></span></div>
 <div class="kv"><span>👑 Правление</span><b class="mono">ур. ${lvl(r,"rule")}</b></div>
 <div class="kv"><span>💞 Супруг(а)</span><span>${sp&&sp.alive?esc(sp.name)+", "+age(sp)+" л.":"<span class='warn'>нет</span>"}</span></div>
 <div class="kv"><span>👶 Дети</span><span>${kids.length?kids.map(k=>esc(k.name)+" ("+age(k)+")").join(", "):"<span class='warn'>нет</span>"}</span></div>
 <div class="traits">${r.traits.map(t=>`<span class="chip" data-tip="${TRAITS[t][1]}">${TRAITS[t][0]}</span>`).join("")}</div>
 ${heir?`<div class="hint" style="margin-top:9px">👑 Наследник из рода: <b>${esc(heir.name)}</b>${age(heir)<16?" — регентство":""}</div>`:(a>38?`<div class="heir-warn">⚠ В роду нет наследника! Трон уйдёт чужому роду или летопись оборвётся.</div>`:`<div class="hint warn" style="margin-top:9px">Роду нужен наследник.</div>`)}
 ${S.flags.regent?`<div class="hint warn" style="margin-top:6px">⚠ Регентство: −15% производству</div>`:""}`;
}
function renderMini(){const r=ruler();if(!r)return;const h=heirCandidates()[0];$("miniRuler").innerHTML=`<b class="serif" style="color:var(--acc1)">${esc(r.name)}</b><span>${age(r)} лет</span><span>❤️ ${Math.round(r.health)}</span><span>${h?"👑 "+esc(h.name):"<span class='bad'>нет наследника</span>"}</span><span class="hint">${objDesc(S.objIndex).t}</span>`}
function renderObjs(){
 let html=`<div class="sect" style="margin-top:0">🎯 Путь рода</div>`;
 for(let i=S.objIndex;i<S.objIndex+2;i++){const o=objDesc(i);const[cur,max]=o.p();const pct=clamp(cur/max*100,0,100);
  html+=`<div class="obj ${i>S.objIndex?"next":""}"><div class="obj-t"><span>${o.icon}</span><span>${o.t}</span></div><div class="hint">${o.d}</div><div class="meter"><i style="width:${pct}%"></i></div><div class="hint mono" style="margin-top:3px">${fmt(cur)} / ${fmt(max)}${o.rw&&o.rw.kn?" · +"+o.rw.kn+" 📚":""}</div></div>`}
 $("objCard").innerHTML=html;
}
const TABS=[["settle","🏕️ Поселение"],["people","👥 Народ"],["craft","⚒️ Мастерская"],["tech","📚 Знания"],["world","🌍 Мир"],["rod","🏛️ Род"]];
function renderTabs(){
 let html=TABS.map(([id,n])=>`<button class="tab ${S.ui.tab===id?"sel":""}" data-a="tab" data-id="${id}">${n}</button>`).join("");
 if(window.innerWidth<=1280){const u=S.ui.unread||0;html+=`<button class="tab ${S.ui.tab==="log"?"sel":""}" data-a="tab" data-id="log">🕯️ Летопись${u?`<span class="nbadge">${u>99?"99+":u}</span>`:""}</button>`}
 $("tabs").innerHTML=html;
}
function renderDecision(){
 const key=S.pendingDecision?S.pendingDecision.eid+JSON.stringify(S.pendingDecision.vars||{}):"";
 if(key===lastDecisionKey)return;lastDecisionKey=key;
 const el=$("decision");
 if(!S.pendingDecision){el.innerHTML="";return}
 const ev=EVENTS.find(e=>e.id===S.pendingDecision.eid);if(!ev){el.innerHTML="";return}
 const vars=S.pendingDecision.vars||{};
 el.innerHTML=`<div class="decision"><div class="timefreeze">⏸ ВРЕМЯ ЗАМЕРЛО — ТРЕБУЕТСЯ РЕШЕНИЕ</div><h3>${ev.icon} ${ev.title}</h3><p>${ev.text(vars)}</p><div class="dec-choices">${ev.ch.map((c,i)=>`<button class="btn ${i===0?"btn-p":""}" data-a="choice" data-i="${i}">${c.t}<small>${c.h}</small></button>`).join("")}</div></div>`;
}
function renderPanel(force){
 const t=S.ui.tab,key=t==="log"?"tabs":t;
 if(!force&&!D[key])return;
 const ae=document.activeElement;
 if(!force&&(pointerHeld||(ae&&ae.tagName==="SELECT"&&$("panel").contains(ae))))return;
 D[key]=0;rescueNodes();
 const p=$("panel");
 if(t==="settle")p.innerHTML=viewSettle();
 else if(t==="people")p.innerHTML=viewPeople();
 else if(t==="craft")p.innerHTML=viewCraft();
 else if(t==="tech")p.innerHTML=viewTech();
 else if(t==="world")p.innerHTML=viewWorld();
 else if(t==="rod")p.innerHTML=`<div id="rodTop"></div>`+viewRod();
 else if(t==="log"){p.innerHTML=`<div id="logDock"></div>`;S.ui.unread=0;renderTabs()}
 mountNodes();hideTip();
}
function rescueNodes(){
 const rc=$("rulerCard"),oc=$("objCard"),ch=$("chronicle");
 if(rc&&rc.parentElement.id!=="leftHome")$("leftHome").append(rc);
 if(oc&&oc.parentElement.id!=="leftHome")$("leftHome").append(oc);
 if(ch&&ch.parentElement.id!=="chronHome")$("chronHome").append(ch);
}
function mountNodes(){
 if(window.innerWidth<=920&&S.ui.tab==="rod"){const d=$("rodTop");if(d){d.style.display="flex";d.style.flexDirection="column";d.style.gap="12px";d.style.marginBottom="14px";d.append($("rulerCard"));d.append($("objCard"))}}
 if(window.innerWidth<=1280&&S.ui.tab==="log"){const d=$("logDock");if(d){d.style.height="calc(100vh - 250px)";d.style.display="flex";d.style.flexDirection="column";d.append($("chronicle"));$("chronicle").style.flex="1";rebuildLog()}}
}
function layout(){renderTabs();renderPanel(true)}
function resChips(cost){return Object.keys(cost).map(k=>`<span class="chip ${stock(k)<cost[k]?"lack":""}" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}">${RES[k][1]} ${fmt(stock(k))}/${cost[k]}</span>`).join("")}
function viewSettle(){
 let html=`<div class="sect" style="margin-top:0">${STAGES[Math.min(S.stage,10)][2]} ${esc(S.setName)}</div>
 <p class="hint">${S.stage<STAGES.length?STAGES[S.stage][0]:"Держава Предела"} · регион «${REGIONS[Math.min(S.world.region,REGIONS.length-1)]||"Предел-"+S.world.region}» · под властью ${fmt(realmPop())} душ · престиж ${Math.round(prestige())}</p>`;
 if(S.proclaimReady)html+=`<div class="proclaim-banner"><button class="btn btn-p" data-a="proclaimOpen">👑 Провозгласить: ${nextStageName()}!</button></div>`;
 if(bcount("launchpad")>0){const note=S.launched?"Ковчег уже у звёзд":S.voyage>0?"Ковчег в пути ("+S.voyage+" сез.)":stock("ark")>=1?"Ковчег готов":"Нужен Ковчег";
  html+=`<div class="card" style="margin:10px 0;border-color:var(--acc2)"><b>🌠 Космодром</b> <span class="hint">${note}</span> <button class="btn btn-p btn-s" data-a="launch" ${S.launched||S.voyage>0||stock("ark")<1?"disabled":""}>🛸 Запустить Ковчег</button></div>`}
 html+=`<div class="sect">⚖️ Баланс сезона</div><table class="prod-table">
 <tr><td>🍖 Производство пищи</td><td class="ok">+${(S.trend.foodIn||0).toFixed(1)}</td></tr>
 <tr><td>🍽️ Потребление</td><td class="bad">−${(S.trend.need||0).toFixed(1)}</td></tr>
 <tr><td>🦠 Порча</td><td class="bad">−${(S.trend.spoil||0).toFixed(1)}</td></tr>
 <tr><td><b>Итог пищи</b></td><td class="${(S.trend.food||0)>=0?"ok":"bad"}"><b>${fmt1(S.trend.food||0)}</b></td></tr>
 <tr><td>📚 Знания (народ ×${knMult().toFixed(2)})</td><td class="inf">+${(S.trend.kn||0).toFixed(2)}</td></tr></table>
 <div class="sect">📦 Запасы</div><div class="grid-res">`;
 Object.keys(S.seen).filter(k=>RES[k]).sort((a,b)=>(RES[a][3]==="food"?0:1)-(RES[b][3]==="food"?0:1)||stock(b)-stock(a)).forEach(k=>{html+=`<div class="res-chip" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}${RES[k][3]==="food"?"<br>Сытость ×"+RES[k][4]+" · порча "+RES[k][3]+"%/сез":""}"><span class="ri">${RES[k][1]}</span><span>${RES[k][0]}</span><b>${fmt(stock(k))}</b></div>`});
 html+=`</div><div class="sect">🏗️ Строения</div>`;
 if(S.queue.length)html+=S.queue.map((q,i)=>{const b=BUILDINGS[q.id];const pct=clamp((1-q.left/b.time)*100,0,100);return`<div class="queue-item">${b.i} <b>${b.n}</b><span class="meter"><i style="width:${pct}%"></i></span><span class="mono hint">${Math.max(0,q.left).toFixed(1)} сез.</span>${i===0?`<button class="btn btn-s" data-a="cancelBuild" data-i="${i}">✕</button>`:""}</div>`}).join("");
 html+=`<div class="grid-cards">`;
 for(const id in BUILDINGS){const b=BUILDINGS[id],un=!b.t||has(b.t);
  if(!un&&TECHS.find(t=>t[0]===b.t)[2]>S.era+1)continue;
  const cnt=bcount(id),maxed=cnt>=b.max,afford=canPay(b.cost);
  html+=`<div class="bld-card ${un?"":"locked"}"><div class="rec-head"><span class="ri">${b.i}</span>${b.n} ${cnt?`<span class="tag">×${cnt}</span>`:""}</div><div class="hint" style="margin-bottom:7px">${b.d} · ${b.time} сез.</div>
  ${un?`<div class="chain">${resChips(b.cost)}</div><button class="btn btn-s ${afford&&!maxed&&S.queue.length<3?"btn-p":""}" data-a="build" data-id="${id}" ${!afford||maxed||S.queue.length>=3?"disabled":""}>${maxed?"Предел":S.queue.length>=3?"Очередь полна":"Построить"}</button>`:`<div class="lockline">🔒 ${TECHS.find(t=>t[0]===b.t)[1]}</div>`}</div>`}
 return html+`</div>`;
}
function evoChip(p,sk){
 const ev=SKILLS[sk][2];if(!ev)return"";
 const et=SKILLS[sk][3];
 if(!has(et)){const t=TECHS.find(x=>x[0]===et);return`<span class="hint" data-tip="Эволюция: уровень ${EVOLVE_LVL} + знание «${t?t[1]:""}»">🧬 🔒 ${lvl(p,sk)}/${EVOLVE_LVL}</span>`}
 if(lvl(p,sk)>=EVOLVE_LVL&&lvl(p,ev)<1)return"";
 return`<span class="hint" data-tip="До эволюции в «${SKILLS[ev][0]}»">🧬 ${Math.min(lvl(p,sk),EVOLVE_LVL)}/${EVOLVE_LVL}</span>`;
}
function viewPeople(){
 const idle=assigned();
 let html=`<div class="sect" style="margin-top:0">👥 Народ — ${fmt(popTotal())} душ</div>
 <p class="hint">Наследие случайно: <b>0–50%</b>${has("genetics")?" (генетика: 15–60%)":""}. Ребёнок-ученик получает <b>30%</b> опыта учителя, учитель копит на 30% медленнее. С 70 лет наставники отдают <b>50%</b> своего опыта. Эволюция профессии — на <b>${EVOLVE_LVL}</b>-м уровне, с нуля.</p>
 <div style="display:flex;gap:8px;margin:10px 0;flex-wrap:wrap"><button class="btn btn-s" data-a="distribute">🧭 Распределить разумно</button><span class="hint">Праздных: ${idle.abstractFree+idle.namedIdle}</span>${warHeat()>1?'<span class="chip bad">⚔️ война: воины ×2.5 опыта</span>':""}</div>`;
 for(const j in JOBS){
  if(!jobUnlocked(j))continue;
  const def=JOBS[j],w=workersOf(j);
  let out="";
  if(j==="miner"){const y=minerYields();out=Object.keys(y).map(k=>RES[k][1]+(y[k]*w.count).toFixed(1)).join(" ")}
  else{const y=def.y(S.tick%4);out=Object.keys(y).map(k=>RES[k][1]+(y[k]*w.count*(1+w.avg*.08)*toolMult(j)).toFixed(1)).join(" ")}
  if(def.kn)out+=" 📚"+(def.kn*w.count*(1+w.avg*.08)).toFixed(1);
  if(j==="warrior")out="⚔️ мощь "+militaryPower().toFixed(1)+(warHeat()>1?" 🔥":"");
  if(j==="craft"||j==="smelter"||j==="engineer")out=(def.note||"")+" · ур. "+w.avg.toFixed(1);
  if(j==="builder")out=S.queue.length?"🏗️ "+BUILDINGS[S.queue[0].id].n:"ждёт заказов";
  if(j==="healer")out="🌿 лечит "+w.count*3;
  const mentors=alive().filter(p=>p.job===j&&age(p)>=70).length;
  html+=`<div class="job-row"><span class="ji">${def.i}</span><span class="job-name">${def.n}</span><span class="job-out">${out||"—"}</span>
  ${w.named.length?`<span class="hint" data-tip="${w.named.map(p=>esc(p.name)+" (ур."+jlvl(p,j)+")").join(", ")}">👤${w.named.length}</span>`:""}
  ${mentors?`<span class="hint ok" data-tip="Наставники 70+ передают 50% опыта">🕯️${mentors}</span>`:""}
  <span class="stepper"><button data-a="jobMinus" data-id="${j}" ${(S.jobs[j]||0)<=0?"disabled":""}>−</button><b>${S.jobs[j]||0}</b><button data-a="jobPlus" data-id="${j}" ${idle.abstractFree<=0?"disabled":""}>+</button></span></div>`;
 }
 html+=`<div class="sect">👥 Именованные жители</div><div class="grid-cards">`;
 alive().slice().sort((a,b)=>(b.id===S.rulerId?1:0)-(a.id===S.rulerId?1:0)).forEach(p=>{
  const a=age(p),isR=p.id===S.rulerId;
  const top=Object.keys(p.sk).filter(k=>p.sk[k]>=12).sort((x,y)=>p.sk[y]-p.sk[x]).slice(0,3);
  const dyn=p.dyn!=null?S.dyn.find(d=>d.id===p.dyn):null;
  const jobOpts=Object.keys(JOBS).filter(jobUnlocked).map(j=>`<option value="${j}" ${p.job===j?"selected":""}>${JOBS[j].n}</option>`).join("");
  let evo="";
  for(const sk in SKILLS){const ev=SKILLS[sk][2],et=SKILLS[sk][3];
   if(ev&&et&&has(et)&&lvl(p,sk)>=EVOLVE_LVL&&lvl(p,ev)<1){evo=`<button class="btn btn-g btn-s" data-a="evolve" data-id="${p.id}" data-sk="${sk}" style="margin-top:7px">🧬 ${SKILLS[sk][0]} → ${SKILLS[ev][0]}</button>`;break}}
  const sp=spouseOf(p);
  html+=`<div class="person-card"><div class="p-head"><div class="p-ava">${esc(p.name[0])}</div><div><b>${isR?"👑 ":p.sex==="m"?"♂ ":"♀ "}${esc(p.name)}</b><div class="hint">${a} лет ${a>=70?"· наставник":a<12?"· ребёнок":""} ${dyn?`· <span style="color:${dyn.color}">${dyn.name}</span>`:""}</div></div></div>
  ${p.inheritShare!=null&&a<16?`<div class="hint">🧬 наследие ${Math.round(p.inheritShare*100)}%</div>`:""}
  ${sp&&sp.alive?`<div class="hint">💞 ${esc(sp.name)}</div>`:""}
  ${top.map(sk=>`<div class="skillbar"><span data-tip="Опыт ${Math.round(p.sk[sk])}">${SKILLS[sk][1]} ${SKILLS[sk][0]}</span><span class="meter"><i style="width:${clamp(lvl(p,sk)/10,0,100)}%"></i></span><b>${lvl(p,sk)}</b>${evoChip(p,sk)}</div>`).join("")||`<div class="hint">Навыки ещё спят</div>`}
  <div class="traits">${p.traits.map(t=>`<span class="chip" data-tip="${TRAITS[t][1]}">${TRAITS[t][0]}</span>`).join("")}
  ${p.apprenticeOf!=null?`<span class="chip inf" data-tip="Ребёнок-ученик: 30% опыта учителя">🎓 ${esc(p.mentorName||"")}</span>`:""}
  ${p.childApprentice!=null?`<span class="chip warn" data-tip="Учитель отдаёт 30% опыта ребёнку, сам копит медленнее">🧒 ученик</span>`:""}
  ${a>=70&&p.job?`<span class="chip ok" data-tip="Наставник: 50% опыта идёт следующему поколению">🕯️ наставник${p.apprenticeName?" → "+esc(p.apprenticeName):""}</span>`:""}
  ${p.leftRod?`<span class="chip" data-tip="Покинул основной род — не претендует на престол">🌿 свой род</span>`:""}</div>
  ${isR?`<div class="hint gold" style="margin-top:7px">Правит родом</div>`:a>=12&&a<70?`<select data-ch="job" data-id="${p.id}" style="margin-top:7px"><option value="">— без дела —</option>${jobOpts}</select>`:""}
  ${evo}${p.health<50?`<div class="hint bad" style="margin-top:5px">❤️ ${Math.round(p.health)} — слаб</div>`:""}</div>`;
 });
 html+=`</div>`;
 if(popTotal()>alive().length)html+=`<p class="hint" style="margin-top:10px">…и ещё ${fmt(popTotal()-alive().length)} безымянных душ (ур. эпохи ${eraAvg()}). Рода распределяют их по специализациям.</p>`;
 return html;
}
function viewCraft(){
 const cats=["Инструменты","Материалы","Пища","Оружие","Машины","Космос"];
 let html=`<div class="sect" style="margin-top:0">⚒️ Мастерская — честные цепочки</div><p class="hint">Авто-производство включается при постройке нужного здания.</p>`;
 cats.forEach(cat=>{
  const rs=RECIPES.filter(r=>{if(r.cat!==cat)return false;if(recUnlocked(r)||!r.t)return true;const t=TECHS.find(x=>x[0]===r.t);return t&&t[2]<=S.era+1});
  if(!rs.length)return;
  html+=`<div class="sect">${cat}</div><div class="grid-cards">`;
  rs.forEach(r=>{const un=recUnlocked(r),afford=canPay(r.in),out=RES[r.o],autoOk=r.auto&&bcount(r.auto)>0,t=r.t?TECHS.find(x=>x[0]===r.t):null;
   html+=`<div class="rec-card ${un?"":"locked"}" data-tip="<b>${out[0]}</b><br>${r.d}<br><i>${out[5]}</i>"><div class="rec-head"><span class="ri">${out[1]}</span>${out[0]}${r.q>1?` <span class="tag">×${r.q}</span>`:""}${stock(r.o)>=1?`<span class="hint mono" style="margin-left:auto">есть ${fmt(stock(r.o))}</span>`:""}</div>
   <div class="chain">${resChips(r.in)}<span class="arr">→</span><span class="chip">${out[1]} ${r.q}</span></div>
   ${un?`<div class="rec-actions"><button class="btn btn-s ${afford?"btn-p":""}" data-a="craft" data-id="${r.o}" data-n="1" ${afford?"":"disabled"}>Создать</button><button class="btn btn-s" data-a="craft" data-id="${r.o}" data-n="5" ${afford?"":"disabled"}>×5</button>
   ${r.auto?`<label class="auto-t" data-tip="${autoOk?"Авто ("+BUILDINGS[r.auto].n+")":"Постройте: "+BUILDINGS[r.auto].n}"><input type="checkbox" data-ch="auto" data-id="${r.o}" ${S.auto[r.o]?"checked":""} ${autoOk?"":"disabled"}> авто</label>`:""}</div>`:`<div class="lockline">🔒 ${t?t[1]:""}${r.need&&!bcount(r.need)?" · "+BUILDINGS[r.need].n:""}</div>`}</div>`});
  html+=`</div>`});
 return html;
}
function viewTech(){
 let html=`<div class="sect" style="margin-top:0">📚 Знания</div><p class="hint">Знания рождаются у очага и от числа душ: народ даёт <b>×${knMult().toFixed(2)}</b>. Каменные истины зреют веками — сменится 10–20 поколений, прежде чем родится новая эпоха. Соседи учатся по тем же законам.</p>`;
 if(S.research){const t=TECHS.find(x=>x[0]===S.research),prog=S.resProg[S.research]||0,pct=clamp(prog/t[3]*100,0,100),left=Math.max(0,(t[3]-prog)/Math.max(.1,S.trend.kn||.1));
  html+=`<div class="card" style="border-color:var(--acc1);margin-top:10px"><b>${t[1]}</b> <span class="hint">${t[5]}</span><div class="meter" style="margin:8px 0"><i style="width:${pct}%"></i></div>
  <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="mono hint">${fmt(Math.round(prog))}/${fmt(t[3])} · ≈${Math.ceil(left)} сез.</span><button class="btn btn-s" data-a="pour" ${S.knowledge<1?"disabled":""}>⚡ Ускорить (${fmt(S.knowledge)} 📚)</button></div></div>`}
 else html+=`<p class="hint" style="margin-top:8px">Исследование не выбрано — запас ${fmt(S.knowledge)} 📚.</p>`;
 for(let e=0;e<=Math.min(11,S.era+1);e++){
  html+=`<div class="sect">${ERAS[e][1]} ${ERAS[e][0]} ${e>S.era?"<span class='hint'>(впереди)</span>":""}</div><div class="grid-cards">`;
  TECHS.filter(t=>t[2]===e).forEach(t=>{const[id,n,era,cost,req,desc]=t,known=has(id),active=S.research===id,reqOk=!req||has(req),prog=S.resProg[id]||0;
   html+=`<div class="tech-card ${known?"known":""} ${active?"active":""} ${!known&&!reqOk?"locked":""}" data-tip="<b>${n}</b><br>${desc}${req&&!known?"<br>Требует: "+TECHS.find(x=>x[0]===req)[1]:""}"><b style="font-size:13px">${n}</b><div class="hint" style="margin:3px 0 6px">${desc}</div>
   ${known?`<span class="tag" style="color:var(--ok)">изучено</span>`:!reqOk?`<div class="lockline">🔒 ${TECHS.find(x=>x[0]===req)[1]}</div>`:cost===0?`<span class="tag">дар предков</span>`:`<div style="display:flex;align-items:center;gap:8px"><span class="tech-cost">📚 ${fmt(cost)}${prog>0?" ("+fmt(Math.round(prog))+")":""}</span><button class="btn btn-s ${active?"":"btn-p"}" data-a="research" data-id="${id}" ${active?"disabled":""}>${active?"Изучается…":"Изучать"}</button></div>`}</div>`});
  html+=`</div>`}
 return html;
}
function worldSVG(){
 const cx=230,cy=160,rings=[62,102,142];
 let svg=`<svg viewBox="0 0 460 320" role="img" aria-label="Карта региона"><defs><radialGradient id="coreG"><stop offset="0%" stop-color="var(--acc1)"/><stop offset="100%" stop-color="var(--acc2)"/></radialGradient></defs>`;
 rings.forEach(r=>svg+=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--line)" stroke-dasharray="3 6"/>`);
 S.world.ents.forEach(e=>{
  const R=rings[(e.dist-1)%3],x=cx+Math.cos(e.angle)*R,y=cy+Math.sin(e.angle)*R*.82;
  const sub=["conquered","assimilated","vassal"].includes(e.status);
  const col=e.status==="war"?"var(--bad)":sub?"var(--ok)":e.status==="ally"?"#8fd6a0":e.status==="trade"?"var(--inf)":e.status==="wild"?"var(--dim)":"var(--warn)";
  if(e.status==="trade"||sub||e.status==="ally")svg+=`<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${col}" stroke-width="1" stroke-dasharray="4 4" opacity=".55"><animate attributeName="stroke-dashoffset" from="8" to="0" dur="1.2s" repeatCount="indefinite"/></line>`;
  const rr=8+Math.min(9,Math.sqrt(e.pop)/7),sel=S.ui.selEnt===e.id,icon=e.status==="wild"?"❔":STAGES[Math.min(e.stage,10)][2];
  svg+=`<g class="ent-node" data-a="selEnt" data-id="${e.id}">${sel?`<circle cx="${x}" cy="${y}" r="${rr+5}" fill="none" stroke="var(--acc2)" stroke-width="2"/>`:""}
  ${e.status==="war"?`<circle cx="${x}" cy="${y}" r="${rr+4}" fill="none" stroke="var(--bad)"><animate attributeName="r" values="${rr+2};${rr+8};${rr+2}" dur="1.4s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;.2;1" dur="1.4s" repeatCount="indefinite"/></circle>`:""}
  <circle class="main" cx="${x}" cy="${y}" r="${rr}" fill="rgba(0,0,0,.5)" stroke="${col}" stroke-width="2"/><text x="${x}" y="${y+4}" text-anchor="middle" font-size="11">${icon}</text>
  <text x="${x}" y="${y+rr+12}" text-anchor="middle" font-size="8.5" fill="var(--muted)">${e.status==="wild"?"???":esc(e.name.slice(0,16))}</text></g>`});
 svg+=`<circle cx="${cx}" cy="${cy}" r="20" fill="none" stroke="var(--acc1)" opacity=".6"><animate attributeName="r" values="18;26;18" dur="3s" repeatCount="indefinite"/><animate attributeName="opacity" values=".6;.1;.6" dur="3s" repeatCount="indefinite"/></circle>
 <circle cx="${cx}" cy="${cy}" r="15" fill="url(#coreG)"/><text x="${cx}" y="${cy+5}" text-anchor="middle" font-size="13">👑</text><text x="${cx}" y="${cy+30}" text-anchor="middle" font-size="9.5" fill="var(--ink)" font-weight="bold">${esc(S.setName.slice(0,20))}</text></svg>`;
 return svg;
}
const AI_STRAT={food:["🍖","Кормить народ"],learn:["📚","Учиться"],arm:["⚔️","Копить воинов"],grow:["🏗️","Расти"],calm:["🕊️","Успокоить народ"]};
function viewWorld(){
 const sub=submitted().length,tot=S.world.ents.length;
 let html=`<div class="sect" style="margin-top:0">🌍 ${REGIONS[Math.min(S.world.region,REGIONS.length-1)]||"Предел-"+S.world.region}</div>
 <p class="hint">Объединено ${sub}/${tot} · престиж ${Math.round(prestige())} · владений: ${S.holdings.length}. ${S.stage===0?"Все племена начали как вы — двое у костра.":"Равные по строю соседи начали с равных условий; отстающие не перешли на ваш этап."}</p>
 <div class="map-wrap">${worldSVG()}</div>
 <div class="region-chips">${S.world.ents.map(e=>`<button class="rchip ${S.ui.selEnt===e.id?"sel":""}" data-a="selEnt" data-id="${e.id}">${e.status==="wild"?"❔ ???":STAGES[Math.min(e.stage,10)][2]+" "+esc(e.name)}</button>`).join("")}</div>`;
 const e=S.world.ents.find(x=>x.id===S.ui.selEnt);
 if(e){
  const known=e.status!=="wild",subSt=["conquered","assimilated","vassal"].includes(e.status);
  const stNames={wild:"Неизвестны",scouted:"Известны",trade:"Торговля",ally:"Союз",war:"ВОЙНА",vassal:"Вассал",conquered:"Покорены",assimilated:"Ассимилированы"};
  html+=`<div class="card"><div class="rec-head"><span class="ri">${known?STAGES[Math.min(e.stage,10)][2]:"❔"}</span><b class="serif" style="font-size:18px">${known?esc(e.name):"Неизвестное племя"}</b><span class="tag" style="margin-left:auto">${stNames[e.status]}</span></div>`;
  if(known){
   const st=AI_STRAT[e.strategy]||AI_STRAT.grow;
   html+=`<div class="hint">${e.race!=="люди"?"👽 "+e.race+" · ":""}${STAGES[Math.min(e.stage,10)][0]} · ${fmt(e.pop)} душ · ${ERAS[e.era][0]}${e.laggard?" · <span class='warn'>отстающие</span>":""}</div>
   <div class="hint">👑 ${esc(e.rulerName)}, ${e.rulerAge} лет · ⚖️ ${Math.round(e.stability)} · 🍖 ${fmt(e.food)} · ⚔️ ${e.mil.toFixed(1)} · знаний: ${e.techCount}</div>
   <div class="ai-mind"><span class="chip" data-tip="ИИ выбирает замысел по нужде и характеру">${st[0]} ${st[1]}</span><span class="chip" data-tip="Характер: агрессия ${Math.round(e.personality.aggr*100)}%, труд ${Math.round(e.personality.industry*100)}%, любопытство ${Math.round(e.personality.curiosity*100)}%, осторожность ${Math.round(e.personality.caution*100)}%">🧭 характер</span><span class="chip">${RES[e.spec][1]} ${RES[e.spec][0]}</span></div>
   <div class="hint" style="margin-top:6px">Отношения: <b>${Math.round(e.rel)}</b></div><div class="relbar"><i style="left:${(e.rel+100)/2}%"></i></div>`;
   if(e.status==="war"){const sc=S.warScore[e.id]||0;html+=`<div class="hint">Ход войны: <b class="${sc>=0?"ok":"bad"}">${Math.round(sc)}</b>/100 ${e.leads?"· 👑 во главе!":""}</div><div class="meter ${sc>=0?"m-ok":"m-bad"}"><i style="width:${clamp((sc+60)/160*100,0,100)}%"></i></div>`}
   const acts=[];const A=(d,l,t,dis,c)=>acts.push(`<button class="btn btn-s ${c||""}" data-a="ent" data-id="${e.id}" data-do="${d}" ${dis?"disabled":""} data-tip="${t}">${l}</button>`);
   if(!subSt){
    if(e.status!=="war"){
     A("gift","🎁 Дар","−"+(10+S.stage*5)+" пищи → +8",foodUnits()<10+S.stage*5);
     if(e.status==="trade")A("untrade","🚫 Разорвать","Остановить обмен",false);else A("trade","⚖️ Торговля","+отношения",e.rel<0||e.status==="ally");
     A("ally","🕊️ Союз","Отношения ≥ 50",e.rel<50||e.status==="ally");
     A("vassal","👑 Старшинство","Отношения ≥ 20 + престиж",e.rel<20,"btn-g");
     A("assimilate","🤝 Ассимилировать","Отношения ≥ 60",e.rel<60,"btn-g");
     const r=ruler();A("marry","💞 Брак","Правитель без супруга",!r||r.spouse!=null);
     A("raid","🗡️ Набег","Добыча; воины +опыт",workersOf("warrior").count===0,"btn-d");
     A("war","⚔️ ВОЙНА","Кампания до 100",workersOf("warrior").count===0,"btn-d");
    }else{
     A("peace","🏳️ Мир","Без победы",false);
     if(e.leads)A("unlead","🏕️ Вернуться","Без риска",false);else A("lead","👑 Возглавить","+3/сезон, риск жизни",false,"btn-d");
    }
   }else html+=`<div class="hint ok" style="margin-top:6px">Дань каждый сезон.</div>`;
   html+=`<div class="ent-actions">${acts.join("")}</div>`;
  }else html+=`<p class="hint">Туман неизвестности. Пошлите разведчиков.</p><div class="ent-actions"><button class="btn btn-s btn-p" data-a="ent" data-id="${e.id}" data-do="scout">🧭 Разведать (${has("ocean")?3:5} пищи)</button></div>`;
  html+=`</div>`;
 }else html+=`<p class="hint">Выберите народ на карте. Каждый из них думает, кормится, учится и хоронит вождей — как и вы.</p>`;
 if(S.proclaimReady)html+=`<div style="margin-top:12px"><button class="btn btn-p" data-a="proclaimOpen">👑 Регион един — провозгласить ${nextStageName()}!</button></div>`;
 return html;
}
function dynCard(d){
 const mem=alive().filter(p=>p.dyn===d.id),rd=rulingDyn();
 const spec=d.spec&&JOBS[d.spec]?`${JOBS[d.spec].i} ${JOBS[d.spec].n}`:"—";
 const parent=d.parent?S.dyn.find(x=>x.id===d.parent):null;
 return`<div class="dyn-card" style="border-color:${d.color}55"><b style="color:${d.color}">${d.name}</b>${rd&&rd.id===d.id?" 👑":""}${d.cadet?` <span class="tag">отделившийся</span>`:""}
 <div class="hint">${d.motto}</div>
 <div class="hint">Основатель ${esc(d.founder)} · год ${d.born}${parent?" · от "+parent.name:""}</div>
 <div class="hint">Специализация: <b>${spec}</b> (${Math.round((d.specWeight||.5)*100)}% выбора) · пищевые ~20%</div>
 <div class="hint">Живых: ${mem.length}${mem.length?" — "+mem.slice(0,4).map(p=>esc(p.name)).join(", ")+(mem.length>4?"…":""):" — род угас, имя осталось"}</div>
 <div class="dyn-rep"><span class="hint">Репутация</span><span class="meter"><i style="width:${clamp(d.rep,0,100)}%;background:${d.color}"></i></span><b class="mono">${Math.round(d.rep)}</b></div></div>`;
}
function viewRod(){
 const r=ruler(),rd=rulingDyn();
 let html=`<div class="sect" style="margin-top:0">🏛️ Род и память</div>`;
 html+=rd?dynCard(rd):`<div class="card"><b>Безымянный род</b><p class="hint">Родов ещё нет. Они рождаются, когда житель достигает <b>уровня 10</b> в любом деле.</p></div>`;
 html+=`<div class="sect">⚖️ Закон престола</div><p class="hint">Наследник избирается <b>из всех членов правящего рода</b> — не только из детей правителя. Не учитываются лишь те, кто покинул род и основал свой. Если род пуст — трон предлагается роду с наибольшей репутацией; если и таких нет — летопись завершается.</p>`;
 if(r){const kids=kidsOf(r.id);
  html+=`<div class="sect">👶 Кровь правителя</div>`;
  if(kids.length)html+=`<div class="grid-cards">`+kids.map(k=>{const top=Object.keys(k.sk).sort((a,b)=>k.sk[b]-k.sk[a])[0];return`<div class="person-card"><b>${k.sex==="m"?"👦":"👧"} ${esc(k.name)}</b><div class="hint">${age(k)} лет · наследие ${k.inheritShare!=null?Math.round(k.inheritShare*100):"—"}%${top?" · "+SKILLS[top][1]+" ур. "+lvl(k,top):""}</div><div class="hint">${k.id===heirPresumptive()?"Прямой наследник — не отделяется":age(k)>=20?"Может свить семью и отделиться":"Подрастает"}</div></div>`}).join("")+`</div>`;
  else html+=`<p class="hint warn">Колыбель пуста.</p>`}
 html+=`<div class="sect">🏛️ Все рода (${S.dyn.length})</div>`;
 html+=S.dyn.length?`<div class="grid-cards">`+S.dyn.slice().sort((a,b)=>b.rep-a.rep).map(dynCard).join("")+`</div>`:`<p class="hint">Пока ни один мастер не стяжал имени.</p>`;
 if(S.reigns.length)html+=`<div class="sect">⚱️ Ушедшие правители</div>`+S.reigns.map(x=>`<div class="kv"><span>${esc(x.name)}</span><span class="hint mono">${x.from}–${x.to} · ${esc(x.cause)}</span></div>`).join("");
 html+=`<div class="sect">📜 Числа летописи</div><div class="statgrid">
 <div class="statbox"><b>${Math.floor(S.tick/4)+1}</b><span>год мира</span></div>
 <div class="statbox"><b>${S.stats.generations}</b><span>поколений у власти</span></div>
 <div class="statbox"><b>${S.stats.births}</b><span>рождений</span></div>
 <div class="statbox"><b>${S.stats.deaths}</b><span>смертей</span></div>
 <div class="statbox"><b>${Object.values(S.stats.crafts).reduce((s,v)=>s+v,0)}</b><span>вещей создано</span></div>
 <div class="statbox"><b>${S.stats.warsWon}</b><span>побед</span></div></div>`;
 return html;
}
let modalDismissable=true;
function openModal(html,dismissable=true){modalDismissable=dismissable;$("modalBox").innerHTML=html;$("modalRoot").classList.add("on")}
function closeModal(){$("modalRoot").classList.remove("on")}
function openSuccession(cause){
 const deadR=byId(S.rulerId),heirs=heirCandidates(),r=byId(S.rulerId);
 let html=`<h2 class="bad">⚱️ Правитель мёртв</h2><p class="lede">${esc(deadR?deadR.name:"Правитель")} ${esc(cause)}. Костёр рода не должен погаснуть.</p>`;
 if(heirs.length){
  html+=`<div class="sect">${r&&r.dyn!=null?"Наследники из всего рода":"Наследники крови"}</div><p class="hint">Покинувшие род и основавшие свой не учитываются.</p><div class="heir-grid">`;
  heirs.slice(0,8).forEach(h=>{const a=age(h),top=Object.keys(h.sk).sort((x,y)=>h.sk[y]-h.sk[x])[0];
   html+=`<button class="heir-card" data-a="heir" data-id="${h.id}"><b class="serif" style="font-size:17px">${h.sex==="m"?"👦":"👧"} ${esc(h.name)}</b><div class="hint">${a} лет · ${h.traits.map(t=>TRAITS[t][0]).join(", ")||"без черт"}</div>${top?`<div class="hint">${SKILLS[top][1]} ${SKILLS[top][0]} — ур. ${lvl(h,top)}</div>`:""}${h.spouse!=null?`<div class="hint">💞 в браке</div>`:""}${a<16?`<div class="hint warn">⚠ Регентство</div>`:`<div class="hint ok">Готов править</div>`}</button>`});
  html+=`</div>`;if(heirs.length>8)html+=`<p class="hint">…и ещё ${heirs.length-8} членов рода. Старшие и опытные показаны первыми.</p>`;
 }else{
  const dyns=S.dyn.map(d=>({d,mem:alive().filter(p=>p.dyn===d.id&&age(p)>=16)})).filter(x=>x.mem.length>0).sort((a,b)=>b.d.rep-a.d.rep);
  if(dyns.length){
   html+=`<p class="lede bad">Род прервался. Народ предлагает трон родам, стяжавшим уважение.</p><div class="heir-grid">`;
   dyns.forEach(({d,mem})=>{const best=mem.sort((a,b)=>(lvl(b,"rule")*3+Object.values(b.sk).reduce((s,v)=>s+v,0))-(lvl(a,"rule")*3+Object.values(a.sk).reduce((s,v)=>s+v,0)))[0];
    html+=`<button class="heir-card" data-a="dyn" data-id="${d.id}"><b class="serif" style="font-size:17px;color:${d.color}">🏛️ ${d.name}</b><div class="hint">${d.motto}</div><div class="dyn-rep"><span class="hint">Репутация</span><span class="meter"><i style="width:${clamp(d.rep,0,100)}%"></i></span><b class="mono">${Math.round(d.rep)}</b></div><div class="hint" style="margin-top:6px">Кандидат: <b>${esc(best.name)}</b>, ${age(best)} лет</div></button>`});
   html+=`</div>`;
  }else{gameOverFn("Род прервался, и ни один род не стяжал достаточно уважения, чтобы принять костёр власти. Народ рассеялся среди чужих костров.");return}
 }
 openModal(html,false);
}
function openProclaim(){
 openModal(`<div class="stage-rays"><div class="hint" style="letter-spacing:3px">РЕГИОН ОБЪЕДИНЁН · НАРОД ЕДИН</div>
 <div style="font-size:44px;margin:10px 0">${STAGES[Math.min(S.stage+1,10)][2]}</div>
 <div class="big">${esc(S.setName)} —<br>${nextStageName()}</div>
 <p class="lede" style="margin-top:12px">Старый мир стал ядром нового. За горизонтом — равные вам по строю соседи и отстающие, не перешедшие на ваш этап. Все они думают сами.</p>
 <button class="btn btn-p" data-a="proclaim" style="font-size:16px;padding:13px 30px">👑 ПРОВОЗГЛАСИТЬ</button></div>`,false);
}
function showGameOver(){
 const st=S.stats;
 openModal(`<h2 class="bad">Летопись завершена</h2><p class="lede">${esc(S.gameOver.reason)}</p>
 <div class="statgrid"><div class="statbox"><b>${Math.floor(S.tick/4)+1}</b><span>лет прожито</span></div><div class="statbox"><b>${st.generations}</b><span>поколений</span></div><div class="statbox"><b>${fmt(st.peakPop||popTotal())}</b><span>пик народа</span></div><div class="statbox"><b>${S.stage<STAGES.length?STAGES[S.stage][0]:"Предел"}</b><span>строй</span></div><div class="statbox"><b>${Object.keys(S.tech).length}</b><span>знаний</span></div><div class="statbox"><b>${S.dyn.length}</b><span>родов</span></div><div class="statbox"><b>${st.warsWon}</b><span>побед</span></div><div class="statbox"><b>${ERAS[S.era][0]}</b><span>эпоха</span></div></div>
 <div style="text-align:center;margin-top:18px"><button class="btn btn-p" data-a="goTitle">🔥 Разжечь новый костёр</button></div>`,false);
}
function showVictory(){
 SFX.stage();
 log("sys","🌌","<b class='gold'>КОЛОНИЯ У ПРОКСИМЫ ОСНОВАНА.</b> Костёр рода горит уже не на одной планете.");
 openModal(`<div class="stage-rays"><div class="hint" style="letter-spacing:3px">КОВЧЕГ ДОСТИГ ЦЕЛИ</div><div style="font-size:52px;margin:12px 0">🛸✨</div><div class="big">РОД СРЕДИ ЗВЁЗД</div>
 <p class="lede" style="margin-top:12px">От двух человек у костра — до семени рода у чужой звезды. ${esc(S.setName)} пережил ${Math.floor(S.tick/4)+1} лет и ${S.stats.generations} поколений. Галактика огромна, чужие расы смотрят в вашу сторону — летопись <b>не заканчивается</b>.</p>
 <div class="statgrid"><div class="statbox"><b>${fmt(realmPop())}</b><span>душ</span></div><div class="statbox"><b>${S.dyn.length}</b><span>родов</span></div><div class="statbox"><b>${S.stats.warsWon}</b><span>побед</span></div><div class="statbox"><b>${S.holdings.length}</b><span>миров</span></div></div>
 <div style="text-align:center;margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn btn-p" data-a="endless">🌌 Править дальше</button><button class="btn" data-a="goTitle">🔥 Новая летопись</button></div></div>`,false);
}
function showHelp(){
 openModal(`<h2>📖 Кодекс мира</h2><p class="lede">Законы, на которых стоит эта летопись.</p>
 <div class="help-sec"><h4>👑 I. Правитель смертен, наследник — из рода</h4><p>Старость, болезнь, голод, рана и бунт оборвут правление. Наследник избирается из <b>всех членов правящего рода</b>; ушедшие в свой род не учитываются. Если род пуст — трон уходит роду с наибольшей репутацией.</p></div>
 <div class="help-sec"><h4>🏛️ II. Рода и отделения</h4><p>Род рождается, когда житель достигает уровня 10. Дети, не претендующие на прямой престол, в 20–25 лет автоматически вьют семью (ищут пару среди жителей или у соседей) и могут отделиться в <b>свой род</b>. Каждый род распределяет профессии внутри себя: специализация 40–60%, пищевые направления ~20%, чтобы народ не голодал.</p></div>
 <div class="help-sec"><h4>🧬 III. Наследие и ученичество</h4><p>Дети получают <b>случайные 0–50%</b> мастерства родителей (генетика: 15–60%). Ребёнок-ученик получает <b>30%</b> опыта учителя, а сам учитель копит на 30% медленнее — всё ради следующего поколения. С 70 лет учитель становится наставником и отдаёт <b>50%</b> своего опыта. Эволюция профессии — на <b>1000-м уровне</b> при изученной технологии, с нуля. Война даёт воинам ×2.5 опыта.</p></div>
 <div class="help-sec"><h4>🌍 IV. Равный старт и думающий мир</h4><p>На этапе племени все соседи начинают как вы: двое у костра, те же знания и запасы. ИИ сам выбирает замысел — кормить, учиться, копить воинов, расти — и встречает те же беды: зиму, голод, мор, бунты, смерть вождей. При расширении карты равные по строю соседи стартуют с равных условий; часть соседей заведомо слабее — они не перешли на ваш этап.</p>
 <div class="ladder">${STAGES.map(s=>`<span>${s[2]} ${s[0]}</span>`).join("")}<span>∞ Пределы…</span></div></div>
 <div class="help-sec"><h4>🔨 V. Честные цепочки и века</h4><p>Топор = остриё + палка + верёвка. Знания зависят от числа душ и зреют веками: каменный век переживёт 10–20 поколений. От кремня до варп-двигателя — путь без конца.</p></div>
 <div class="help-sec"><h4>🎮 Управление</h4><p>Пробел — пауза · 1–4 — скорость · M — звук. Время замирает, когда мир требует решения. Автосохранение каждый год.</p></div>
 <div style="text-align:center"><button class="btn btn-p" data-a="modalClose">Вернуться к костру</button></div>`);
}
function renderFilters(){$("chFilters").innerHTML=Object.keys(LOGCATS).map(k=>`<button class="fchip ${S&&S.ui.logFilter===k?"sel":""}" data-a="logFilter" data-id="${k}">${LOGCATS[k][1]} ${LOGCATS[k][0]}</button>`).join("")}
const tip=$("tip");
function hideTip(){tip.style.display="none"}
document.addEventListener("mouseover",e=>{const el=e.target.closest("[data-tip]");if(!el){hideTip();return}tip.innerHTML=el.dataset.tip;tip.style.display="block";const r=el.getBoundingClientRect();let x=clamp(r.left+r.width/2-130,8,window.innerWidth-290),y=r.bottom+8;if(y+130>window.innerHeight)y=r.top-tip.offsetHeight-8;tip.style.left=x+"px";tip.style.top=Math.max(8,y)+"px"});
document.addEventListener("mouseout",e=>{if(e.target.closest("[data-tip]"))hideTip()});
document.addEventListener("scroll",hideTip,true);