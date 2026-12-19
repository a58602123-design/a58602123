(function(){
'use strict';
var D=null, W=window, $=function(id){return document.getElementById(id)};
var WIDE=function(){return W.innerWidth>=900};

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function isNum(v){return typeof v==='number'&&isFinite(v)}
function fmt(v,d){if(!isNum(v))return null;return v.toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d})}
function pct(v,d){if(!isNum(v))return null;var a=Math.abs(v);if(a>=1000)return v>0?'>+999%':'<−999%';if(d==null)d=a>=100?0:(a>=10?0:1);return (v>0?'+':v<0?'−':'')+fmt(a,d)+'%'}
function signInt(v){if(!isNum(v))return null;return (v>0?'+':v<0?'−':'')+fmt(Math.abs(Math.round(v)),0)}
function price(v){if(!isNum(v))return null;if(v>=10000)return fmt(v,0);if(Math.abs(v-Math.round(v))<1e-9)return fmt(v,0);return fmt(v,v>=100?1:2)}
function cls(v){return !isNum(v)||v===0?'flat':(v>0?'up':'dn')}
function NA(){return '<span class="na">—</span>'}

// 紅增綠減，越深越多（scale＝到最深的幅度）
function heat(v,scale){
  if(!isNum(v)||v===0)return '';
  var t=Math.min(Math.abs(v)/scale,1), a=(0.10+0.45*t).toFixed(2);
  var c=v>0?'214,58,58':'22,146,79';
  return 'background:rgba('+c+','+a+');color:'+(v>0?'#9b1c1c':'#166534');
}
// 灰藍＝數字高低（本益比、毛利率）
function blue(v,lo,hi){
  if(!isNum(v))return '';
  var t=hi>lo?Math.max(0,Math.min(1,(v-lo)/(hi-lo))):0.5;
  return 'background:rgba(120,140,180,'+(0.06+0.42*t).toFixed(2)+')';
}

function spark(arr){
  if(!arr||arr.length<2)return NA();
  var w=120,h=40,p=3,mn=Math.min.apply(null,arr),mx=Math.max.apply(null,arr),r=mx-mn||1;
  var pts=arr.map(function(v,i){return [(p+i*(w-2*p)/(arr.length-1)).toFixed(1),(h-p-(v-mn)/r*(h-2*p)).toFixed(1)]});
  var up=arr[arr.length-1]>=arr[0], col=up?'#d63a3a':'#16924f', fill=up?'rgba(214,58,58,.12)':'rgba(22,146,79,.12)';
  var line=pts.map(function(q){return q.join(',')}).join(' ');
  var last=pts[pts.length-1];
  return '<svg class="spark" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" aria-label="近一年走勢">'+
    '<polygon points="'+p+','+(h-p)+' '+line+' '+(w-p)+','+(h-p)+'" fill="'+fill+'"/>'+
    '<polyline points="'+line+'" fill="none" stroke="'+col+'" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>'+
    '<circle cx="'+last[0]+'" cy="'+last[1]+'" r="2.6" fill="'+col+'"/></svg>';
}
function maTri(s){
  var ks=['up20','up60','up240'];
  if(!ks.some(function(k){return typeof s[k]==='boolean'}))return NA();
  return '<div class="ma">'+ks.map(function(k){var b=s[k];return typeof b!=='boolean'?'<i class="na">·</i>':(b?'<i class="up">▲</i>':'<i class="dn">▼</i>')}).join('')+'<small>月季年</small></div>';
}

/* ---------- 基本面好壞：紅＝好、綠＝差，兩階深淺＋一行評語 ---------- */
var GRADE_BG={'2':'rgba(214,58,58,.55)','1':'rgba(214,58,58,.22)','0':'#f3f4f6','-1':'rgba(22,146,79,.22)','-2':'rgba(22,146,79,.55)'};
var GRADE_FG={'2':'#7f1414','1':'#9b1c1c','0':'#3d4450','-1':'#166534','-2':'#0b4d26'};
function gcell(main,lv,word){if(main==null)return {html:NA()};return {html:'<div class="cell2 gd"><b>'+main+'</b><span>'+esc(word||'')+'</span></div>',style:'background:'+GRADE_BG[lv]+';color:'+GRADE_FG[lv]}}
function median(a){a=a.filter(isNum).sort(function(x,y){return x-y});if(!a.length)return null;var m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2}
var GR={
  /* 門檻 12/11 定案：參考 GPT、Gemini 建議後由 Claude 決定（都屬實務門檻，非公認標準） */
  growth:function(v){if(!isNum(v))return null;return v>=30?[2,'大增']:v>=10?[1,'成長']:v>-10?[0,'持平']:v>-30?[-1,'衰退']:[-2,'大減']},
  pe:function(s,g){if(!isNum(s.pe)||s.pe<=0)return isNum(s.eps)&&s.eps<0?[-2,'虧損']:null;var v=g.map(function(x){return x.pe>0?x.pe:null}).filter(isNum);if(v.length<5)return [0,'樣本少'];var r=s.pe/median(v);
    return r<=0.75?[2,'便宜']:r<=0.9?[1,'略便宜']:r<=1.1?[0,'中等']:r<=1.35?[-1,'略貴']:[-2,'偏貴']},
  gm:function(s,g){if(!isNum(s.gm))return null;if(isNum(s.gmLY)){var d=s.gm-s.gmLY;return [d>=3?2:d>=1?1:d>-1?0:d>-3?-1:-2,(d>=0?'+':'−')+fmt(Math.abs(d),1)+'點']}
    var v=g.map(function(x){return x.gm}).filter(isNum);if(v.length<5)return [0,''];var d2=s.gm-median(v);return [d2>=10?2:d2>=3?1:d2>-3?0:d2>-10?-1:-2,d2>=3?'偏高':d2>-3?'中等':'偏低']}
};
/* ---------- 處置徽章、法說會、技術訊號（12/11 參考處置王、股市智投） ---------- */
var DISP={'注':['注','注意股（證交所／櫃買公告）'],'處':['處','處置中'],'候':['候','官方處置候選名單']};
function daysTo(d){if(!d)return null;var t=new Date(d+'T00:00:00+08:00'), b=new Date((BASE||D).date+'T00:00:00+08:00');return Math.round((t-b)/864e5)}
/* 12/18 尾大師：多位老師一樣有推薦的要特別標記；N 字線型或開始飆漲要特別提醒 */
var TSHORT={'陳於晨':'於晨','黎志建Vic':'Vic','萬寶投顧研究部':'萬寶'};function tShort(x){return TSHORT[x]||x}
/* 12/19 尾大師選卡：⭐ 旁邊標上老師可靠度（影片推薦回測） */
var RELC={'紅燈':'🔴','綠燈':'🟢','黃燈':'🟡','樣本不足':'⚪','未回測':'⚪'};
function relOf(x){var g=(D.groups||[]).filter(function(g){return g.kind==='teacher'})[0];return g&&g.rel?g.rel[x]:null}
function tRel(x){var r=relOf(x);return tShort(x)+(r&&r.light==='紅燈'?'🔴':'')}
function recN(s){return s.rec?s.rec.n||0:0}
function recAlerts(s){var r=s.rec,o=[];if(!r)return o;
  if(r.nz==='N字成立')o.push(['hot','N字再突破']);
  if(isNum(s.pct)&&s.pct>=5&&!s.liveBad){if(D.live&&!D.live.closed)o.push(['hot','盤中大漲'+pct(s.pct,1)]);else if(isNum(s.vr)&&s.vr>=2)o.push(['hot','開始飆漲']);}
  if(r.nz==='休息中')o.push(['wait','N字休息中',isNum(r.nzPx)?'收盤過 '+price(r.nzPx)+' 才算再突破':'']);
  if(r.nz==='剛突破新高')o.push(['wait','剛突破一年新高']);
  return o}
function recTags(s){return recAlerts(s).map(function(x){return '<span class="ra ra-'+x[0]+'">'+(x[0]==='hot'?'⚡':'')+esc(x[1])+(x[2]?'<small>'+esc(x[2])+'</small>':'')+'</span>'}).join('')}
function badges(s){var h=recN(s)>=2?'<i class="bdg b-star" title="'+recN(s)+' 位老師看多">⭐</i>':'';if(s.disp&&DISP[s.disp])h+='<i class="bdg b-'+(s.disp==='處'?'c':s.disp==='注'?'a':'w')+'" title="'+DISP[s.disp][1]+'">'+DISP[s.disp][0]+'</i>';
  var n=daysTo(s.conf);if(n!=null&&n>=0&&n<=7)h+='<i class="bdg b-f" title="法說會 '+esc(s.conf)+'">法</i>';return h}
function signals(s){var o=[],c=s.close,pv=isNum(c)&&isNum(s.chg)?c-s.chg:null;if(s.liveBad)return o;
  function cross(k,n){if(!isNum(s[k])||!isNum(pv)||!isNum(c))return;if(pv<s[k]&&c>=s[k])o.push(['up','突破'+n]);else if(pv>=s[k]&&c<s[k])o.push(['dn','跌破'+n])}
  cross('ma20','月線');cross('ma60','季線');
  if(isNum(s.hi20)&&isNum(c)&&c>s.hi20)o.push(['up','20日新高']);if(isNum(s.lo20)&&isNum(c)&&c<s.lo20)o.push(['dn','20日新低']);
  if(isNum(s.vr)&&s.vr>=2)o.push(['vol','量增'+fmt(s.vr,1)+'倍']);return o}
function sigTags(s){return signals(s).map(function(x){return '<span class="sig sg-'+x[0]+'">'+esc(x[1])+'</span>'}).join('')}
/* ---------- 判斷標準（顏色管理，12/11）：漲跌用底色紅綠；超標另用「外框＋小標籤」，不和紅漲綠跌混淆 ---------- */
var RULES={
  turn:{n:'週轉率',lv:[['正常','未滿 5%'],['偏高','5%～10%'],['過熱','10% 以上']],f:function(s){var v=s.turn;return !isNum(v)?0:v>=10?2:v>=5?1:0},src:'官方：證交所注意股標準，當日週轉率 10% 以上（第 4、10 款）、5% 以上（第 6 款）'},
  dt:{n:'當沖率',lv:[['正常','未滿 40%'],['偏高','40%～60%'],['過熱','超過 60%']],f:function(s){var v=s.dt;return !isNum(v)?0:v>60?2:v>=40?1:0},src:'官方：證交所注意股第 13 款，當沖占成交量超過 60%；40% 是推論'},
  vr:{n:'量比',lv:[['正常','未滿 2 倍'],['偏高','2～5 倍'],['過熱','5 倍以上']],f:function(s){var v=s.vr;return !isNum(v)?0:v>=5?2:v>=2?1:0},src:'官方：證交所注意股第 3、9 款，成交量達 60 日均量 5 倍（看板量比是對 20 日均量，屬近似）；2 倍是推論'},
  offma:{n:'離月線',lv:[['正常','±10% 內'],['偏高','+10%～+20%（低於 −10% 標偏低）'],['過熱','+20% 以上（低於 −20% 標超跌）']],f:function(s){var v=s.offMa20;return !isNum(v)?0:v>=20?2:v>=10?1:v<=-20?-2:v<=-10?-1:0},src:'推論：常見月線乖離經驗值，官方沒有乖離標準'},
  r20:{n:'近 20 日漲跌',lv:[['正常','未滿 +30%'],['偏高','+30%～+50%'],['過熱','+50% 以上']],f:function(s){var v=s.r20;return !isNum(v)?0:v>=50?2:v>=30?1:0},src:'推論：官方注意股看 6 日累積漲 25%（第 1 款）、30 日漲 100%（第 2 款），20 日門檻取中間'},
  ytd:{n:'今年以來',lv:[['正常','未滿 +100%'],['偏高','+100%～+200%'],['過熱','+200% 以上']],f:function(s){var v=s.ytd;return !isNum(v)?0:v>=200?2:v>=100?1:0},src:'推論：官方第 2 款是 30 日 100%、60 日 130%、90 日 160%，全年沒有官方標準'},
  pe:{n:'本益比',lv:[['正常','未滿 60 倍'],['—',''],['過熱','60 倍以上']],f:function(s){var v=s.pe;return isNum(v)&&v>=60?2:0},src:'官方：證交所注意股第 6 款，本益比達 60 倍以上（顏色另依同族群比較）'},
  sell:{n:'法人 5 日賣超',lv:[['正常','賣超少於當日成交量'],['偏高','賣超達當日成交量 1 倍'],['過熱','賣超達當日成交量 2 倍']],f:null,src:'推論：用當日成交量當尺，官方沒有法人賣超標準'}
};
function sellLv(v,s){if(!isNum(v)||v>=0||!isNum(s.vol)||s.vol<=0)return 0;var r=-v/s.vol;return r>=2?2:r>=1?1:0}
var ALW={'2':'過熱','1':'偏高','-1':'偏低','-2':'超跌'};
function alertWrap(r,lv,word){if(!lv)return r;r=r||{};r.cls=(r.cls?r.cls+' ':'')+'al al'+(lv>0?lv:'n'+(-lv));r.html=(r.html==null?NA():r.html)+'<em class="alw">'+(word||ALW[lv])+'</em>';return r}
function infoBtn(k){return RULES[k]?'<button class="ib" data-k="'+k+'" aria-label="判斷標準">ⓘ</button>':''}
function ruleHtml(k){var r=RULES[k];return '<b>'+esc(r.n)+'</b><ul>'+r.lv.filter(function(x){return x[1]}).map(function(x,i){return '<li><i class="lvl l'+i+'">'+esc(x[0])+'</i>'+esc(x[1])+'</li>'}).join('')+'</ul><small>'+esc(r.src)+'</small>'}
/* ---------- 欄位定義：技術面放最重 ---------- */
function rangeOf(list,key){var v=list.map(function(s){return s[key]}).filter(isNum);return v.length?[Math.min.apply(null,v),Math.max.apply(null,v)]:[0,1]}
var COLS={
  today:{h:'今日',sub:'收盤・漲跌',w:22,td:function(s){var p=s.pct;return {html:'<div class="cell2"><b>'+(price(s.close)||'—')+'</b><span class="'+cls(p)+'">'+(pct(p,2)||'—')+'</span>'+(s.liveBad?'<small class="lv-bad">'+esc(s.pctNote||'資料異常')+'</small>':s.liveLate?'<small class="lv-late">'+esc(s.pctNote)+'</small>':noData(s)?'<small class="lv-bad">收盤資料未到</small>':s.lim?'<small class="lv-lim">'+(s.lim==='down'?'跌停':'漲停')+'</small>':'')+'</div>',style:heat(p,6),cls:''}}},
  spark:{h:'近一年',sub:'週收盤',w:26,td:function(s){return {html:spark(s.spark)}}},
  ma:{h:'均線',sub:'在線上▲ 線下▼',w:17,td:function(s){return {html:maTri(s)}}},
  vr:{h:'量比',sub:'今日÷20日',w:14,rk:'vr',td:function(s){var v=s.vr;return alertWrap({html:isNum(v)?fmt(v,2):NA()},RULES.vr.f(s))}},
  ytd:{h:'今年',sub:'以來',w:20,rk:'ytd',td:function(s){return alertWrap({html:pct(s.ytd,0)||NA(),style:heat(s.ytd,120)},RULES.ytd.f(s))}},
  off:{h:'距一年',sub:'高點',w:20,td:function(s){return {html:pct(s.offHigh,0)||NA(),style:heat(s.offHigh,70)}}},
  r20:{h:'近20日',sub:'漲跌',w:20,rk:'r20',td:function(s){return alertWrap({html:pct(s.r20,0)||NA(),style:heat(s.r20,25)},RULES.r20.f(s))}},
  offma:{h:'離月線',sub:'%',w:20,rk:'offma',td:function(s){return alertWrap({html:pct(s.offMa20)||NA(),style:heat(s.offMa20,15)},RULES.offma.f(s))}},
  f5:{h:'外資',sub:'5日・今日 張',w:20,rk:'sell',td:function(s,g){return alertWrap(chip(s.f5,g,'f5',0,s.fT),sellLv(s.f5,s),'賣壓')}},
  i5:{h:'投信',sub:'5日・今日 張',w:20,rk:'sell',td:function(s,g){return alertWrap(chip(s.i5,g,'i5',0,s.iT),sellLv(s.i5,s),'賣壓')}},
  d5:{h:'自營',sub:'5日・今日 張',w:20,rk:'sell',td:function(s,g){return alertWrap(chip(s.d5,g,'d5',0,s.dT),sellLv(s.d5,s),'賣壓')}},
  m5:{h:'融資',sub:'5日增減',w:20,td:function(s,g){return chip(s.m5,g,'m5')}},
  tv:{h:'成交值',sub:'億',w:18,td:function(s,g){if(!isNum(s.tv))return {html:NA()};var mx=Math.max.apply(null,g.map(function(x){return x.tv||0}))||1;return {html:fmt(s.tv,s.tv>=100?0:1),style:'background:rgba(59,111,216,'+(0.06+0.4*s.tv/mx).toFixed(2)+')'}}},
  turn:{h:'週轉率',sub:'%',w:16,rk:'turn',td:function(s){var v=s.turn;return alertWrap({html:isNum(v)?fmt(v,2):NA()},RULES.turn.f(s))}},
  dt:{h:'當沖率',sub:'%',w:16,rk:'dt',td:function(s){var v=s.dt;return alertWrap({html:isNum(v)?fmt(v,0):NA()},RULES.dt.f(s))}},
  pe:{h:'本益比',sub:'比同族群',w:22,rk:'pe',td:function(s,g){var r=GR.pe(s,g);var v=isNum(s.pe)&&s.pe>0?(s.pe>200?'>200':fmt(s.pe,1)):(r?'—':null);return alertWrap(r?gcell(v,r[0],r[1]):{html:NA()},RULES.pe.f(s))}},
  rev:{h:'月營收',sub:'年增',w:22,subf:function(g){var m=(g.filter(function(x){return x.revMonth})[0]||{}).revMonth;return m?(+m.slice(4))+'月年增':'年增'},td:function(s){var r=GR.growth(s.revYoY);return r?gcell(pct(s.revYoY),r[0],r[1]):{html:NA()}}},
  gm:{h:'毛利率',sub:'今年前三季',w:22,td:function(s,g){var r=GR.gm(s,g);return r?gcell(fmt(s.gm,s.gm>=10?0:1)+'%',r[0],r[1]):{html:NA()}}},
  eps:{h:'EPS',sub:'今年累計・年增',w:24,td:function(s){if(!isNum(s.eps))return {html:NA()};var r=GR.growth(s.epsYoY)||[0,''];if(s.eps<0)r=[-2,'虧損'];return gcell(fmt(s.eps,2),r[0],r[1])}},
  news:{h:'近期消息',sub:'重大訊息・新聞（日期／來源）',w:100,td:function(s){var n=(s.news||[]).slice(0,2);if(!n.length)return {html:'<span class="na">近兩週沒有消息</span>',cls:'txt'};
    return {html:n.map(function(x){return '<div class="nw"><span class="nw-d">'+esc(x.d.slice(5).replace('-','/'))+'</span>'+(x.cat==='重大訊息'?'<span class="tag short">重訊</span>':'')+esc(x.t)+'<small>（'+esc(x.src)+'）</small></div>'}).join(''),cls:'txt'}}},
  pick:{h:'名單',sub:'榜別・型態',w:34,td:function(s){var ps=s.picks||[];return {html:ps.map(function(p){return '<span class="tag long">'+esc(p.src==='搜股2'?'搜股2':'雙榜')+'・'+esc(p.board)+'</span><span class="tag">'+esc(p.pattern)+'</span>'}).join('')||NA(),cls:'txt'}}},
  trig:{h:'突破價',sub:'失效價',w:20,td:function(s){var p=(s.picks||[])[0]||{};return {html:'<div class="cell2"><b>'+(price(p.trigger)||'—')+'</b><span class="dn">'+(price(p.stop)||'—')+'</span></div>'}}},
  ryoy:{h:'營收年增',sub:'最新一月',w:14,subf:function(g){var m=(g.map(function(x){return (x.revsig||x.revM||{}).ym}).filter(Boolean)[0]||'');return m?(+m.slice(5))+'月年增':'最新一月'},td:function(s){var v=(s.revsig||s.revM||{}).yoy;if(!isNum(v))v=s.revYoY;return {html:isNum(v)?pct(v,1):NA(),style:heat(v,60)}}},
  rmom:{h:'營收月增',sub:'比上個月',w:14,td:function(s){var v=(s.revsig||{}).mom;if(!isNum(v))v=(s.revM||{}).mom;return {html:isNum(v)?pct(v,1):NA(),style:heat(v,30)}}},
  rym:{h:'營收',sub:'年增・月增',w:22,subf:function(g){var m=(g.map(function(x){return (x.revsig||x.revM||{}).ym}).filter(Boolean)[0]||'');return m?(+m.slice(5))+'月 年增・月增':'年增・月增'},td:function(s){var r=s.revsig||s.revM||{}, y=isNum(r.yoy)?r.yoy:s.revYoY, m=r.mom;
    return {html:'<div class="cell2 nw"><b class="'+cls(y)+'">'+(isNum(y)?pct(y,0):'—')+'</b><span class="'+cls(m)+'">'+(isNum(m)?'月'+pct(m,0):'—')+'</span></div>',style:heat(y,60)}}},
  bx:{h:'突破',sub:'日期・價・至今',w:20,td:function(s){var b=s.box||{};var v=isNum(b.c)&&isNum(s.close)?(s.close/b.c-1)*100:null;return {html:'<div class="cell2 nw"><b>'+esc((b.d||'').slice(5).replace('-','/'))+'</b><small class="bxp">'+(price(b.c)||'—')+'</small><span class="'+cls(v)+'">'+(isNum(v)?pct(v,1):'—')+'</span></div>',style:heat(v,20)}}},
  l60:{h:'觸發',sub:'日期・線型・至今',w:22,td:function(s){var b=s.l60||{};var v=isNum(b.c)&&isNum(s.close)?(s.close/b.c-1)*100:null;return {html:'<div class="cell2 nw"><b>'+esc((b.d||'').slice(5).replace('-','/'))+'</b><small class="bxp">'+esc(b.trig||'—')+(b.mkt?'・'+esc(b.mkt):'')+'</small><span class="'+cls(v)+'">'+(isNum(v)?pct(v,1):'—')+'</span></div>',style:heat(v,20)}}},
  l60f:{h:'基本面',sub:'近 3 月年增',w:22,td:function(s){var b=s.l60||{};return {html:b.fund?'<small class="l60f">'+esc(b.fund)+'</small>':NA()}}},
  bxd:{h:'突破日',sub:'突破收盤',w:16,td:function(s){var b=s.box||{};return {html:'<div class="cell2"><b>'+esc((b.d||'').slice(5).replace('-','/'))+'</b><span>'+(price(b.c)||'—')+'</span></div>'}}},
  bxr:{h:'突破後',sub:'到今天',w:14,td:function(s){var b=s.box||{};var v=isNum(b.c)&&isNum(s.close)?(s.close/b.c-1)*100:null;return {html:isNum(v)?pct(v,1):NA(),style:heat(v,20)}}},
  tch:{h:'老師',sub:'看多・看空',w:30,td:function(s){var r=s.rec||{};var n=r.n||0;return {html:'<div class="cell2 tchc"><b>'+(n>=2?'⭐ ':'')+(n?n+' 位看多':'提及')+'</b><span>'+esc((r.bull||[]).concat((r.mid||[]).map(function(x){return x+'（提及）'})).map(function(x){var m=x.indexOf('（提及）')>0;return tRel(x.replace('（提及）',''))+(m?'（提及）':'')}).join('、'))+'</span>'+((r.bear||[]).length?'<span class="dn">看空：'+esc(r.bear.map(tShort).join('、'))+'</span>':'')+'</div>',cls:'txt',style:n>=2?'background:#fff7ed':''}}},
  nz:{h:'線型',sub:'N字・飆漲',w:26,td:function(s){var t=recTags(s);return {html:t||'<span class="na">'+esc((s.rec||{}).nz||'—')+'</span>',cls:'txt'}}},
  rsur:{h:'驚喜分數',sub:'越高越超預期',w:12,td:function(s){var v=(s.revsig||{}).sur;return {html:isNum(v)?fmt(v,2):NA()}}},
  sscore:{h:'空頭分',sub:'越負越空',w:16,td:function(s){var v=(s.short||{}).score;return {html:isNum(v)?(v>0?'+':'')+v:NA(),style:heat(v,3)}}},
  sstop:{h:'停損',sub:'空單',w:18,td:function(s){return {html:price((s.short||{}).stop)||NA()}}},
  stech:{h:'技術面',sub:'掃描說明',w:40,td:function(s){return {html:esc((s.short||{}).tech||''),cls:'txt'}}}
};
function chip(v,g,k,inv,today){
  if(!isNum(v))return {html:NA()};
  var mx=Math.max.apply(null,g.map(function(s){return Math.abs(s[k]||0)}))||1;
  var t=Math.abs(v)>=10000?(v>0?'+':'−')+fmt(Math.abs(v)/10000,1)+'萬':signInt(v);
  if(isNum(today))t='<div class="cell2"><b>'+t+'</b><span>'+(Math.abs(today)>=10000?(today>0?'+':'−')+fmt(Math.abs(today)/10000,1)+'萬':signInt(today))+'</span></div>';
  return {html:t,style:heat(inv?-v:v,mx),cls:'chipc'};
}
var FACETS={
  tech:{name:'技術',star:true,grp:'技術面',cols:['today','spark','ma','vr']},
  pos:{name:'位置',grp:'技術面・位置',cols:['today','ytd','off','r20','offma']},
  vol:{name:'量能',grp:'量能・當沖',cols:['today','tv','turn','dt']},
  chip:{name:'籌碼',grp:'籌碼面',cols:['f5','i5','d5','m5']},
  fund:{name:'基本',grp:'基本面・紅好綠差',cols:['pe','rev','gm','eps']},
  news:{name:'消息',grp:'消息面',cols:['news']},
  long:{name:'名單',grp:'多頭名單',cols:['today','pick','trig']},
  short:{name:'名單',grp:'空頭&狂飆',cols:['today','sscore','sstop','stech']},
  revenue:{name:'營收',grp:'營收訊號（R1＋R2A＋R3）・營收・EPS・法人',cols:['today','rsur','rym','eps','f5']},
  box:{name:'訊號',grp:'3年箱子突破・營收・法人',cols:['today','bx','rym','f5']},
  long60:{name:'訊號',grp:'長抱 60 日・先基本面再線型',cols:['today','l60','l60f','f5']},
  teacher:{name:'老師',grp:'老師推薦・線型',cols:['today','tch','nz']}
};
function facetsFor(g){var f=['tech','pos','vol','chip','fund'];/* 12/18 22:43 尾大師：新聞不用抓了 → 消息面整個拿掉 */if(g.kind==='long')f.unshift('long');if(g.kind==='short')f.unshift('short');if(g.kind==='revenue')f.unshift('revenue');if(g.kind==='box')f.unshift('box');if(g.kind==='long60')f.unshift('long60');if(g.kind==='teacher')f.unshift('teacher');return f}
function tchBanner(g){var ss=stocksOf(g).concat(noStfOf(g)), hot=ss.filter(function(s){return recAlerts(s).some(function(x){return x[0]==='hot'})}), wt=ss.filter(function(s){return recAlerts(s).some(function(x){return x[0]==='wait'})});
  function nm(s){return '<b>'+(recN(s)>=2?'⭐':'')+esc(s.name)+' '+esc(s.code)+'</b>'+recTags(s)}
  return '<div class="rv-bn tch"><b>老師推薦・特別提醒</b>'+(hot.length?'<div class="tch-hot">'+hot.map(nm).join('<br>')+'</div>':'今天沒有 N 字再突破或開始飆漲。')+(wt.length?'<div class="tch-wait">'+wt.map(nm).join('<br>')+'</div>':'')+
  holdLine(g)+'<small>⭐＝最近 90 天有 2 位以上老師看多（於晨、Vic 黎志建、萬寶投顧研究部、價值股雷達…）。「提及」＝講到但沒說看多看空。N 字＝收盤突破前 250 日最高且量 ≥20 日均量 1.5 倍→休息 3～30 個交易日、回檔 ≤15%→收盤再突破這波高點。開始飆漲＝漲幅 ≥5% 且量 ≥20 日均量 2 倍（盤中只看漲幅 ≥5%）。'+(g.sigDate?'線型狀態是 '+esc(g.sigDate.slice(5).replace('-','/'))+' 收盤判斷。':'')+'老師說法是講者觀點，歷史統計，不是投資建議。</small>'+(g.rel?'<div class="tch-rel"><b>老師可靠度（影片推薦回測）</b>'+Object.keys(g.rel).map(function(k){var r=g.rel[k];return '<div>'+(RELC[r.light]||'')+' <b>'+esc(tShort(k))+'</b> '+esc(r.light)+'：'+esc(r.t)+'</div>'}).join('')+'<small>⭐ 只代表 2 位以上老師都看多，不代表比較準。</small></div>':'')+'</div>'}
/* 營收訊號提前關注：最上面標大盤開關；空頭時寫明回測不支持進場 */
function revBanner(g){var sw=(D.market||{}).switch||{}, on=sw.on==='開', ym=(g.month||'').replace('-','/');
  return '<div class="rv-bn '+(on?'on':'off')+'"><b>大盤開關 '+esc(sw.on||'—')+'</b>'+(on?'大盤多頭：回測期間這組持有 10 日平均贏過隨便買。':'大盤'+esc(sw.state||'空頭')+'：回測不支持進場，僅提前關注。')+
  holdLine(g)+'<small>'+esc(ym)+' 營收・R1 營收創 12 個月新高＋R2A 年增率連續加速＋R3 營收驚喜前 20%（年增>0），三條全中。第一排股票期貨，第二排一般個股。每月營收公布齊後自動更新。歷史統計，不是投資建議。</small></div>'}
/* 12/18 尾大師：每組都標持有天期、十年勝率、歷史統計不是投資建議 */
/* 只取第一句：遇到括號外的「，」「；」才切，括號內的不切（12/18 營收卡少一個括號） */
function firstClause(t){t=t||'';var d=0;for(var i=0;i<t.length;i++){var c=t[i];if(c==='（'||c==='(')d++;else if(c==='）'||c===')')d=Math.max(0,d-1);else if(d===0&&(c==='，'||c==='；'))return t.slice(0,i)}return t}
function holdLine(g){return g.hold?'<div class="rv-hold">'+(g.kind==='long60'?'長抱':'持有')+' <b>'+esc(g.hold)+'</b>・'+esc(g.win||'')+'</div>':''}
function boxBanner(g){var sw=(D.market||{}).switch||{}, on=sw.on==='開';
  return '<div class="rv-bn box"><b>3 年箱子突破・抱 60 日</b>'+(on?'大盤多頭：十年回測多頭時勝率較高。':'大盤'+esc(sw.state||'空頭')+'：空頭期突破，驗證期 60 日勝率只有 52.8%，回測不建議。')+holdLine(g)+
  '<small>條件：前 750 個交易日（約 3 年）還原收盤最高÷最低−1 ≤80%，今天收盤突破箱頂；同一檔一年只算第一次。列的是還在 60 日持有期內的訊號'+(g.last?'；最近一次：'+esc(g.last):'')+'。每天收盤後更新。歷史統計，不是投資建議。</small></div>'}

function l60Banner(g){var sw=(D.market||{}).switch||{}, on=sw.on==='開';
  return '<div class="rv-bn box l60"><b>長抱 60 日・先基本面再線型</b>'+(on?'大盤多頭（加權 > 月線 > 季線）。':'大盤'+esc(sw.state||'空頭')+'：觸發欄有標當天大盤多頭或空頭。')+holdLine(g)+
  '<small>基本面關：近 3 個月營收年增都 >0、平均 ≥15%、最新月營收創 11 個月新高（公布日隔天起算）。線型任一：N 字（突破一年新高→休息 3～30 天回檔 ≤15%→再突破）、華固型、ANT 型。只限有股票期貨、收盤 ≥10、20 日均成交值 ≥2 千萬。列的是還在 60 日持有期內的訊號'+(g.last?'；最近一次：'+esc(g.last):'')+'。和 3～5 日短打的組分開看。每天收盤後更新。長抱 60 日・歷史統計，不是投資建議。</small></div>'}

/* ---------- 頁面 ---------- */
function marketCard(){
  var m=D.market||{}, sw=m.switch||{};
  function idx(k){var x=m[k];if(!x)return '';return '<div class="mk-idx"><div class="mk-name">'+esc(x.name)+'</div><div class="mk-val">'+(fmt(x.close,2)||'—')+'</div><div class="mk-chg '+cls(x.pct)+'">'+(x.chg>0?'▲':x.chg<0?'▼':'')+fmt(Math.abs(x.chg||0),2)+'（'+(pct(x.pct,2)||'—')+'）</div>'+(isNum(x.adv)?'<div class="mk-br"><span class="up">漲 '+x.adv+'</span>・<span class="dn">跌 '+x.dec+'</span>'+(isNum(x.lu)?'<small>漲停 '+x.lu+'・跌停 '+(x.ld||0)+'</small>':'')+'</div>':'')+'</div>'}
  var on=sw.on==='開';
  return '<section class="mk" id="market"><div class="mk-row">'+idx('TAIEX')+idx('TPEx')+'</div>'+liveBar()+
    (sw.on?'<div class="mk-sw '+(on?'on':'off')+'"><span>大盤開關</span><b>'+esc(sw.on)+'</b><span>'+esc(sw.state||'')+'・'+esc(sw.season||'')+'</span></div>':'')+(isNum(sw.ma20)?'<div class="mk-note">加權月線 '+fmt(sw.ma20,0)+'、季線 '+fmt(sw.ma60,0)+'；近 20 日 <span class="'+cls(sw.r20)+'">'+pct(sw.r20,1)+'</span></div>':'')+'</section>';
}
function liveBar(){if(HIST)return '<div class="lv hist"><b>舊資料</b>這是 '+esc(HIST.replace(/-/g,'/'))+' 晚上的看板（當天收盤），不是今天。按上面「回到最新」回來。</div>';var bd=BASE.date.slice(5).replace('-','/'), L=D.live;
  if(MODE!=='live')return '';
  if(!L){var t=tpeNow(), wk=t.wd>=1&&t.wd<=5, today=tpeDate()===BASE.date;
    var msg=today?'今天已收盤，看板已是今天完整收盤資料。':(!wk||t.hm<900)?'未開盤（盤中 09:00～13:30 會每分鐘更新），下面是 '+bd+' 收盤。':LIVE&&!LIVE.ok?'即時資料暫時抓不到，下面是 '+bd+' 收盤，會自動再試。':'即時資料讀取中…';
    return '<div class="lv"><b>盤中即時</b>'+msg+'</div>'}
  var na=anomCount();
  return '<div class="lv"><b>'+(L.closed?'今日收盤':'盤中即時')+'</b>證交所 '+esc(L.t)+' 的價格'+(L.closed?'':'，每分鐘自動更新')+'。只有股價、漲跌、成交量是即時；量比、籌碼、基本面、消息仍是 '+bd+' 收盤資料，晚上 20:00 前換成今天完整資料。'+(L.late?'<br><span class="lv-late">'+(L.first?'最新一輪讀取中，先顯示上一輪的價（'+L.late+' 檔標「延遲」）。':(L.stale?'這一輪沒連上證交所，':'')+L.late+' 檔這一輪沒拿到價，沿用上一輪的價並標「延遲」。')+'</span>':'')+(L.wait?'<br><span class="lv-late">'+L.wait+' 檔今天還沒拿到即時價，先顯示 '+bd+' 收盤價。</span>':'')+(na?'<br><span class="lv-bad">'+na+' 檔報價異常，標「資料異常」，不算進平均和比大盤。</span>':'')+'</div>'}
function noStfOf(g){return (g.noStf||[]).map(function(c){return D.stocks[c]}).filter(function(s){return s&&s.name})}
function stocksOf(g){return g.codes.filter(function(c){return /^[0-9]{4}[0-9A-Z]{0,2}$/.test(c)}).map(function(c){return D.stocks[c]}).filter(function(s){return s&&s.name})}
function noData(s){return !isNum(s.close)||!isNum(s.pct)}
function naNote(ss){var n=ss.filter(function(s){return noData(s)&&!s.liveBad&&!s.liveLate}).length;return n?'<span class="lv-bad">'+(n===ss.length?'收盤資料未到':n+' 檔收盤資料未到')+'</span>':''}
function avg(a){a=a.filter(isNum);return a.length?a.reduce(function(x,y){return x+y},0)/a.length:null}

function overview(){
  var h=marketCard();
  var kinds=[['選股名單','teacher long short revenue box long60'],['追蹤族群','industry']];
  kinds.forEach(function(kd){
    var gs=D.groups.filter(function(g){return kd[1].indexOf(g.kind)>=0});
    if(kd[1]==='industry')gs.sort(function(a,b){return (avg(stocksOf(b).map(function(s){return s.pct}))||-99)-(avg(stocksOf(a).map(function(s){return s.pct}))||-99)});
    if(!gs.length)return;
    h+='<div class="sec-h"><h2>'+kd[0]+'</h2><small>'+(kd[1]==='industry'?'依今日平均漲跌排強弱':gs.length+' 組')+'・點進去看每一檔</small></div><div class="gc-wrap">';
    var txp=((D.market||{}).TAIEX||{}).pct;
    gs.forEach(function(g,gi){
      var ss=stocksOf(g), a=avg(ss.map(function(s){return s.pct}));
      var ups=ss.filter(function(s){return s.pct>0}).length, dns=ss.filter(function(s){return s.pct<0}).length;
      var on20=ss.filter(function(s){return s.up20===true}).length, has20=ss.some(function(s){return typeof s.up20==='boolean'});
      /* 12/18 尾大師：第一排有股票期貨、第二排沒有股票期貨，兩排都標明 */
      var ns=noStfOf(g);
      function tileRow(list){var rv=g.kind==='revenue'&&list.length>10, tl=rv?list.slice().sort(function(x,y){return ((y.revsig||{}).sur||-99)-((x.revsig||{}).sur||-99)}).slice(0,10):list.slice().sort(function(x,y){return (y.pct||-99)-(x.pct||-99)});
        return tl.map(function(s){
        return '<div class="tile" style="'+(heat(s.pct,6)||'background:#f1f2f4')+'"><div class="t-n">'+badges(s)+esc(s.name)+(recAlerts(s).some(function(x){return x[0]==='hot'})?'<i class="t-hot">⚡</i>':'')+'</div><div class="t-p">'+(s.liveLate==='wait'?'<small class="t-na">即時未到</small>':noData(s)&&!s.liveBad?'<small class="t-na">資料未到</small>':(pct(s.pct,1)||'—')+(s.liveLate==='late'?'<small class="t-late">延遲</small>':''))+'</div></div>'}).join('')+(rv?'<div class="tile t-more"><div class="t-n">驚喜分數前 10</div><div class="t-p"><small>另 '+(list.length-10)+' 檔收合</small></div></div>':'')}
      /* 12/18 22:10 尾大師：分排標題寫「股票期貨」「一般個股」；選股名單沒有一般個股也標出來 */
      var two=ns.length||g.kind!=='industry';
      var tiles=two?'<div class="gc-sec">股票期貨 '+ss.length+' 檔</div><div class="gc-tiles">'+tileRow(ss)+'</div><div class="gc-sec ns">一般個股'+(ns.length?' '+ns.length+' 檔':'：今天沒有')+'</div>'+(ns.length?'<div class="gc-tiles">'+tileRow(ns)+'</div>':''):'<div class="gc-tiles">'+tileRow(ss)+'</div>';
      var sg=ss.map(function(s){var x=signals(s);return x.length?'<b>'+esc(s.name)+'</b> '+x.map(function(y){return '<span class="sg-'+y[0]+'">'+esc(y[1])+'</span>'}).join('、'):''}).filter(Boolean);
      h+='<a class="gc" style="--c:'+esc(g.color)+'" href="#g='+encodeURIComponent(g.id)+'" id="g-'+esc(g.id)+'">'+
        '<div class="gc-h">'+(kd[1]==='industry'?'<span class="gc-rk">'+(gi+1)+'</span>':'')+'<span class="gc-name">'+esc(g.name)+'</span><span class="gc-n">'+(ss.length+ns.length)+' 檔</span>'+
        '<span class="gc-avg"><b class="'+cls(a)+'">'+(pct(a,2)||'—')+'</b><small>'+(ns.length?'股票期貨平均':'平均漲跌')+'</small></span></div>'+
        (g.kind==='teacher'?(function(){var al=stocksOf(g).concat(noStfOf(g)).filter(function(x){return recAlerts(x).length});return '<div class="gc-rv tch">'+(al.length?al.slice(0,4).map(function(x){return (recN(x)>=2?'⭐':'')+esc(x.name)+recTags(x)}).join('　'):'今天沒有 N 字再突破或開始飆漲')+'</div>'})():'')+(g.kind==='revenue'?'<div class="gc-rv">'+(((D.market||{}).switch||{}).on==='開'?'大盤多頭':'大盤空頭：回測不支持進場，僅提前關注')+'</div>':'')+(g.hold?'<div class="gc-hold">'+(g.kind==='long60'?'長抱 ':'持有 ')+esc(g.hold)+'・'+esc(firstClause(g.win))+'・歷史統計，不是投資建議</div>':'')+'<div class="gc-meta">'+(ns.length?'<span class="gc-scope">下面數字只算股票期貨 '+ss.length+' 檔</span>':'')+'<span>漲 <b class="up">'+ups+'</b>　跌 <b class="dn">'+dns+'</b></span>'+naNote(ss)+(g.note?'<span class="gc-note">'+esc(g.note)+'</span>':'')+
        (has20?'<span>站上月線 <b>'+on20+'</b>/'+ss.length+'</span>':'')+(isNum(a)&&isNum(txp)?'<span>比大盤 <b class="'+cls(a-txp)+'">'+pct(a-txp,2)+'</b></span>':'')+'</div>'+
        tiles+(sg.length?'<div class="gc-sig">訊號：'+sg.slice(0,4).join('；')+(sg.length>4?'；…等 '+sg.length+' 檔':'')+'</div>':'')+'<span class="gc-go">看全部指標 ›</span></a>';
    });
    h+='</div>';
  });
  return h;
}

var SORTS={
  def:{n:'預設',f:function(){return 0}},
  pct:{n:'漲跌',f:function(a,b){return (isNum(b.pct)?b.pct:-1e9)-(isNum(a.pct)?a.pct:-1e9)}},
  ma:{n:'均線',f:function(a,b){function k(s){return (s.up20?1:0)+(s.up60?1:0)+(s.up240?1:0)}return k(b)-k(a)||((b.pct||0)-(a.pct||0))}},
  high:{n:'近高點',f:function(a,b){return (isNum(b.offHigh)?b.offHigh:-1e9)-(isNum(a.offHigh)?a.offHigh:-1e9)}},
  vr:{n:'量比',f:function(a,b){return (isNum(b.vr)?b.vr:-1)-(isNum(a.vr)?a.vr:-1)}}
};
function groupPage(g,fk,sk){
  var ss=stocksOf(g), fs=facetsFor(g);
  if(fs.indexOf(fk)<0)fk=fs[0];
  var wide=WIDE(), show=wide?fs:[fk];
  var h='<button class="gp-back" onclick="location.hash=\'\'">‹ 回族群總表</button>'+(g.kind==='revenue'?revBanner(g):g.kind==='box'?boxBanner(g):g.kind==='long60'?l60Banner(g):g.kind==='teacher'?tchBanner(g):'');
  var ga=avg(ss.map(function(s){return s.pct})), tx=(D.market||{}).TAIEX||{};
  var nsn=noStfOf(g).length;
  h+='<div class="gp-sum">'+(nsn?'<span class="gc-scope">只算股票期貨 '+ss.length+' 檔</span>':'')+'<span>平均 <b class="'+cls(ga)+'">'+(pct(ga,2)||'—')+'</b></span><span>比大盤 <b class="'+cls(ga-tx.pct)+'">'+(isNum(ga)&&isNum(tx.pct)?pct(ga-tx.pct,2):'—')+'</b></span><span>站上月線 <b>'+ss.filter(function(s){return s.up20===true}).length+'</b>/'+ss.length+'</span>'+naNote(ss)+(g.note?'<span class="gc-note">'+esc(g.note)+'</span>':'')+'</div>';
  h+='<div class="gp-sort">排序：'+Object.keys(SORTS).map(function(k){return '<button data-s="'+k+'" class="'+(k===sk?'on':'')+'">'+SORTS[k].n+'</button>'}).join('')+'</div>';
  if(!wide)h+='<div class="gp-tabs" role="tablist">'+fs.map(function(k){var f=FACETS[k];return '<button class="gp-tab'+(k===fk?' on':'')+'" data-f="'+k+'" role="tab">'+(f.star?'<span class="star">★</span>':'')+esc(f.name)+'</button>'}).join('')+'</div>';
  var cols=[], grpRow='';
  show.forEach(function(k){var f=FACETS[k];var cs=f.cols.filter(function(c){return !(wide&&c==='today'&&cols.indexOf('today')>=0)});
    if(!cs.length)return;cols=cols.concat(cs);grpRow+='<th colspan="'+cs.length+'">'+esc(f.grp)+'</th>'});
  var nameW=wide?12:(cols.length>=5?24:27), tot=cols.reduce(function(a,c){return a+COLS[c].w},0);
  var colg='<colgroup><col style="width:'+nameW+'%">'+cols.map(function(c){return '<col style="width:'+((100-nameW)*COLS[c].w/tot).toFixed(2)+'%">'}).join('')+'</colgroup>';
  h+='<div class="tw"><table class="tbl c'+Math.min(cols.length,5)+'">'+colg+'<thead><tr class="grp"><th style="background:#fff;border:0"></th>'+grpRow+'</tr><tr><th style="text-align:left;padding-left:14px">公司</th>'+
    cols.map(function(c){return '<th>'+esc(COLS[c].h)+infoBtn(COLS[c].rk)+'<small>'+esc(COLS[c].subf?COLS[c].subf(ss):COLS[c].sub)+'</small></th>'}).join('')+'</tr></thead><tbody>';
  var so=SORTS[sk]||SORTS.def, ns=noStfOf(g), ncol=cols.length+1;
  /* 12/18 尾大師：第一排有股票期貨、第二排沒有股票期貨，兩排都標明；營收訊號每排各只突出驚喜分數前 10 名 */
  function rowsOf(list,label){
    list=list.slice().sort(so.f);
    var rvTop=g.kind==='revenue'&&list.length>10;if(rvTop&&sk==='def')list.sort(function(a,b){return ((b.revsig||{}).sur||-99)-((a.revsig||{}).sur||-99)});
    var r=label&&(ns.length||g.kind!=='industry')?'<tr class="stf-h"><td colspan="'+ncol+'">'+label+'（'+list.length+' 檔）</td></tr>':'';
    list.forEach(function(s,i){
      var pt=(s.picks||[])[0];
      r+='<tr class="row'+(rvTop&&i>=10?' rv-more':'')+'" data-code="'+esc(s.code)+'"><td class="nm" style="--c:'+esc(g.color)+'"><b>'+badges(s)+esc(s.name)+'</b><small>'+esc(s.code)+(s.market?'<span class="mkt">'+esc(s.market==='上櫃'?'櫃':'市')+'</span>':'')+'</small>'+(pt&&!wide?'<span class="ptag">'+esc(pt.pattern.replace(/（.*?）/g,''))+'</span>':'')+(signals(s).length?'<div class="sigs">'+sigTags(s)+'</div>':'')+'</td>'+
        cols.map(function(c){var x=COLS[c].td(s,list)||{};return '<td'+(x.cls?' class="'+x.cls+'"':'')+(x.style?' style="'+x.style+'"':'')+'>'+(x.html==null?NA():x.html)+'</td>'}).join('')+'</tr>';
    });
    if(rvTop)r+='<tr class="rv-tog-row"><td colspan="'+ncol+'"><button class="rv-tog" onclick="var t=this.closest(\'tbody\'),o=t.classList.toggle(\'all\');this.textContent=o?\'收合，只看前 10 名\':\'顯示其餘 '+(list.length-10)+' 檔\'">顯示其餘 '+(list.length-10)+' 檔</button></td></tr>';
    return r}
  h+=rowsOf(ss,'股票期貨')+'</tbody>'+(ns.length?'<tbody>'+rowsOf(ns,'一般個股')+'</tbody>':g.kind!=='industry'?'<tbody><tr class="stf-h"><td colspan="'+ncol+'">一般個股：今天沒有</td></tr></tbody>':'')+'<tbody>';
  var tx=(D.market||{}).TAIEX;
  if(tx&&cols.some(function(c){return {today:1,spark:1,ma:1,ytd:1,off:1,r20:1,offma:1}[c]})){h+='<tr class="ref"><td class="nm"><b>加權指數</b><small>大盤對照</small></td>'+cols.map(function(c){
      var ok={today:1,spark:1,ma:1,ytd:1,off:1,r20:1,offma:1}[c];var r=ok?COLS[c].td(tx,[tx]):{html:NA()};
      return '<td'+(r.style?' style="'+r.style+'"':'')+'>'+(r.html||NA())+'</td>'}).join('')+'</tr>'}
  h+='</tbody></table></div>';
  if(!D.hasIndicators)h+='<p class="bd-sub" style="color:#7b8494;margin:8px 4px">「—」＝今天的均線、法人、營收等指標還沒彙整進來，彙整後自動補上。</p>';
  return h;
}

function bigChart(s){
  var a=s.spark;if(!a||a.length<2)return '';
  var w=360,h=180,pl=8,pr=52,pt=26,pb=18,lv=[a].concat([]),all=a.slice();
  [['ma20','月線','#e08a1e'],['ma60','季線','#3b6fd8'],['ma240','年線','#7a4fc9']].forEach(function(m){if(isNum(s[m[0]]))all.push(s[m[0]])});
  var mn=Math.min.apply(null,all),mx=Math.max.apply(null,all),r=mx-mn||1;
  function y(v){return (pt+(mx-v)/r*(h-pt-pb)).toFixed(1)}
  function x(i){return (pl+i*(w-pl-pr)/(a.length-1)).toFixed(1)}
  var up=a[a.length-1]>=a[0],col=up?'#d63a3a':'#16924f';
  var line=a.map(function(v,i){return x(i)+','+y(v)}).join(' ');
  var g='<svg viewBox="0 0 '+w+' '+h+'" class="big" aria-label="近一年週收盤與均線">';
  g+='<polygon points="'+pl+','+(h-pb)+' '+line+' '+x(a.length-1)+','+(h-pb)+'" fill="'+(up?'rgba(214,58,58,.10)':'rgba(22,146,79,.10)')+'"/>';
  var ms=[['ma20','月線','#e08a1e'],['ma60','季線','#3b6fd8'],['ma240','年線','#7a4fc9']].filter(function(m){return isNum(s[m[0]])}).map(function(m){return {k:m,yy:+y(s[m[0]])}}).sort(function(a,b){return a.yy-b.yy});
  for(var i=1;i<ms.length;i++)ms[i].ly=Math.max(ms[i].yy,(ms[i-1].ly||ms[i-1].yy)+14);
  ms.forEach(function(o){var m=o.k;g+='<line x1="'+pl+'" x2="'+(w-pr)+'" y1="'+o.yy+'" y2="'+o.yy+'" stroke="'+m[2]+'" stroke-dasharray="4 3" stroke-width="1.4"/><text x="'+(w-pr+4)+'" y="'+((o.ly||o.yy)+4)+'" fill="'+m[2]+'" font-size="12" font-weight="700">'+m[1]+'</text>'});
  g+='<polyline points="'+line+'" fill="none" stroke="'+col+'" stroke-width="2.4" stroke-linejoin="round"/>';
  var hi=Math.max.apply(null,a),hiI=a.indexOf(hi);
  g+='<circle cx="'+x(hiI)+'" cy="'+y(hi)+'" r="3.5" fill="#111"/><text x="'+x(hiI)+'" y="'+(+y(hi)-5)+'" text-anchor="middle" font-size="11" fill="#111">一年高 '+price(hi)+'</text>';
  g+='<text x="'+pl+'" y="'+(h-3)+'" font-size="11" fill="#7b8494">一年前</text><text x="'+(w-pr)+'" y="'+(h-3)+'" text-anchor="end" font-size="11" fill="#7b8494">本週</text></svg>';
  return g;
}
function kv(label,val,style,note){return '<div class="kv"'+(style?' style="'+style+'"':'')+'><span>'+esc(label)+'</span><b>'+(val==null?'—':val)+'</b>'+(note?'<small>'+esc(note)+'</small>':'')+'</div>'}
/* 12/18 尾大師：個股要能一按就看日線、週線（開 Goodinfo 的 K 線圖，另開分頁） */
function chartLinks(s){var u='https://goodinfo.tw/tw/ShowK_Chart.asp?STOCK_ID='+encodeURIComponent(s.code)+'&CHT_CAT=';
  return '<div class="kl"><a href="'+u+'DATE" target="_blank" rel="noopener">日線圖 ↗</a><a href="'+u+'WEEK" target="_blank" rel="noopener">週線圖 ↗</a><a href="https://tw.stock.yahoo.com/quote/'+encodeURIComponent(s.code)+(s.market==='上櫃'?'.TWO':'.TW')+'/technical-analysis" target="_blank" rel="noopener">Yahoo 技術分析 ↗</a></div>'}
function detail(s,g){
  var back=g?'g='+encodeURIComponent(g.id):'';
  var h='<button class="gp-back" onclick="location.hash=\''+back+'\'">‹ 回'+(g?esc(g.name):'總表')+'</button>'+chartLinks(s);
  var ev='';if(s.disp)ev+='<div class="dt-ev ev-'+s.disp+'">'+badges({disp:s.disp})+DISP[s.disp][1]+(s.dispEnd?'，處置到 '+esc(s.dispEnd.slice(5).replace('-','/')):'')+'</div>';
  var cn=daysTo(s.conf);if(cn!=null&&cn>=0)ev+='<div class="dt-ev ev-f"><i class="bdg b-f">法</i>法說會 '+esc(s.conf.slice(5).replace('-','/'))+(cn===0?'（今天）':'（還有 '+cn+' 天）')+'</div>';
  if(signals(s).length)ev+='<div class="dt-ev">技術訊號：'+sigTags(s)+'</div>';
  if(s.rec)ev+='<div class="dt-ev ev-tch">'+(recN(s)>=2?'<i class="bdg b-star">⭐</i><b>'+recN(s)+' 位老師看多</b>（'+esc((s.rec.bull||[]).map(tRel).join('、'))+'）　':'<b>老師提到</b>　')+recTags(s)+(s.rec.items||[]).map(function(x){return '<div class="tch-i">'+esc(x.d.slice(5).replace('-','/'))+' <b>'+esc(tRel(x.src))+'</b>（'+esc(x.view)+'）'+esc(x.t)+(x.from?'<small>'+esc(x.from)+'</small>':'')+'</div>'}).join('')+'<small>講者觀點，不是投資建議</small></div>';
  h+=ev;
  h+='<section class="dt"><div class="dt-top"><div><div class="dt-px">'+(price(s.close)||'—')+'</div><div class="mk-chg '+cls(s.pct)+'">'+(pct(s.pct,2)||'')+(s.pctNote?'<small class="dt-note">'+esc(s.pctNote)+'</small>':'')+'</div></div>'+maTri(s)+'</div>'+bigChart(s)+'</section>';
  (s.picks||[]).forEach(function(p){h+='<div class="dt-pick"><span class="tag long">'+esc(p.src)+'・'+esc(p.board)+(isNum(p.rank)?' 第'+p.rank+'名':'')+'</span> '+esc(p.pattern)+'　突破 '+(price(p.trigger)||'—')+'／失效 '+(price(p.stop)||'—')+'</div>'});
  if(s.short)h+='<div class="dt-pick"><span class="tag short">空頭&狂飆 總分 '+esc(s.short.score)+'</span> '+esc(s.short.tech)+'</div>';
  h+='<h3 class="dt-h">★ 技術面</h3><div class="kvs">'+kv('今年以來',pct(s.ytd),heat(s.ytd,120))+kv('距一年高點',pct(s.offHigh),heat(s.offHigh,70))+kv('近 20 日',pct(s.r20),heat(s.r20,25))+kv('離月線',pct(s.offMa20),heat(s.offMa20,15))+
     kv('月線 MA20',price(s.ma20))+kv('季線 MA60',price(s.ma60))+kv('年線 MA240',price(s.ma240),'','月線、季線、年線遇到沒成交的日子，用前一天收盤補上再算')+kv('量比',isNum(s.vr)?fmt(s.vr,2):null,'','今日量÷前20日均量')+kv('成交值',isNum(s.tv)?fmt(s.tv,1)+'億':null)+kv('週轉率',isNum(s.turn)?fmt(s.turn,2)+'%':null,'','成交股數÷發行股數')+kv('當沖率',isNum(s.dt)?fmt(s.dt,0)+'%':null)+'</div>';
  h+='<h3 class="dt-h">籌碼面（近 5 日，張）</h3><div class="kvs">'+kv('外資',signInt(s.f5),heat(s.f5,Math.abs(s.f5||1)*1.6),isNum(s.fT)?'今日 '+signInt(s.fT):'')+kv('投信',signInt(s.i5),heat(s.i5,Math.abs(s.i5||1)*1.6),isNum(s.iT)?'今日 '+signInt(s.iT):'')+kv('自營',signInt(s.d5),heat(s.d5,Math.abs(s.d5||1)*1.6),isNum(s.dT)?'今日 '+signInt(s.dT):'')+kv('融資增減',signInt(s.m5),heat(s.m5,Math.abs(s.m5||1)*1.6),'到前一交易日')+'</div>';
  var gg=g?stocksOf(g):[s], gp=GR.pe(s,gg)||[0,''], gr=GR.growth(s.revYoY)||[0,''], gq=GR.gm(s,gg)||[0,''], ge=GR.growth(s.epsYoY)||[0,''];
  function gs(r){return 'background:'+GRADE_BG[r[0]]+';color:'+GRADE_FG[r[0]]}
  h+='<h3 class="dt-h">基本面<small class="dt-hs">紅＝好、綠＝差</small></h3><div class="kvs">'+kv('本益比',isNum(s.pe)?fmt(s.pe,1):null,gs(gp),gp[1]||'近四季')+kv('股價淨值比',isNum(s.pb)?fmt(s.pb,2):null)+kv('殖利率',isNum(s.dy)?fmt(s.dy,2)+'%':null)+kv('市值',isNum(s.mcap)?(s.mcap>=10000?fmt(s.mcap/10000,2)+'兆':fmt(s.mcap,0)+'億'):null)+
     kv('月營收年增',pct(s.revYoY),gs(gr),(s.revMonth?s.revMonth.slice(0,4)+'/'+s.revMonth.slice(4)+' ':'')+gr[1])+kv('累計營收年增',pct(s.revCumYoY),heat(s.revCumYoY,100))+kv('毛利率',isNum(s.gm)?fmt(s.gm,1)+'%':null,gs(gq),gq[1]||'今年前三季')+kv('營益率',isNum(s.om)?fmt(s.om,1)+'%':null,'','今年前三季')+
     kv('今年累計 EPS',isNum(s.eps)?fmt(s.eps,2):null)+kv('EPS 年增',pct(s.epsYoY),gs(ge),'累計同期 '+ge[1])+'</div>';
  h+=appearBox(s);
  return h;
}
function legend(){
  return '<span class="lg"><i style="background:rgba(214,58,58,.7)"></i>紅＝增</span><span class="lg"><i style="background:rgba(22,146,79,.7)"></i>綠＝減，越深越多</span>'+
    '<span class="lg"><b class="up">▲</b>在均線上 <b class="dn">▼</b>線下（月20・季60・年240日；沒成交的日子用前一天收盤補上再算）</span>';
}

function render(){
  if(!D)return;
  COLS.vr.sub=D.live&&BASE?((+BASE.date.slice(5,7))+'/'+(+BASE.date.slice(8,10))+' 量÷20日'):'今日÷20日';
  var q=new URLSearchParams(location.hash.replace(/^#/,'')), gid=q.get('g'), fk=q.get('f')||'tech';
  var g=gid&&D.groups.filter(function(x){return x.id===gid})[0];
  if(g&&g.kind==='revenue'&&!q.get('f'))fk='revenue';
  if(g&&g.kind==='box'&&!q.get('f'))fk='box';
  if(g&&g.kind==='long60'&&!q.get('f'))fk='long60';
  if(g&&g.kind==='teacher'&&!q.get('f'))fk='teacher';
  var dd=new Date(D.date+'T12:00:00+08:00');$('bd-date').textContent=(+D.date.slice(5,7))+'/'+(+D.date.slice(8,10))+'（'+'日一二三四五六'[dd.getUTCDay()]+'）'+(D.live?(D.live.closed?'收盤（即時）':'盤中 '+D.live.t.slice(0,5)):'收盤');
  var isFeed=q.get('v')==='feed', isScore=q.get('v')==='score';
  $('bd-pills').innerHTML='<a class="bd-pill'+(g||isFeed||isScore?'':' on')+'" href="#">總表</a><a class="bd-pill'+(isFeed?' on':'')+'" href="#v=feed">新資訊</a><a class="bd-pill'+(isScore?' on':'')+'" href="#v=score">記分板</a>'+D.groups.map(function(x){return '<a class="bd-pill'+(g&&g.id===x.id?' on':'')+'" href="#g='+encodeURIComponent(x.id)+'">'+esc(x.name)+'</a>'}).join('');
  var bd0=BASE?BASE.date:D.date, dw=new Date(bd0+'T12:00:00+08:00');
  $('bd-mode').innerHTML=['close','live'].map(function(m){return '<button class="bd-md'+(MODE===m?' on':'')+'" data-m="'+m+'">'+(m==='close'?'收盤 '+(+bd0.slice(5,7))+'/'+(+bd0.slice(8,10))+'（'+'日一二三四五六'[dw.getUTCDay()]+'）':'盤中即時')+'</button>'}).join('');
  if(HIST)$('bd-mode').innerHTML='<button class="bd-md on">看 '+(+HIST.slice(5,7))+'/'+(+HIST.slice(8,10))+'（'+'日一二三四五六'[dw.getUTCDay()]+'）舊看板</button><button class="bd-md" data-m="live">回到最新</button>';
  var hb=$('bd-histw');if(!hb){hb=document.createElement('div');hb.id='bd-histw';$('bd-mode').parentNode.insertBefore(hb,$('bd-mode').nextSibling)}
  hb.innerHTML=HDATES.length?histBar():'';bindHist();
  Array.prototype.forEach.call(document.querySelectorAll('.bd-md[data-m]'),function(b){b.onclick=function(){setMode(b.getAttribute('data-m'))}});
  var sc=q.get('c'), st=sc&&D.stocks[sc];
  if(isScore&&!st){
    $('bd-title').textContent='記分板';
    $('bd-sub').textContent='各組選出來的股票，之後 3／5／10 天真的有沒有比隨便買好';
    $('bd-main').innerHTML=scorePage();
    if(!SCORE)loadScore();
  }else if(isFeed&&!st){
    $('bd-title').textContent='新資訊';
    $('bd-sub').textContent='老師影片、FB 粉專的解讀與重點圖・新的在上面';
    $('bd-main').innerHTML=feedPage();
    if(!FEED)loadFeed();
  }else if(st){
    $('bd-title').textContent=st.name+' '+st.code;
    $('bd-sub').textContent=(g?g.name+'・':'')+'技術面、籌碼面、基本面';
    loadAppear();
    $('bd-main').innerHTML=liveBar()+detail(st,g);bindAppear(st.code);
    W.scrollTo(0,0);
  }else if(g){
    var ss=stocksOf(g);
    $('bd-title').textContent=g.name+'：'+(ss.length+noStfOf(g).length)+' 檔';
    $('bd-sub').textContent=g.kind==='long'?'多頭雙榜＋搜股2・技術面、籌碼面、基本面':g.kind==='short'?'空頭候選・技術面、籌碼面、基本面':g.kind==='revenue'?'月營收三條全中・抱 10 日・提前關注':g.kind==='box'?'3 年箱子突破・抱 60 日・營收、EPS、法人一起看':g.kind==='long60'?'長抱 60 日・先基本面再線型・歷史統計，不是投資建議':'技術面、籌碼面、基本面一頁看完';
    $('bd-main').innerHTML=liveBar()+groupPage(g,fk,q.get('s')||'def');
    Array.prototype.forEach.call(document.querySelectorAll('.gp-sort button'),function(b){b.onclick=function(){var p=new URLSearchParams(location.hash.slice(1));p.set('s',b.getAttribute('data-s'));location.hash=p.toString()}});
    Array.prototype.forEach.call(document.querySelectorAll('tr.row'),function(r){r.onclick=function(){var p=new URLSearchParams(location.hash.slice(1));p.set('c',r.getAttribute('data-code'));location.hash=p.toString()}});
    Array.prototype.forEach.call(document.querySelectorAll('.gp-tab'),function(b){b.onclick=function(){var p=new URLSearchParams(location.hash.slice(1));p.set('f',b.getAttribute('data-f'));location.hash=p.toString()}});
  }else{
    $('bd-title').textContent='族群總表';
    $('bd-sub').textContent='點族群看每一檔的技術面、籌碼面、基本面';
    $('bd-main').innerHTML=overview();
  }
  $('bd-legend').innerHTML=legend()+(g&&(q.get('f')==='fund'||WIDE())?'<span class="lg lgw">基本面另計：<i style="background:'+GRADE_BG[2]+'"></i>好　<i style="background:'+GRADE_BG[-2]+'"></i>差。本益比和同族群中位數比，毛利率和去年同期比，營收、EPS 看年增（±10% 內算持平，30% 以上顏色最深）。</span>':'');
  $('bd-std').innerHTML='<h3>判斷標準</h3><p>格子底色：紅＝漲／增、綠＝跌／減，越深越多。<b>外框加小標籤＝超標</b>：<i class="lvl l1">偏高</i>琥珀框、<i class="lvl l2">過熱</i>深紅框、<i class="lvl ln">偏低／超跌</i>藍框。「官方」是證交所公布注意股的標準，「推論」是看板自訂的經驗值。</p><div class="std">'+Object.keys(RULES).map(function(k){return '<div class="std-i">'+ruleHtml(k)+'</div>'}).join('')+'</div>';
  Array.prototype.forEach.call(document.querySelectorAll('.ib'),function(b){b.onclick=function(e){e.stopPropagation();showRule(b.getAttribute('data-k'))}});
  $('bd-src').innerHTML='<b>資料來源</b>（'+esc(D.date)+'，網頁更新 '+esc(D.built)+'）：'+D.sources.map(function(s){return esc(s.name)+'＝'+esc(s.from)}).join('；')+'。<br>櫃＝上櫃、市＝上市。';
  if(g)W.scrollTo(0,0);
}

/* 打開時一律從最上面開始：關掉瀏覽器自動回到上次捲動位置（iPhone 會在資料載入後把頁面往下拉） */
if('scrollRestoration' in history)history.scrollRestoration='manual';
function showRule(k){var el=$('bd-pop');el.innerHTML='<div class="pop-c">'+ruleHtml(k)+'<button class="pop-x">知道了</button></div>';el.hidden=false;el.onclick=function(){el.hidden=true}}
W.addEventListener('hashchange',render);
var lastWide=WIDE();W.addEventListener('resize',function(){if(WIDE()!==lastWide){lastWide=WIDE();render()}});
/* ---------- 盤中即時：/api/live 向證交所基本市況報導取價，只覆蓋股價、漲跌、量 ---------- */
var BASE=null, LIVE=null, liveTimer=null, retryTimer=null, MODE=null;
/* 12/18：證交所常有幾批沒回（一輪只拿到一部分）。每一檔「今天最後一次拿到的有效價」累積在 SNAP，
 * 這一輪沒拿到就沿用並標「延遲」，不再整檔變「資料異常」；也存在這支手機的瀏覽器，重開頁先顯示上一輪、再換新價。
 * r＝拿到的輪次；重開頁讀回來的一律 r=0（算上一輪）。 */
var SNAP={d:'',stocks:{},index:{}}, ROUND=0;
function snapLoad(){try{var a=JSON.parse(localStorage.getItem('bd-live')||'null');if(a&&a.d===tpeDate().replace(/-/g,'')&&a.stocks&&a.index){for(var c in a.stocks)a.stocks[c].r=0;for(var k in a.index)a.index[k].r=0;SNAP=a}}catch(e){}}
function okIndex(q){return !!q&&isNum(q.p)&&q.p>0&&isNum(q.y)&&q.y>0&&Math.abs(q.p/q.y-1)<=0.15}
function absorb(j){ROUND++;if(!j||!j.ok||!j.stocks)return;
  var ix=j.index||{}, d=(ix.taiex&&ix.taiex.d)||(ix.otc&&ix.otc.d)||'';
  if(!d)for(var c0 in j.stocks){var d0=j.stocks[c0].d||'';if(d0>d)d=d0}
  if(d>SNAP.d)SNAP={d:d,stocks:{},index:{}};
  ['taiex','otc'].forEach(function(k){var q=ix[k];if(okIndex(q)&&q.d===SNAP.d)SNAP.index[k]={p:q.p,y:q.y,t:q.t,d:q.d,r:ROUND}});
  for(var c in j.stocks){var q=j.stocks[c];if(!liveBad(q))SNAP.stocks[c]={p:q.p,y:q.y,t:q.t,d:q.d,lim:q.lim,r:ROUND}}
  try{localStorage.setItem('bd-live',JSON.stringify(SNAP))}catch(e){}}
/* 防呆：盤中報價要 >0、有昨收，且在跌停～漲停之間（伺服器沒給漲跌停價時用昨收 ±10.5%）；伺服器已判異常（bad）也算 */
function liveBad(q,s){if(!q)return 'no_quote';if(q.bad)return q.bad;if(!isNum(q.p)||q.p<=0)return 'not_positive';if(!isNum(q.y)||q.y<=0)return 'no_prev_close';
  if(isNum(q.u)&&isNum(q.w))return q.p>q.u+1e-6||q.p<q.w-1e-6?'out_of_limit':'';return Math.abs(q.p/q.y-1)>0.105?'out_of_10pct':''}
/* 異常紀錄：存在這支手機的瀏覽器（最多 50 筆），同一檔同一原因同一分鐘只記一次；伺服器端另有 Runtime Logs */
function logAnom(c,name,why,q){try{var k='bd-anom',a=JSON.parse(localStorage.getItem(k)||'[]'),t=new Date(Date.now()+8*3600e3).toISOString().slice(0,16).replace('T',' ');
  if(a.some(function(x){return x.c===c&&x.why===why&&x.at===t}))return;a.push({at:t,c:c,n:name,why:why,p:q.p,y:q.y,src:q.src||''});localStorage.setItem(k,JSON.stringify(a.slice(-50)))}catch(e){}}
function anomCount(){var n=0;if(D&&D.stocks)for(var c in D.stocks)if(D.stocks[c].liveBad)n++;return n}
function inSession(){var t=tpeNow();return t.wd>=1&&t.wd<=5&&t.hm>=900&&t.hm<1330}
/* 平日 09:00 後，晚上資料還沒換成今天前，預設看即時（收盤後就是今天收盤價），不停在昨天的收盤 */
function liveDefault(){var t=tpeNow();return inSession()||(t.wd>=1&&t.wd<=5&&t.hm>=900&&BASE&&BASE.date<tpeDate())}
function tpeDate(){return new Date(Date.now()+8*3600e3).toISOString().slice(0,10)}
function tpeNow(){var d=new Date(Date.now()+8*3600e3);return {wd:d.getUTCDay(),hm:d.getUTCHours()*100+d.getUTCMinutes()}}
function merged(){
  if(MODE!=='live')return BASE;var tn=tpeNow();if(tn.wd>=1&&tn.wd<=5&&tn.hm<900)return BASE;var ld=SNAP.d;
  if(!ld||ld<=BASE.date.replace(/-/g,''))return BASE;      /* 晚上資料已是今天，或今天一輪都還沒拿到：不覆蓋 */
  var LS=(LIVE&&LIVE.ok&&LIVE.stocks)||{}, late=0, wait=0, bdTxt=(+BASE.date.slice(5,7))+'/'+(+BASE.date.slice(8,10));
  var o={};for(var k in BASE)o[k]=BASE[k];o.stocks={};
  for(var c in BASE.stocks){var s=BASE.stocks[c], q=LS[c], n={};for(var k2 in s)n[k2]=s[k2];
    /* 盤中「近20日最高/最低收盤」要把前一個收盤日（BASE）算進窗口 */
    if(isNum(s.close)){if(isNum(s.lo20))n.lo20=Math.min(s.lo20,s.close);if(isNum(s.hi20))n.hi20=Math.max(s.hi20,s.close)}
    var bad=liveBad(q,s), last=SNAP.stocks[c];if(last&&last.d!==ld)last=null;
    if(bad&&q)logAnom(c,s.name,bad,q);
    var g=bad?last:q;
    if(g){
      n.close=g.p;n.chg=g.p-g.y;n.pct=(g.p-g.y)/g.y*100;n.lim=g.lim||'';if(!bad&&isNum(q.v))n.vol=q.v;
      if(isNum(s.ma20)){n.up20=g.p>s.ma20;n.offMa20=(g.p/s.ma20-1)*100}if(isNum(s.ma60))n.up60=g.p>s.ma60;if(isNum(s.ma240))n.up240=g.p>s.ma240}
    if(bad==='no_quote'){
      /* 這一輪沒拿到這檔（證交所那批沒回）：有今天上一輪的價就沿用，標「延遲」，照常算進平均；今天一次都沒拿到才顯示收盤價 */
      if(g){n.liveLate='late';n.pctNote='延遲，'+String(g.t).slice(0,5)+' 的價';late++}
      else{n.liveLate='wait';n.chg=null;n.pct=null;n.lim='';n.pctNote='即時未到，顯示 '+bdTxt+' 收盤';wait++}}
    else if(bad){
      /* 防呆：報價異常不顯示假數字。有今天上一筆有效價就暫用，否則顯示昨收；兩種都不算進平均、比大盤、訊號 */
      n.liveBad=bad;n.lim='';
      if(g){n.pctNote='資料異常，暫用 '+String(g.t).slice(0,5)+' 價';n.pctStale=n.pct}
      else{n.close=isNum(q&&q.y)?q.y:s.close;n.chg=null;n.pctNote='資料異常，顯示昨收'}
      n.pct=null}
    o.stocks[c]=n}
  o.market={};for(var m in BASE.market)o.market[m]=BASE.market[m];
  [['TAIEX','taiex'],['TPEx','otc']].forEach(function(p){var b=BASE.market[p[0]], q=SNAP.index[p[1]];
    if(b&&q&&q.d===ld){var n={};for(var k3 in b)n[k3]=b[k3];n.close=q.p;n.chg=q.p-q.y;n.pct=(q.p-q.y)/q.y*100;o.market[p[0]]=n}});
  o.date=ld.slice(0,4)+'-'+ld.slice(4,6)+'-'+ld.slice(6,8);
  /* 資料時間：大盤的時間；大盤今天還沒拿到就用個股裡最新的時間 */
  var lt=(SNAP.index.taiex||SNAP.index.otc||{}).t||'';if(!lt)for(var c2 in SNAP.stocks){var t2=SNAP.stocks[c2].t||'';if(t2>lt)lt=t2}
  var t=tpeNow();o.live={t:lt,closed:lt>='13:30'||t.hm>=1335,late:late,wait:wait,stale:!(LIVE&&LIVE.ok),first:!LIVE};
  return o}
function pollLive(){
  var codes=Object.keys(BASE.stocks).map(function(c){return (BASE.stocks[c].market==='上櫃'?'o':'t')+c}).join(',');
  var done=function(j){LIVE=j;absorb(j);var y=W.scrollY;D=merged();render();W.scrollTo(0,y);
    /* 這一輪有缺（整輪失敗或有幾批沒回）：8 秒後補抓一次，不等下一分鐘 */
    clearTimeout(retryTimer);if((!j.ok||(j.failed&&j.failed.length))&&MODE==='live'&&!j.retry)retryTimer=setTimeout(function(){if(!document.hidden&&MODE==='live')pollLive(true)},8000)};
  var again=arguments[0]===true;
  fetch('/api/live?c='+codes).then(function(r){return r.json()}).then(function(j){if(again)j.retry=true;done(j)}).catch(function(){done({ok:false,stocks:{},index:{},retry:again})});
}
function schedule(){clearInterval(liveTimer);var t=tpeNow();
  if(MODE==='live'&&t.wd>=1&&t.wd<=5&&t.hm>=855&&t.hm<1340)liveTimer=setInterval(function(){if(!document.hidden)pollLive()},60000)}
document.addEventListener('visibilitychange',function(){if(!document.hidden&&BASE&&MODE==='live'){pollLive();schedule()}});
/* 12/18 尾大師：要能選日期看以前的看板。歷史在 /board/data/hist/YYYY-MM-DD.json，清單 hist/index.json。
   看舊日期時只顯示當天收盤、不接盤中即時；按「回到最新」或選「最新」回來。 */
/* 12/19 尾大師選卡「上看板」：記分板＝各組入選後 3／5／10 個交易日的勝率、扣成本平均，和隨便買並排（scoreboard.py 產 scoreboard.json） */
var SCORE=null;
function loadScore(){fetch('/board/data/scoreboard.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){SCORE=j;if(/v=score/.test(location.hash))render()}).catch(function(){SCORE={back:[],live:[],err:1};if(/v=score/.test(location.hash))render()})}
function scoreTable(rows,stf){
  var gs=[];rows.forEach(function(r){if(r.股期===stf&&gs.indexOf(r.組)<0)gs.push(r.組)});
  if(!gs.length)return '';
  return '<div class="sb-sec">'+(stf==='有股期'?'股票期貨':'一般個股')+'</div>'+gs.map(function(gn){
    var rs=rows.filter(function(r){return r.組===gn&&r.股期===stf}).sort(function(a,b){return a.天-b.天});
    var win=rs.filter(function(r){return r.平均>r.隨便買平均&&r.勝率>r.隨便買勝率}).length; /* 平均和勝率都要贏才算贏 */
    return '<div class="sb-card"><div class="sb-h"><b>'+esc(gn)+'</b><span class="sb-verd '+(win===rs.length?'ok':win?'mid':'bad')+'">'+(win===rs.length?'勝率、平均都贏隨便買':win?'只有部分天數贏':'沒有贏隨便買')+'</span></div>'+
      '<table class="sb-t"><thead><tr><th>抱</th><th>勝率</th><th>平均</th><th>隨便買</th><th>筆數</th></tr></thead><tbody>'+rs.map(function(r){
        return '<tr><td>'+r.天+' 天</td><td>'+fmt(r.勝率,1)+'%</td><td class="'+cls(r.平均)+'">'+pct(r.平均,2)+'</td><td class="sb-rnd">'+fmt(r.隨便買勝率,1)+'%<br><span class="'+cls(r.隨便買平均)+'">'+pct(r.隨便買平均,2)+'</span></td><td>'+fmt(r.n,0)+'</td></tr>'}).join('')+'</tbody></table></div>'}).join('')}
function scorePage(){
  if(!SCORE)return '<p class="bd-loading">記分板載入中…</p>';
  if(SCORE.err)return '<p class="bd-loading">記分板暫時讀不到，等一下再試。</p>';
  return '<p class="sb-note">'+esc(SCORE.note)+'</p>'+
    '<div class="sec-h"><h2>十年回補</h2><small>'+esc(SCORE.range)+'・照現在的條件往回算</small></div>'+scoreTable(SCORE.back,'有股期')+scoreTable(SCORE.back,'沒股期')+
    '<div class="sec-h"><h2>實際紀錄</h2><small>'+esc(SCORE.live_range)+'・看板真的列出來的股票，筆數還少</small></div>'+scoreTable(SCORE.live,'有股期')+scoreTable(SCORE.live,'沒股期')+
    '<p class="sb-note">多頭名單、空頭&狂飆的選股程式不在這裡，只有實際紀錄、沒有十年回補。資料更新 '+esc(SCORE.built)+'。</p>'}
/* 12/18 22:49 尾大師：整理出來的新資訊，有空點進 app 就看得到 → 新資訊頁（scripts/build_feed.py 每晚產 feed.json） */
var FEED=null;
function loadFeed(){fetch('/board/data/feed.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){FEED=j;if(/v=feed/.test(location.hash))render()}).catch(function(){FEED={items:[],err:1};if(/v=feed/.test(location.hash))render()})}
var VIEWC={'看多':'fv-up','看空':'fv-dn','中性':'fv-mid','提及':'fv-mid'};
function feedPage(){
  if(!FEED)return '<p class="bd-loading">新資訊載入中…</p>';
  if(!FEED.items.length)return '<p class="bd-loading">'+(FEED.err?'新資訊暫時讀不到，等一下再試。':'目前還沒有新資訊。')+'</p>';
  return '<p class="fd-note">講者觀點與重點整理，不是投資建議。股票點名字看看板指標，點「日線」「週線」看 K 線。</p>'+FEED.items.map(function(it){
    var d=it.d.slice(5).replace('-','/');
    var ss=(it.stocks||[]).slice().sort(function(a,b){return (b.stf===true)-(a.stf===true)});
    return '<article class="fd">'+
      '<div class="fd-m">'+esc(d)+'・'+esc(it.src)+'</div>'+
      '<h3 class="fd-t">'+(it.url?'<a href="'+esc(it.url)+'" target="_blank" rel="noopener">'+esc(it.title)+' ↗</a>':esc(it.title))+'</h3>'+
      (it.img?'<a class="fd-img" href="/board/'+esc(it.img)+'" target="_blank" rel="noopener"><img loading="lazy" src="/board/'+esc(it.img)+'" alt="'+esc(it.title)+' 重點圖"></a>':'')+
      (ss.length?'<div class="fd-ss">'+ss.map(function(x){var inB=D&&D.stocks[x.code], u='https://goodinfo.tw/tw/ShowK_Chart.asp?STOCK_ID='+encodeURIComponent(x.code)+'&CHT_CAT=';
        return '<div class="fd-s"><div class="fd-sh">'+(inB?'<a href="#c='+encodeURIComponent(x.code)+'"><b>'+esc(x.name)+'</b> '+esc(x.code)+'</a>':'<b>'+esc(x.name)+'</b> '+esc(x.code))+
          '<span class="fv '+(VIEWC[x.view]||'fv-mid')+'">'+esc(x.view)+'</span>'+(x.stf===true?'<span class="fstf">股票期貨</span>':x.stf===false?'<span class="fstf no">一般個股</span>':'')+
          '<span class="fk"><a href="'+u+'DATE" target="_blank" rel="noopener">日線</a><a href="'+u+'WEEK" target="_blank" rel="noopener">週線</a></span></div>'+
          (x.say?'<div class="fd-say">'+esc(x.say)+'</div>':'')+'</div>'}).join('')+'</div>':'')+
      '</article>'}).join('');
}
var LATEST=null, HDATES=[], HIST=null;
function md(d){return (+d.slice(5,7))+'/'+(+d.slice(8,10))+'（'+'日一二三四五六'[new Date(d+'T12:00:00+08:00').getUTCDay()]+'）'}
/* 12/18 22:53 尾大師：以後日期變多，一個一個選會不知道怎麼選 → ①快速按鈕 ②日曆 ③個股頁列出上榜日期。
   日曆選到沒開盤（或沒存到）的日子，改看那天之前最近一個有存的交易日。 */
function nearDay(t){for(var i=0;i<HDATES.length;i++)if(HDATES[i]<=t)return HDATES[i];return null}
function backDays(n){var x=new Date((LATEST?LATEST.date:HDATES[0])+'T12:00:00Z');x.setUTCDate(x.getUTCDate()-n);return x.toISOString().slice(0,10)}
var HNOTE='';
function histBar(){
  var top=LATEST?LATEST.date:HDATES[0], old=HDATES[HDATES.length-1], cur=HIST||top;
  var prev=HDATES.filter(function(d){return d<top})[0]||null;
  var q=[['昨天',prev],['1 週前',nearDay(backDays(7))],['1 個月前',nearDay(backDays(30))],['3 個月前',nearDay(backDays(91))]];
  function ok(d,n){return d&&(n===0||backDays(n)>=old)}
  var btn=q.map(function(x,k){var d=k?(ok(x[1],[0,7,30,91][k])?x[1]:null):x[1];
    return '<button class="hq'+(d&&d===HIST?' on':'')+'"'+(d?' data-d="'+d+'"':' disabled')+'>'+x[0]+'<small>'+(d?md(d).replace(/（.）/,''):'還沒存到')+'</small></button>'}).join('');
  return '<div class="bd-hist"><div class="hq-t">看以前的看板<small>已存 '+HDATES.length+' 天，最早 '+md(old)+'</small></div>'+
    '<div class="hq-r">'+btn+'</div>'+
    '<label class="hq-cal">選日期 <input type="date" id="bd-hdate" min="'+old+'" max="'+top+'" value="'+cur+'"></label>'+
    (HNOTE?'<div class="hq-n">'+esc(HNOTE)+'</div>':'')+'</div>'}
function goDay(d,hash){HNOTE='';var t=nearDay(d);if(!t){HNOTE=md(d)+'還沒有存看板（最早 '+md(HDATES[HDATES.length-1])+'）';render();return}
  if(t!==d)HNOTE=md(d)+'沒有看板（休市或沒存到），改看前一個交易日 '+md(t);
  if(LATEST&&t===LATEST.date)t='';
  try{history.replaceState(null,'',location.pathname+(t?'?d='+t:'')+(hash!=null?(hash?'#'+hash:''):location.hash))}catch(e){}
  loadDay(t)}
function bindHist(){
  Array.prototype.forEach.call(document.querySelectorAll('.hq[data-d]'),function(b){b.onclick=function(){goDay(b.getAttribute('data-d'))}});
  var c=$('bd-hdate');if(c)c.onchange=function(){if(c.value)goDay(c.value)}}
/* 個股頁：這檔哪幾天上過哪一組（hist/appear.json，build_board.py 存歷史時產生） */
var APPEAR=null;
function loadAppear(){if(APPEAR)return;APPEAR={loading:1};fetch('/board/data/hist/appear.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){APPEAR=j;if(/c=/.test(location.hash))render()}).catch(function(){APPEAR={err:1}})}
function appearBox(s){
  if(!APPEAR||APPEAR.loading)return '<h3 class="dt-h">上過哪幾天看板</h3><p class="ap-n">讀取中…</p>';
  var L=(APPEAR.s||{})[s.code];if(!L||!L.length)return '<h3 class="dt-h">上過哪幾天看板</h3><p class="ap-n">'+(APPEAR.err?'暫時讀不到。':'還沒有紀錄。')+'</p>';
  var now=HIST?(LATEST&&LATEST.stocks[s.code]||{}).close:s.close;
  return '<h3 class="dt-h">上過哪幾天看板<small class="dt-hs">點日期看那天的看板</small></h3><div class="ap">'+L.map(function(r){
    var gs=r[2].map(function(id){return '<a class="ap-g" data-d="'+r[0]+'" data-g="'+esc(id)+'">'+esc((APPEAR.g||{})[id]||id)+'</a>'}).join('');
    var ch=isNum(r[1])&&isNum(now)&&r[1]>0?(now/r[1]-1)*100:null;
    return '<div class="ap-r'+(r[0]===(HIST||(LATEST&&LATEST.date))?' on':'')+'"><a class="ap-d" data-d="'+r[0]+'">'+md(r[0])+'</a><span class="ap-gs">'+gs+'</span><span class="ap-c">'+(price(r[1])||'—')+'<b class="'+cls(ch)+'">'+(ch==null?'':'至今 '+pct(ch,1))+'</b></span></div>'}).join('')+
    '</div><p class="ap-n">至今＝當天收盤到'+(HIST?'最新看板':'現在')+'的漲跌，歷史紀錄，不是投資建議。</p>'}
function bindAppear(code){Array.prototype.forEach.call(document.querySelectorAll('.ap [data-d]'),function(a){a.onclick=function(){var g=a.getAttribute('data-g');goDay(a.getAttribute('data-d'),g?'g='+encodeURIComponent(g)+'&c='+encodeURIComponent(code):'c='+encodeURIComponent(code))}})}
function loadDay(d){
  if(!d)HNOTE='';
  if(!d||(LATEST&&d===LATEST.date)){HIST=null;BASE=LATEST;MODE=liveDefault()?'live':'close';D=merged();render();W.scrollTo(0,0);if(MODE==='live'){pollLive();schedule()}return}
  clearInterval(liveTimer);clearTimeout(retryTimer);
  fetch('/board/data/hist/'+d+'.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){HIST=d;BASE=j;MODE='close';D=j;render();W.scrollTo(0,0)})
    .catch(function(){alertBar('這一天的看板沒有存到')})}
function alertBar(t){var m=$('bd-main');m.insertAdjacentHTML('afterbegin','<p class="bd-loading">'+esc(t)+'</p>')}
function setMode(m){if(HIST&&m==='live'){goDay(LATEST.date);return}MODE=m;var y=W.scrollY;D=merged();render();W.scrollTo(0,y);if(m==='live'){pollLive();schedule()}else{clearInterval(liveTimer);clearTimeout(retryTimer)}}
fetch('/board/data/latest.json',{cache:'no-cache'}).then(function(r){return r.json()}).then(function(j){LATEST=j;fetch('/board/data/hist/index.json',{cache:'no-cache'}).then(function(r){return r.json()}).then(function(x){HDATES=x.dates||[];render()}).catch(function(){});BASE=j;var qd=new URLSearchParams(location.search).get('d');if(qd&&/^\d{4}-\d{2}-\d{2}$/.test(qd)&&qd!==j.date){loadDay(qd);return}MODE=liveDefault()?'live':'close';snapLoad();D=merged();render();W.scrollTo(0,0);if(MODE==='live'){pollLive();schedule()}})
  .catch(function(){$('bd-main').innerHTML='<p class="bd-loading">資料讀取失敗，請稍後重新整理。</p>'});
})();
