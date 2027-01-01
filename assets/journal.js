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
let year='',month='',topic='',backY=0;
let kind=kinds[0],status='',query='',filterTag='',sort='date',recordYear='',stars='';
const freshFilters=()=>({topic:'',source:'',mood:'',minutes:'',style:'',rating:'',exclude:[],offset:0});
let pickKind=kinds.includes('movie')?'movie':kinds[0];
const preferences=Object.fromEntries(kinds.map(k=>[k,{...freshFilters(),open:false,more:true}]));
const totals=box('stats'),timeline=box(''),topics=box(''),recommend=box(''),recent=box(''),reviews=box('');
const years=fold('历年足迹'),taste=fold('题材偏好','已完成'),tonight=fold(kinds.length===3?'今晚书影音':kinds.length===2?'今晚书影':'今晚推荐','Tonight’s picks');
const period=fold('年度手记','',false);
const trends=fold('兴趣变化','年度对比',false),log=fold('书影记录与备份','',false);
const notice=el('p','notice');
notice.setAttribute('role','status');
let noticeTimer;
function notify(text){
  notice.textContent=text;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>notice.textContent='',3200);
}
function labelled(label,input){
  return el('label','',el('span','',label),input);
}
function external(url,label){
  const a=el('a','work-link',label);
  a.href=url;
  a.target='_blank';
  a.rel='noopener noreferrer';
  return a;
}
function workTitle(r){
  const id=r.subject||r.key.split(':')[1];
  return /^\d+$/.test(id)&&id.length<20&&Object.hasOwn(labels,r.kind)
    ?external('https://'+r.kind+'.douban.com/subject/'+id+'/',r.title):r.title;
}
const marks=fold('我的评分','',false);
const last=fold('最近标记');
const filtersByKind={};
const stored=new Map();
const original=new Map(rows.map(r=>[r.key,{status:r.status,stars:r.stars,date:r.date}]));
for(const r of rows)r.origin=r.status;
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
const reflections=new Map();
function validMark(m){
  return m?.status==='collect'&&Number.isInteger(m.stars)&&m.stars>=0&&m.stars<=5
    &&typeof m.note==='string'&&typeof m.date==='string'&&/^(?:\d{4}(?:-\d\d(?:-\d\d)?)?)?$/.test(m.date);
}
for(const r of rows){
  try{
    const answer=localStorage.getItem(storageID+'reflection:'+r.key);
    if(answer)reflections.set(r.key,answer);
    const edit=JSON.parse(localStorage.getItem(storageID+r.key));
    if(validMark(edit)){
      const mark={status:'collect',stars:edit.stars,date:edit.date,note:edit.note};
      stored.set(r.key,mark);
      changeMark(r,mark);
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
      render(!!node.closest('.dt-stage'));
      notify(reset?'已撤销本地修改':'已保存在本机');
      if(!library.hidden)showLibrary(false);
    };
    const actions=box('actions',button('保存',()=>save(false),'','check'));
    if(stored.has(row.key))actions.append(button('撤销本地修改',()=>save(true)));
    actions.append(button('取消',()=>node.open=false));
    node.replaceChildren(node.firstChild,box('fields',date,rating),note,msg,actions);
  };
  return node;
}
function reflection(r){
  const node=fold(({book:'写读后感',movie:'写观后感',music:'写听后感'})[r.kind],'',false);
  node.className='editor reflection';
  const question=r.kind==='book'?'哪一段文字让你想停下来，再读一遍？':
    r.kind==='movie'?'闭上眼睛，最先浮现的是哪一个镜头？':'哪一刻最打动你？';
  const field=el('textarea',''),hint=tag('');
  field.ariaLabel='我的随笔';
  node.ontoggle=()=>{
    if(node.open)field.value=reflections.get(r.key)||'';
    else if(log.contains(node)&&hint.textContent)drawLog();
  };
  field.oninput=()=>{
    const key=storageID+'reflection:'+r.key;
    try{
      if(field.value)localStorage.setItem(key,field.value);else localStorage.removeItem(key);
      if(field.value)reflections.set(r.key,field.value);else reflections.delete(r.key);
      hint.textContent='已自动保存到本机';
      if(!log.contains(field))drawLog();
      else download.disabled=false;
    }catch{hint.textContent='未能保存，请保留原文。'}
  };
  node.append(el('p','',r.prompt||question),field,hint);
  return node;
}
function entry(row,showAllTags=false){
  const tags=showAllTags?allTags(row).map(t=>t+' · '+(row.indexTags?.includes(t)?'个人标记':row.sources?.[t]||'导入标签')):row.tags;
  return el('article','entry',box('row',tag(row.date||'未标日期'),el('span',row.kind,nameOf(row)),
    el('b','',workTitle(row)),tag(row.stars?'★ '+row.stars:'')),
    tag([row.creator,...tags].filter(Boolean).join(' / ')),
    ...(showAllTags&&row.kind==='movie'?[filmRating(row)]:[]),
    ...(row.status==='collect'||reflections.has(row.key)?[reflection(row)]:[]),editor(row));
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
  const range=dates.length?Array.from({length:Number(dates[0])-Number(dates.at(-1))+1},(_,i)=>String(Number(dates.at(-1))+i)):[];
  const series=range.map(y=>({y,counts:kinds.map(k=>sum(completed.filter(r=>r.date.startsWith(y)),k))}));
  if(!range.includes(year))year=dates[0]||'';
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
  timeline.replaceChildren(plot,tag('按标记年份统计'));
  const current=plot.querySelector('[aria-pressed=true]');
  if(current)plot.scrollLeft=current.offsetLeft-(plot.clientWidth-current.offsetWidth)/2;
  for(const k of kinds){
    const n=completed.filter(r=>r.kind===k&&!r.date).length;
    if(n)timeline.append(button(labels[k][0]+'未标日期 '+n,()=>openIndex(k,'collect','undated'),'text','arrow-up-right'));
  }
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
  period.querySelector('small').textContent=kinds.map(k=>labels[k][1]+' '+sum(selected,k)+' '+labels[k][4]).join(' · ')+' · 五星 '+selected.filter(r=>r.stars===5).length;
  period.replaceChildren(period.firstChild,months,list(selected));
}
function drawTopics(){
  const series=tagNames(completed).map(t=>({t,counts:kinds.map(k=>sum(completed.filter(r=>r.tags.includes(t)),k))}));
  series.sort((a,b)=>b.counts.reduce((x,y)=>x+y)-a.counts.reduce((x,y)=>x+y));
  const max=Math.max(1,...series.flatMap(s=>s.counts));
  const buttons=series.map(({t,counts})=>{
    const b=button(t,()=>{
      selectTopic(topic===t?'':t);tonight.open=true;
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
const moods={
  book:{轻松翻翻:['漫画','短篇小说','绘本','散文随笔'],走进内心:['心理学','心理治疗','哲学与思想'],
    换个世界:['科幻','奇幻','鬼怪','思想实验'],看看人生:['纪实与社会','女性处境','传记','亲情与家庭'],解个谜:['悬疑推理','推理','犯罪']},
  movie:filmFilters.moods
};
const general=new Set(['剧情','文学','电影','图书','小说','经典']);
const traits=r=>[...new Set([...r.tags,...(r.themes||[])])].filter(t=>!general.has(t));
const seriesKey=r=>data.related[r.key]||r.key;
const identities=r=>['series:'+seriesKey(r),'name:'+r.name,...(r.work?['work:'+r.work]:[])];
function profile(k){
  const all=completed.filter(r=>r.kind===k);
  const totals=new Map(),anchors=new Map(),seen=new Set(),recent=new Map();
  const add=(map,key,delta)=>map.set(key,(map.get(key)||0)+delta);
  for(const r of all){
    for(const t of traits(r)){
      seen.add(t);
      if(!r.stars)continue;
      add(totals,t,r.stars-3);
      if(r.stars>=4){
        const list=anchors.get(t)||[];
        if(list.length<6&&!list.some(a=>seriesKey(a)===seriesKey(r)))list.push(r);
        anchors.set(t,list);
      }
    }
  }
  all.filter(r=>r.date).slice(0,12).forEach((r,i)=>{
    if(r.stars)for(const t of traits(r))add(recent,t,(r.stars-3)*(12-i)/12);
  });
  return {totals,anchors,seen,recent};
}
function rank(r,p){
  const {totals,anchors,seen,recent}=filtersByKind[r.kind],tags=traits(r);
  const mean=fn=>tags.reduce((sum,t)=>sum+fn(t),0)/Math.max(1,tags.length);
  // Bounded mean and Jaccard similarity avoid rewarding a long list of tags.
  const affinity=mean(t=>Math.tanh((totals.get(t)||0)/4));
  let similar=0,anchor;
  for(const a of new Set(tags.flatMap(t=>anchors.get(t)||[]))){
    const other=traits(a),shared=other.filter(t=>tags.includes(t));
    const value=shared.length/(tags.length+other.length-shared.length)*(a.stars/5);
    if(value>similar){similar=value;anchor={row:a,shared}}
  }
  const mood=p.mood?(r.moods?.includes(p.mood)?1:0.5+0.5*mean(t=>Number(moods[r.kind][p.mood].includes(t)))):0;
  const recentMatch=Math.tanh(mean(t=>recent.get(t)||0)/3);
  const discovery=seen.size?mean(t=>Number(!seen.has(t))):0;
  const score=35*affinity+25*similar+20*mood+10*recentMatch+10*discovery;
  const link=r.focusFor,source=link&&pairRows.get(link.key);
  const focused=source?.status==='collect'&&source.stars===link.stars&&link.edition===data.edition
    &&completed.find(item=>item.kind===source.kind&&item.date)===source;
  return {row:r,score,anchor,focused};
}
const prompts={
  科幻:'如果只改变世界里的一条规则，最先变的会是谁的日常？',
  机器人与人工智能:'这一次，留意谁先把机器当成了一个可以托付秘密的人。',
  漫画:'试着在翻页前停一下。有哪一格，即使去掉对白也能看懂？',
  心理学:'带着最近一次没想明白的对话去读，哪句话让你对当时的自己多懂了一点？',
  纪实与社会:'读完以后，你最想坐下来和书里的哪一个人多聊一会儿？',
  女性处境:'留意她第一次替自己做决定的那个瞬间，那时谁在场？',
  鬼怪:'这次不妨想想，故事里最让人不安的，究竟是异类还是人？',
  悬疑推理:'记住第一次让你起疑的细节，结尾再回头看它。',
  亲情与家庭:'留意家人之间习以为常的小动作，谁在用它表达关心？',
  动画:'留意一个小动作：角色还没开口，你是怎么知道它在想什么的？',
  爱情:'留意两个人的距离，哪一次靠近或退后，比对白更动人？',
  纪录片:'有哪个瞬间，让你想知道镜头之外还发生了什么？'
};
function reasonFor({row:r,anchor},p){
  if(r.reason)return r.reason;
  const tags=traits(r),seen=filtersByKind[r.kind].seen;
  const question=t=>r.kind!=='music'&&Object.hasOwn(prompts,t)&&prompts[t];
  if(anchor){
    const {row:a,shared}=anchor;
    const t=shared.includes(p.topic)?p.topic:shared.find(question)||shared[0];
    const title=a.title.split(' / ')[0].split(' : ')[0];
    const intro='你给《'+title+'》打过'+(a.stars===5?'五星':'四星')+'。';
    const other=tags.find(s=>s!==t&&!shared.includes(s));
    if(question(t))return intro+'这次也从「'+t+'」出发。'+question(t);
    if(other)return intro+'顺着「'+t+'」这条线，这次看看它和「'+other+'」交汇的地方。';
    return intro+'把它和这部作品放在一起，哪一处让你对「'+t+'」有了不同的理解？';
  }
  const t=p.topic||tags.find(question)||tags[0];
  if(question(t))return (p.mood?'今晚想「'+p.mood+'」？':'')+question(t);
  if(p.mood)return '符合你今晚「'+p.mood+'」的选择。';
  if(seen.size&&tags.some(t=>!seen.has(t)))return '试试你已完成记录中还没有的「'+tags.find(t=>!seen.has(t))+'」。';
  return r.status==='wish'?'从你的'+labels[r.kind][2]+'中挑选。':'来自已导入的清单外候选。';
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
const alternatives={漫画:'动画',动画:'漫画',心理学:'心理与关系',心理与关系:'心理学',纪录片:'纪实与社会',纪实与社会:'纪录片'};
function selectTopic(value){
  topic=value;
  for(const k of kinds){
    const p=preferences[k],available=tagNames(rows.filter(r=>r.kind===k&&['wish','outside'].includes(r.status)));
    p.topic=available.includes(value)?value:available.includes(alternatives[value])?alternatives[value]:value;
    p.offset=0;
  }
}
function filmRating(r){
  const info=el('small','film-rating',filmFilters.label(r));
  if(r.usRatingSource)info.append(' · ',external(r.usRatingSource,'分级来源'));
  return info;
}
function picks(k){
  const p=preferences[k],medium=labels[k][0],all=rows.filter(r=>r.kind===k);
  const blocked=new Set(all.filter(r=>r.status!=='wish'&&r.status!=='outside').flatMap(identities));
  const candidates=all.filter(r=>['wish','outside'].includes(r.status)&&seriesKey(r)===r.key
    &&!identities(r).some(id=>blocked.has(id)));
  const available=candidates.filter(r=>!p.source||r.status===p.source);
  const matches=available.filter(r=>(!p.topic||r.tags.includes(p.topic))
    &&(!p.minutes||(r.minutes&&r.minutes<=Number(p.minutes)))
    &&(k!=='movie'||filmFilters.accepts(r,r.tags,p))
    &&(!p.mood||r.moods?.includes(p.mood)||moods[k][p.mood].some(t=>r.tags.includes(t))));
  const ranked=matches.map(r=>rank(r,p)).sort((a,b)=>Number(a.row.status==='outside')-Number(b.row.status==='outside')
    ||Number(!!b.row.reason)-Number(!!a.row.reason)
    ||Number(b.focused)-Number(a.focused)
    ||b.score-a.score
    ||(a.row.pickOrder??Number.MAX_SAFE_INTEGER)-(b.row.pickOrder??Number.MAX_SAFE_INTEGER)
    ||byDate(a.row,b.row));
  const inside=[],outside=[];
  for(const item of ranked){
    const ids=identities(item.row);
    if(ids.some(id=>blocked.has(id)))continue;
    ids.forEach(id=>blocked.add(id));
    (item.row.status==='wish'?inside:outside).push(item);
  }
  // A new edition can lead with a close match, not an unrelated random item.
  for(const group of [inside,outside]){
    if(!data.edition||group.length<2||group[0].focused)continue;
    const end=group.findIndex(item=>!!item.row.reason!==!!group[0].row.reason||group[0].score-item.score>8);
    const count=end<0?group.length:end;
    const offset=data.edition%count;
    group.splice(0,count,...group.slice(offset,count),...group.slice(0,offset));
  }
  const choices=[];
  for(let i=0;i<Math.max(inside.length,outside.length);i++){
    if(inside[i])choices.push(inside[i]);
    if(outside[i])choices.push(outside[i]);
  }
  const bar=box('pick-controls');
  const field=(key,label,options,empty='不限')=>{
    const input=select(medium+label,[['',empty],...options],p[key],v=>{
      p[key]=v;p.offset=0;
      if(key==='topic'){topic='';drawTopics()}
      drawPicks(k);
      recommend.querySelector('.pick-list.'+k+' [data-key="'+key+'"]')?.focus({preventScroll:true});
    });
    input.dataset.key=key;
    bar.append(labelled(label,input));
  };
  if(moods[k])field('mood','心情',Object.keys(moods[k]).map(m=>[m,m]));
  if(k==='movie')field('style','风格',filmFilters.styles.map(t=>[t,t]));
  field('topic','题材',[...new Set([...tagNames(all),p.topic])].filter(Boolean).sort((a,b)=>a.localeCompare(b,'zh-CN')).map(t=>[t,t]));
  if(k==='movie'){
    field('minutes','最多时长',['90','120','150'].map(n=>[n,n+' 分钟']));
    field('rating','美国分级',filmFilters.ratingOptions);
  }
  field('source','来源',[['wish','来自'+labels[k][2]],['outside','清单外推荐']],'全部');
  if(k==='movie'){
    const omitted=box('omit',el('span','','不看'));
    for(const t of filmFilters.exclusions){
      const check=el('input','');
      check.type='checkbox';check.checked=p.exclude.includes(t);
      check.ariaLabel='不看'+t;
      check.onchange=()=>{
        p.exclude=check.checked?[...p.exclude,t]:p.exclude.filter(x=>x!==t);
        p.offset=0;drawPicks(k);
        recommend.querySelector('.movie .omit input[aria-label="不看'+t+'"]').focus({preventScroll:true});
      };
      omitted.append(el('label','',check,t));
    }
    bar.append(omitted);
    const rated=available.filter(r=>filmFilters.ratingOf(r)).length;
    bar.append(el('small','guide','分级 '+rated+'/'+available.length+' 部。PG 需家长判断。仅排除已知标签。 ',
      external('https://www.filmratings.com/','分级说明')));
  }
  const unit=labels[k][4];
  const stats=tag('共 '+choices.length+' '+unit);
  stats.append(el('span','',labels[k][2]+' '+inside.length+' · 清单外 '+outside.length));
  stats.setAttribute('role','status');
  const n=p.more?3:1;
  const tune=button('筛选',()=>{
    p.open=!p.open;
    group.classList.toggle('filtering',p.open);
    tune.setAttribute('aria-expanded',p.open);
    framePicks();
  },'text','list-filter');
  bar.id='filters-'+k;
  tune.setAttribute('aria-controls',bar.id);
  tune.setAttribute('aria-expanded',p.open);
  const swap=button('换一组',()=>{
    p.offset=(p.offset+n)%choices.length;
    drawPicks(k);
    recommend.querySelector('.pick-list.'+k+' .swap').focus({preventScroll:true});
  },'text swap','refresh-cw');
  swap.disabled=choices.length<=n;
  const actions=box('pick-actions',stats,tune,swap);
  const group=box('pick-list '+k+(p.open?' filtering':''),actions,bar);
  group.id='picks-'+k;
  group.setAttribute('role','group');
  group.ariaLabel=medium+'推荐';
  const values=[p.mood,p.style,p.topic,p.minutes&&p.minutes+' 分钟内',
    filmFilters.ratingOptions.find(([key])=>key===p.rating)?.[1],
    p.source==='wish'?labels[k][2]:p.source?'清单外':'',p.exclude.length?'不看'+p.exclude.join('、'):''].filter(Boolean);
  if(values.length){
    group.append(tag(values.join(' / ')));
    actions.insertBefore(button('清除筛选',()=>{
      if(p.topic){topic='';drawTopics()}
      Object.assign(p,freshFilters());drawPicks(k);
      recommend.querySelector('.pick-list.'+k+' [aria-controls]').focus({preventScroll:true});
    },'text clear-picks'),tune);
  }
  const results=box('pick-results');
  group.append(results);
  if(!choices.length){
    const empty=p.source==='outside'&&!available.length?'还没有导入清单外候选。':
      p.rating&&p.rating!=='unknown'&&!available.some(r=>filmFilters.ratingOf(r))?'当前来源暂无美国分级资料，未知分级不列入亲子候选。':
      p.minutes&&!available.some(r=>r.minutes)?'当前来源没有已知片长。':'没有符合全部条件的作品。';
    group.append(el('p','empty',empty));
  }
  if(p.offset>=choices.length)p.offset=0;
  for(let i=0;i<Math.min(n,choices.length);i++){
    const choice=choices[(p.offset+i)%choices.length],r=choice.row,reason=reasonFor(choice,p);
    const origin=r.status==='wish'?'来自'+labels[k][2]:partial.includes(k)?'清单外 · 待核对':'清单外推荐';
    const detail=tag([r.creator,...r.tags.slice(0,2)].filter(Boolean).join(' · '));
    if(k==='movie'){
      detail.replaceChildren(r.minutes?r.minutes+' 分钟':'片长未核对');
      if(r.minutes)detail.append(' · ',r.runtimeSource?external(r.runtimeSource,'片长来源'):'本机资料');
      detail.append(filmRating(r));
      if(p.mood&&!r.moods?.includes(p.mood))detail.append('心情依据：'+r.tags.filter(t=>moods.movie[p.mood].includes(t)).join('、'));
    }
    const mat=box('mat '+k,coverFor(r));
    const title=el('h3','',workTitle(r));
    if(k==='movie'&&r.title.includes(' / ')){
      const [main,...aliases]=r.title.split(' / ');
      title.title=r.title;
      (title.querySelector('a')||title).replaceChildren(main,el('span','alias',' / '+aliases.join(' / ')));
    }
    const item=box('pick',mat,box('copy',el('span',r.status,origin),
      title,detail),el('p','',reason),editor(r));
    if(n>1&&choices.length>1){
      const open=button('',()=>{
        for(const b of results.querySelectorAll('.inspect'))b.setAttribute('aria-pressed',b===open);
      },'inspect');
      open.ariaLabel='查看推荐：'+r.title;
      open.setAttribute('aria-pressed',i===0);
      mat.append(open);
    }
    results.append(item);
  }
  if(k==='movie')bar.append(el('small','runtime',available.filter(r=>r.minutes).length+' 部有片长资料，限时排除未知片长。'));
  if(choices.length>1){
    const expand=button(p.more?'只看一'+unit:'展开更多',()=>{
      if(p.more){
        const inspected=results.querySelector('.inspect[aria-pressed=true]');
        if(inspected?.offsetWidth)p.offset=(p.offset+[...results.children].indexOf(inspected.closest('.pick')))%choices.length;
      }
      p.more=!p.more;drawPicks(k);
      recommend.querySelector('.pick-list.'+k+' .expand').focus({preventScroll:true});
    },'text expand','chevron-down');
    expand.setAttribute('aria-expanded',p.more);
    group.append(expand);
  }
  return group;
}
tonight.classList.add('tonight');
function framePicks(){
  const rect=tonight.getBoundingClientRect();
  if(rect.top<0||rect.bottom>innerHeight)tonight.scrollIntoView({block:'start'});
}
const switcher=el('span','pick-switch');
switcher.setAttribute('role','group');
switcher.ariaLabel='推荐类别';
function showKind(k){
  pickKind=k;
  for(const b of switcher.children)b.setAttribute('aria-pressed',b.getAttribute('aria-controls')==='picks-'+k);
  for(const panel of recommend.children)panel.hidden=panel.id!=='picks-'+k;
}
for(const k of kinds){
  const tab=button(k==='movie'?'电影':labels[k][0],event=>{
    event.preventDefault();
    tonight.open=true;
    showKind(k);
    framePicks();
  },k,{book:'book-open',movie:'film',music:'music-2'}[k]);
  tab.setAttribute('aria-controls','picks-'+k);
  switcher.append(tab);
}
tonight.firstChild.lastChild.before(switcher);
recommend.className='shelf';
function drawPicks(changedKind){
  if(changedKind){
    recommend.querySelector('.pick-list.'+changedKind).replaceWith(picks(changedKind));
    showKind(pickKind);
    framePicks();
    return;
  }
  const initial=!recommend.childElementCount;
  recommend.replaceChildren(...kinds.map(picks));
  if(initial&&!recommend.querySelector('.pick-list.'+pickKind+' .pick')){
    pickKind=kinds.find(k=>recommend.querySelector('.pick-list.'+k+' .pick'))||pickKind;
  }
  showKind(pickKind);
}
const dual=fold('书影双拼','Double feature');
const pairRows=new Map(rows.map(r=>[r.key,r]));
const pairHost=box('');
dual.append(pairHost);
const duet=createDuets(pairHost,[...data.pairs,...data.alternatives].map(p=>({
  ...p,book:pairRows.get(p.book),movie:pairRows.get(p.movie)
})),{
  storage:storageID,glyph:icon,changed:()=>drawLog(),
  hasNote:r=>!!(stored.get(r.key)?.note.trim()||reflections.get(r.key)?.trim()),
  renderWork:r=>({cover:coverFor(r),title:workTitle({...r,title:r.title.split(' / ')[0].split(' : ')[0]}),
    actions:[...(r.status==='collect'?[reflection(r)]:[]),editor(r)]})
});
const categoryGroups={
  '类型与形式':'科幻 奇幻 漫画 动画 经典 鬼怪 悬疑 推理 悬疑推理 犯罪 恐怖 惊悚 爱情 动作 冒险 喜剧 剧情 短片 纪录片 文学小说 诗歌 戏剧 短篇小说 图像小说 绘本 散文随笔',
  '想象世界':'太空与文明 思想实验 反乌托邦 妖怪民俗 神话与传说 武侠 时间旅行 机器人与人工智能',
  '心理与人生':'心理学 成长 创伤与依恋 亲密关系 心理治疗 精神分析 亲情与家庭 家庭 教育与养育 情绪与自我 心理与关系',
  '时代与社会':'历史 纪实与社会 传记 纪录 女性处境 人物与社会 哲学与思想 社会派推理 历史小说',
  '知识与生活':'经管与方法 科学与科普 科学思维 写作与叙事 生活与健康 旅行与地理 创作与艺术'
};
function showLibrary(reset=true){
  if(library.hidden)backY=scrollY;
  journal.hidden=true;library.hidden=false;
  const result=box(''),items=db.filter(r=>r.kind===kind),summary=tag('');
  const search=el('input','');search.type='search';search.placeholder='标题、创作者或标签';search.value=query;
  const tags=box('tag-groups');
  const counts=new Map(),pending=items.filter(r=>!r.tags.length).length;
  for(const r of items)for(const t of allTags(r))counts.set(t,(counts.get(t)||0)+1);
  function filter(){
    const matches=items.filter(r=>(!status||r.status===status)
      &&(!filterTag||(filterTag==='待分类'?!r.tags.length:allTags(r).includes(filterTag)))
      &&(!recordYear||(recordYear==='undated'?!r.date:r.date.startsWith(recordYear)))
      &&(!stars||(r.stars&&(stars==='rated'||r.stars===Number(stars))))
      &&[r.title,r.creator,...allTags(r)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    matches.sort(sort==='title'?(a,b)=>a.title.localeCompare(b.title,'zh-CN'):sort==='date'?byDate:(a,b)=>b.stars-a.stars||byDate(a,b));
    const rated=matches.filter(r=>r.stars);
    const avg=rated.length?' · '+rated.length+' 条有评分，均分 '+(rated.reduce((s,r)=>s+r.stars,0)/rated.length).toFixed(2):'';
    result.replaceChildren(tag(matches.length+' 条记录'+avg),list(matches,24,true));
    for(const b of tags.querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.tag===filterTag);
  }
  const tagButton=t=>{
    const n=t==='待分类'?pending:t?counts.get(t):items.length;
    const b=button(t||'全部',()=>{filterTag=t;tagMenu.value=t;filter()},'text');
    b.dataset.tag=t;b.append(tag(n));return b;
  };
  const groups=new Map(),topics=new Set(tagNames(items));
  for(const t of counts.keys()){
    if(t==='待分类')continue;
    const group=!topics.has(t)?'个人标记':Object.keys(categoryGroups).find(g=>categoryGroups[g].split(' ').includes(t))||'其他题材';
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(t);
  }
  tags.append(tagButton(''),tagButton('待分类'));
  for(const [name,values] of groups)tags.append(el('h3','',name),...values.map(tagButton));
  const tagMenu=select('标签',[['','全部标签'],['待分类','待分类 · '+pending],
    ...[...counts.keys()].filter(t=>t!=='待分类').map(t=>[t,t+' · '+counts.get(t)])],filterTag,t=>{filterTag=t;filter()});
  const years=[...new Set(items.map(r=>r.date.slice(0,4)).filter(Boolean))].sort().reverse();
  const yearMenu=select('标记年份',[['','全部年份'],...years.map(y=>[y,y]),['undated','未标日期']],recordYear,v=>{recordYear=v;filter()});
  const rating=select('星级',[['','全部星级'],['rated','有评分'],...[5,4,3,2,1].map(n=>[String(n),n+' 星'])],stars,v=>{
    stars=v;if(v)statusMenu.value=status='collect';filter();
  });
  const statusMenu=select('状态',[['','全部状态'],...['collect','wish','do'].map((s,i)=>[s,labels[kind][i+1]])],status,s=>{
    status=s;if(s==='wish'||s==='do')rating.value=stars='';filter();
  });
  summary.textContent=labels[kind][0]+' · '+items.length+' 条 · 待分类 '+pending+' 条';
  search.oninput=()=>{query=search.value;filter()};
  const back=button('回到手账',()=>{library.hidden=true;journal.hidden=false;window.scrollTo(0,backY)},'text','chevron-left');
  library.replaceChildren(box('actions library-head',back,el('h2','','作品索引'),summary),
    box('filters',select('媒介',kinds.map(k=>[k,labels[k][0]]),kind,k=>openIndex(k,'')),statusMenu,yearMenu,rating,tagMenu,
    select('排序',[['date','标记时间'],['rating','我的评分'],['title','标题']],sort,s=>{sort=s;filter()}),search),
    box('catalog-grid',tags,result));
  filter();
  if(reset)window.scrollTo(0,0);
}
function openIndex(k,s,y='',rating=''){
  kind=k;status=s;recordYear=y;stars=rating;query=filterTag='';showLibrary();
}
let trendKind=kinds[0],first='',second='';
function drawTrends(){
  const all=completed.filter(r=>r.kind===trendKind&&r.date);
  const dates=[...new Set(all.map(r=>r.date.slice(0,4)))];
  const years=dates.map(y=>[y,y+' 年']);
  if(!dates.includes(first))first=dates[1]||dates[0];
  if(!dates.includes(second))second=dates[0];
  const bar=box('filters',select('对比媒介',kinds.map(k=>[k,labels[k][0]]),trendKind,v=>{
    trendKind=v;first=second='';drawTrends();
  }));
  trends.replaceChildren(trends.firstChild,bar);
  if(dates.length<2){trends.append(tag('尚不足两个有记录的年份。'));return}
  bar.append(select('对比年份 A',years,first,y=>{first=y;drawTrends()}),select('对比年份 B',years,second,y=>{second=y;drawTrends()}));
  const cohorts=[first,second].map(y=>all.filter(r=>r.date.startsWith(y)));
  const stats=(items,t)=>{
    const matches=items.filter(r=>r.tags.includes(t)),rated=matches.filter(r=>r.stars);
    const share=100*matches.length/items.length;
    return {share,amount:matches.length+' / '+share.toFixed(1)+'%',
      avg:rated.length?(rated.reduce((s,r)=>s+r.stars,0)/rated.length).toFixed(1)+' ('+rated.length+' 条)':'无评分'};
  };
  const ranked=tagNames(cohorts.flat()).map(t=>{
    const [a,b]=cohorts.map(items=>stats(items,t));
    return {t,a,b,delta:b.share-a.share,peak:Math.max(a.share,b.share)};
  }).sort((a,b)=>b.peak-a.peak);
  if(!ranked.length){trends.append(tag('所选年份没有题材标签。'));return}
  const table=el('table','',el('thead','',el('tr','',...['题材',first+' 数量 / 占比',second+' 数量 / 占比','变化（百分点）',first+' 均分',second+' 均分'].map(s=>el('th','',s)))));
  const body=el('tbody','');
  for(const {t,a,b,delta} of ranked)body.append(el('tr','',...[t,a.amount,b.amount,(delta>0?'+':'')+delta.toFixed(1),a.avg,b.avg].map(s=>el('td','',s))));
  table.append(body);
  trends.append(tag(first+' 年 '+cohorts[0].length+' 条 · '+second+' 年 '+cohorts[1].length+' 条 · 标签可重叠'),box('trend-table',table));
}
const logSearch=el('input',''),logResults=box(''),logFeedback=tag('');
logSearch.type='search';logSearch.placeholder='搜索书影标题、短评或随笔';
logSearch.oninput=()=>drawLog();
const download=button('下载备份',()=>{
  const backup={version:2,records:Object.fromEntries(stored),reflections:Object.fromEntries(reflections),duets:duet.backup()};
  const link=el('a','');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
  link.download='journal-backup.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
},'text','download');
const upload=el('input','');
upload.type='file';upload.accept='.json,application/json';upload.hidden=true;
upload.onchange=async()=>{
  const file=upload.files[0];upload.value='';
  if(!file)return;
  let count=0;
  try{
    if(file.size>16*1024*1024)throw Error();
    const backup=JSON.parse(await file.text());
    if(![1,2].includes(backup.version)||!backup.records||typeof backup.records!=='object'||Array.isArray(backup.records))throw Error();
    for(const r of rows){
      if(Object.hasOwn(backup.records,r.key)&&!stored.has(r.key)&&!localStorage.getItem(storageID+r.key)){
        const entry=backup.records[r.key];
        const edit={status:'collect',date:entry?.date,stars:backup.version===1?(entry?.rating??0):entry?.stars,
          note:backup.version===1?entry?.review:entry?.note};
        if(validMark(edit)){
          localStorage.setItem(storageID+r.key,JSON.stringify(edit));
          stored.set(r.key,edit);changeMark(r,edit);count++;
        }
      }
      const note=backup.reflections?.[r.key],key=storageID+'reflection:'+r.key;
      if(typeof note==='string'&&note&&!reflections.has(r.key)&&!localStorage.getItem(key)){
        localStorage.setItem(key,note);reflections.set(r.key,note);count++;
      }
    }
    count+=duet.restore(backup.duets);
    logFeedback.textContent='恢复 '+count+' 项，未覆盖已有记录。';
  }catch{logFeedback.textContent='无法完成导入，已恢复 '+count+' 项。'}
  render();
};
log.append(box('actions',download,button('导入备份',()=>upload.click(),'text','upload'),upload,logFeedback),
  tag('仅保存在当前浏览器。备份含私人文字，请只导入本人同一账号的备份。'),logSearch,logResults);
function drawLog(limit=30){
  const local=rows.filter(r=>stored.has(r.key)||reflections.has(r.key));
  download.disabled=!local.length&&!duet.hasEntries();
  log.querySelector('summary small').textContent=local.length+' 条本地记录'+(duet.hasEntries()?' · 含双拼':'');
  const term=logSearch.value.trim().toLowerCase();
  const matches=term?rows.filter(r=>[r.title,stored.get(r.key)?.note,reflections.get(r.key)].join(' ').toLowerCase().includes(term)):local;
  logResults.replaceChildren(...matches.sort(byDate).slice(0,limit).map(r=>{
    const node=entry(r);
    for(const text of [stored.get(r.key)?.note,reflections.get(r.key)])if(text)node.append(el('p','writing',text));
    return node;
  }));
  if(!matches.length)logResults.append(tag(term?'暂无匹配记录':'还没有本地记录。'));
  if(matches.length>limit)logResults.append(button('查看更多 · 共 '+matches.length+' 条',()=>drawLog(limit+30),'text'));
}
function render(keepDuet=false){
  completed=db.filter(r=>r.status==='collect').sort(byDate);
  for(const k of kinds)filtersByKind[k]=profile(k);
  totals.replaceChildren(...['collect','wish'].flatMap((s,i)=>kinds.map(k=>{
    const b=button(labels[k][i+1],()=>openIndex(k,s),k+' '+s);
    b.append(icon('arrow-up-right'),box('amount',el('strong','',sum(db,k,s).toLocaleString()),labels[k][4]));return b;
  })));
  drawChart();drawTopics();drawPicks();duet.draw(keepDuet);drawTrends();drawLog();
  recent.replaceChildren(list(kinds.flatMap(k=>completed.filter(r=>r.kind===k).slice(0,3)).sort(byDate),3*kinds.length));
  marks.querySelector('summary small').textContent='五星 '+completed.filter(r=>r.stars===5).length+' 条';
  reviews.replaceChildren(...kinds.map(k=>{
    const rated=completed.filter(r=>r.kind===k&&r.stars);
    const avg=rated.length?(rated.reduce((total,r)=>total+r.stars,0)/rated.length).toFixed(2):'暂无';
    return box('',el('h3','',labels[k][0]+' · 均分 '+avg),...[5,4,3,2,1].map(n=>{
      const count=rated.filter(r=>r.stars===n).length;
      const meter=el('meter','');meter.max=rated.length||1;meter.value=count;
      const b=button('',()=>openIndex(k,'collect','',String(n)),'row rating');
      b.ariaLabel=labels[k][0]+' '+n+' 星';
      b.append(tag(n+' 星'),meter,count);
      return b;
    }));
  }));
}
document.documentElement.style.setProperty('--n',kinds.length);
document.body.className='k'+kinds.length;
const shortcuts=box('actions',button('作品索引',()=>openIndex(kinds[0],''),'primary','search'));
const annual=el('a','report-link','年度报告');
annual.href='annual.html';
if(data.rows.some(r=>r.status==='collect'&&r.date))shortcuts.prepend(annual);
shortcuts.prepend(journalTheme(annual));
const mast=el('header','',el('h1','',kinds.length===3?'书影音手账':'我的豆瓣手账'),
  el('em','',data.demo?'Fictional demo':'My journal'),shortcuts);
years.firstChild.querySelector('small').append(...kinds.map(k=>el('span',k,labels[k][1])));
years.append(timeline);taste.append(topics);tonight.append(recommend);
marks.append(reviews);last.append(recent);
journal.append(mast,totals);
if(data.demo)journal.append(tag('虚构演示数据 · 不代表任何真实账号'));
if(partial.length)journal.append(el('p','warning',partial.map(k=>labels[k][0]).join('、')+'：覆盖未核实，数字仅代表已导入条目。'));
journal.append(box('spread',years,taste),period,tonight);
if(kinds.includes('book')&&kinds.includes('movie'))journal.append(box('spread lower',dual,last));
else journal.append(last);
reviews.className='rating-shelf';
notice.ariaLive='polite';
const topLink=button('',()=>window.scrollTo(0,0),'top-link','arrow-up');
topLink.title=topLink.ariaLabel='回到页首';
document.body.append(notice,topLink);
topLink.hidden=true;
addEventListener('scroll',()=>topLink.hidden=scrollY<500);
journal.append(marks,trends,log,el('footer','','豆瓣手账 · 私人版，含作品明细'));
render();
