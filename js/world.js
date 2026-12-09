"use strict";
/* ============================ МИР: РАВНЫЙ СТАРТ, ДУМАЮЩИЙ ИИ ============================ */
function aiWeapon(era){return era>=6?3.2:era>=3?2.4:era>=2?1.7:1.25}
function aiTechIdx(era){let n=0;for(const id of AI_PATH){const t=TECHS.find(x=>x[0]===id);if(t[2]<=era)n++;else break}return n}
function genEntity(stage,ring,i,total,laggard){
 const st=Math.max(0,stage);
 const pool=NAME_POOLS[Math.min(st,NAME_POOLS.length-1)];
 let name=st>=NAME_POOLS.length?("Предел-"+(st-NAME_POOLS.length+2)+"-"+irnd(90)):pick(pool);
 if(S.world.ents.some(e=>e.name===name))name+=" "+pick(["Меньший","Дальний","Верхний","Нижний"]);
 const era=Math.min(st,11);
 const pop=stageBasePop(st);
 let race="люди";
 if(S.stage>=8)race=chance(.6)?pick(ALIENS):"люди";
 else if(S.stage>=5&&chance(.3))race=pick(["северяне","степники","горцы","люди моря"]);
 const personality={aggr:(.2+rnd()*.6)*DIFF[S.diff].aggr*(race!=="люди"&&S.stage>=8?1.4:1),industry:.2+rnd()*.7,curiosity:.2+rnd()*.7,caution:.2+rnd()*.7,ambition:.2+rnd()*.7};
 const warriors=Math.max(1,Math.round(pop*.12));
 const specs=["flint","hides","herbs","copperOre","ironOre","fiber","clay","saltpeter","oil","bauxite","uranium"];
 return{id:S.nextId++,name,race,stage:st,pop,food:pop*7,knowledge:0,techIdx:aiTechIdx(era),prog:0,era,techCount:aiTechIdx(era),stability:60,warriors,mil:warriors*(1+era*.16)*aiWeapon(era),rel:-10+irnd(35),status:"wild",personality,strategy:"grow",dist:ring,angle:(i/total)*Math.PI*2+rnd()*.4,spec:pick(specs.slice(0,Math.min(specs.length,4+S.era))),leads:false,rulerName:pick(NAMES_M),rulerAge:20,laggard:!!laggard,hunger:0};
}
function genRegion(stage){
 S.world.ents=[];S.world.region=stage;
 const n=5+Math.min(4,stage);
 for(let i=0;i<n;i++){
  const lag=stage>0&&chance(.4);
  S.world.ents.push(genEntity(lag?stage-1:stage,1+(i%3),i,n,lag));
 }
 S.ui.selEnt=null;S.warScore={};D.world=1;
}
/* ИИ выбирает замысел по нужде и характеру — те же проблемы, что у игрока. */
function aiTick(e,s,newYear){
 const wf=Math.max(1,e.pop*.6);
 const need=e.pop*(s===3?1.25:1);
 const threat=S.world.ents.some(o=>o!==e&&o.status==="war")||e.rel<-30;
 if(e.food<need*2.5)e.strategy="food";
 else if(e.stability<35)e.strategy="calm";
 else if(threat&&e.personality.caution<.6)e.strategy="arm";
 else{
  const w=[["learn",e.personality.curiosity],["grow",e.personality.industry],["arm",e.personality.aggr]];
  let tot=w.reduce((a,x)=>a+x[1],0),roll=rnd()*tot;e.strategy="grow";
  for(const[k,v]of w){roll-=v;if(roll<=0){e.strategy=k;break}}
 }
 const foodShare=e.strategy==="food"?.75:e.strategy==="calm"?.6:.45;
 const knShare=e.strategy==="learn"?.22:.12;
 const warShare=e.strategy==="arm"?.2:.08;
 const foodW=wf*foodShare,knW=wf*knShare;
 e.food+=foodW*3.0*smult(s,[1,1.1,1.2,.5])*(1+e.era*.08)*DIFF[S.diff].food;
 e.food-=need;
 e.food*=.82;
 if(e.food<0){e.food=0;e.hunger++;e.stability-=4;if(e.hunger>2&&chance(.3)){e.pop=Math.max(1,e.pop-1);if(chance(.3))log("world","💀",`<b>${esc(e.name)}</b>: голод унёс жизнь. Тот же враг, что и у всех.`)}}else e.hunger=0;
 let kn=(knW*.8*(1+e.era*.12)+.5+.2+.1+e.pop*.008)*knMultAI(e)*DIFF[S.diff].kn;
 const id=AI_PATH[e.techIdx];
 if(id){const t=TECHS.find(x=>x[0]===id);e.prog+=kn;
  if(e.prog>=t[3]){e.prog=0;e.techIdx++;e.techCount=e.techIdx;const gi=ERA_GATES.indexOf(id);
   if(gi>0&&gi>e.era){e.era=gi;log("world","🌅",`<b>${esc(e.name)}</b> вступает в ${ERAS[gi][0]}. Век меняется не только у вас.`)}
   else if(chance(.25))log("world","📚",`${esc(e.name)}: обретено знание «${t[1]}».`);
  }
 }else e.knowledge+=kn;
 const targetWar=Math.max(1,Math.round(e.pop*(e.strategy==="arm"?.2:.1)));
 e.warriors+=clamp(targetWar-e.warriors,-1,1);
 e.mil=e.warriors*(1+e.era*.16)*aiWeapon(e.era)*(.7+e.stability/100*.5);
 if(newYear){
  if(e.food>e.pop*2){
   if(e.pop<8){if(chance(.34))e.pop++}
   else e.pop+=Math.max(1,Math.round(e.pop*.022));
   if(e.era<2&&chance(.03))e.pop=Math.max(1,e.pop-1);
  }
  e.rulerAge++;
  let mort=.0012*DIFF[S.diff].mort;
  if(e.rulerAge>48)mort+=(e.rulerAge-48)*.0042*DIFF[S.diff].mort;
  if(chance(mort)){
   const old=e.rulerName;e.rulerName=pick(NAMES_M);e.rulerAge=18+irnd(12);e.stability-=8;
   log("world","⚱️",`${esc(e.name)}: вождь ${esc(old)} ушёл к предкам. Ведёт ${esc(e.rulerName)}.`);
  }
  if(chance(.3)){
   let tot=AI_EVENTS.reduce((a,x)=>a+x.w,0),roll=rnd()*tot,ev=AI_EVENTS[0];
   for(const x of AI_EVENTS){roll-=x.w;if(roll<=0){ev=x;break}}
   const msg=ev.run(e);
   if(chance(.35))log("world","🔮",`${esc(e.name)} ${msg}.`);
  }
 }
 const target=58+(e.hunger===0&&e.food>e.pop*3?8:0)-(e.hunger>0?18:0);
 e.stability=clamp(e.stability+(target-e.stability)*.06,0,100);
 if(e.stability<22&&chance(.12)){e.pop=Math.max(1,Math.round(e.pop*.9));e.stability=40;log("world","🔥",`<b>${esc(e.name)}</b>: бунт! Вождь удержал власть, но народ поредел.`)}
 if(e.pop>=stageBasePop(e.stage+1)*.85&&e.era>=Math.min(e.stage+1,11)&&e.stage<S.stage+1){
  e.stage++;e.laggard=false;
  const verbs=["основало поселение","выросло в город","объединило графство","провозгласило страну","стало империей","объединило континент","подчинило планету","вышло к звёздам"];
  log("world","🌍",`Вести: <b>${esc(e.name)}</b> ${verbs[Math.min(e.stage-1,7)]}. Мир не ждёт.`);D.world=1;
 }
}
function knMultAI(e){return 1+Math.min(2,e.pop*.008)}
function worldTick(newYear){
 const def=defensePower();
 const dead=[];
 S.world.ents.forEach(e=>{
  if(["conquered","assimilated","vassal"].includes(e.status)){e.pop*=1.003;return}
  aiTick(e,S.tick%4,newYear);
  if(e.pop<1){dead.push(e);return}
  if(e.status==="war")return;
  const hungry=e.food<e.pop*1.5;
  if((e.rel<-25||(hungry&&e.personality.aggr>.5))&&chance(.025*e.personality.aggr)&&e.mil>def*.35){
   const rp=e.mil*.5;
   if(def>=rp){
    S.stats.raidsRepelled++;e.mil*=.88;e.rel=clamp(e.rel-5,-100,100);S.stability=clamp(S.stability+2,0,100);
    namedWorkers("warrior").forEach(p=>p.sk.war=(p.sk.war||0)+14);S.flags.lastCombat=S.tick;
    log("war","🛡️",`Набег ${e.race!=="люди"?e.race+" — ":""}племени <b>${esc(e.name)}</b> отбит! Стража у костров не спала.`);SFX.war();
   }else{
    FOOD_ORDER.forEach(f=>addRes(f,-stock(f)*.15));
    S.stability=clamp(S.stability-6,0,100);e.rel=clamp(e.rel-8,-100,100);e.food+=popTotal()*.5;
    namedWorkers("warrior").forEach(p=>p.sk.war=(p.sk.war||0)+10);S.flags.lastCombat=S.tick;
    const victims=alive().filter(p=>p.id!==S.rulerId&&age(p)>=12);
    if(victims.length&&chance(.4)){const v=pick(victims);v.health-=35;if(v.health<=0)killPerson(v,"пал при набеге")}
    log("war","🔥",`<b class="bad">Набег!</b> ${esc(e.name)} ${hungry?"голодает и ":""}сжёг запасы. Стены и воины нужны уже вчера.`);
    toast(`Набег: ${e.name}`,"bad","🔥");SFX.raid();D.world=1;
   }
  }
  if(e.rel<-45&&chance(.01*e.personality.aggr)&&e.mil>def*.7&&e.status!=="trade"&&e.status!=="ally"){
   e.status="war";S.warScore[e.id]=0;
   log("war","⚔️",`<b class="bad">${esc(e.name)} объявляет войну!</b> Их воины выходят к вашим землям.`);
   toast(`Война: ${e.name}`,"bad","⚔️");SFX.war();D.world=1;
  }
  if(newYear)e.rel=clamp(e.rel+(e.status==="ally"?.5:0)+(ruler()&&ruler().traits.includes("kind")?.3:0)-(e.personality.aggr>.6?.5:0),-100,100);
 });
 if(dead.length){dead.forEach(e=>log("world","🕯️",`Племя <b>${esc(e.name)}</b> угасло. Мир пустот не терпит, но и не помнит всех.`));S.world.ents=S.world.ents.filter(e=>!dead.includes(e));D.world=1}
 if(newYear&&chance(.05)){
  const free=S.world.ents.filter(e=>["wild","scouted"].includes(e.status));
  if(free.length>=2){
   const a=pick(free),b=pick(free);
   if(a!==b&&a.stage===b.stage){
    if(a.mil>b.mil*2.2){a.pop+=b.pop;a.food+=b.food;a.mil+=b.mil*.5;a.name=a.name+" и "+b.name.split(" ")[0];S.world.ents=S.world.ents.filter(e=>e!==b);log("world","🌍",`Мир не ждёт: <b>${esc(b.name)}</b> поглощено союзом ${esc(a.name)}.`);D.world=1}
    else{const loot=Math.min(b.food*.2,b.pop*.5);b.food-=loot;a.food+=loot;b.pop=Math.max(1,b.pop-1);if(chance(.4))log("war","🗡️",`${esc(a.name)} совершило набег на ${esc(b.name)}. Соседи воюют и без вас.`)}
   }
  }
 }
 if(S.world.ents.filter(e=>!["conquered","assimilated","vassal"].includes(e.status)).length<3&&newYear&&chance(.3)){
  S.world.ents.push(genEntity(chance(.4)?Math.max(0,S.stage-1):S.stage,3,irnd(6),6,chance(.4)));
  log("world","🌍","Из-за дальних холмов пришли новые племена. Пустот мир не терпит.");D.world=1;
 }
 S.holdings.forEach(h=>h.pop*=1.002);
}
function warsTick(){
 S.world.ents.forEach(e=>{
  if(e.status!=="war")return;
  S.flags.lastCombat=S.tick;
  const our=militaryPower(),their=e.mil;
  let d=(our-their)/(our+their+1)*10+(rnd()*6-3);
  const r=ruler();
  if(e.leads&&r&&r.alive){d+=3;r.health-=2+rnd()*3;if(r.health<=0){killPerson(r,"пал во главе войска");return}}
  S.warScore[e.id]=(S.warScore[e.id]||0)+d;
  const losses=Math.min(S.jobs.warrior||0,their/(our+1)*.4);
  if(losses>.5)S.jobs.warrior=Math.max(0,(S.jobs.warrior||0)-Math.round(losses));
  namedWorkers("warrior").forEach(p=>{p.sk.war=(p.sk.war||0)+4;if(chance(.1)){p.health-=8+irnd(10);if(p.health<=0)killPerson(p,"пал в бою")}});
  e.mil=Math.max(1,e.mil-Math.max(0,our/(their+1)*.5));
  e.warriors=Math.max(1,e.warriors-Math.max(0,our/(their+1)*.3));
  const sc=S.warScore[e.id];
  if(sc>=100){
   S.stats.warsWon++;S.stability=clamp(S.stability+5,0,100);
   const rd=rulingDyn();if(rd)rd.rep=clamp(rd.rep+10,0,200);
   if(e.rel>20){e.status="assimilated";log("war","🤝",`<b>${esc(e.name)}</b> принимает вашу власть добровольно. ${fmt(e.pop*.3)} душ переселяются к вам.`);S.demo.a+=Math.round(e.pop*.1)}
   else{e.status="conquered";log("war","🏆",`<b class="gold">Победа!</b> Знамя ${esc(S.setName)} поднято над ${esc(e.name)}. Их ${fmt(e.pop)} душ признают вашу власть.`);S.demo.a+=Math.round(e.pop*.15)}
   e.rel=clamp(e.rel+30,-100,100);e.leads=false;toast(`Победа: ${e.name}`,"ok","🏆");SFX.win();D.world=1;
  }else if(sc<=-60){S.warScore[e.id]=-30;triggerEventById("defeat",{en:e.name,eid:e.id})}
 });
}
function entAction(id,act){
 const e=S.world.ents.find(x=>x.id===id);if(!e)return;
 const r=ruler();
 const fail=m=>{toast(m,"warn");SFX.error()};
 switch(act){
  case "scout":{const c=has("ocean")?3:5;if(foodUnits()<c)return fail("Разведчикам нужно "+c+" пищи");removeFood(c);e.status="scouted";S.knowledge+=2;log("world","🧭",`Разведка: <b>${esc(e.name)}</b> — ${e.race}, ${STAGES[Math.min(e.stage,10)][0].toLowerCase()}, ${fmt(e.pop)} душ, ${ERAS[e.era][0]}.`);SFX.click();break}
  case "gift":{const c=10+S.stage*5;if(foodUnits()<c)return fail("Для дара нужно "+c+" пищи");removeFood(c);e.rel=clamp(e.rel+8,-100,100);log("world","🎁",`Дар отправлен в ${esc(e.name)}. Отношения теплеют.`);break}
  case "trade":{if(e.rel<0)return fail("Они не торгуют с теми, кого боятся");e.status="trade";log("world","🤝",`Тропа обмена связала вас с ${esc(e.name)}.`);break}
  case "untrade":e.status="scouted";break;
  case "ally":{if(e.rel<50)return fail("Союз требует отношений ≥ 50");e.status="ally";log("world","🕊️",`Союз с ${esc(e.name)} скреплён у общего костра. Но союз — не покорение.`);break}
  case "vassal":{if(e.rel<20)return fail("Нужны отношения ≥ 20");const need=e.stage*25+e.pop*.05;if(prestige()<need)return fail(`Престиж ${Math.round(prestige())} мал — нужно ${Math.round(need)}`);e.status="vassal";log("world","👑",`<b>${esc(e.name)}</b> признаёт старшинство ${esc(S.setName)}.`);toast(`${e.name} — вассал`,"ok","👑");break}
  case "raid":{if(workersOf("warrior").count===0)return fail("Нужны воины");const rp=militaryPower(),tp=e.mil*.6;e.rel=clamp(e.rel-25,-100,100);S.flags.lastCombat=S.tick;
   namedWorkers("warrior").forEach(p=>p.sk.war=(p.sk.war||0)+18);
   if(rp>tp){const loot=e.pop*.15;addRes(e.spec,loot*.3);addRes("meat",loot*.5);e.pop*=.92;e.mil*=.9;e.food=Math.max(0,e.food-loot);log("war","🗡️",`Набег на ${esc(e.name)} удался. Война кует воинов.`);SFX.war()}
   else{S.jobs.warrior=Math.max(0,(S.jobs.warrior||0)-1);S.stability=clamp(S.stability-3,0,100);log("war","💔",`Набег на ${esc(e.name)} захлебнулся.`);SFX.error()}break}
  case "war":{if(workersOf("warrior").count===0)return fail("Нужны воины");e.status="war";S.warScore[e.id]=0;e.rel=clamp(e.rel-40,-100,100);log("war","⚔️",`<b>${esc(S.setName)} объявляет войну ${esc(e.name)}.</b>`);SFX.war();break}
  case "peace":{e.status="scouted";e.rel=clamp(e.rel-10,-100,100);e.leads=false;S.warScore[e.id]=0;log("war","🕊️",`Мир с ${esc(e.name)}.`);break}
  case "assimilate":{if(e.rel<60)return fail("Нужны отношения ≥ 60");const fc=30+S.stage*10;
   if(S.knowledge>=15)S.knowledge-=15;else if(foodUnits()>=fc)removeFood(fc);else return fail("Нужно 15 знаний или "+fc+" пищи");
   e.status="assimilated";e.rel=100;S.demo.a+=Math.round(e.pop*.3);log("world","🤝",`<b>${esc(e.name)}</b> вливается в ваш народ миром.`);toast(`${e.name} присоединилось мирно`,"ok","🤝");SFX.win();break}
  case "marry":{if(!r||!r.alive||r.spouse!=null)return fail("Правитель уже в браке");const nm=pick(r.sex==="m"?NAMES_F:NAMES_M);const sp=newPerson({name:nm,sex:r.sex==="m"?"f":"m",age:18+irnd(8),sk:{lore:30+irnd(30)},traits:["kind"],dyn:r.dyn});
   sp.spouse=r.id;r.spouse=sp.id;e.rel=clamp(e.rel+30,-100,100);if(e.status==="wild")e.status="scouted";
   log("rod","💞",`Династический брак: ${esc(nm)} из ${esc(e.name)} у вашего очага.`);SFX.birth();break}
  case "lead":e.leads=true;log("war","👑",`${esc(r?r.name:"Правитель")} возглавляет поход против ${esc(e.name)}. +3 ход войны/сезон, но жизнь на кону.`);break;
  case "unlead":e.leads=false;break;
 }
 markAll();renderAll();
}
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== 'undefined' && module.exports) {
  Object.assign(globalThis, {
    aiWeapon, aiTechIdx, genEntity, genRegion, aiTick, knMultAI,
    worldTick, warsTick, entAction
  });
  module.exports = { aiWeapon, aiTechIdx, knMultAI };
}
