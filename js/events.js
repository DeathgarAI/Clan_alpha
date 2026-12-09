"use strict";
/* ============================ СОБЫТИЯ ИГРОКА ============================ */
const EVENTS=[
 {id:"wanderers",w:5,cd:20,cond:()=>popTotal()<40&&S.tick>16,title:"Странники у костра",icon:"👣",text:()=>`Из тумана выходят ${2+irnd(2)} фигур — истощённые люди без племени. Они просят принять их к огню.`,ch:[
  {t:"Принять",h:"+2–3 взрослых, +согласие",fx:()=>{const n=2+irnd(2);S.demo.a+=n;S.stability=clamp(S.stability+3,0,100);log("people","👣",`${n} странников приняли ваш костёр.`)}},
  {t:"Прогнать",h:"−согласие",fx:()=>{S.stability=clamp(S.stability-3,0,100);log("people","🚶","Странники ушли в туман.")}}]},
 {id:"matchmake",w:6,cd:30,cond:()=>{const r=ruler();return r&&r.alive&&r.spouse==null&&age(r)<50},title:"Сватовство",icon:"💞",text:()=>{const r=ruler();return`${esc(r.name)} одинок у власти. Старейшины предлагают союз из соседнего племени.`},ch:[
  {t:"Сыграть свадьбу",h:"Супруг(а), +отношения",fx:()=>{const r=ruler();const nm=pick(r.sex==="m"?NAMES_F:NAMES_M);const sp=newPerson({name:nm,sex:r.sex==="m"?"f":"m",age:17+irnd(6),sk:{craft:30,gather:25},traits:["kind"],dyn:r.dyn});sp.spouse=r.id;r.spouse=sp.id;S.world.ents.forEach(e=>e.rel=clamp(e.rel+5,-100,100));log("rod","💞",`Свадьба: ${esc(nm)} рядом с правителем.`);SFX.birth()}},
  {t:"Не до того",h:"Род под угрозой",fx:()=>{log("rod","🚶","Правитель отклонил сватовство.")}}]},
 {id:"rulerSick",w:4,cd:40,cond:()=>{const r=ruler();return r&&r.alive&&age(r)>30},title:"Хворь правителя",icon:"🤒",text:()=>{const r=ruler();return`${esc(r.name)} слёг с жаром.`},ch:[
  {t:"Лечить травами",h:"Проверка целителей",fx:()=>{const r=ruler();const h=workersOf("healer");if(h.avg>3||chance(.5+(r.traits.includes("lucky")?.1:0))){r.health=clamp(r.health+10,0,100);addRes("herbs",-Math.min(3,stock("herbs")));log("rod","🌿","Травы вытянули правителя.")}else{r.health-=30;log("rod","🤒","Хворь не отступает.");if(r.health<=0)killPerson(r,"угас от болезни")}}},
  {t:"Надежда на духов",h:"+согласие, риск",fx:()=>{const r=ruler();S.stability=clamp(S.stability+4,0,100);if(chance(.55)){r.health=clamp(r.health+5,0,100);log("rod","🕯️","К утру жар спал.")}else{r.health-=25;if(r.health<=0)killPerson(r,"угас от болезни")}}}]},
 {id:"winter",w:4,cd:16,cond:()=>S.tick%4===3,title:"Суровая зима",icon:"❄️",text:()=>"Мороз трещит в костях, снега по пояс.",ch:[
  {t:"Урезать пайки",h:"−согласие",fx:()=>{S.stability=clamp(S.stability-4,0,100);log("people","❄️","Голодные, но живые.")}},
  {t:"Гнать охотников",h:"Мясо, риск",fx:()=>{addRes("meat",6+S.era*2);const v=pick(alive().filter(p=>age(p)>=12&&p.id!==S.rulerId));if(v&&chance(.3)){v.health-=30;log("people","🤕",`${esc(v.name)} ранен, но мясо у очага.`);if(v.health<=0)killPerson(v,"погиб на зимней охоте")}else log("people","🍖","Зимняя охота удалась.")}}]},
 {id:"wolves",w:3,cd:25,cond:()=>S.era<4,title:"Волчья стая",icon:"🐺",text:()=>"Волки кружат у хижин.",ch:[
  {t:"Выжечь логово",h:"Нужны воины",fx:()=>{if(workersOf("warrior").count>0){const rd=rulingDyn();if(rd)rd.rep+=4;S.stability=clamp(S.stability+3,0,100);log("war","🐺","Волки ушли.")}else{S.demo.c=Math.max(0,S.demo.c-1);S.stability=clamp(S.stability-5,0,100);log("people","💀","Волки утащили ребёнка.")}}},
  {t:"Откупиться мясом",h:"−8 мяса",fx:()=>{addRes("meat",-8);log("people","🐺","Стая отступила.")}}]},
 {id:"comet",w:2,cd:60,cond:()=>true,title:"Комета",icon:"☄️",text:()=>"Хвостатая звезда распорола небо.",ch:[
  {t:"Записать знамение",h:"+знания",fx:()=>{S.knowledge+=8+S.era*3;log("tech","☄️","Знамение зарублено на кости.")}},
  {t:"Благословение",h:"+согласие",fx:()=>{S.stability=clamp(S.stability+6,0,100);log("rod","☄️","Народ ликовал.")}}]},
 {id:"flintvein",w:3,cd:40,cond:()=>S.era<3,title:"Кремнёвая жила",icon:"🔸",text:()=>"Кремень лежит пластами.",ch:[
  {t:"Разработать",h:"+12 кремня",fx:()=>{addRes("flint",12);log("people","🔸","Жила даёт скол за сколом.")}},
  {t:"Для мастеров",h:"+6, +опыт",fx:()=>{addRes("flint",6);const k=namedWorkers("knap")[0];if(k){k.sk.knap=(k.sk.knap||0)+40;log("people","🔸",`${esc(k.name)} учится на лучшем кремне.`)}}}]},
 {id:"dispute",w:3,cd:25,cond:()=>popTotal()>4,title:"Спор у очага",icon:"🗯️",text:()=>"Две семьи не поделили место у огня.",ch:[
  {t:"Рассудить",h:"Проверка правления",fx:()=>{const r=ruler();if((r&&lvl(r,"rule")>4)||chance(.6)){S.stability=clamp(S.stability+4,0,100);log("rod","⚖️","Рассуждено мудро.")}else{S.stability=clamp(S.stability-3,0,100);log("rod","🗯️","Осадок остался.")}}},
  {t:"Наказать обоих",h:"Страх",fx:()=>{S.stability=clamp(S.stability+1,0,100);log("rod","🗯️","Тихо. Слишком тихо.")}}]},
 {id:"grumble",w:8,cd:30,cond:()=>S.stability<35&&S.unrest<2,title:"Ропот",icon:"😠",text:()=>"Недовольство ползёт по хижинам.",ch:[
  {t:"Раздать запасы",h:"−25% пищи",fx:()=>{FOOD_ORDER.forEach(f=>addRes(f,-stock(f)*.25));S.stability=clamp(S.stability+12,0,100);S.unrest=0;log("rod","🍖","Народ ест и молчит.")}},
  {t:"Прижать кулак",h:"Риск бунта",fx:()=>{S.unrest++;S.stability=clamp(S.stability-3,0,100);log("rod","😠","Ропот задавлен.");if(S.unrest>=2)triggerEventById("rebellion",{})}}]},
 {id:"rebellion",w:10,cd:10,cond:()=>S.stability<25&&S.unrest>=2,title:"ВОССТАНИЕ",icon:"🔥",text:()=>{const r=ruler();return`Толпа с копьями окружила жилище ${esc(r?r.name:"вождя")}.`},ch:[
  {t:"Подавить",h:"Армия против толпы",fx:()=>{if(militaryPower()>=popTotal()*.35){S.stability=42;S.unrest=0;S.demo.a=Math.max(0,S.demo.a-2);log("war","🔥","Восстание подавлено.");namedWorkers("warrior").forEach(p=>p.sk.war=(p.sk.war||0)+15)}else{const r=ruler();if(r)killPerson(r,"свергнут и убит восставшими")}}},
  {t:"Уступить",h:"−30% запасов",fx:()=>{FOOD_ORDER.forEach(f=>addRes(f,-stock(f)*.3));for(const k in S.res)if(RES[k]&&RES[k][3]!=="food")addRes(k,-stock(k)*.15);S.stability=45;S.unrest=0;log("rod","🤝","Худой мир.")}},
  {t:"Казнить зачинщика",h:"Смерть жителя",fx:()=>{const v=pick(alive().filter(p=>p.id!==S.rulerId&&age(p)>=16));if(v)killPerson(v,"казнён как зачинщик");S.stability=36;S.unrest=0;log("rod","⚰️","Народ притих.")}}]},
 {id:"trader",w:3,cd:35,cond:()=>S.era>=1,title:"Дальний торговец",icon:"🧳",text:()=>`Он предлагает ${S.era>=3?"железную руду":"олово"} за провизию.`,ch:[
  {t:"Обменять (15 пищи)",h:"+материал",fx:()=>{if(foodUnits()<15){toast("Не хватает пищи","warn");return}removeFood(15);addRes(S.era>=3?"ironOre":"tinOre",6);S.knowledge+=3;log("world","🧳","Торговец ушёл, оставив руду.")}},
  {t:"Расспросить",h:"+знания",fx:()=>{S.knowledge+=6;log("world","🧳","Хранители запомнили реки и моря.")}}]},
 {id:"refugees",w:3,cd:40,cond:()=>S.world.ents.some(e=>e.status==="war")||S.stage>0,title:"Беженцы",icon:"🏚️",text:()=>"Чужая война гонит людей с мест.",ch:[
  {t:"Принять",h:"+население",fx:()=>{const n=3+irnd(4)+S.stage*2;S.demo.a+=n;FOOD_ORDER.forEach(f=>addRes(f,-stock(f)*.2));log("people","🏚️",`${n} беженцев у костров.`)}},
  {t:"Закрыть границы",h:"−согласие",fx:()=>{S.stability=clamp(S.stability-2,0,100);log("people","🏚️","Беженцы ушли вдоль реки.")}}]},
 {id:"drought",w:3,cd:35,cond:()=>S.tick%4===1&&S.era>=1,title:"Засуха",icon:"🏜️",text:()=>"Небо как раскалённая бронза.",ch:[
  {t:"Копать колодцы",h:"Строители спасают",fx:()=>{if(workersOf("builder").count>0||bcount("field")>1){addRes("grain",4);log("people","🏜️","Вода найдена в глубине.")}else{addRes("grain",-stock("grain")*.4);addRes("berries",-stock("berries")*.3);log("people","🏜️","Засуха забрала своё.")}}},
  {t:"Молиться",h:"Как решит небо",fx:()=>{if(chance(.5)){addRes("grain",5);log("people","🌧️","Дождь пришёл.")}else{addRes("grain",-stock("grain")*.35);log("people","🏜️","Небо осталось медным.")}}}]},
 {id:"feast",w:3,cd:30,cond:()=>foodUnits()>popTotal()*4,title:"Пир",icon:"🎉",text:()=>"Запасы полны, осень щедра.",ch:[
  {t:"Устроить (20 пищи)",h:"+согласие, +репутация",fx:()=>{if(foodUnits()<20){toast("Не хватает пищи","warn");return}removeFood(20);S.stability=clamp(S.stability+10,0,100);const rd=rulingDyn();if(rd)rd.rep+=5;log("rod","🎉","Пир гремел до рассвета.")}},
  {t:"Сберечь",h:"Расчёт",fx:()=>{log("rod","🌙","Пир отложен.")}}]},
 {id:"apprentice",w:3,cd:30,cond:()=>alive().some(p=>age(p)>=6&&age(p)<16&&p.apprenticeOf==null),title:"Юный ученик",icon:"🎓",text:()=>"Подросток неотступно ходит за мастером, повторяя каждое движение рук.",ch:[
  {t:"Взять в ученики",h:"30% опыта учителя",fx:()=>{assignApprentices();const k=alive().find(p=>p.apprenticeOf!=null);if(k){const t=byId(k.apprenticeOf);log("people","🎓",`${esc(k.name)} становится учеником ${esc(t?t.name:"мастера")}: 30% опыта учителя идёт ребёнку, учитель копит на 30% медленнее.`)}else log("people","🎓","Свободных мастеров нет — пусть подрастёт.")}},
  {t:"Пусть подрастёт",h:"Ничего",fx:()=>{log("people","🚶","Всему свой срок.")}}]},
 {id:"heirRivalry",w:3,cd:60,cond:()=>{const r=ruler();return r&&r.alive&&kidsOf(r.id).filter(k=>age(k)>=16).length>=2},title:"Соперники крови",icon:"👥",text:()=>{const ks=kidsOf(ruler().id).filter(k=>age(k)>=16);return`${esc(ks[0].name)} и ${esc(ks[1].name)} спорят о костре власти.`},ch:[
  {t:"Назвать старшего",h:"Обида младшего",fx:()=>{S.stability=clamp(S.stability+3,0,100);const ks=kidsOf(ruler().id).filter(k=>age(k)>=16);if(ks[1]&&!ks[1].traits.includes("wrath"))ks[1].traits.push("wrath");log("rod","👑","Младший ушёл точить обиду.")}},
  {t:"Пусть решит дело",h:"Оба крепнут",fx:()=>{kidsOf(ruler().id).filter(k=>age(k)>=16).forEach(k=>{for(const sk in k.sk)k.sk[sk]+=20});S.stability=clamp(S.stability-2,0,100);log("rod","⚒️","Пусть руки скажут, кто глубже.")}}]},
 {id:"plague",w:2,cd:80,cond:()=>S.era>=2&&popTotal()>15,title:"Мор",icon:"☠️",text:()=>"Чёрная хворь пришла с тропами.",ch:[
  {t:"Карантин и травы",h:"Проверка целителей",fx:()=>{const h=workersOf("healer");if(h.avg>=4||has("medicine")){S.demo.a=Math.max(0,S.demo.a-1);log("people","🌿","Мор остановлен на пороге.")}else{const d=2+irnd(3)+Math.floor(S.demo.a*.06);S.demo.a=Math.max(0,S.demo.a-d);S.stability=clamp(S.stability-8,0,100);log("people","☠️",`Мор унёс ${d} душ.`)}}},
  {t:"Жечь очаги",h:"Жестоко",fx:()=>{S.demo.a=Math.max(0,S.demo.a-1);S.stability=clamp(S.stability-4,0,100);addRes("hides",-stock("hides")*.3);log("people","🔥","Мор отступил, оставив пепелища.")}}]},
 {id:"goldvein",w:2,cd:60,cond:()=>has("mining"),title:"Богатая жила",icon:"⛏️",text:()=>"Руда лежит густо, как мёд.",ch:[
  {t:"Расширить добычу",h:"+руда",fx:()=>{addRes("copperOre",8);if(has("iron_t"))addRes("ironOre",8);if(has("gunpowder"))addRes("saltpeter",5);log("people","⛏️","Шахтёры поют под землёй.")}}]},
 {id:"fire",w:2,cd:70,cond:()=>popTotal()>6,title:"Пожар",icon:"🔥",text:()=>"Огонь, который кормил, теперь пожирает.",ch:[
  {t:"Всем тушить",h:"Потери малы",fx:()=>{addRes("hides",-stock("hides")*.4);addRes("sticks",-stock("sticks")*.3);log("people","🔥","Пожар отбили всем миром.")}},
  {t:"Спасать людей",h:"Запасы горят",fx:()=>{addRes("hides",-stock("hides")*.8);addRes("sticks",-stock("sticks")*.6);addRes("wood",-stock("wood")*.4);S.stability=clamp(S.stability-3,0,100);log("people","🔥","Люди целы, запасы — пепел.")}}]},
 {id:"omen_elders",w:2,cd:90,cond:()=>{const r=ruler();return r&&r.alive&&age(r)>52&&kidsOf(r.id).length===0},title:"Совет старейшин",icon:"🕯️",text:()=>{const r=ruler();return`«Виски седые, а колыбель пуста», — говорят ${esc(r.name)} старейшины.`},ch:[
  {t:"Прислушаться",h:"Шанс наследника",fx:()=>{S.flags.heirAdvice=1;S.stability=clamp(S.stability+2,0,100);log("rod","🕯️","Народ одобрил перемену.")}},
  {t:"Отмахнуться",h:"Гордыня",fx:()=>{S.stability=clamp(S.stability-3,0,100);log("rod","🕯️","Старейшины ушли, качая головами.")}}]},
 {id:"contact",w:6,cd:90,cond:()=>S.stage>=8&&!S.flags.contacted,title:"Первый контакт",icon:"👽",text:()=>"Сигнал пришёл не с земли. Чужой разум предлагает границу или войну.",ch:[
  {t:"Мир расам",h:"Отношения теплеют",fx:()=>{S.flags.contacted=1;S.world.ents.forEach(e=>{if(e.race!=="люди")e.rel=clamp(e.rel+35,-100,100)});S.knowledge+=40;log("world","👽","Первый договор между расами подписан светом.")}},
  {t:"Война за звёзды",h:"Чужие — враги",fx:()=>{S.flags.contacted=1;S.world.ents.forEach(e=>{if(e.race!=="люди"){e.rel=-70;e.personality.aggr=1}});log("war","👽","<b class='bad'>Война рас началась.</b>");SFX.war()}}]},
 {id:"inspiration",w:4,cd:25,cond:()=>true,title:"Озарение",icon:"💡",text:()=>{const p=pick(alive().filter(x=>age(x)>=12));return`${esc(p?p.name:"Кто-то")} сделал то, чего не делал никто прежде.`},ch:[
  {t:"Закрепить",h:"+знания, +опыт",fx:()=>{S.knowledge+=5+S.era*4;const p=pick(alive().filter(x=>age(x)>=12&&x.id!==S.rulerId));if(p){const sk=p.job?JOBS[p.job].sk:"gather";p.sk[sk]=(p.sk[sk]||0)+30}log("tech","💡","Озарение стало знанием.")}}]},
 {id:"defeat",w:0,cond:()=>false,title:"Поражение",icon:"🏳️",text:v=>`Войска ${esc(v.en)} теснят ваши отряды.`,ch:[
  {t:"Заплатить дань",h:"−25% пищи, мир",fx:v=>{FOOD_ORDER.forEach(f=>addRes(f,-stock(f)*.25));const e=S.world.ents.find(x=>x.id===v.eid);if(e){e.status="scouted";e.rel=clamp(e.rel-15,-100,100);e.leads=false}S.stability=clamp(S.stability-6,0,100);log("war","🏳️","Мир куплен ценой гордости.")}},
  {t:"Стоять насмерть",h:"Война продолжается",fx:()=>{S.stability=clamp(S.stability-4,0,100);log("war","🛡️","«Ни пяди».")}}]}
];
function triggerEventById(eid,vars){const ev=EVENTS.find(e=>e.id===eid);if(!ev)return;S.pendingDecision={eid,vars};renderDecision();SFX.event()}
function maybeEvent(){
 if(S.pendingDecision||S.gameOver||S.succession)return;
 S.eventCd--;if(S.eventCd>0)return;
 S.eventCd=(S.diff==="soft"?10:7)+irnd(8);
 const pool=EVENTS.filter(e=>e.w>0&&e.cond()&&!(S.regenUsed[e.id]&&S.tick-S.regenUsed[e.id]<e.cd));
 if(!pool.length)return;
 let tot=0;pool.forEach(e=>tot+=e.w);let roll=rnd()*tot;
 for(const e of pool){roll-=e.w;if(roll<=0){S.regenUsed[e.id]=S.tick;triggerEventById(e.id,{});return}}
}
function resolveChoice(i){
 const pd=S.pendingDecision;if(!pd)return;
 const ev=EVENTS.find(e=>e.id===pd.eid);if(!ev)return;
 S.pendingDecision=null;$("decision").innerHTML="";
 ev.ch[i].fx(pd.vars||{});
 markAll();renderAll();
}
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== 'undefined' && module.exports) {
  Object.assign(globalThis, { EVENTS, triggerEventById, maybeEvent, resolveChoice });
  module.exports = { EVENTS, triggerEventById, maybeEvent, resolveChoice };
}
