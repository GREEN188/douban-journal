'use strict';
const {rows,kinds,labels,partial}=data;
const journal=document.getElementById('journal'), library=document.getElementById('library');
const el=(name,cls,...children)=>{
  const node=document.createElement(name);
  node.className=cls;
  node.append(...children);
  return node;
};
const box=(cls,...children)=>el('div',cls,...children);
const tag=text=>el('small','',text);
const icon=name=>{
  const node=el('img','icon');
  node.src='data:image/svg+xml;base64,'+data.icons[name];
  node.alt='';
  return node;
};
function button(label,run,cls='',glyph=''){
  const b=el('button',cls,...(glyph?[icon(glyph)]:[]),label);
  b.type='button';
  b.onclick=run;
  return b;
}
function fold(name,extra='',open=true){
  const node=el('details','section',el('summary','',el('strong','',name),tag(extra),icon('chevron-down')));
  node.open=open;
  return node;
}
function select(label,options,initial,change){
  const field=el('select','',...options.map(([v,t])=>new Option(t,v)));
  field.value=initial;
  field.ariaLabel=label;
  field.onchange=()=>change(field.value);
  return field;
}
const sum=(items,kind,status='collect')=>items.filter(r=>r.kind===kind && r.status===status).length;
const nameOf=r=>r.status==='outside'?'清单外候选':labels[r.kind][1+['collect','wish','do'].indexOf(r.status)];
const allTags=r=>r.indexTags?[...r.tags,...r.indexTags]:r.tags;
const tagNames=(items,read=r=>r.tags)=>[...new Set(items.flatMap(read))];
const db=rows.filter(r=>r.status!=='outside');
let year='',month='',topic='',source='',offset=0,more=false,backY=0;
let kind=kinds[0],status='',query='',filterTag='',sort='date';
const totals=box('stats'),timeline=box(''),topics=box(''),recommend=box(''),recent=box(''),reviews=box('');
const years=fold('历年足迹'),taste=fold('题材偏好','已完成'),tonight=fold(kinds.length===3?'今晚书影音':'今晚推荐','Tonight’s picks');
const period=fold('年度手记','',false);
const controls=box('filters');
const filters=fold('筛选','',false);
const marks=fold('我的评分','',false);
const last=fold('最近标记');
const filtersByKind={};
const stored=new Map();
const original=new Map(rows.map(r=>[r.key,{status:r.status,stars:r.stars,date:r.date}]));
let completed=[];
const byDate=(a,b)=>b.date.localeCompare(a.date);
function changeMark(row,edit) {
  Object.assign(row,original.get(row.key),edit);
  if(original.get(row.key).status==='outside'){
    const index=db.indexOf(row);
    if(row.status==='collect' && index===-1) db.push(row);
    if(row.status==='outside' && index>=0) db.splice(index,1);
  }
}
const storageID='douban-journal-v1:'+location.pathname+':';
for(const r of rows){
  try{
    const edit=JSON.parse(localStorage.getItem(storageID+r.key));
    if(edit && edit.status==='collect' && Number.isInteger(edit.stars) && edit.stars>=0 && edit.stars<=5
      && typeof edit.note==='string' && /^(?:\d{4}(?:-\d\d(?:-\d\d)?)?)?$/.test(edit.date)){
      stored.set(r.key,edit);
      changeMark(r,edit);
    }
  }catch{/* Browsing still works without storage. */}
}
const markLabels={book:'标为已读',movie:'标为已看',music:'标为已听'};
function editor(row){
  const done=row.status==='collect';
  const node=fold(done?'编辑评价':markLabels[row.kind],'',false);
  node.className='editor';
  if(!done){
    node.firstChild.className='mark';
    node.firstChild.replaceChildren(icon('check'),el('strong','',markLabels[row.kind]));
  }
  node.ontoggle=()=>{
    if(!node.open)return;
    const now=new Date();
    const date=el('input','');
    date.type='date';
    date.value=done?(row.date.length===10?row.date:''):new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
    date.ariaLabel='完成日期';
    let stars=row.stars;
    const rating=select('我的评分',Array.from({length:6},(_,n)=>[String(n),n?'★'.repeat(n):'未评分']),String(stars),value=>stars=Number(value));
    const note=el('textarea','');
    note.placeholder='写下此刻的感想…';
    note.ariaLabel='随笔';
    note.value=stored.get(row.key)?.note||'';
    const msg=tag('只保存在当前浏览器，不同步到豆瓣。');
    const save=reset=>{
      const edit={status:'collect',stars,note:note.value,date:date.value||((done&&row.date.length<10)?row.date:'')};
      try{
        if(reset)localStorage.removeItem(storageID+row.key);
        else localStorage.setItem(storageID+row.key,JSON.stringify(edit));
      }catch{msg.textContent='浏览器未允许本地保存，记录未更改。';return}
      if(reset)stored.delete(row.key);else stored.set(row.key,edit);
      changeMark(row,reset?{}:edit);
      render();
      if(!library.hidden)showLibrary(false);
    };
    const actions=box('actions',button('保存',()=>save(false),'','check'));
    if(stored.has(row.key))actions.append(button('撤销本地修改',()=>save(true)));
    node.replaceChildren(node.firstChild,box('fields',date,rating),note,msg,actions);
  };
  return node;
}
function entry(row,showAllTags=false){
  return el('article','entry',box('row',tag(row.date||'未标日期'),el('span',row.kind,nameOf(row)),
    el('b','',row.title),tag(row.stars?'★ '+row.stars:'')),
    tag([row.creator,...(showAllTags?allTags(row):row.tags)].filter(Boolean).join(' · ')),editor(row));
}
function list(items,n=5,showAllTags=false){
  const node=box('list');
  let i=0;
  function append(){
    const slice=items.slice(i,i+n);
    i+=slice.length;
    node.append(...slice.map(r=>entry(r,showAllTags)));
    if(i<items.length){
      const next=button('展开更多 · 余 '+(items.length-i)+' 条',()=>{next.remove();append()},'text','chevron-down');
      node.append(next);
    }
  }
  append();
  if(!items.length)node.append(tag('暂无匹配记录'));
  return node;
}
const bars=(counts,max)=>box('bars',...counts.map((n,i)=>{
  const bar=el('i',kinds[i],el('b','',String(n)));
  bar.style.height=n*100/max+'%';
  return bar;
}));
function drawChart(){
  const dates=completed.filter(r=>r.date).map(r=>r.date.slice(0,4));
  const series=[...new Set(dates)].sort().map(y=>({y,counts:kinds.map(k=>sum(completed.filter(r=>r.date.startsWith(y)),k))}));
  if(!dates.includes(year))year=dates[0]||'';
  const max=Math.max(1,...series.flatMap(s=>s.counts));
  const plot=box('plot',...series.map(({y,counts})=>{
    const column=button('',()=>{
      year=y;month='';period.open=true;drawChart();
    },'year');
    column.setAttribute('aria-pressed',year===y);
    column.ariaLabel=y+' 年，'+counts.map((n,i)=>labels[kinds[i]][1]+n).join('，');
    column.replaceChildren(bars(counts,max),el('span','',y));
    return column;
  }));
  timeline.replaceChildren(plot,tag('按标记年份统计 · 未标年份 '+(completed.length-dates.length)+' 条'));
  period.hidden=!year;
  if(!year)return;
  const all=completed.filter(r=>r.date.startsWith(year));
  const selected=all.filter(r=>!month||r.date.slice(5,7)===month);
  const months=box('months',...Array.from({length:12},(_,i)=>{
    const m=String(i+1).padStart(2,'0');
    const b=button((i+1)+' 月',()=>{month=month===m?'':m;drawChart()});
    b.setAttribute('aria-pressed',month===m);
    b.append(el('b','',all.filter(r=>r.date.slice(5,7)===m).length||'·'));
    return b;
  }));
  period.firstChild.firstChild.textContent=year+' 年手记';
  period.querySelector('small').textContent=kinds.map(k=>labels[k][1]+' '+sum(selected,k)+' '+labels[k][4]).join(' · ');
  period.replaceChildren(period.firstChild,months,list(selected));
}
function drawTopics(){
  const series=tagNames(completed).map(t=>({t,counts:kinds.map(k=>sum(completed.filter(r=>r.tags.includes(t)),k))}));
  series.sort((a,b)=>b.counts.reduce((x,y)=>x+y)-a.counts.reduce((x,y)=>x+y));
  const max=Math.max(1,...series.flatMap(s=>s.counts));
  const buttons=series.map(({t,counts})=>{
    const b=button(t,()=>{
      topic=topic===t?'':t;offset=0;tonight.open=true;
      drawTopics();drawPicks();
    },'topic');
    b.setAttribute('aria-pressed',topic===t);
    b.append(box('lines',...counts.map((n,i)=>{
      const line=el('i',kinds[i]);line.style.width=n*100/max+'%';return line;
    })),...counts.map(n=>tag(n||'·')));
    return b;
  });
  const extra=fold('更多题材',String(buttons.length-6),topics.querySelector('details')?.open||false);
  extra.append(box('scroll',...buttons.slice(6)));
  topics.replaceChildren(box('topic head','题材',box(''),...kinds.map(k=>tag(labels[k][1]))),...buttons.slice(0,6));
  if(buttons.length>6)topics.append(extra);
  if(!buttons.length)topics.append(tag('暂无题材标签。年份等标记可在作品索引中查找。'));
}
function score(item){
  return item.tags.reduce((total,t)=>total+(filtersByKind[item.kind].get(t)||0),0);
}
// A small, deterministic print for records with no usable artwork.
function journalCover(key, title, kind) {
  let seed = 17;
  for (const c of key + title) seed = (Math.imul(seed, 31) + c.codePointAt(0)) >>> 0;
  const colors = [
    ['#fcead2','#cc5d3d','#e5ae5e','#376968','#193d42'],
    ['#e4eddc','#e77953','#e6bd6d','#419484','#174c50'],
    ['#f5ebd9','#bd493f','#eda68d','#729fb3','#243f5e'],
    ['#dfeaf0','#de5944','#f0c260','#577b9a','#17364e'],
    ['#f8dfcf','#bc4248','#efad54','#86719b','#413655'],
    ['#f3e8bb','#d65738','#de9160','#79944e','#254646']
  ];
  const [paper, red, sun, mid, ink] = colors[seed % colors.length];
  const square = kind === 'music';
  const height = square ? 300 : 450;
  const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const name = Array.from(title.replace(/[\u0000-\u001f]/g, ' ').trim());
  const perLine = name.length > 10 ? 8 : 6;
  const lines = [];
  while (name.length && lines.length < 2) lines.push(name.splice(0, perLine).join(''));
  if (name.length) lines[1] = Array.from(lines[1]).slice(0,-1).join('') + '…';
  const size = Math.min(44, Math.floor(252/perLine));
  const path = (fill, d) => '<path fill="' + fill + '" d="' + d + '"/>';
  const rect = (fill, x, y, w, h) => '<rect fill="'+fill+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>';
  const repeat = (n, draw) => Array.from({length:n}, (_,i)=>draw(i)).join('');
  const horizon = 108 + (seed % 45);
  const scenes = [
    () => path(mid, 'M0 163L94 32l55 76 43-41 108 94v94H0Z') +
      path(paper, 'M56 85L94 32l33 46-32-15-14 18-8-7Z') +
      path(ink, 'M0 144Q105 94 300 214V260H0Z') + path(red, 'M300 145Q178 160 55 259H300Z') +
      path(paper, 'M140 254L242 174l-43 44 13 1-22 35Z'),
    () => rect(mid,0,horizon,300,180) +
      repeat(9,i=>rect(paper, (i*53+seed)%280, horizon+7+i*11, 28+(i%4)*11, 2)) +
      path(ink,'M38 160H202L173 183H65Z')+path(paper,'M120 28L116 153H46Z')+
      path(red,'M126 70L190 153H126Z')+path(ink,'M0 216Q70 169 159 204T310 183V252H0Z'),
    () => path(mid,'M0 118L68 95 194 142 300 73V250H0Z')+
      path(ink,'M0 220Q160 148 300 147V260H0Z')+
      repeat(7,i=>{const x=12+i*46,y=40+(seed>>>(i*3))%70;return path(i===3?red:ink,
        'M'+x+' '+y+'l-32 84h12l-19 44h78l-19-44h12Z')+rect(ink,x-3,y+125,6,47);}),
    () => rect(mid,0,131,300,126)+path(ink,'M0 245V151L82 140 132 174 217 213 300 200V255Z')+
      path(paper,'M61 163L73 50H99L113 164Z')+rect(red,71,32,30,27)+rect(paper,80,36,12,17)+
      path(ink,'M64 32L86 15 109 32ZM62 61H111V66H62Z')+path(red,'M69 82L103 81 106 104H67ZM64 131H109L111 149H62Z')+
      repeat(6,i=>rect(paper,143+(i*39)%111,141+i*12,29,2)),
    () => repeat(7,i=>{const y=40+(seed>>>(i*3))%85,x=44*i;
      return rect(i===2?red:i%2?ink:mid,x,y,45,225)+repeat(4,j=>rect(paper,x+9,y+10+j*24,10,12)+rect(sun,x+27,y+10+j*24,9,12));})+
      path(ink,'M0 175H300V255H0Z')+rect(paper,0,186,300,4)+rect(red,0,215,300,14)
  ];
  const scene = scenes[(seed>>>8)%scenes.length];
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 '+height+'">' +
    rect(paper,0,0,300,height) + rect(ink,22,22,256,3) +
    '<text x="22" y="56" font-family="sans-serif" font-size="23" fill="'+ink+'">设计封面</text>' +
    '<text x="278" y="56" text-anchor="end" font-family="serif" font-size="22" fill="'+ink+'">'+
      ({book:'BOOK', movie:'FILM', music:'MUSIC'})[kind] + '</text>' +
    lines.map((line,i)=>'<text x="22" y="'+(105+i*(size+4))+'" font-family="Songti SC,serif" font-weight="bold" font-size="'+size+'" fill="'+ink+'">'+escape(line)+'</text>').join('') +
    '<g transform="translate(0 '+(square?161:178)+') scale(1 '+(square?0.56:1)+')">'+
    '<circle cx="'+(165+(seed>>>4)%90)+'" cy="64" r="39" fill="'+sun+'"/>'+scene()+'</g>'+
    rect(ink,0,height-25,300,25)+'</svg>';
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}
function coverFor(row) {
  const image = el('img','');
  image.alt = '《' + row.title + '》封面';
  image.decoding = 'async';
  const fallback = () => {
    image.alt = '《' + row.title + '》设计封面';
    image.src = journalCover(row.key, row.title, row.kind);
  };
  if (row.cover) {
    image.addEventListener('error', fallback, {once:true});
    image.src = row.cover;
  } else fallback();
  return box('cover ' + row.kind, image);
}
function picks(k){
  const alias={漫画:'动画',动画:'漫画',心理学:'心理与关系'};
  const blocked=new Set(db.filter(r=>r.kind===k&&r.status!=='wish').map(r=>r.name));
  const available=rows.filter(r=>r.kind===k && ['wish','outside'].includes(r.status)&&!blocked.has(r.name));
  const t=topic&&!available.some(r=>r.tags.includes(topic))&&available.some(r=>r.tags.includes(alias[topic]))?alias[topic]:topic;
  const choices=available.filter(r=>(!source||r.status===source)&&(!t||r.tags.includes(t)))
    .sort((a,b)=>score(b)-score(a)||byDate(a,b)).filter(r=>{
      if(blocked.has(r.name))return false;
      blocked.add(r.name);return true;
    });
  const group=box('pick-list',el('h3','',labels[k][0]+(t?' · '+t:''),tag(choices.length+' 项')));
  if(!choices.length) group.append(tag('没有匹配的候选作品。'));
  for(let i=0;i<Math.min(more?3:1,choices.length);i++){
    const r=choices[(offset+i)%choices.length];
    const cover=coverFor(r);
    const reason=r.tags.filter(x=>filtersByKind[k].get(x)>0).slice(0,2);
    const origin=r.status==='wish'?'来自'+labels[k][2]:'已导入清单外';
    group.append(box('pick',box('mat '+k,cover),box('copy',el('span',r.status,origin),
      el('h3','',r.title),tag(r.creator),el('p','',reason.length?'与你偏爱的「'+reason.join('」「')+'」相关。':r.tags.join(' · ')||'按收藏时间选出。'),editor(r))));
  }
  return group;
}
function drawPicks(){
  const shelf=box('shelf',...kinds.map(picks));
  const refresh=button('换一组',()=>{offset+=more?3:1;drawPicks()},'text','refresh-cw');
  const bar=box('actions',refresh,button(more?'收起更多':'展开更多',()=>{more=!more;drawPicks()},'text','chevron-down'));
  if(topic)bar.prepend(button(topic+' ×',()=>{topic='';offset=0;drawTopics();drawPicks()},'text'));
  controls.replaceChildren(select('推荐来源',[['','全部来源'],['wish','愿望单'],['outside','清单外']],source,v=>{source=v;offset=0;drawPicks()}),
    select('题材',[['','全部题材'],...tagNames(rows).map(t=>[t,t])],topic,v=>{topic=v;offset=0;drawTopics();drawPicks()}));
  recommend.replaceChildren(bar,shelf);
}
const dual=fold('书影双拼','Double feature');
const pairStory=box('pair-story'),pairArt=box('pair-art'),counter=tag('');
const pairItems=data.pairs.map(p=>({...p,book:db.find(r=>r.key===p.book),movie:db.find(r=>r.key===p.movie)}))
  .filter(p=>p.book?.kind==='book'&&p.movie?.kind==='movie');
let pairIndex=0;
function turn(label,step,glyph){
  const b=button('',()=>{
    pairIndex=(pairIndex+step+pairItems.length)%pairItems.length;
    drawPair();
  },'text',glyph);
  b.title=b.ariaLabel=label;
  return b;
}
const pager=box('pair-pager',turn('上一组书影',-1,'chevron-left'),counter,turn('下一组书影',1,'chevron-right'));
pager.hidden=pairItems.length<2;
pairStory.setAttribute('aria-live','polite');
dual.append(box('pair',box('pair-copy',pager,pairStory),pairArt));
function drawPair(){
  const pair=pairItems[pairIndex];
  if(!pair)return;
  const pad=n=>String(n).padStart(2,'0');
  counter.textContent=pad(pairIndex+1)+' / '+pad(pairItems.length);
  pairStory.replaceChildren(tag(pair.theme),el('h3','',pair.title),el('p','',pair.note));
  pairArt.replaceChildren(...[pair.book,pair.movie].map(r=>el('article',r.kind,
    coverFor(r),tag(labels[r.kind][0]+' · '+nameOf(r)+(r.stars?' · ★ '+r.stars:'')),
    el('h3','',r.title),editor(r))));
}
function showLibrary(reset=true){
  if(library.hidden)backY=scrollY;
  journal.hidden=true;library.hidden=false;
  const result=box('');
  const search=el('input','');search.type='search';search.placeholder='标题、创作者或标签';search.value=query;
  const filter=()=>{
    const matches=db.filter(r=>r.kind===kind&&(!status||r.status===status)&&(!filterTag||allTags(r).includes(filterTag))
      && [r.title,r.creator,...allTags(r)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    matches.sort(sort==='date'?byDate:(a,b)=>b.stars-a.stars||byDate(a,b));
    result.replaceChildren(tag(matches.length+' 条记录'),list(matches,24,true));
  };
  search.oninput=()=>{query=search.value;filter()};
  const back=button('回到手账',()=>{library.hidden=true;journal.hidden=false;window.scrollTo(0,backY)},'text','chevron-left');
  library.replaceChildren(box('actions',back,el('h2','','作品索引')),box('filters',
    select('媒介',kinds.map(k=>[k,labels[k][0]]),kind,k=>{kind=k;filterTag='';status='';showLibrary()}),
    select('状态',[['','全部状态'],...['collect','wish','do'].map((s,i)=>[s,labels[kind][i+1]])],status,s=>{status=s;filter()}),
    select('标签',[['','全部标签'],...tagNames(db.filter(r=>r.kind===kind),allTags).map(t=>[t,t])],filterTag,t=>{filterTag=t;filter()}),
    select('排序',[['date','标记时间'],['rating','我的评分']],sort,s=>{sort=s;filter()}),search),result);
  filter();
  if(reset)window.scrollTo(0,0);
}
function openIndex(k,s){
  kind=k;status=s;query=filterTag='';showLibrary();
}
function render(){
  completed=db.filter(r=>r.status==='collect').sort(byDate);
  for(const k of kinds){
    const weights=new Map();
    for(const r of completed.filter(r=>r.kind===k)){
      const w=r.stars===0?1:r.stars-3;
      for(const t of r.tags)weights.set(t,(weights.get(t)||0)+w);
    }
    filtersByKind[k]=weights;
  }
  totals.replaceChildren(...['collect','wish'].flatMap((s,i)=>kinds.map(k=>{
    const b=button(labels[k][i+1],()=>openIndex(k,s),k+' '+s);
    b.append(icon('arrow-up-right'),box('amount',el('strong','',sum(db,k,s).toLocaleString()),labels[k][4]));return b;
  })));
  drawChart();drawTopics();drawPicks();drawPair();
  recent.replaceChildren(list(completed.slice(0,12)));
  reviews.replaceChildren(...kinds.map(k=>{
    const rated=completed.filter(r=>r.kind===k&&r.stars);
    const avg=rated.length?(rated.reduce((total,r)=>total+r.stars,0)/rated.length).toFixed(2):'暂无';
    return box('',el('h3','',labels[k][0]+' · 均分 '+avg),...[5,4,3,2,1].map(n=>{
      const count=rated.filter(r=>r.stars===n).length;
      const meter=el('meter','');meter.max=rated.length||1;meter.value=count;
      return box('row',tag(n+' 星'),meter,count);
    }));
  }));
}
document.documentElement.style.setProperty('--n',kinds.length);
document.body.className='k'+kinds.length;
const shortcuts=box('actions',button('作品索引',()=>openIndex(kinds[0],''),'primary','search'));
if(data.rows.some(r=>r.status==='collect'&&r.date)){
  const annual=el('a','report-link','年度报告');
  annual.href='annual.html';shortcuts.prepend(annual);
}
const mast=el('header','',el('h1','',kinds.length===3?'书影音手账':'我的豆瓣手账'),
  el('em','',data.demo?'Fictional demo':'My journal'),shortcuts);
years.firstChild.querySelector('small').append(...kinds.map(k=>el('span',k,labels[k][1])));
years.append(timeline);taste.append(topics);filters.append(controls);tonight.append(filters,recommend);
marks.append(reviews);last.append(recent);
journal.append(mast,totals);
if(data.demo)journal.append(tag('虚构演示数据 · 不代表任何真实账号'));
if(partial.length)journal.append(el('p','warning',partial.map(k=>labels[k][0]).join('、')+'：覆盖未核实，数字仅代表已导入条目。'));
journal.append(box('spread',years,taste),period,tonight);
if(pairItems.length)journal.append(dual);
journal.append(box('spread',last,marks),el('footer','','豆瓣手账 · 私人版，含作品明细'));
render();
