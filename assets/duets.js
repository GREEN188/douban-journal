'use strict';
// Shared offline reader. A pair keeps its identity across filtering and order changes.
function createDuets(host, pool, {storage, renderWork, glyph, changed, hasNote=()=>false}){
  const relations=['灵魂共振','一体两面','原著与改编','跨越时空','人物镜像','美学同频','知识延伸','意外相遇'];
  const make=(name,cls,...children)=>{
    const n=document.createElement(name);
    n.className=cls;n.append(...children);return n;
  };
  const div=(cls,...children)=>make('div',cls,...children);
  // Lucide lock / lock-open, same ISC license as the bundled icon set.
  function lockIcon(locked){
    const img=make('img','icon');
    img.alt='';
    const path=locked?'M7 11V7a5 5 0 0 1 10 0v4':'M7 11V7a5 5 0 0 1 9.9-1';
    img.src='data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#213d51" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="'+path+'"/></svg>');
    return img;
  }
  function control(text,icon,run,hide=false){
    const image=icon?.startsWith('lock')?lockIcon(icon==='lock'):icon&&glyph(icon);
    const node=make('button','dt-btn',...(image?[image]:[]),hide?'':text);
    node.title=node.ariaLabel=text;node.type='button';node.onclick=run;
    return node;
  }
  const id=p=>p.book.key+'|'+p.movie.key;
  const all=new Map(pool.map(p=>[id(p),p]));
  const pad=n=>String(n).padStart(2,'0');
  const name=r=>r.title.split(' / ')[0].split(' : ')[0];
  const done=r=>r.status==='collect';
  const progress=p=>Number(done(p.book))+Number(done(p.movie));
  const anchor=p=>progress(p)===1&&[p.book,p.movie].find(r=>done(r)&&r.stars===5);
  const reviewed=r=>!!r.hasReview||hasNote(r);
  const inside=p=>[p.book,p.movie].filter(r=>r.origin!=='outside').length;
  const themes=p=>p.theme.split(/\s*·\s*/).filter(t=>t!=='共同标签');
  const readings=p=>[p.reading,...p.book.tags.filter(t=>['漫画','长篇','短篇'].includes(t)||t==='短篇小说').map(t=>t==='短篇小说'?'短篇':t)];
  const saved=new Map();
  const storageKey=storage+'duets';
  function restore(values,write=true){
    if(!values||typeof values!=='object')return 0;
    let count=0;
    const before=new Map(saved);
    for(const key of all.keys()){
      const entry=values[key],prior=saved.get(key);
      if(!entry||typeof entry!=='object')continue;
      const note=prior?.note||(typeof entry.note==='string'?entry.note:'');
      const favorite=prior?.favorite||entry.favorite===true;
      if((note||favorite)&&(note!==prior?.note||favorite!==prior?.favorite)){
        saved.set(key,{favorite,note});count++;
      }
    }
    if(count&&write&&!persist()){
      saved.clear();for(const [key,v] of before)saved.set(key,v);
      throw Error('storage');
    }
    return count;
  }
  function persist(){
    try{localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(saved)));return true}
    catch{return false}
  }
  try{restore(JSON.parse(localStorage.getItem(storageKey)),false)}catch{}
  const filter={},controls=div('dt-controls'),fields={};
  let current,displayed,pin='',spread=new Map();
  const nav=div('dt-nav'),stage=div('dt-stage'),shelf=make('details','dt-shelf');
  const message=make('small','dt-status');
  message.setAttribute('role','status');
  const collections=make('summary','');
  const toolbar=div('dt-toolbar');
  const panel=div('dt-panel',controls);
  panel.hidden=true;
  const tune=control('双拼筛选','list-filter',()=>{
    panel.hidden=!panel.hidden;
    tune.setAttribute('aria-expanded',!panel.hidden);
  });
  tune.setAttribute('aria-expanded','false');
  const clear=control('清除条件','',reset);
  toolbar.append(tune,clear);
  const selected=div('dt-selected');
  function field(key,label,options){
    const input=make('select','',new Option(key==='status'?'新作与五星延伸':'不限',''));
    input.ariaLabel='双拼'+label;
    for(const text of options)input.add(new Option(text,text));
    input.onchange=()=>{filter[key]=input.value;displayed=null;draw(false)};
    fields[key]=input;
    controls.append(make('label','',label,input));
  }
  field('mood','今晚的心情',['想被治愈','想独处','想动脑','想被震撼','想逃离现实','想理解自己']);
  field('relation','配对关系',relations);
  field('theme','探索主题',[...new Set(pool.flatMap(themes))]);
  field('status','作品状态',['全部未看未读','五星旧爱带新作','经典重温','全部状态']);
  field('source','推荐来源',['我的清单','清单之外','混合推荐']);
  field('minutes','电影时长',['90 分钟内','120 分钟内','150 分钟内']);
  field('reading','阅读负担',['短篇','漫画','轻阅读','长篇','深度阅读']);
  field('explore','探索程度',['熟悉口味','适度拓展','意外惊喜']);
  function reset(){
    for(const k of Object.keys(fields))fields[k].value=filter[k]='';
    pin='';current=displayed=null;spread.clear();draw();
  }
  function matches(p){
    const f=filter;
    if(p.archived||[p.book,p.movie].some(r=>r.status==='do'||(done(r)&&r.stars>0&&r.stars<=3)))return false;
    if(pin&&p[pin].key!==current[pin].key)return false;
    if(f.relation&&f.relation!==p.relation||f.mood&&!p.moods.includes(f.mood)
       ||f.theme&&!themes(p).includes(f.theme)||f.reading&&!readings(p).includes(f.reading)
       ||f.explore&&f.explore!==p.explore)return false;
    if(f.minutes&&!(p.movie.minutes>0&&p.movie.minutes<=parseInt(f.minutes,10)))return false;
    if(f.source&&inside(p)!==({'我的清单':2,'清单之外':0,'混合推荐':1})[f.source])return false;
    if(!f.status)return !progress(p)||!!anchor(p);
    if(f.status==='全部未看未读')return !progress(p);
    if(f.status==='全部状态')return true;
    return f.status==='五星旧爱带新作'?!!anchor(p):progress(p)===2;
  }
  function mix(items){
    const extensions=items.filter(anchor).sort((a,b)=>{
      const x=anchor(a),y=anchor(b);
      return Number(reviewed(y))-Number(reviewed(x))||(y.date||'').localeCompare(x.date||'');
    });
    const preferred=[];
    for(const p of extensions){
      if(preferred.every(q=>q.relation!==p.relation&&anchor(q).kind!==anchor(p).kind))preferred.push(p);
    }
    const opening=preferred.concat(items.filter(p=>!anchor(p)));
    return {opening,all:opening.concat(extensions.filter(p=>!preferred.includes(p)))};
  }
  function remember(p,update){
    const key=id(p),previous=saved.get(key),value={favorite:false,note:'',...previous,...update};
    if(value.note||value.favorite)saved.set(key,value);else saved.delete(key);
    if(!persist()){
      if(previous)saved.set(key,previous);else saved.delete(key);
      message.textContent='浏览器未允许本地保存，请保留原文。';return false;
    }
    message.textContent='已保存到本机';
    changed();drawShelf();return true;
  }
  function drawShelf(){
    const entries=[...saved.keys()].map(k=>all.get(k));
    collections.textContent='我的双拼清单 · '+entries.filter(p=>saved.get(id(p)).favorite).length+' 组收藏 · '+
      entries.filter(p=>saved.get(id(p)).note).length+' 篇手记';
    shelf.replaceChildren(collections);
    if(!entries.length)shelf.append(make('small','','还没有收藏或手记。'));
    for(const p of entries){
      const entry=saved.get(id(p));
      const open=control(name(p.book)+' × '+name(p.movie),entry.favorite?'bookmark':'notebook-pen',()=>{
        reset();displayed=current=p;draw();host.scrollIntoView({block:'start'});
      });
      shelf.append(div('dt-saved',open,make('small','',progress(p)+' / 2 · '+(done(p.book)?'已读':'未读')+' · '+(done(p.movie)?'已看':'未看')),
        ...(entry.note?[make('p','',entry.note)]:[])));
    }
  }
  // A replacement can claim another slot's book. Try the scarcest slots first,
  // keeping the active pair and the previous spread whenever possible.
  function arrange(filtered,focus){
    const chosen=new Map();
    if(focus)chosen.set(focus.relation,focus);
    const slots=relations.filter(t=>t!==focus?.relation).map(t=>{
      const options=filtered.filter(p=>p.relation===t);
      const preferred=spread.get(t);
      if(options.includes(preferred))options.unshift(...options.splice(options.indexOf(preferred),1));
      return options;
    }).filter(a=>a.length).sort((a,b)=>Number(!!anchor(b[0]))-Number(!!anchor(a[0]))||a.length-b.length);
    const used=new Set(focus?[focus.book.key,focus.movie.key]:[]);
    const target=slots.length+chosen.size;
    let best=new Map(chosen),budget=3000;
    function visit(i){
      if(chosen.size>best.size)best=new Map(chosen);
      if(chosen.size+slots.length-i<=best.size)return;
      for(const p of slots[i]){
        if(--budget<0||best.size===target)return;
        if(!pin&&(used.has(p.book.key)||used.has(p.movie.key)))continue;
        chosen.set(p.relation,p);
        used.add(p.book.key);used.add(p.movie.key);
        visit(i+1);
        chosen.delete(p.relation);
        used.delete(p.book.key);used.delete(p.movie.key);
      }
      visit(i+1);
    }
    visit(0);
    return best;
  }
  function draw(keepOpen=true){
    message.textContent='';
    const active=Object.values(filter).filter(Boolean);
    const eligible=pool.filter(matches);
    const mixed=!filter.status||filter.status==='五星旧爱带新作'?mix(eligible):null;
    const filtered=mixed?.all||eligible;
    // Leave an open journal in place while marking its works or rereading a saved note.
    // Never put it back into the rotation, including after a reload or a filter change.
    const reviewing=keepOpen&&current&&current===displayed&&!filtered.includes(current);
    if(!keepOpen&&!pin)spread.clear();
    const retain=reviewing||((keepOpen||pin)&&filtered.includes(current));
    const initial=mixed&&!filter.status&&!retain&&!pin;
    spread=arrange(initial?mixed.opening:filtered,retain?current:null);
    if(initial&&spread.size<new Set(filtered.map(p=>p.relation)).size){
      const fallback=arrange(filtered,null);
      if(fallback.size>spread.size)spread=fallback;
    }
    const list=relations.map(t=>spread.get(t)).filter(Boolean);
    const focus=retain?current:list[0];
    displayed=focus;
    clear.hidden=!reviewing&&!active.length&&!pin&&list.every((p,i)=>p===pool[i]);
    selected.textContent=[...active,reviewing&&'手记回顾',pin&&'已锁定《'+name(current[pin])+'》'].filter(Boolean).join(' · ');
    nav.replaceChildren();
    for(const [i,t] of relations.entries()){
      const choice=spread.get(t);
      const tab=control(t,'',()=>{current=choice;draw()});
      tab.prepend(make('span','',pad(i+1)));
      tab.disabled=!choice;tab.setAttribute('aria-pressed',!!choice&&choice===focus);
      nav.append(tab);
    }
    drawShelf();
    if(!focus){
      stage.replaceChildren(make('p','dt-empty',!pool.length?'暂时没有可核实的书影关联。':
        !active.length&&!pin?'暂无可推荐的新搭配。':'没有符合全部条件的搭配。'));
      return;
    }
    current=focus;
    const index=list.indexOf(focus),p=focus;
    const turn=delta=>{current=list[(index+delta+list.length)%list.length];draw()};
    const pager=div('pair-pager',control('上一组书影','chevron-left',()=>turn(-1),true),
      make('small','',pad(index+1)+' / '+pad(list.length)),control('下一组书影','chevron-right',()=>turn(1),true));
    pager.hidden=list.length<2;
    const candidates=filtered.filter(q=>pin||q.relation===p.relation);
    const switchLabel=pin==='book'?'换电影':pin==='movie'?'换书':'换个搭配';
    const swap=control(switchLabel,'refresh-cw',()=>{
      current=candidates[(candidates.indexOf(p)+1)%candidates.length];draw();
    });
    swap.disabled=!candidates.some(q=>q!==p);
    if(swap.disabled)swap.title='当前条件下没有更多已核实的搭档';
    const favorite=!!saved.get(id(p))?.favorite;
    const bookmark=control(favorite?'已收藏':'收藏整组','bookmark',()=>{
      if(remember(p,{favorite:!favorite}))draw();
    });
    bookmark.setAttribute('aria-pressed',favorite);
    const question=make('p','dt-question',p.question);
    const copy=div('pair-copy',div('dt-kicker',make('small','',p.relation),pager),
      div('pair-story',make('h3','',p.title),make('small','',themes(p).join(' · ')),make('p','',p.note),question),
      div('dt-actions',bookmark,swap));
    const start=anchor(p);
    if(start){
      const direction=start===p.book?'从五星书到新电影':'从五星电影到新书';
      const origin=make('small','dt-origin',direction+(reviewed(start)?' · 写过评价':''));
      copy.querySelector('.pair-story h3').after(origin);
    }
    const art=div('pair-art');
    for(const k of ['book','movie']){
      const r=p[k],label=k==='book'?'图书':'电影';
      const lock=control((pin===k?'解锁':'锁定')+label,pin===k?'lock':'lock-open',()=>{
        pin=pin===k?'':k;draw();
      });
      lock.setAttribute('aria-pressed',pin===k);
      const origin=r.origin==='outside'?'清单外':r.origin==='wish'?(k==='book'?'来自想读':'来自想看'):'我的清单';
      const status=done(r)?(k==='book'?'已读':'已看'):r.status==='do'?(k==='book'?'在读':'在看'):origin;
      const meta=make('small','dt-meta',(done(r)&&r.origin==='outside'?'清单外 · ':'')+status+(done(r)&&r.stars?' · ★ '+r.stars:''));
      const description=k==='movie'?(r.minutes?r.minutes+' 分钟':'片长未核对'):readings(p).filter(Boolean)[0];
      if(description)meta.append(' · '+description);
      const work=renderWork(r);
      art.append(make('article',k,lock,work.cover,meta,make('h3','',work.title),...work.actions));
    }
    const journal=div('dt-journal');
    if(progress(p)===2||saved.get(id(p))?.note){
      const field=make('textarea','');
      field.ariaLabel='双拼手记';field.rows=3;field.placeholder=p.question;
      field.value=saved.get(id(p))?.note||'';
      field.oninput=()=>remember(p,{note:field.value});
      journal.append(make('label','',glyph('notebook-pen'),'双拼手记',field));
    }
    stage.replaceChildren(copy,art,journal);
  }
  host.classList.add('duets');
  host.append(toolbar,selected,panel,nav,stage,message,shelf);
  stage.classList.add('pair');
  return {draw,restore,backup:()=>Object.fromEntries(saved),hasEntries:()=>!!saved.size};
}
