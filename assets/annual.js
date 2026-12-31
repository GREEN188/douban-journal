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
let edition='index';
let albumLayout='spring';
const yearMenu=selector('报告年份',years.map(y=>[y,y+' 年']),v=>{
  const mode=social.querySelector('.modes [aria-pressed="true"]')?.dataset.value;
  const wallKind=social.querySelector('.wall-media [aria-pressed="true"]')?.dataset.value;
  render(Number(v));
  if(mode==='album'||mode==='wall')social.querySelector('[data-value="'+mode+'"]').click();
  if(mode==='wall'&&wallKind)social.querySelector('.wall-media [data-value="'+wallKind+'"]:enabled')?.click();
});
yearMenu.value=String(initial);
const reportView=div('report-view');
const social=node('section','studio');
social.id='social';
const jump=action('制作分享海报','download',()=>{
  social.querySelector('.modes [data-value="single"][aria-pressed="false"]')?.click();
  social.scrollIntoView();
},'primary');
const vote=action('年度评选','star',()=>{
  social.querySelector('[data-value="album"]').click();social.scrollIntoView();
});
const openWall=action('年度封面墙','book-open',()=>{
  social.querySelector('[data-value="wall"]').click();social.scrollIntoView();
});
const journalLink=node('a','report-link','手账总览');
journalLink.href='private.html';
const topbar=div('report-bar',node('small','',journalLink,demo?' · 虚构演示数据 · 私人年度报告':' · 私人年度报告'),journalTheme(journalLink),yearMenu,
  action('打印年报','printer',()=>window.print()),openWall,vote,jump);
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
// A store-only ZIP: PNGs are already compressed. No external library or network at export.
function pngBundle(files){
  const table=Uint32Array.from({length:256},(_,i)=>{
    for(let bit=0;bit<8;bit++)i=(i>>>1)^((i&1)?0xedb88320:0);
    return i;
  });
  const parts=[],directory=[];
  let offset=0;
  const word=n=>[n&255,n>>>8&255],long=n=>[...word(n),...word(n>>>16)];
  files.forEach((image,i)=>{
    const name=new TextEncoder().encode(String(i+1).padStart(2,'0')+'.png');
    let crc=-1;
    for(const b of image)crc=table[(crc^b)&255]^(crc>>>8);
    const common=[...word(20),0,0,0,0,0,0,33,0,...long(~crc),...long(image.length),
      ...long(image.length),...word(name.length),0,0];
    const head=Uint8Array.of(80,75,3,4,...common,...name);
    parts.push(head,image);
    directory.push(Uint8Array.of(80,75,1,2,20,0,...common,...Array(10).fill(0),...long(offset),...name));
    offset+=head.length+image.length;
  });
  const end=Uint8Array.of(80,75,5,6,0,0,0,0,...word(files.length),...word(files.length),
    ...long(directory.reduce((n,x)=>n+x.length,0)),...long(offset),0,0);
  return new Blob([...parts,...directory,end],{type:'application/zip'});
}
// Keep unfinished lists in this open report only, separate from other years and accounts.
const ballots=new Map();
const localArtwork=new WeakMap();
// Default to counts. A wall is an explicit selection of all completions for one medium.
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
  let layout='journal',singleLayout='journal',square=false,chosen=[],highlights=false,version=0;
  let album=false,wall=false,page=0,slides=[],packing=false;
  if(!ballots.has(year))ballots.set(year,new Map(kinds.map(k=>[k,{top:[],awards:[]}])));
  const groups=ballots.get(year);
  let section='top',kind=kinds[0],tag='';
  // One source of page order for previews, rank changes and the ZIP.
  function chapters(){
    return kinds.filter(k=>selected.has(k)).flatMap(k=>{
      const {top,awards}=groups.get(k),label=labels[k][0];
      return [
        {k,section:'top',entries:top,limit:albumInks[albumLayout]?10:5,heading:label+(top.length===10?'年度十佳':'年度精选')},
        {k,section:'awards',entries:awards,limit:4,heading:label+'分类最爱'}
      ];
    });
  }
  function downloadURL(href,filename){
    const link=node('a','');link.href=href;link.download=filename;link.click();
  }
  function fileBase(){
    const color=wall&&edition!=='original'?edition:!wall&&layout==='classic'?ticketColor:
      album&&albumInks[layout]?albumInks[layout].label:printColor.label;
    const ratio=wall?wallSize:canvas.height===1080?'1x1':'3x4';
    return ['douban',year,wall?wallKind+'-wall':layout,color,ratio,...(demo?['demo']:[])].join('-');
  }
  const classic=new Map();
  const download=action('下载 PNG','download',()=>{
    downloadURL(canvas.toDataURL('image/png'),fileBase()+(album||wall?'-'+(page+1):'')+'.png');
  },'primary');
  const bundle=action('下载整套 ZIP','download',async()=>{
    const current=version,files=[];
    packing=true;bundle.disabled=true;bundle.lastChild.textContent='打包中…';
    const scratch=node('canvas','');scratch.width=canvas.width;scratch.height=canvas.height;
    try{
      for(const slide of slides){
        if(wall)scratch.height=Math.round(slide.height*1.5);
        drawPrint(scratch,slide,wall?'wall':layout,printColor);
        const png=await new Promise(resolve=>scratch.toBlob(resolve,'image/png'));
        files.push(new Uint8Array(await png.arrayBuffer()));
        if(current!==version||!canvas.isConnected)return;
      }
      const url=URL.createObjectURL(pngBundle(files));
      downloadURL(url,fileBase()+(wall?'-年度封面墙':'-年度评选')+'.zip');
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch{
      caption.textContent='打包失败，请逐页下载 PNG。';
    }finally{
      packing=false;bundle.lastChild.textContent='下载整套 ZIP';bundle.disabled=download.disabled||slides.length<2;
    }
  },'primary');
  const actions=div('export-bar',download,bundle,size);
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
  const modes=segments('分享形式',[['single','单张海报'],['album','年度评选 · 多页'],['wall','封面墙']],v=>{
    album=v==='album';wall=v==='wall';page=0;
    layout=album?albumLayout:singleLayout;
    if(album)refreshList();
    draw();
  });
  modes.classList.add('modes');
  const styles=segments('版式',[...Object.entries(albumInks).map(([id,p])=>[id,p.label]),
    ['journal','手账拼贴'],['press','年度画刊'],['classic','经典票根']],v=>{
    if(album){
      // Re-anchor on the same work when switching between five and ten entries per sheet.
      const current=slides[page];
      albumLayout=v;
      if(current?.section)page=pageOf(groups.get(current.k)[current.section],current.names[0].rank-1);
      refreshList();
    }else singleLayout=v;
    layout=v;draw();
  });
  const ratios=segments('尺寸',[['portrait','小红书 3:4'],['square','朋友圈 1:1']],v=>{
    square=v==='square';draw();
  });
  function swatches(ticket){
    const style=wall?'wall':layout;
    if(paletteRow.dataset.layout!==style){
      const options=ticket?Object.entries(palettes).map(([label,p])=>({label,ground:p.ground})):printColors;
      paletteRow.dataset.layout=style;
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
    return pool.map(r=>[indexOf.get(r),labels[r.kind][0]+' · '+short(r)+(r.stars===5?' ★':'')+(r.cover||localArtwork.has(r)?'':' · 设计封面')]);
  }
  function fields(){
    const choices=options(active());
    custom.replaceChildren();
    for(let i=0;i<6;i++){
      const menu=selector('海报作品 '+(i+1),[['','不展示'],...choices],v=>{
        chosen[i]=v===''?null:rows[Number(v)];highlights=false;
        fields();draw();
      });
      menu.value=chosen[i]?indexOf.get(chosen[i]):'';
      const slot=div('slot',small('0'+(i+1)),menu);
      if(chosen[i])slot.append(coverButton(chosen[i],()=>0));
      custom.append(slot);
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
      const queues=groups.map(g=>g.filter(r=>(!!r.cover||localArtwork.has(r))===withCover));
      while(chosen.length<6&&queues.some(q=>q.length)){
        for(const q of queues)if(q.length&&chosen.length<6)chosen.push(q.shift());
      }
    }
    highlights=true;fields();draw();
  });
  const reset=action('仅数字','refresh-cw',()=>{
    if(album&&chapters().some(ch=>ch.entries.length)&&!confirm('清空本年度所有媒介的十佳和分类最爱？'))return;
    if(album){
      for(const ch of chapters())ch.entries.length=0;
      page=0;
    }
    chosen=[];highlights=false;classic.clear();
    works.querySelectorAll('select').forEach(el=>el.value='');
    toggles.tags.checked=toggles.stars.checked=false;fields();refreshList();refreshResults();draw();
  });
  const subhead=div('work-head',node('h3','','分享作品'),auto,reset);
  for(const k of kinds){
    const titles=rows.filter(r=>r.kind===k);
    media.append(checkbox(labels[k][0],true,enabled=>{
      if(enabled)selected.add(k);
      else {
        const {top,awards}=groups.get(k);
        if((top.length||awards.length)&&!confirm('同时移除年度评选中已选的'+labels[k][0]+'？')){
          media.querySelectorAll('input')[kinds.indexOf(k)].checked=true;return;
        }
        selected.delete(k);classic.delete(k);
        works.querySelector('[data-kind="'+k+'"] select').value='';
        chosen=chosen.filter(r=>r&&r.kind!==k);
        top.length=awards.length=0;
      }
      page=0;toggles.tags.checked=false;fields();refreshPool();refreshList();draw();
    }));
    const menu=selector(labels[k][0]+'作品名',[['','不展示作品名'],...titles.map((r,i)=>[String(i),r.title])],v=>{
      if(v==='')classic.delete(k);else classic.set(k,titles[Number(v)]);draw();
    });
    menu.disabled=!titles.length;
    const choice=node('label','',labels[k][0],menu);choice.dataset.kind=k;works.append(choice);
  }
  const filters=div('award-filters'),results=div('nominees'),list=div('ballot'),progress=small('');
  progress.setAttribute('role','status');
  const search=node('input','');search.type='search';search.placeholder='搜索当年作品';
  search.setAttribute('aria-label',search.placeholder);search.oninput=refreshResults;
  const prize=node('input','prize');prize.maxLength=16;
  prize.setAttribute('aria-label','奖项名称');prize.oninput=refreshResults;
  function switchPool(k,s,destination){
    if(kind!==k||section!==s){
      kind=k;section=s;tag='';search.value='';refreshPool();refreshList();
      results.scrollTop=0;
    }
    page=destination??pageOf(groups.get(kind)[section],0);showPage();
  }
  const mediaTabs=segments('评选媒介',kinds.map(k=>[k,labels[k][0]]),k=>switchPool(k,section));
  mediaTabs.classList.add('media-tabs');
  for(const btn of mediaTabs.children)btn.prepend(icon(glyph[btn.dataset.value]));
  const tabs=segments('评选项目',[['top','年度十佳'],['awards','分类最爱']],v=>{
    switchPool(kind,v);
  });
  const presets=div('presets');
  const picker=div('picker',mediaTabs,tabs,presets,filters,prize,progress,results,list);
  const two=n=>String(n).padStart(2,'0');
  function refreshPool(){
    if(!selected.has(kind)){kind=[...selected][0];tag='';search.value=''}
    for(const btn of mediaTabs.children){
      btn.hidden=!selected.has(btn.dataset.value);
      btn.setAttribute('aria-pressed',btn.dataset.value===kind);
    }
    mediaTabs.hidden=selected.size===1;
    presets.replaceChildren();presets.hidden=section==='top';
    for(const [k,t,label] of [['movie','动画','动画片'],['movie','科幻','科幻片'],['movie','喜剧','喜剧片'],
        ['book','漫画','漫画'],['book','科幻','科幻书'],['book','文学小说','小说']]){
      if(k!==kind||!rows.some(r=>r.kind===k&&r.tags.includes(t)))continue;
      const btn=node('button','',label);
      btn.title='我最喜欢的'+label;
      btn.onclick=()=>{
        tag=t;search.value='';refreshPool();
        prize.value=btn.title;refreshResults();
      };
      presets.append(btn);
    }
    const pool=rows.filter(r=>r.kind===kind);
    const tags=frequency(pool);
    if(!tags.some(([name])=>name===tag))tag='';
    const genre=selector('评选题材',[['','全部题材'],...tags.map(([t,n])=>[t,t+' ('+n+')'])],v=>{
      tag=v;suggest();refreshResults();
    });
    genre.value=tag;filters.replaceChildren(genre,search);
    suggest();refreshResults();
  }
  function suggest(){
    const suffix=kind==='movie'&&!tag.endsWith('片')?'片':kind==='book'&&tag==='科幻'?'书':'';
    const topic=tag?tag+suffix:kind?labels[kind][0]:'作品';
    prize.value=Array.from('我最喜欢的'+topic).slice(0,16).join('');
  }
  function refreshResults(){
    const query=search.value.trim().toLowerCase();
    const pool=rows.filter(r=>r.kind===kind&&(!tag||r.tags.includes(tag))&&r.title.toLowerCase().includes(query));
    const {top,awards}=groups.get(kind);
    const ranking=section==='top',entries=ranking?top:awards;
    const duplicate=!ranking&&awards.some(x=>x.prize===prize.value.trim());
    prize.hidden=ranking;
    progress.textContent=labels[kind][0]+' · '+pool.length+' 项候选 · '+(ranking?'已选 '+top.length+' / 10':
      duplicate?'该奖项已选，请更换奖名':!prize.value.trim()?'请填写奖项名称':'已选 '+awards.length+' 项');
    const scroll=results.scrollTop;
    results.replaceChildren();
    if(!pool.length)results.append(small('没有符合条件的已完成作品'));
    for(const work of pool){
      const rank=entries.findIndex(x=>x.work===work);
      const btn=node('button','nominee');
      btn.disabled=ranking?rank>=0||top.length>=10:duplicate||!prize.value.trim();
      btn.title=work.title;
      const customArt=localArtwork.get(work);
      const thumb=customArt||work.cover?node('img','mini'):icon(glyph[kind]);
      if(customArt||work.cover){
        thumb.alt='';thumb.loading='lazy';thumb.src=customArt?customArt.src:work.cover;
        thumb.onerror=()=>thumb.replaceWith(icon(glyph[kind]));
      }
      btn.append(thumb,node('span','',short(work)),small(work.stars?work.stars+' 星':'未评'),
        small(ranking&&rank>=0?'第 '+(rank+1)+' 名':btn.disabled?'':'入选'));
      btn.onclick=()=>{
        entries.push({work,prize:ranking?'':prize.value.trim()});
        page=pageOf(entries,entries.length-1);
        refreshList();refreshResults();draw();
      };
      results.append(btn);
    }
    results.scrollTop=scroll;
  }
  function pageOf(entries,i){
    if(!entries.length)return 0;
    let start=1;
    for(const ch of chapters()){
      if(entries===ch.entries)return start+Math.floor(i/ch.limit);
      start+=Math.ceil(ch.entries.length/ch.limit);
    }
    return 0;
  }
  function refreshList(){
    for(const btn of tabs.children)btn.setAttribute('aria-pressed',btn.dataset.value===section);
    list.replaceChildren();
    const entries=groups.get(kind)[section];
    albumHeading.lastChild.textContent=kinds.filter(k=>selected.has(k)).map(k=>{
      const group=groups.get(k);
      return labels[k][0]+' '+(section==='top'?group.top.length+' / 10':group.awards.length+' 项');
    }).join(' · ');
    entries.forEach(({work,prize},i)=>{
      const label=prize||'第 '+(i+1)+' 名';
      const move=step=>{
        const other=i+step;
        [entries[i],entries[other]]=[entries[other],entries[i]];
        page=pageOf(entries,other);refreshList();refreshResults();draw();
      };
      const up=action('','chevron-left',()=>move(-1),'shift up');
      const down=action('','chevron-right',()=>move(1),'shift down');
      up.title='上移'+label;down.title='下移'+label;
      up.setAttribute('aria-label',up.title);down.setAttribute('aria-label',down.title);
      up.disabled=i===0;down.disabled=i===entries.length-1;
      const remove=node('button','remove','移除');
      remove.setAttribute('aria-label','移除'+label);
      remove.onclick=()=>{
        entries.splice(i,1);page=pageOf(entries,Math.min(i,entries.length-1));
        refreshList();refreshResults();draw();
      };
      const text=node('button','ballot-name',small(label),node('span','',short(work)));
      text.title='预览第 '+(pageOf(entries,i)+1)+' 页';
      text.onclick=()=>{page=pageOf(entries,i);showPage();proof.scrollIntoView()};
      list.append(div('ballot-row',text,coverButton(work,()=>pageOf(entries,i)),up,down,remove));
    });
  }
  function coverButton(work,destination,available=localArtwork.has(work)||work.cover){
    const label=available?'换封面':'补封面';
    const btn=action(label,'upload',()=>{
      const input=node('input','');input.type='file';input.accept='image/png,image/jpeg,image/webp';
      input.onchange=async()=>{
        const file=input.files[0];if(!file)return;
        try{
          if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error();
          const img=await createImageBitmap(file);
          const scale=Math.min(1,1200/Math.max(img.width,img.height));
          const art=node('canvas','');art.width=Math.max(1,Math.round(img.width*scale));art.height=Math.max(1,Math.round(img.height*scale));
          try{art.getContext('2d').drawImage(img,0,0,art.width,art.height)}finally{img.close()}
          const photo=new Image();photo.src=art.toDataURL();await photo.decode();
          if(!btn.isConnected)return;
          localArtwork.set(work,photo);
          page=destination();fields();refreshList();refreshResults();draw();
        }catch{alert('图片无法读取，请选择 12 MB 以内的 JPG、PNG 或 WebP 图片。')}
      };
      input.click();
    },'cover-edit');
    btn.title=label+' · '+short(work)+'（仅本次使用）';
    btn.setAttribute('aria-label',btn.title);
    return btn;
  }
  const pages=div('pages');
  function turn(i){
    const slide=slides[i];
    if(wall){
      if(slide){page=i;preview.scrollTop=0;showPage()}
      return;
    }
    if(slide)switchPool(slide.k??kind,slide.section??section,i);
  }
  const before=action('','chevron-left',()=>turn(page-1),'step');
  const after=action('','chevron-right',()=>turn(page+1),'step');
  for(const [btn,name] of [[before,'上一页'],[after,'下一页']]){
    btn.setAttribute('aria-label',name);btn.title=name;
  }
  const pager=div('pager',before,pages,after);
  const albumHeading=div('album-heading',node('h3','','我的年度评选'),small(''));
  const finish=action('预览整套','chevron-right',()=>{page=0;showPage();proof.scrollIntoView()},'primary');
  picker.append(div('finish',small('本页临时草稿 · 关闭或刷新后清空'),finish));
  function showPage(){
    const slide=slides[page];if(!slide)return;
    if(wall){
      canvas.height=Math.round(slide.height*1.5);
      size.textContent=canvas.width+' × '+canvas.height+' px';
    }
    drawPrint(canvas,slide,wall?'wall':layout,printColor);
    for(const [i,btn] of Array.from(pages.children).entries())btn.setAttribute('aria-pressed',i===page);
    before.disabled=page===0;after.disabled=page===slides.length-1;
    const current=pages.children[page];
    pages.scrollLeft=current.offsetLeft-(pages.clientWidth-current.offsetWidth)/2;
    canvas.setAttribute('aria-label',year+' 年海报预览 · 第 '+(page+1)+' / '+slides.length+' 页');
  }
  const loaded=new Map();
  function artwork(r){
    if(localArtwork.has(r))return localArtwork.get(r);
    if(!r.cover)return null;
    if(!loaded.has(r)){
      const img=new Image();img.src=r.cover;
      loaded.set(r,img.decode().then(()=>img,()=>null));
    }
    return loaded.get(r);
  }
  const wallLabels={book:'阅读墙',movie:'观影墙',music:'音乐墙',both:'书影合刊'};
  let wallKind=kinds.find(k=>count(rows,k)),wallSize='portrait';
  const mediaOptions=kinds.map(k=>[k,wallLabels[k]]);
  if(count(rows,'book')&&count(rows,'movie'))mediaOptions.push(['both',wallLabels.both]);
  const wallMedia=segments('封面墙媒介',mediaOptions,k=>{
    wallKind=k;page=0;preview.scrollTop=0;wallList.scrollTop=0;draw();
  });
  wallMedia.classList.add('wall-media','media-tabs');
  for(const btn of wallMedia.children){
    if(btn.dataset.value==='both')continue;
    btn.prepend(icon(glyph[btn.dataset.value]));
    btn.disabled=!count(rows,btn.dataset.value);
  }
  const editions=segments('封面墙版式',[['index','封面目录'],['focus','单作特写'],['calendar','书影月历'],['original','原版']],v=>{
    edition=v;page=0;preview.scrollTop=0;wallList.scrollTop=0;
    if(wallKind==='both'&&edition!=='calendar')wallKind='book';
    draw();
  });
  editions.classList.add('wall-editions');
  const focusWorks=new Map(),feature=div('wall-topic');
  const wallRatios=segments('封面墙尺寸',[['portrait','小红书 3:4'],['square','朋友圈 1:1'],['long','全年长图']],v=>{
    wallSize=v;page=0;preview.scrollTop=0;draw();
  });
  const wallTopics=new Map(),wallList=div('wall-list'),wallStatus=small(''),keyword=div('wall-topic');
  const dates=checkbox('标记日期',false,draw),ratings=checkbox('评分统计',true,draw);
  const missingOnly=checkbox('仅看缺图',false,draw);
  const wallPanel=div('wall-panel',feature,keyword,div('option-row',dates,ratings),
    div('work-head',node('h3','','封面核对'),missingOnly),wallStatus,wallList);
  wallStatus.setAttribute('role','status');
  async function drawWall(request){
    const k=wallKind,order=new Intl.Collator('zh-CN',{numeric:true,ignorePunctuation:true});
    const scope=k==='both'?['book','movie']:[k];
    const records=rows.filter(r=>scope.includes(r.kind)).sort((a,b)=>a.date.localeCompare(b.date)||order.compare(short(a),short(b)));
    const focus=edition==='focus',calendar=edition==='calendar';
    feature.hidden=!focus;
    for(const btn of editions.children)btn.setAttribute('aria-pressed',btn.dataset.value===edition);
    if(focus){
      const pool=records.slice().reverse();
      if(!focusWorks.has(k))focusWorks.set(k,pool.find(r=>r.stars===5&&r.cover)||pool.find(r=>r.cover)||pool[0]);
      if(feature.dataset.kind!==k){
        const menu=selector('特写作品',options(pool),v=>{
          focusWorks.set(k,rows[Number(v)]);page=0;preview.scrollTop=0;draw();
        });
        menu.value=indexOf.get(focusWorks.get(k));
        feature.dataset.kind=k;
        feature.replaceChildren(node('label','',node('span','','特写作品'),menu));
      }
    }
    const topics=frequency(records);
    if(!wallTopics.has(k))wallTopics.set(k,topics[0]?.[0]||'');
    const topic=wallTopics.get(k);
    if(keyword.dataset.kind!==k){
      const menu=selector('年度关键词',[['','不展示'],...topics.map(([t,n])=>[t,t+' ('+n+')'])],v=>{
        wallTopics.set(k,v);draw();
      });
      menu.value=topic;menu.disabled=!topics.length;
      keyword.dataset.kind=k;
      keyword.replaceChildren(node('label','',node('span','','年度关键词'),menu));
    }
    for(const btn of wallMedia.children){
      btn.setAttribute('aria-pressed',btn.dataset.value===k);
      if(btn.dataset.value==='both')btn.hidden=btn.disabled=!calendar;
    }
    for(const btn of wallRatios.children)btn.setAttribute('aria-pressed',btn.dataset.value===wallSize);
    download.disabled=bundle.disabled=true;pager.hidden=bundle.hidden=true;
    wallList.inert=true;canvas.style.visibility='hidden';
    const images=await Promise.all(records.map(artwork));
    if(request!==version||!canvas.isConnected)return;
    const names=records.map((r,i)=>({
      image:images[i],title:short(r),position:i+1,kind:r.kind,month:Number(r.date.slice(5,7)),
      date:dates.firstChild.checked?r.date.slice(5).replace('-','.'):''
    }));
    const featured=focusWorks.get(k);
    if(focus)names[records.indexOf(featured)].category=featured.tags.includes(topic)?topic:'';
    const plan=planWall(names,edition,wallSize,records.indexOf(featured)+1,topic);
    const length=plan.length,destinations=new Map();
    plan.forEach((group,i)=>group.names.forEach((work,j)=>destinations.set(work,[i,j])));
    const missing=images.filter(x=>!x).length,broken=records.filter((r,i)=>r.cover&&!images[i]).length;
    const added=records.filter(r=>localArtwork.has(r)).length;
    wallStatus.textContent=['清单及本机封面 '+(records.length-missing-added),added&&'手动补图 '+added,
      '设计封面 '+missing,broken&&'其中加载失败 '+broken].filter(Boolean).join(' · ');
    const scroll=wallList.scrollTop;
    wallList.replaceChildren();wallList.inert=false;
    records.forEach((r,i)=>{
      if(missingOnly.firstChild.checked&&images[i])return;
      const thumb=images[i]?node('img','mini'):icon(glyph[k]);
      if(images[i]){thumb.alt='';thumb.src=images[i].src;thumb.loading='lazy'}
      const [sheet,slot]=destinations.get(names[i]);
      const destination=()=>sheet;
      const name=node('button','wall-name',small(two(i+1)),thumb,node('span','',short(r)));
      name.title='预览 · '+r.title;
      name.onclick=()=>{
        turn(destination());
        const rowY=wallRow(slides[page],slot)*canvas.clientHeight;
        preview.scrollTop=rowY;
        if(preview.clientHeight>innerHeight)window.scrollBy(0,canvas.getBoundingClientRect().top+rowY);
        else preview.scrollIntoView({block:'nearest'});
      };
      wallList.append(div('wall-entry',name,coverButton(r,destination,!!images[i])));
    });
    if(!wallList.childElementCount)wallList.append(small('本年这一类作品均有图片。'));
    wallList.scrollTop=scroll;
    const rated=records.filter(r=>r.stars);
    const unit=k==='both'?'项':labels[k][4],verb=k==='both'?'完成':labels[k][1];
    const metrics=[[records.length,verb+' / '+unit],
      [new Set(records.filter(r=>r.date.length>=7).map(r=>r.date.slice(5,7))).size,'个月有记录']];
    if(ratings.firstChild.checked&&rated.length){
      metrics.push([(rated.reduce((s,r)=>s+r.stars,0)/rated.length).toFixed(1),'平均星级'],
        [rated.filter(r=>r.stars===5).length,'五星作品']);
    }
    const related=topic?records.filter(r=>r.tags.includes(topic)):[];
    const also=frequency(related).find(([t])=>t!==topic);
    const first=related[0],last=related.at(-1);
    const lead=first&&first!==last&&first.date!==last.date&&short(first)!==short(last)
      ?'从《'+short(first)+'》到《'+short(last)+'》':first?'《'+short(first)+'》':'';
    const detail='这一年'+verb+'的 '+records.length+' '+unit+'里，有 '+related.length+' '+unit+'属于「'+topic+'」'+
      (also?'，其中 '+also[1]+' '+unit+'也与「'+also[0]+'」有关':'')+'。';
    const counts=scope.map(kind=>({kind,count:count(records,kind),unit:labels[kind][4],label:labels[kind][1]}));
    const focusLine=focus&&featured.tags.includes(topic)
      ?'今年'+verb+' '+related.length+' '+unit+'「'+topic+'」作品。'
      :'今年'+verb+' '+records.length+' '+unit+'，给这一'+unit+'留一页。';
    canvas.width=1620;
    pages.replaceChildren();slides=[];
    plan.forEach((sheet,i)=>{
      const folio=two(i+1)+' / '+two(length);
      const a=sheet.names[0],b=sheet.names.at(-1);
      const period=a.month===b.month?(a.month?a.month+' 月':'月份未注明'):
        a.month?a.month+' 至 '+b.month+' 月':'含未注明月份';
      slides.push({...sheet,year,k,metrics,topic,lead,detail,edition,period,focusLine,
        relatedCount:related.length,folio,demo,last:i===length-1,
        rated:ratings.firstChild.checked?rated.length:0,partial:scope.some(t=>partial.includes(t)),
        counts,stars:null,tags:[]});
      const label=calendar?period:focus?(sheet.hero?'特写':'目录'):wallLabels[k]+' '+two(a.position)+'–'+two(b.position);
      const btn=node('button','',(calendar||focus?two(i+1)+' · ':'')+label);
      btn.onclick=()=>turn(i);pages.append(btn);
    });
    page=Math.min(page,slides.length-1);
    pager.hidden=bundle.hidden=length===1;
    showPage();
    caption.textContent=wallLabels[k]+' · '+records.length+' '+unit+' · 共 '+length+' 页 · 含作品名和封面，不含短评';
    size.textContent=canvas.width+' × '+canvas.height+' px';
    canvas.style.visibility='';download.disabled=false;bundle.disabled=packing||length===1;
  }
  async function draw(){
    const request=++version;
    const mode=wall?'wall':album?'album':'single';
    for(const btn of modes.children)btn.setAttribute('aria-pressed',btn.dataset.value===mode);
    for(const el of [styles,rangeTitle,media,extras,subhead])el.hidden=wall;
    wallPanel.hidden=wallMedia.hidden=wallRatios.hidden=editions.hidden=!wall;
    proof.classList.toggle('wall-proof',wall);
    social.classList.toggle('magazine',wall&&edition!=='original');
    paletteRow.hidden=wall?edition!=='original':!!albumInks[layout];
    if(wall){
      for(const el of [ratios,custom,works,picker,albumHeading])el.hidden=true;
      swatches(false);
      await drawWall(request);return;
    }
    preview.scrollTop=0;
    const scope=active(),ticket=layout==='classic';
    const sections=album?chapters():[];
    const picks=sections.flatMap(ch=>ch.entries);
    const worksToShow=album?picks.map(x=>x.work):ticket?kinds.filter(k=>classic.has(k)).map(k=>classic.get(k)):chosen.filter(Boolean);
    const counts=kinds.filter(k=>selected.has(k)).map(kind=>({kind,label:labels[kind][1],unit:labels[kind][4],count:count(scope,kind)}));
    const hasMonths=scope.some(r=>r.date.length>=7);
    const months=toggles.months.checked&&hasMonths?range.map(m=>byMonth(scope,m).length):null;
    const stars=toggles.stars.checked?scope.filter(r=>r.stars===5).length:null;
    const topics=frequency(scope);
    const tags=toggles.tags.checked?topics.slice(0,3).map(t=>t[0]):[];
    const incomplete=partial.some(k=>selected.has(k))||!!months&&scope.some(r=>r.date.length<7);
    for(const input of media.querySelectorAll('input'))input.disabled=selected.size===1&&input.checked;
    for(const btn of styles.children){
      const value=btn.dataset.value;
      btn.hidden=album?value==='classic':!!albumInks[value];
      btn.setAttribute('aria-pressed',value===layout);
    }
    for(const btn of ratios.children)btn.setAttribute('aria-pressed',btn.dataset.value===(square?'square':'portrait'));
    for(const choice of works.children)choice.hidden=!selected.has(choice.dataset.kind);
    toggles.tags.parentNode.hidden=!topics.length;toggles.months.parentNode.hidden=!hasMonths;
    ratios.hidden=ticket;custom.hidden=auto.hidden=ticket||album;works.hidden=!ticket;
    picker.hidden=pager.hidden=bundle.hidden=albumHeading.hidden=!album;
    subhead.firstChild.textContent=album?'全部榜单':'分享作品';
    auto.disabled=!scope.some(r=>r.stars===5);
    swatches(ticket);
    finish.disabled=download.disabled=bundle.disabled=true;canvas.style.visibility='hidden';
    if(album)pages.replaceChildren();
    const images=ticket?[]:await Promise.all(worksToShow.map(artwork));
    if(request!==version)return;
    const names=worksToShow.map((r,i)=>({label:labels[r.kind][0],title:ticket?r.title:short(r),image:images[i]}));
    const data={year,counts,months,names,stars,tags,demo,partial:incomplete,highlights:!ticket&&highlights&&names.length>0};
    canvas.width=1080;canvas.height=!ticket&&square?1080:1440;
    if(album){
      slides=[{...data,names:[],highlights:false}];
      let offset=0;
      for(const {k,section,entries,limit,heading} of sections){
        for(let i=0;i<entries.length;i+=limit){
          const group=entries.slice(i,i+limit).map((x,j)=>({
            ...names[offset+i+j],prize:x.prize,rank:i+j+1
          }));
          slides.push({year,k,section,counts:counts.filter(r=>r.kind===k),demo,partial:incomplete,names:group,heading,stars:null,tags:[],months:null});
        }
        offset+=entries.length;
      }
      pages.replaceChildren();
      slides.forEach((slide,i)=>{
        slide.folio=two(i+1)+' / '+two(slides.length);
        const range=i?two(slide.names[0].rank)+(slide.names.length>1?'–'+two(slide.names.at(-1).rank):''):'';
        const btn=node('button','',i?slide.heading+' '+range:'年度封面');
        btn.onclick=()=>turn(i);pages.append(btn);
      });
      page=Math.min(page,slides.length-1);showPage();
      bundle.disabled=packing||slides.length===1;
    }else if(ticket)drawTicket(canvas,data,palettes[ticketColor]);
    else drawPrint(canvas,data,layout,printColor);
    const covers=images.filter(Boolean).length;
    const summary=[names.length&&names.length+' 个作品名',covers&&covers+' 张封面',!ticket&&names.length>covers&&(names.length-covers)+' 张设计封面',tags.length&&tags.length+' 个标签'].filter(Boolean);
    const prizes=picks.filter(x=>x.prize).length;
    if(prizes)summary.push(prizes+' 个奖名');
    caption.textContent=(album?'共 '+slides.length+' 页 · ':'')+(summary.length?'含 '+summary.join('、')+' · 不含短评':'仅统计数字 · 不含作品名和短评');
    size.textContent=canvas.width+' × '+canvas.height+' px';
    canvas.style.visibility='';finish.disabled=download.disabled=false;
  }
  const tool=div('studio-title',title(year+' 年分享海报'),node('em','','The Print Shop'));
  const proof=div('proof-area',preview,pager,caption,actions);
  const rangeTitle=node('h3','','统计范围');
  controls.append(modes,editions,wallMedia,wallRatios,styles,ratios,paletteRow,wallPanel,rangeTitle,media,extras,albumHeading,picker,subhead,custom,works);
  social.replaceChildren(tool,proof,controls);
  fields();refreshPool();refreshList();draw();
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
if(location.hash==='#album')vote.click();
if(location.hash==='#wall')openWall.click();
