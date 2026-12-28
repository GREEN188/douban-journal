const {items,years,initial,kinds,labels,unknown,partial,demo,icons}=report;
const main=document.getElementById('annual');
const node=(type,css,...content)=>{
  const n=document.createElement(type);
  n.className=css;n.append(...content);return n;
};
const div=(css,...children)=>node('div',css,...children);
const small=value=>node('small','',String(value));
const title=text=>node('h2','',text);
function icon(id){
  const img=node('img','icon');img.alt='';img.src='data:image/svg+xml;base64,'+icons[id];return img;
}
function action(text,id,fn,css='text'){
  const btn=node('button',css,icon(id),text);
  btn.type='button';btn.onclick=fn;return btn;
}
function selector(label,options,choose){
  const menu=node('select','',...options.map(([v,t])=>new Option(t,v)));
  menu.setAttribute('aria-label',label);menu.onchange=()=>choose(menu.value);return menu;
}
const checkbox=(label,on,change)=>{
  const input=node('input','');input.type='checkbox';input.checked=on;
  input.onchange=()=>change(input.checked);
  return node('label','check',input,label);
};
const glyph={book:'book-open',movie:'film',music:'music-2'};
const medium=k=>node('span','key '+k,labels[k][0]);
const byYear=y=>items.filter(r=>r.date.slice(0,4)===String(y));
const byMonth=(rows,m)=>rows.filter(r=>Number(r.date.slice(5,7))===m);
const count=(rows,k)=>rows.filter(r=>r.kind===k).length;
const range=Array.from({length:12},(_,i)=>i+1);
const palettes={
  '晴空蓝':{ink:'#183e59',ground:'#91bfda',paper:'#fffdf5',accent:'#ce583c',
    fills:{book:'#c5e2f3',movie:'#ffb99e',music:'#abdfc8'}},
  '杏桃粉':{ink:'#512f43',ground:'#f6b5a7',paper:'#fffbf4',accent:'#9d4761',
    fills:{book:'#f5c6bf',movie:'#f5dc99',music:'#c9c8ef'}},
  '薄荷绿':{ink:'#164946',ground:'#8ec7b9',paper:'#fefff6',accent:'#1c736d',
    fills:{book:'#bce2d0',movie:'#ffda9f',music:'#b7d6ef'}}
};
let ticketColor=Object.keys(palettes)[0],printColor=printColors[0];
const yearMenu=selector('报告年份',years.map(y=>[y,y+' 年']),v=>render(Number(v)));
yearMenu.value=String(initial);
const reportView=div('report-view');
const social=node('section','studio');
social.id='social';
const jump=action('制作分享海报','download',()=>social.scrollIntoView(),'primary');
const journalLink=node('a','report-link','手账总览');
journalLink.href='private.html';
const topbar=div('report-bar',node('small','',journalLink,demo?' · 虚构演示数据 · 私人年度报告':' · 私人年度报告'),yearMenu,
  action('打印年报','printer',()=>window.print()),jump);
main.append(topbar,reportView,social);
function frequency(rows) {
  const tally=new Map();
  for(const {tags} of rows) for(const tag of tags)tally.set(tag,(tally.get(tag)||0)+1);
  return [...tally].sort((a,b)=>b[1]-a[1]);
}
function monthlyChart(series){
  const high=Math.max(1,...series.flat());
  const legend=div('legend',...kinds.map(medium));
  const plot=div('monthplot');
  series.forEach((counts,i)=>{
    const column=div('month-column');
    const group=div('stems');
    column.setAttribute('role','img');
    column.setAttribute('aria-label',(i+1)+'月，'+counts.map((n,j)=>labels[kinds[j]][1]+n).join('，'));
    column.title=column.getAttribute('aria-label');
    counts.forEach((n,j)=>{
      const bar=node('i',kinds[j],node('b','',n||''));
      bar.style.height=(100*n/high)+'%';group.append(bar);
    });
    column.append(group,small((i+1)+'月'));plot.append(column);
  });
  return div('chart-section',div('subhead',title('每月足迹'),legend),plot);
}
function topGenres(rows,ranking) {
  const section=div('genres',div('subhead',title('年度偏好'),small('按标签计次')));
  for(const [name,n] of ranking.slice(0,5)){
    const line=node('i','');line.style.width=n/ranking[0][1]*100+'%';
    section.append(div('rank',node('span','',name),div('track',line),node('b','',n)));
  }
  if(!ranking.length)section.append(node('p','empty','这一年导入的作品没有题材标签。'));
  const untagged=rows.filter(r=>!r.tags.length).length;
  if(untagged)section.append(small(untagged+' 项没有题材标签'));
  return section;
}
function favorites(rows) {
  const rated=rows.filter(r=>r.stars);
  const five=rated.filter(r=>r.stars===5);
  const sorted=[...rated].sort((a,b)=>b.stars-a.stars||b.date.localeCompare(a.date));
  const summary=rated.length?'已评 '+rated.length+' 项，均分 '+(rated.reduce((s,r)=>s+r.stars,0)/rated.length).toFixed(1)+' / 5，五星 '+five.length+' 项':'没有星级记录';
  const section=div('best',div('subhead',title('年度高分作品'),small(summary)));
  const shelf=div('highlights');
  for (const k of kinds){
    const picks=sorted.filter(r=>r.kind===k&&r.stars>=4);
    const date=small(''),strip=div('strip '+k,div('strip-head',icon(glyph[k]),labels[k][0],date));
    const detail=div('strip-body'),counter=small('');
    let idx=0;
    function show(step){
      idx=(idx+step+picks.length)%picks.length;
      const best=picks[idx];
      date.textContent=best.date;counter.textContent=(idx+1)+' / '+picks.length;
      detail.replaceChildren();
      if(best.cover){
        const art=node('img','strip-art');art.alt='';art.onerror=()=>art.remove();art.src=best.cover;
        detail.append(art);
      }
      detail.append(div('',node('h3','',best.title),div('stars','★'.repeat(best.stars),small(best.tags.slice(0,2).join(' / ')))));
    }
    strip.append(detail);
    if(picks.length)show(0);
    else detail.append(node('h3','','暂无四星以上作品'));
    if(picks.length>1){
      const flip=(step,name,id)=>{
        const btn=action('',id,()=>show(step));
        btn.title=name+labels[k][0];btn.setAttribute('aria-label',btn.title);return btn;
      };
      strip.append(div('strip-nav',flip(-1,'上一项','chevron-left'),counter,flip(1,'下一项','chevron-right')));
    }
    shelf.append(strip);
  }
  section.append(shelf);
  return section;
}
function catalog(rows) {
  const list=div('annual-list');
  let selected='';let query='';
  function filter(){
    const result=rows.filter(r=>(!selected||Number(r.date.slice(5,7))===Number(selected))&&
      [r.title,...r.tags].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
    list.replaceChildren(small(result.length+' 项'));
    for(const r of result) list.append(div('work',small(r.date),medium(r.kind),
      node('span','',r.title),small(r.stars?r.stars+' 星':'未评分')));
  }
  const month=selector('月份',[['','全年'],...range.map(i=>[i,i+' 月'])],v=>{selected=v;filter()});
  const field=node('input','');field.type='search';field.placeholder='搜索标题或标签';
  field.setAttribute('aria-label',field.placeholder);field.oninput=()=>{query=field.value;filter()};
  const index=node('details','section index',node('summary','',node('strong','','年度作品索引'),small(rows.length+' 项'),icon('chevron-down')),
    div('filters',month,field),list);
  index.ontoggle=()=>{if(index.open)filter()};
  return index;
}
// Keep the private catalog out of the renderer. Only explicit selections get a caption or art.
function studio(year,rows){
  const canvas=node('canvas','ticket');
  canvas.setAttribute('aria-label',year+' 年分享海报预览');
  const selected=new Set(kinds), short=r=>r.title.split(' / ')[0].split(' : ')[0];
  const indexOf=new Map(rows.map((r,i)=>[r,String(i)]));
  const active=()=>rows.filter(r=>selected.has(r.kind));
  const preview=div('proof',canvas),caption=small(''),size=small('');
  caption.setAttribute('aria-live','polite');
  const controls=div('settings'),media=div('option-row'),extras=div('option-row');
  const works=div('choices'),custom=div('selection'),paletteRow=div('swatches');
  let layout='journal',square=false,chosen=[],highlights=false,version=0;
  const classic=new Map();
  const download=action('下载 PNG','download',()=>{
    const link=node('a','');
    link.href=canvas.toDataURL('image/png');
    const color=layout==='classic'?ticketColor:printColor.label;
    link.download=['douban',year,layout,color,canvas.height===1080?'1x1':'3x4',...(demo?['demo']:[])].join('-')+'.png';
    link.click();
  },'primary');
  const actions=div('export-bar',download,size);
  const toggles={};
  for(const [key,name,on] of [['months','每月合计',true],['stars','五星数量',false],['tags','前三个标签',false]]){
    const toggle=checkbox(name,on,()=>draw());
    extras.append(toggle);toggles[key]=toggle.firstChild;
  }
  function segments(label,options,choose){
    const row=div('segments');row.setAttribute('role','group');row.ariaLabel=label;
    for(const [value,name] of options){
      const btn=node('button','',name);
      btn.type='button';btn.dataset.value=value;btn.onclick=()=>choose(value);row.append(btn);
    }
    return row;
  }
  const styles=segments('版式',[['journal','手账拼贴'],['press','年度画刊'],['classic','经典票根']],v=>{
    layout=v;draw();
  });
  const ratios=segments('尺寸',[['portrait','小红书 3:4'],['square','朋友圈 1:1']],v=>{
    square=v==='square';draw();
  });
  function swatches(ticket){
    const options=ticket?Object.entries(palettes).map(([label,p])=>({label,ground:p.ground})):printColors;
    if(paletteRow.dataset.layout!==layout){
      paletteRow.dataset.layout=layout;
      paletteRow.replaceChildren();
      for(const color of options){
        const {label,ground,accent,marker}=color;
        const sample=node('button','swatch',label);
        const [a,b]=color.finish==='pencil'?[color.tint,ground]:[color.pen&&!color.finish?marker:ground,accent];
        sample.style.setProperty('--color',ticket?ground:'linear-gradient(135deg,'+a+' 50%,'+b+' 50%)');
        sample.onclick=()=>{if(ticket)ticketColor=label;else printColor=color;draw()};
        paletteRow.append(sample);
      }
    }
    for(const btn of paletteRow.children)btn.setAttribute('aria-pressed',btn.textContent===(ticket?ticketColor:printColor.label));
  }
  function options(pool){
    return pool.map(r=>[indexOf.get(r),labels[r.kind][0]+' · '+short(r)+(r.stars===5?' ★':'')+(r.cover?'':' · 字卡')]);
  }
  function fields(){
    const choices=options(active());
    custom.replaceChildren();
    for(let i=0;i<6;i++){
      const menu=selector('海报作品 '+(i+1),[['','不展示'],...choices],v=>{
        chosen[i]=v===''?null:rows[Number(v)];highlights=false;
        syncMenus();draw();
      });
      menu.value=chosen[i]?indexOf.get(chosen[i]):'';
      custom.append(node('label','slot',small('0'+(i+1)),menu));
    }
    syncMenus();
  }
  function syncMenus(){
    custom.querySelectorAll('select').forEach((el,i)=>{
      for(const o of el.options)o.disabled=o.value!==''&&chosen.includes(rows[Number(o.value)])&&chosen[i]!==rows[Number(o.value)];
    });
  }
  const auto=action('精选五星','star',()=>{
    // Interleave media and prefer dated favorites with local artwork.
    const groups=[...selected].map(k=>rows.filter(r=>r.kind===k&&r.stars===5));
    chosen=[];
    for(const withCover of [true,false]){
      const queues=groups.map(g=>g.filter(r=>!!r.cover===withCover));
      while(chosen.length<6&&queues.some(q=>q.length)){
        for(const q of queues)if(q.length&&chosen.length<6)chosen.push(q.shift());
      }
    }
    highlights=true;fields();draw();
  });
  const reset=action('仅数字','refresh-cw',()=>{
    chosen=[];highlights=false;classic.clear();
    works.querySelectorAll('select').forEach(el=>el.value='');
    toggles.tags.checked=toggles.stars.checked=false;fields();draw();
  });
  const subhead=div('work-head',node('h3','','分享作品'),auto,reset);
  for(const k of kinds){
    const titles=rows.filter(r=>r.kind===k);
    media.append(checkbox(labels[k][0],true,enabled=>{
      if(enabled)selected.add(k);
      else {
        selected.delete(k);classic.delete(k);
        works.querySelector('[data-kind="'+k+'"] select').value='';
        chosen=chosen.filter(r=>r&&r.kind!==k);
      }
      toggles.tags.checked=false;fields();draw();
    }));
    const menu=selector(labels[k][0]+'作品名',[['','不展示作品名'],...titles.map((r,i)=>[String(i),r.title])],v=>{
      if(v==='')classic.delete(k);else classic.set(k,titles[Number(v)]);draw();
    });
    menu.disabled=!titles.length;
    const choice=node('label','',labels[k][0],menu);choice.dataset.kind=k;works.append(choice);
  }
  const loaded=new Map();
  function artwork(r){
    if(!r.cover)return null;
    if(!loaded.has(r)){
      const img=new Image();img.src=r.cover;
      loaded.set(r,img.decode().then(()=>img,()=>null));
    }
    return loaded.get(r);
  }
  async function draw(){
    const request=++version;
    const scope=active(),ticket=layout==='classic';
    const worksToShow=ticket?kinds.filter(k=>classic.has(k)).map(k=>classic.get(k)):chosen.filter(Boolean);
    const counts=kinds.filter(k=>selected.has(k)).map(kind=>({kind,label:labels[kind][1],unit:labels[kind][4],count:count(scope,kind)}));
    const hasMonths=scope.some(r=>r.date.length>=7);
    const months=toggles.months.checked&&hasMonths?range.map(m=>byMonth(scope,m).length):null;
    const stars=toggles.stars.checked?scope.filter(r=>r.stars===5).length:null;
    const topics=frequency(scope);
    const tags=toggles.tags.checked?topics.slice(0,3).map(t=>t[0]):[];
    const incomplete=partial.some(k=>selected.has(k))||!!months&&scope.some(r=>r.date.length<7);
    for(const input of media.querySelectorAll('input'))input.disabled=selected.size===1&&input.checked;
    for(const btn of styles.children)btn.setAttribute('aria-pressed',btn.dataset.value===layout);
    for(const btn of ratios.children)btn.setAttribute('aria-pressed',btn.dataset.value===(square?'square':'portrait'));
    for(const choice of works.children)choice.hidden=!selected.has(choice.dataset.kind);
    toggles.tags.parentNode.hidden=!topics.length;toggles.months.parentNode.hidden=!hasMonths;
    ratios.hidden=custom.hidden=auto.hidden=ticket;works.hidden=!ticket;
    auto.disabled=!scope.some(r=>r.stars===5);
    swatches(ticket);
    download.disabled=true;canvas.style.visibility='hidden';
    const images=ticket?[]:await Promise.all(worksToShow.map(artwork));
    if(request!==version)return;
    const names=worksToShow.map((r,i)=>({label:labels[r.kind][0],title:ticket?r.title:short(r),image:images[i]}));
    const data={year,counts,months,names,stars,tags,demo,partial:incomplete,highlights:!ticket&&highlights&&names.length>0};
    canvas.width=1080;canvas.height=!ticket&&square?1080:1440;
    if(ticket)drawTicket(canvas,data,palettes[ticketColor]);
    else drawPrint(canvas,data,layout,printColor);
    const covers=images.filter(Boolean).length;
    const summary=[names.length&&names.length+' 个作品名',covers&&covers+' 张封面',!ticket&&names.length>covers&&(names.length-covers)+' 张字卡',tags.length&&tags.length+' 个标签'].filter(Boolean);
    caption.textContent=summary.length?'含 '+summary.join('、')+' · 不含短评':'仅统计数字 · 不含作品名和短评';
    size.textContent=canvas.width+' × '+canvas.height+' px';
    canvas.style.visibility='';download.disabled=false;
  }
  const tool=div('studio-title',title(year+' 年分享海报'),node('em','','The Print Shop'));
  controls.append(styles,ratios,paletteRow,node('h3','','统计范围'),media,extras,subhead,custom,works,caption,actions);
  social.replaceChildren(tool,preview,controls);
  fields();draw();
}
function render(year) {
  const rows=byYear(year).sort((a,b)=>b.date.localeCompare(a.date)),prev=byYear(year-1);
  const ranking=frequency(rows);
  const series=range.map(m=>kinds.map(k=>count(byMonth(rows,m),k)));
  const monthly=series.map(values=>values.reduce((a,b)=>a+b,0));
  const active=monthly.filter(Boolean).length,peak=Math.max(...monthly);
  const chapters=monthly.flatMap((n,i)=>n===peak?[i+1]:[]);
  const missing=rows.length-monthly.reduce((a,b)=>a+b,0);
  const subject=kinds.length===1?{book:'阅读',movie:'观影',music:'音乐'}[kinds[0]]:kinds.map(k=>({book:'书',movie:'影',music:'音'})[k]).join('');
  const heading=div('banner',node('strong','year-no',String(year)),div('',node('h1','','我的'+subject+'年报'),node('em','','A year in stories')),
    div('seal',demo?'虚构演示':'私人年报',small('共 '+rows.length+' 项')));
  const stats=div('ribbon');
  for(const k of kinds){
    const n=count(rows,k),diff=n-count(prev,k);
    const compare=prev.length?(diff===0?'与上年持平':'比上年'+(diff>0?'多 ':'少 ')+Math.abs(diff)+' '+labels[k][4]):'无上年记录';
    stats.append(div('tally '+k,icon(glyph[k]),labels[k][1],node('b','',n),labels[k][4],small(compare)));
  }
  const summary=peak?'有 '+active+' 个月留下了记录。'+(chapters.length===12?'每月均为 ':chapters.join('、')+' 月最多，'+(chapters.length>1?'各 ':'共 '))+peak+' 项。':'本年没有精确到月份的记录。';
  const notes=['按标记日期统计'];
  if(demo)notes.unshift('虚构演示数据');
  if(partial.length)notes.push('覆盖未核实，比较仅基于导入数据');
  if(missing)notes.push(missing+' 项无月份，仅计入全年');
  if(unknown)notes.push('另有 '+unknown+' 项缺年份，未计入');
  reportView.replaceChildren(heading,stats,div('annual-spread',monthlyChart(series),topGenres(rows,ranking)),
    node('p','insight',summary),favorites(rows),catalog(rows),node('footer','',notes.join(' · ')+' · 私人版，含作品明细'));
  studio(year,rows);
}
main.style.setProperty('--media',kinds.length);
render(initial);
if(location.hash==='#social')social.scrollIntoView();
