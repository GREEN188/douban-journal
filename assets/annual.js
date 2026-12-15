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
let palette=Object.keys(palettes)[0];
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
    const best=sorted.find(r=>r.kind===k&&r.stars>=4);
    const strip=div('strip '+k,div('strip-head',icon(glyph[k]),labels[k][0],small(best?best.date:'')));
    strip.append(node('h3','',best?best.title:'暂无四星以上作品'));
    if(best)strip.append(div('stars','★'.repeat(best.stars),small(best.tags.slice(0,2).join(' / '))));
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
function studio(year,rows,ranking,monthly){
  const canvas=node('canvas','ticket');
  canvas.width=1080;canvas.height=1440;canvas.setAttribute('aria-label',year+' 年社交分享海报预览');
  const selected=new Set(kinds), chosen=new Map();
  let includeMonths=true,includeStars=false,includeTags=false;
  const active=()=>rows.filter(r=>selected.has(r.kind));
  const preview=div('proof',canvas);
  const caption=small('');
  caption.setAttribute('aria-live','polite');
  const paletteRow=div('swatches');
  const controls=div('settings',node('em','','Postcard'),node('h2','',year+' 年分享海报'),small('仅供本机预览 · 只分享导出的图片'));
  const media=div('option-row'),extras=div('option-row'),works=div('choices');
  const toggleTags=checkbox('前三个标签',false,v=>{includeTags=v;draw()});
  const monthlyToggle=checkbox('每月合计',true,v=>{includeMonths=v;draw()});
  const starToggle=checkbox('五星数量',false,v=>{includeStars=v;draw()});
  extras.append(monthlyToggle,starToggle,toggleTags);
  function draw(){
    const scope=active();
    const names=kinds.filter(k=>selected.has(k)&&chosen.has(k)).map(k=>({label:labels[k][0],title:chosen.get(k)}));
    const counts=kinds.filter(k=>selected.has(k)).map(kind=>({kind,label:labels[kind][1],unit:labels[kind][4],count:count(scope,kind)}));
    const months=includeMonths&&scope.some(r=>r.date.length>=7)?range.map(m=>byMonth(scope,m).length):null;
    const stars=includeStars?scope.filter(r=>r.stars===5).length:null;
    const tags=includeTags?frequency(scope).slice(0,3).map(t=>t[0]):[];
    const missingMonth=scope.some(r=>r.date.length<7);
    drawTicket(canvas,{year,counts,months,names,tags,stars,demo,partial:partial.some(k=>selected.has(k))||missingMonth&&!!months},palettes[palette]);
    caption.textContent=(names.length||tags.length?'含 '+names.length+' 个作品名、'+tags.length+' 个标签，请核对后再分享。':'仅数字，无标题、标签或个人信息字段。');
    for(const input of media.querySelectorAll('input'))input.disabled=selected.size===1&&input.checked;
    for(const btn of paletteRow.children)btn.setAttribute('aria-pressed',String(btn.title===palette));
    for(const choice of works.children)choice.hidden=!selected.has(choice.dataset.kind);
  }
  for(const [name,colors] of Object.entries(palettes)){
    const sample=node('button','swatch',name);
    sample.title=name;sample.style.setProperty('--color',colors.ground);
    sample.onclick=()=>{palette=name;draw()};paletteRow.append(sample);
  }
  for(const k of kinds){
    const titles=rows.filter(r=>r.kind===k);
    media.append(checkbox(labels[k][0],true,enabled=>{
      if(enabled)selected.add(k);
      else {
        selected.delete(k);chosen.delete(k);
        works.querySelector('[data-kind="'+k+'"] select').value='';
      }
      // A different mix can introduce different tags. Require a fresh opt-in.
      includeTags=false;toggleTags.firstChild.checked=false;
      toggleTags.hidden=!frequency(active()).length;
      monthlyToggle.hidden=!active().some(r=>r.date.length>=7);
      draw();
    }));
    const menu=selector(labels[k][0]+'作品名',[['','不展示作品名'],...titles.map((r,i)=>[String(i),r.title])],v=>{
      if(v==='')chosen.delete(k);else chosen.set(k,titles[Number(v)].title);draw();
    });
    menu.disabled=!titles.length;
    const choice=node('label','',labels[k][0],menu);choice.dataset.kind=k;works.append(choice);
  }
  toggleTags.hidden=!ranking.length;monthlyToggle.hidden=!monthly.some(Boolean);
  const download=action('下载 PNG','download',()=>{
    const link=node('a','');
    link.href=canvas.toDataURL('image/png');
    link.download='douban-'+year+(demo?'-demo':'')+'.png';
    link.click();
  },'primary');
  controls.append(paletteRow,node('h3','','统计范围'),media,extras,node('h3','','我想分享的作品'),works,
    caption,div('actions',download,small('1080 × 1440 px')));
  social.replaceChildren(controls,preview);
  draw();
}
function render(year) {
  const rows=byYear(year).sort((a,b)=>b.date.localeCompare(a.date)),prev=byYear(year-1);
  const ranking=frequency(rows);
  const series=range.map(m=>kinds.map(k=>count(byMonth(rows,m),k)));
  const monthly=series.map(values=>values.reduce((a,b)=>a+b,0));
  const active=monthly.filter(Boolean).length,peak=Math.max(...monthly);
  const chapters=monthly.flatMap((n,i)=>n===peak?[i+1]:[]);
  const missing=rows.length-monthly.reduce((a,b)=>a+b,0);
  const heading=div('banner',node('strong','year-no',String(year)),div('',node('h1','','我的书影音年报'),node('em','','A year in stories')),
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
  studio(year,rows,ranking,monthly);
}
main.style.setProperty('--media',kinds.length);
render(initial);
