(function(){
'use strict';
var D=null, W=window, $=function(id){return document.getElementById(id)};
var WIDE=function(){return W.innerWidth>=900};

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function isNum(v){return typeof v==='number'&&isFinite(v)}
function fmt(v,d){if(!isNum(v))return null;return v.toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d})}
function pct(v,d){if(!isNum(v))return null;var a=Math.abs(v);if(d==null)d=a>=100?0:(a>=10?0:1);return (v>0?'+':v<0?'−':'')+fmt(a,d)+'%'}
function signInt(v){if(!isNum(v))return null;return (v>0?'+':v<0?'−':'')+fmt(Math.abs(Math.round(v)),0)}
function price(v){if(!isNum(v))return null;if(Math.abs(v-Math.round(v))<1e-9)return fmt(v,0);return fmt(v,v>=100?1:2)}
function cls(v){return !isNum(v)||v===0?'flat':(v>0?'up':'dn')}
function NA(){return '<span class="na">—</span>'}

// 紅增綠減，越深越多（scale＝到最深的幅度）
function heat(v,scale){
  if(!isNum(v)||v===0)return '';
  var t=Math.min(Math.abs(v)/scale,1), a=(0.12+0.68*t).toFixed(2);
  var c=v>0?'214,58,58':'22,146,79';
  return 'background:rgba('+c+','+a+');color:'+(t>0.55?'#fff':(v>0?'#b12a2a':'#0f6e3a'));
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

/* ---------- 欄位定義：技術面放最重 ---------- */
function rangeOf(list,key){var v=list.map(function(s){return s[key]}).filter(isNum);return v.length?[Math.min.apply(null,v),Math.max.apply(null,v)]:[0,1]}
var COLS={
  today:{h:'今日',sub:'收盤・漲跌',w:22,td:function(s){var p=s.pct;return {html:'<div class="cell2"><b>'+(price(s.close)||'—')+'</b><span class="'+cls(p)+'">'+(pct(p,2)||'—')+'</span></div>',style:heat(p,6),cls:isNum(p)&&Math.abs(p)/6>0.55?'strong':''}}},
  spark:{h:'近一年',sub:'週收盤',w:26,td:function(s){return {html:spark(s.spark)}}},
  ma:{h:'均線',sub:'在線上▲ 線下▼',w:17,td:function(s){return {html:maTri(s)}}},
  vr:{h:'量比',sub:'今日÷20日',w:14,td:function(s){var v=s.vr;return {html:isNum(v)?fmt(v,2):NA(),style:isNum(v)&&v>=1.5?'background:rgba(214,58,58,.14);color:#b12a2a':''}}},
  ytd:{h:'今年',sub:'以來',w:20,td:function(s){return {html:pct(s.ytd)||NA(),style:heat(s.ytd,120)}}},
  off:{h:'距一年',sub:'高點',w:20,td:function(s){return {html:pct(s.offHigh)||NA(),style:heat(s.offHigh,70)}}},
  r20:{h:'近20日',sub:'漲跌',w:20,td:function(s){return {html:pct(s.r20)||NA(),style:heat(s.r20,25)}}},
  offma:{h:'離月線',sub:'%',w:20,td:function(s){return {html:pct(s.offMa20)||NA(),style:heat(s.offMa20,15)}}},
  f5:{h:'外資',sub:'5日 張',w:20,td:function(s,g){return chip(s.f5,g,'f5')}},
  i5:{h:'投信',sub:'5日 張',w:20,td:function(s,g){return chip(s.i5,g,'i5')}},
  d5:{h:'自營',sub:'5日 張',w:20,td:function(s,g){return chip(s.d5,g,'d5')}},
  m5:{h:'融資',sub:'5日增減',w:20,td:function(s,g){return chip(s.m5,g,'m5',true)}},
  pe:{h:'本益比',sub:'近四季',w:18,td:function(s,g){var r=rangeOf(g,'pe');return {html:isNum(s.pe)&&s.pe>0?(s.pe>200?'>200':fmt(s.pe,1)):NA(),style:isNum(s.pe)&&s.pe>0?blue(Math.min(s.pe,80),Math.min(r[0],80),Math.min(r[1],80)):''}}},
  rev:{h:'月營收',sub:'年增',w:20,td:function(s){return {html:pct(s.revYoY)||NA(),style:heat(s.revYoY,100)}}},
  gm:{h:'毛利率',sub:'最近一季',w:18,td:function(s,g){var r=rangeOf(g,'gm');return {html:isNum(s.gm)?fmt(s.gm,s.gm>=10?0:1)+'%':NA(),style:blue(s.gm,r[0],r[1])}}},
  eps:{h:'今年EPS',sub:'年增',w:24,td:function(s){return {html:isNum(s.eps)?'<div class="cell2"><b>'+fmt(s.eps,2)+'</b><span class="'+cls(s.epsYoY)+'">'+(pct(s.epsYoY)||'')+'</span></div>':NA(),style:heat(s.epsYoY,150),cls:isNum(s.epsYoY)&&Math.abs(s.epsYoY)/150>0.55?'strong':''}}},
  pick:{h:'名單',sub:'榜別・型態',w:34,td:function(s){var ps=s.picks||[];return {html:ps.map(function(p){return '<span class="tag long">'+esc(p.src==='搜股2'?'搜股2':'雙榜')+'・'+esc(p.board)+'</span><span class="tag">'+esc(p.pattern)+'</span>'}).join('')||NA(),cls:'txt'}}},
  trig:{h:'突破價',sub:'失效價',w:20,td:function(s){var p=(s.picks||[])[0]||{};return {html:'<div class="cell2"><b>'+(price(p.trigger)||'—')+'</b><span class="dn">'+(price(p.stop)||'—')+'</span></div>'}}},
  sscore:{h:'空頭分',sub:'越負越空',w:16,td:function(s){var v=(s.short||{}).score;return {html:isNum(v)?(v>0?'+':'')+v:NA(),style:heat(v,3)}}},
  sstop:{h:'停損',sub:'空單',w:18,td:function(s){return {html:price((s.short||{}).stop)||NA()}}},
  stech:{h:'技術面',sub:'掃描說明',w:40,td:function(s){return {html:esc((s.short||{}).tech||''),cls:'txt'}}}
};
function chip(v,g,k,inv){
  if(!isNum(v))return {html:NA()};
  var mx=Math.max.apply(null,g.map(function(s){return Math.abs(s[k]||0)}))||1;
  return {html:signInt(v),style:heat(inv?-v:v,mx)};
}
var FACETS={
  tech:{name:'技術',star:true,grp:'技術面',cols:['today','spark','ma','vr']},
  pos:{name:'位置',grp:'技術面・位置',cols:['today','ytd','off','r20','offma']},
  chip:{name:'籌碼',grp:'籌碼面',cols:['f5','i5','d5','m5']},
  fund:{name:'基本',grp:'基本面',cols:['pe','rev','gm','eps']},
  long:{name:'名單',grp:'多頭名單',cols:['today','pick','trig']},
  short:{name:'名單',grp:'空頭&狂飆',cols:['today','sscore','sstop','stech']}
};
function facetsFor(g){var f=['tech','pos','chip','fund'];if(g.kind==='long')f.unshift('long');if(g.kind==='short')f.unshift('short');return f}

/* ---------- 頁面 ---------- */
function marketCard(){
  var m=D.market||{}, sw=m.switch||{};
  function idx(k){var x=m[k];if(!x)return '';return '<div class="mk-idx"><div class="mk-name">'+esc(x.name)+'</div><div class="mk-val">'+(fmt(x.close,2)||'—')+'</div><div class="mk-chg '+cls(x.pct)+'">'+(x.chg>0?'▲':x.chg<0?'▼':'')+fmt(Math.abs(x.chg||0),2)+'（'+(pct(x.pct,2)||'—')+'）</div></div>'}
  var on=sw.on==='開';
  return '<section class="mk" id="market"><div class="mk-row">'+idx('TAIEX')+idx('TPEx')+'</div>'+
    (sw.on?'<div class="mk-sw '+(on?'on':'off')+'"><span>大盤開關</span><b>'+esc(sw.on)+'</b><span>'+esc(sw.state||'')+'・'+esc(sw.season||'')+'</span></div>':'')+(isNum(sw.ma20)?'<div class="mk-note">加權月線 '+fmt(sw.ma20,0)+'、季線 '+fmt(sw.ma60,0)+'；近 20 日 <span class="'+cls(sw.r20)+'">'+pct(sw.r20,1)+'</span></div>':'')+'</section>';
}
function stocksOf(g){return g.codes.map(function(c){return D.stocks[c]}).filter(Boolean)}
function avg(a){a=a.filter(isNum);return a.length?a.reduce(function(x,y){return x+y},0)/a.length:null}

function overview(){
  var h=marketCard();
  var kinds=[['選股名單','long short'],['追蹤族群','industry']];
  kinds.forEach(function(kd){
    var gs=D.groups.filter(function(g){return kd[1].indexOf(g.kind)>=0});
    if(!gs.length)return;
    h+='<div class="sec-h"><h2>'+kd[0]+'</h2><small>'+gs.length+' 組・點進去看每一檔</small></div><div class="gc-wrap">';
    gs.forEach(function(g){
      var ss=stocksOf(g), a=avg(ss.map(function(s){return s.pct}));
      var ups=ss.filter(function(s){return s.pct>0}).length, dns=ss.filter(function(s){return s.pct<0}).length;
      var on20=ss.filter(function(s){return s.up20===true}).length, has20=ss.some(function(s){return typeof s.up20==='boolean'});
      var tiles=ss.slice().sort(function(x,y){return (y.pct||-99)-(x.pct||-99)}).map(function(s){
        return '<div class="tile" style="'+(heat(s.pct,6)||'background:#f1f2f4')+'"><div class="t-n">'+esc(s.name)+'</div><div class="t-p">'+(pct(s.pct,1)||'—')+'</div></div>'}).join('');
      h+='<a class="gc" style="--c:'+esc(g.color)+'" href="#g='+encodeURIComponent(g.id)+'" id="g-'+esc(g.id)+'">'+
        '<div class="gc-h"><span class="gc-name">'+esc(g.name)+'</span><span class="gc-n">'+ss.length+' 檔</span>'+
        '<span class="gc-avg"><b class="'+cls(a)+'">'+(pct(a,2)||'—')+'</b><small>平均漲跌</small></span></div>'+
        '<div class="gc-meta"><span>漲 <b class="up">'+ups+'</b>　跌 <b class="dn">'+dns+'</b></span>'+
        (has20?'<span>站上月線 <b>'+on20+'</b>/'+ss.length+'</span>':'')+'</div>'+
        '<div class="gc-tiles">'+tiles+'</div><span class="gc-go">看全部指標 ›</span></a>';
    });
    h+='</div>';
  });
  return h;
}

function groupPage(g,fk){
  var ss=stocksOf(g), fs=facetsFor(g);
  if(fs.indexOf(fk)<0)fk=fs[0];
  var wide=WIDE(), show=wide?fs:[fk];
  var h='<button class="gp-back" onclick="location.hash=\'\'">‹ 回族群總表</button>';
  if(!wide)h+='<div class="gp-tabs" role="tablist">'+fs.map(function(k){var f=FACETS[k];return '<button class="gp-tab'+(k===fk?' on':'')+'" data-f="'+k+'" role="tab">'+(f.star?'<span class="star">★</span>':'')+esc(f.name)+'</button>'}).join('')+'</div>';
  var cols=[], grpRow='';
  show.forEach(function(k){var f=FACETS[k];var cs=f.cols.filter(function(c){return !(wide&&c==='today'&&cols.indexOf('today')>=0)});
    if(!cs.length)return;cols=cols.concat(cs);grpRow+='<th colspan="'+cs.length+'">'+esc(f.grp)+'</th>'});
  var nameW=wide?12:30, tot=cols.reduce(function(a,c){return a+COLS[c].w},0);
  var colg='<colgroup><col style="width:'+nameW+'%">'+cols.map(function(c){return '<col style="width:'+((100-nameW)*COLS[c].w/tot).toFixed(2)+'%">'}).join('')+'</colgroup>';
  h+='<div class="tw"><table class="tbl">'+colg+'<thead><tr class="grp"><th style="background:#fff;border:0"></th>'+grpRow+'</tr><tr><th style="text-align:left;padding-left:14px">公司</th>'+
    cols.map(function(c){return '<th>'+esc(COLS[c].h)+'<small>'+esc(COLS[c].sub)+'</small></th>'}).join('')+'</tr></thead><tbody>';
  ss.forEach(function(s){
    h+='<tr><td class="nm" style="--c:'+esc(g.color)+'"><b>'+esc(s.name)+'</b><small>'+esc(s.code)+(s.market?'<span class="mkt">'+esc(s.market==='上櫃'?'櫃':'市')+'</span>':'')+'</small></td>'+
      cols.map(function(c){var r=COLS[c].td(s,ss)||{};return '<td'+(r.cls?' class="'+r.cls+'"':'')+(r.style?' style="'+r.style+'"':'')+'>'+(r.html==null?NA():r.html)+'</td>'}).join('')+'</tr>';
  });
  var tx=(D.market||{}).TAIEX;
  if(tx){h+='<tr class="ref"><td class="nm"><b>加權指數</b><small>大盤對照</small></td>'+cols.map(function(c){
      var ok={today:1,spark:1,ma:1,ytd:1,off:1,r20:1,offma:1}[c];var r=ok?COLS[c].td(tx,[tx]):{html:NA()};
      return '<td'+(r.style?' style="'+r.style+'"':'')+'>'+(r.html||NA())+'</td>'}).join('')+'</tr>'}
  h+='</tbody></table></div>';
  if(!D.hasIndicators)h+='<p class="bd-sub" style="color:#7b8494;margin:8px 4px">「—」＝今天的均線、法人、營收等指標還沒彙整進來，彙整後自動補上。</p>';
  return h;
}

function legend(){
  return '<span class="lg"><i style="background:rgba(214,58,58,.7)"></i>紅＝增</span><span class="lg"><i style="background:rgba(22,146,79,.7)"></i>綠＝減，越深越多</span>'+
    '<span class="lg"><i style="background:rgba(120,140,180,.45)"></i>灰藍＝數字高低</span><span class="lg"><b class="up">▲</b>在均線上 <b class="dn">▼</b>線下（月20・季60・年240日）</span>';
}

function render(){
  if(!D)return;
  var q=new URLSearchParams(location.hash.replace(/^#/,'')), gid=q.get('g'), fk=q.get('f')||'tech';
  var g=gid&&D.groups.filter(function(x){return x.id===gid})[0];
  $('bd-date').textContent=D.date.slice(5).replace('-','/')+' 收盤';
  $('bd-pills').innerHTML='<a class="bd-pill'+(g?'':' on')+'" href="#">總表</a>'+D.groups.map(function(x){return '<a class="bd-pill'+(g&&g.id===x.id?' on':'')+'" href="#g='+encodeURIComponent(x.id)+'">'+esc(x.name)+'</a>'}).join('');
  if(g){
    var ss=stocksOf(g);
    $('bd-title').textContent=g.name+'：'+ss.length+' 檔';
    $('bd-sub').textContent=g.kind==='long'?'多頭雙榜＋搜股2・技術面、籌碼面、基本面':g.kind==='short'?'空頭候選・技術面、籌碼面、基本面':'技術面、籌碼面、基本面一頁看完';
    $('bd-main').innerHTML=groupPage(g,fk);
    Array.prototype.forEach.call(document.querySelectorAll('.gp-tab'),function(b){b.onclick=function(){location.hash='g='+encodeURIComponent(g.id)+'&f='+b.getAttribute('data-f')}});
  }else{
    $('bd-title').textContent='族群總表';
    $('bd-sub').textContent='點族群看每一檔的技術面、籌碼面、基本面';
    $('bd-main').innerHTML=overview();
  }
  $('bd-legend').innerHTML=legend();
  $('bd-src').innerHTML='<b>資料來源</b>（'+esc(D.date)+'，網頁更新 '+esc(D.built)+'）：'+D.sources.map(function(s){return esc(s.name)+'＝'+esc(s.from)}).join('；')+'。<br>櫃＝上櫃、市＝上市。';
  if(g)W.scrollTo(0,0);
}

W.addEventListener('hashchange',render);
var lastWide=WIDE();W.addEventListener('resize',function(){if(WIDE()!==lastWide){lastWide=WIDE();render()}});
fetch('/board/data/latest.json',{cache:'no-cache'}).then(function(r){return r.json()}).then(function(j){D=j;render()})
  .catch(function(){$('bd-main').innerHTML='<p class="bd-loading">資料讀取失敗，請稍後重新整理。</p>'});
})();
