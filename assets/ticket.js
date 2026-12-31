// The canvas is both preview and export. Only the selected fields cross this boundary.
function drawTicket(canvas, {year, counts, months, names, tags, stars, demo, partial}, palette) {
  const c = canvas.getContext('2d');
  const {ink, paper, ground, accent, fills} = palette;
  const serif = '"Songti SC","STSong",Georgia,serif';
  const sans = '"Avenir Next","PingFang SC","Microsoft YaHei",sans-serif';
  const rect = (x,y,w,h,color) => {c.fillStyle=color;c.fillRect(x,y,w,h)};
  function text(value,x,y,size,font=sans,weight=500,align='left',color=ink,max=900) {
    c.fillStyle=color;
    c.font=weight+' '+size+'px '+font;
    c.textAlign=align;
    let s=String(value);
    if (c.measureText(s).width>max) {
      const chars=Array.from(s).slice(0,120);
      while (chars.length && c.measureText(chars.join('')+'…').width>max) chars.pop();
      s=chars.join('')+'…';
    }
    c.fillText(s,x,y);
  }
  function line(y,dash=[]) {
    c.strokeStyle=ink;c.lineWidth=2;c.setLineDash(dash);
    c.beginPath();c.moveTo(96,y);c.lineTo(984,y);c.stroke();c.setLineDash([]);
  }
  const dot=(x,y,r,color)=>{
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
  };
  rect(0,0,1080,1440,ground);
  rect(44,44,992,1352,paper);
  for(let i=0;i<30;i++){
    dot(76+i*32,44,8,ground);
    dot(76+i*32,1396,8,ground);
  }
  text('我的豆瓣',96,127,36,serif,700);
  text(demo?'虚构演示数据':'年度留念',984,127,28,sans,500,'right');
  line(156);
  // A paper ticket, a short strip of film and a record pressed on the same sheet.
  c.save();c.translate(800,304);c.rotate(.16);
  rect(-122,-91,250,167,fills.movie);
  for (const y of [-79,49]) for(let i=0;i<8;i++) rect(-112+30*i,y,18,14,paper);
  rect(-109,-52,97,89,paper);rect(-1,-52,110,89,paper);
  c.restore();
  c.save();c.translate(725,352);c.rotate(-.18);
  rect(-54,-85,112,158,ink);rect(-49,-85,102,150,fills.book);
  rect(-36,-85,3,150,ink);rect(-23,-51,59,6,ink);rect(-23,-33,40,5,ink);
  c.restore();
  dot(884,365,84,ink);
  for(const r of [49,61,72]){
    c.beginPath();c.arc(884,365,r,0,Math.PI*2);c.strokeStyle=paper;c.globalAlpha=.35;c.stroke();c.globalAlpha=1;
  }
  dot(884,365,33,fills.music);dot(884,365,7,paper);
  text(year,90,350,206,'Georgia,serif',500);
  const scope=counts.map(({kind})=>kind).join('+');
  const subtitle={book:'这一年的阅读',movie:'这一年的观影',music:'这一年的音乐',
    'book+movie':'这一年的书与影','book+music':'阅读与音乐','movie+music':'电影与音乐'};
  text(subtitle[scope]||'这一年的书影音',101,447,61,serif,700);
  const w=888/counts.length;
  counts.forEach(({kind,label,count,unit},i)=>{
    const x=96+i*w;
    rect(x,520,w,199,fills[kind]);
    text(label,x+30,579,32,sans,600);
    text(count,x+28,679,83,'Georgia,serif',500,'left',ink,w-109);
    text(unit,x+w-30,678,32,sans,500,'right');
  });
  const details = [];
  if (tags.length) details.push(['年度标签',tags.join('  /  ')]);
  if (stars!=null) details.push(['五星作品',stars+' 项']);
  for(const {label,title} of names) details.push([label,'《'+title+'》']);
  if (months) {
    const top=Math.max(1,...months);
    text('每月足迹',96,815,39,serif,700);
    const h=details.length>2?110:details.length?200:275;
    const bottom=860+h;
    for (let i=0;i<12;i++){
      const x=132+i*74;
      const height=months[i]*h/top;
      rect(x-19,bottom-height,38,height,months[i]===top?accent:ground);
      text(months[i],x,bottom-height-10,25,sans,600,'center',ink,68);
      text((i+1)+'月',x,bottom+43,23,sans,500,'center');
    }
    line(bottom);
  }
  const start = months ? (details.length>2?1060:1173) : 877;
  const gap=months?48:74;
  details.forEach(([label,value],i)=>{
    const y=start+i*gap;
    text(label,96,y,30,sans,500,'left');
    text(value,298,y,33,serif,700,'left',ink,683);
  });
  if(!months && !details.length){
    text('My year in stories',540,1023,75,'Georgia,serif','italic','center');
    text(year+'   /   01     ·     12',540,1120,30,sans,500,'center');
  }
  line(1292,[11,10]);dot(44,1292,24,ground);dot(1036,1292,24,ground);
  text('Douban Journal',96,1352,32,'Georgia,serif','italic');
  text(partial?'按标记日期 · 覆盖未核实':'按标记日期统计',984,1352,25,sans,500,'right');
}

// The two prints reflow independently for square and portrait. No catalog access here.
const printColors=[
  {label:'蓝瓷深绿',finish:'porcelain',pen:'#b94830',ground:'#a3d7e6',accent:'#315122',ink:'#203e2c',marker:'#316789',paper:'#fffdf3',tint:'#f3e3bd'},
  {label:'彩铅浅格',finish:'pencil',pen:'#bd4e4c',ground:'#afd12b',accent:'#27618f',ink:'#193e57',marker:'#49621e',paper:'#fffef8',tint:'#64b8e7'},
  {label:'彩铅海湾',finish:'pencil',pen:'#186f75',ground:'#62cfb1',accent:'#184789',ink:'#102e55',marker:'#126359',paper:'#fbfffd',tint:'#6f9fe0'},
  {label:'彩铅杏橙',finish:'pencil',pen:'#bf5027',ground:'#88bd98',accent:'#954313',ink:'#382d25',marker:'#2d6149',paper:'#fffdf4',tint:'#ffaa58'},
  {label:'手绘蓝绿',pen:'#c94435',ground:'#dbeab9',accent:'#2841ad',ink:'#1c307b',marker:'#597530',paper:'#fffef7',tint:'#abd8f1'},
  {label:'水绿蓝',ground:'#a2ebd9',accent:'#1d52ad',ink:'#122e55',marker:'#087b74',paper:'#f8fffc',tint:'#bad8fc'},
  {label:'海盐蓝',ground:'#bad8fc',accent:'#126b72',ink:'#112e4b',marker:'#214cb2',paper:'#f8fcff',tint:'#8aebd0'},
  {label:'桃粉',ground:'#f2cec4',accent:'#aa3749',ink:'#3d2532',marker:'#ac4531',paper:'#fffdf5',tint:'#ffe490'}
];
// Fixed print inks are independent of the reader's on-screen palette.
const albumInks={
  spring:{label:'春日画刊',paper:'#fbf6e7',ink:'#39372b',accent:'#586331',marker:'#954d39',
    ground:'#e5e9b7',tint:'#f8c8ac',music:'#f9e3a3',rule:'#c8bd9e'},
  yearbook:{label:'文艺年鉴',paper:'#faf7f0',ink:'#32322e',accent:'#3e6065',marker:'#496241',
    ground:'#c7dfec',tint:'#d4e3ca',music:'#f3e4bf',rule:'#bdb7a8'}
};
// Pagination is shared by the preview, cover checker and offline ZIP export.
function planWall(names,edition,size,focus,topic){
  const compact=size==='square',long=size==='long',fixed=compact?1080:1440;
  const limit=long?126:compact?21:28;
  const pages=[];
  function grid(group,hero=false){
    const n=group.length;
    const cols=hero?Math.min(n>12?7:6,Math.max(1,n)):n<=2?n:n<=6?3:n<=8?4:
      n<=(compact?15:20)?5:n<=(compact?18:24)?6:7;
    const lines=Math.ceil(n/cols);
    const start=edition==='original'?(topic?370:244):hero?794:topic?279:199;
    const height=long?Math.max(840,start+lines*Math.min(536,Math.ceil(1670/cols))):fixed;
    return {cols,lines,height,names:group};
  }
  if(edition==='calendar'){
    const capacity=long?21:compact?4:6;
    const months=new Map();
    for(const r of names){
      if(!months.has(r.month))months.set(r.month,[]);
      months.get(r.month).push(r);
    }
    let bands=[],units=0;
    function flush(){
      if(!units)return;
      pages.push({bands,units,names:bands.flatMap(b=>b.entries),height:long?219+units*232:fixed});
      bands=[];units=0;
    }
    for(const [month,entries] of months){
      const rows=Math.ceil(entries.length/6);
      if(units+rows>capacity)flush();
      for(let i=0;i<rows;i+=capacity){
        if(units===capacity)flush();
        const lines=Math.min(capacity,rows-i);
        bands.push({month,lines,entries:entries.slice(i*6,(i+lines)*6),continued:i>0});
        units+=lines;
      }
    }
    flush();
    return pages;
  }
  let rest=names;
  if(edition==='focus'){
    const hero=names.find(r=>r.position===focus)||names[0];
    const others=names.filter(r=>r!==hero);
    const strip=others.length>=7?others.slice().sort((a,b)=>
      Math.abs(a.position-hero.position)-Math.abs(b.position-hero.position)).slice(0,3)
      .sort((a,b)=>a.position-b.position):[];
    const cut=long?limit-1-strip.length:compact?6:others.length<=17?14:12;
    const remaining=others.filter(r=>!strip.includes(r));
    const shelf=remaining.slice(0,cut);
    pages.push({...grid(shelf,true),hero,strip,names:[hero,...strip,...shelf]});
    rest=remaining.slice(cut);
  }
  if(rest.length){
    const perPage=Math.ceil(rest.length/Math.ceil(rest.length/limit));
    for(let i=0;i<rest.length;i+=perPage)pages.push(grid(rest.slice(i,i+perPage)));
  }
  return pages;
}
function wallRow({topic,height,lines,cols,positions},index){
  if(positions)return positions[index];
  const top=topic?311:185;
  return (top+Math.floor(index/cols)*(height-57-top)/lines)/height;
}
function drawPrint(canvas,data,layout,colors){
  const {year,counts,months,names,stars,tags,demo,partial,highlights,heading,folio}=data;
  const c=canvas.getContext('2d'),scale=canvas.width/1080,h=canvas.height/scale,sq=h===1080,collage=layout==='journal';
  c.save();c.scale(scale,scale);
  const editorial=layout==='wall'&&data.edition&&data.edition!=='original';
  const issue=albumInks[layout];
  if(issue)colors=issue;
  if(editorial)colors={ink:'#28231d',paper:'#f8f4e9',accent:'#953f29',marker:'#795a42',ground:'#eae0ce',tint:'#c7ab8c'};
  const {ground,accent,ink,marker,paper:white,tint,pen}=colors;
  const ceramic=colors.finish==='porcelain',pencil=colors.finish==='pencil';
  const hand='"JasonHandwriting2","Zhupipi Hand","LXGW WenKai GB","Kaiti SC",cursive';
  const bold='"Zhupipi Hand","JasonHandwriting2","LXGW WenKai GB","Kaiti SC",sans-serif';
  const brush='"Caveat Brush","Bradley Hand",cursive';
  const sans='"Helvetica Neue","PingFang SC",sans-serif',serif='Georgia,"Songti SC",serif';
  const mono='Menlo,"Courier New",monospace';
  const topic=counts.map(k=>({movie:'影',book:'书',music:'音'})[k.kind]).join('');
  const subject=counts.length===1?({movie:'观影',book:'阅读',music:'音乐'})[counts[0].kind]:topic;
  const total=counts.reduce((s,r)=>s+r.count,0);
  const barText=counts.map(r=>r.label+' '+r.count+' '+r.unit).join('   /   ');
  const additional=[stars!==null?'五星 '+stars+' 项':'',...tags].filter(Boolean).join('   ·   ');
  const cap=highlights?'五星私藏':'年度选集';
  const headline=heading||'我的'+subject+'手账';
  const mark=[demo?'虚构演示':'',partial?'覆盖未核实':''].filter(Boolean).join(' · ');
  const pad=n=>String(n).padStart(2,'0');
  const rect=(x,y,w,d,color)=>{c.fillStyle=color;c.fillRect(x,y,w,d)};
  function place(x,y,angle,fn){
    c.save();c.translate(x,y);c.rotate(angle);fn();c.restore();
  }
  function type(value,x,y,size,family=sans,weight=500,color=ink,width=980,align='left'){
    let t=String(value);
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;
    c.font=weight+' '+size+'px '+family;
    const min=Math.ceil(size*.76);
    if(c.measureText(t).width>width){
      size=Math.max(min,Math.floor(size*width/c.measureText(t).width));
      c.font=weight+' '+size+'px '+family;
      if(c.measureText(t).width>width){
        const chars=Array.from(t).slice(0,80);
        while(chars.length&&c.measureText(chars.join('')+'…').width>width)chars.pop();
        t=chars.join('')+'…';
      }
    }
    c.fillText(t,x,y);
  }
  function path(d,color=ink,width=3,fill){
    const p=new Path2D(d);
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(width){c.lineCap='round';c.lineJoin='round';c.lineWidth=width;c.strokeStyle=color;c.stroke(p)}
  }
  // Draw the pigment in long, lightly offset strokes with gaps for the paper.
  function pigment(color){
    const tile=document.createElement('canvas');tile.width=tile.height=128;
    const ctx=tile.getContext('2d');
    let seed=341;
    function jitter(){seed=seed*16807%65521;return seed/65521}
    ctx.fillStyle=ctx.strokeStyle=color;
    ctx.globalAlpha=.22;
    ctx.fillRect(0,0,128,128);
    for(let i=-40;i<175;i+=.85){
      const x=i+jitter()*3,dx=34+jitter()*8;
      ctx.globalAlpha=.19+jitter()*.57;ctx.lineWidth=.5+jitter()*2;
      ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x-dx,128);ctx.stroke();
    }
    const pixel=ctx.getImageData(0,0,128,128);
    for(let i=3;i<pixel.data.length;i+=4)pixel.data[i]*=.24+.76*Math.sqrt(jitter());
    ctx.putImageData(pixel,0,0);
    return c.createPattern(tile,'repeat');
  }
  const blue=pencil?pigment(tint):ground;
  const lime=pencil?pigment(ground):tint;
  function paper(x,y,w,d,color){
    c.save();c.shadowColor='#241c2036';c.shadowOffsetX=2;c.shadowOffsetY=6;c.shadowBlur=12;
    rect(x,y,w,d,color);c.restore();
  }
  function spark(x,y,size,color){
    place(x,y,.12,()=>{
      c.scale(size/60,size/60);
      path('M29 0 L36 21 L59 17 L41 34 L52 56 L30 44 L12 60 L17 37 L0 25 L23 24 Z',ink,3,color);
    });
  }
  // Uneven edges and a second pass of ink keep the squares from looking typeset.
  function checks(x,y,cols,rows,side,angle,blue,green){
    place(x,y,angle,()=>{
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const color=(i+j)%2?green:blue;
        if(!color)continue;
        place(i*side,j*side,Math.sin(i+j*3)*.05,()=>{
          c.scale(side/30,side/30);
          path('M0 2 Q12 -1 29 1 L30 28 Q17 31 1 29 Z',color,1.2,color);
          path('M4 25 L5 4 M12 3 L11 26 M17 27 L19 4 M26 5 L25 26','#ffffff17',2);
        });
      }
    });
  }
  function ring(x,y,r){
    place(x,y,-.17,()=>{
      c.scale(r/26,r/26);
      path('M12 -23 C-9 -36 -31 -16 -26 7 C-22 33 14 31 24 12 Q35 -11 8 -26',pen,3.4);
    });
  }
  function captionCloud(value,x,y){
    place(x,y,-.03,()=>{
      const cloud='M-148 -16 Q-163 -48 -106 -38 Q-72 -57 -34 -37 Q-8 -51 36 -38 Q85 -57 112 -32 Q162 -36 150 0 Q172 33 126 31 Q96 56 61 35 Q19 51 -13 36 Q-69 54 -86 35 Q-134 48 -139 25 Q-172 16 -148 -16';
      path(cloud,marker,6,white);
      c.save();c.scale(.94,.82);c.setLineDash([22,24]);path(cloud,pen,2.6);c.restore();
      type(value,0,-2,36,bold,700,marker,249,'center');
      path('M258 -24 Q220 -26 176 13 L203 12 M177 13 L191 -12',accent,8);
      path('M187 26 L219 24 M223 -36 L245 -38',pen,3);
    });
  }
  function tape(x,y,a,w,color){
    place(x,y,a,()=>{
      const side=w/2;
      c.globalAlpha=.85;
      let d='M'+(-side)+' -18 h'+w;
      for(let i=0;i<6;i++)d+=' l-3 3 l3 3';
      d+=' h-'+w;
      for(let i=0;i<6;i++)d+=' l3 -3 l-3 -3';
      path(d,ink,0,color);
      for(let i=-side+5;i<side-2;i+=14)rect(i,-18,4,36,'#fff5');
    });
  }
  function clip(x,y){
    place(x,y,-.23,()=>{
      c.scale(.8,.8);
      const d='M-10 -22 L-14 26 C-16 46 11 46 12 28 L16 -29 C17 -51 -5 -48 -6 -30 L-9 24 C-10 35 4 36 5 23 L7 -15';
      c.shadowColor='#1118';c.shadowOffsetX=1;c.shadowOffsetY=3;c.shadowBlur=4;
      path(d,'#4e4944',6);c.shadowColor='transparent';path(d,'#deddd5',3);
      path('M-9 -17 L-11 18 M14 -30 L12 5','#fff',1);
    });
  }
  function printArt(r,x,y,w,d,i){
    if(r.image){
      const scale=Math.min(w/r.image.naturalWidth,d/r.image.naturalHeight);
      const width=r.image.naturalWidth*scale,height=r.image.naturalHeight*scale;
      const left=layout==='wall'?x:x+(w-width)/2;
      c.drawImage(r.image,left,y+(d-height)/2,width,height);
    }else{
      // An illustrated bookplate rather than a cropped or unverified edition.
      const chars=Array.from(r.title);
      const seed=chars.reduce((sum,ch)=>sum+ch.codePointAt(0),0);
      const shade=seed%2?accent:marker;
      rect(x,y,w,d,white);
      place(x,y,0,()=>{
        c.scale(w/100,d/100);
        if(seed%2){c.translate(100,0);c.scale(-1,1)}
        path('M0 66 Q36 43 64 58 T100 51 V100 H0 Z',ink,0,pencil?blue:ground);
        path('M0 78 Q45 81 68 65 L100 56 V100 H0 Z',ink,0,pencil?lime:tint);
        path('M0 67 Q17 67 47 79 T100 79 V100 H0 Z',ink,0,shade);
        for(let j=0;j<4;j++)path('M0 '+(71+j*3)+' q20 0 47 12 T100 '+(83+j*3),'#ffffff90',.6);
      });
      const lines=Math.min(3,Math.ceil(chars.length/5));
      const step=Math.ceil(chars.length/lines);
      for(let j=0;j<lines;j++)type(chars.slice(j*step,(j+1)*step).join(''),x+w/2,
        y+d*(.29+(j-(lines-1)/2)*.13),Math.min(46,d*(lines>1?.11:.15)),serif,800,ink,w-18,'center');
      type('设计封面',x+w/2,y+d*.92,Math.min(22,d*.073),sans,600,white,w-12,'center');
    }
  }
  function grain(){
    // A fixed, subtle paper tooth stays identical from preview to download.
    let rand=27;
    const p=c.createImageData(152,146);
    for(let i=0;i<p.data.length;i+=4){
      rand=rand*16807%2_147_483_647;
      p.data[i]=p.data[i+1]=p.data[i+2]=rand%2?255:0;p.data[i+3]=rand%(pen&&collage?21:13);
    }
    const tile=document.createElement('canvas');tile.width=p.width;tile.height=p.height;
    tile.getContext('2d').putImageData(p,0,0);
    if(layout==='wall'||issue)c.globalAlpha=.38;
    rect(0,0,1080,h,c.createPattern(tile,'repeat'));
  }
  function chart(top,bottom,color,background){
    const max=Math.max(...months,1);
    const w=936/12;
    months.forEach((n,i)=>{
      const x=72+(i+.5)*w,y=bottom-(bottom-top)*n/max;
      const half=collage?12:21;
      if(n)rect(x-half,y,half*2,bottom-y,pencil?(n===max?lime:blue):n===max?marker:color);
      type(n,x,y-22,24,collage?brush:mono,600,n===max?marker:background,66,'center');
      if(pen&&collage&&n===max&&n<100)ring(x,y-22,19);
      type(pad(i+1),x,bottom+29,24,collage?brush:mono,500,background,60,'center');
    });
    rect(72,bottom,936,2,background);
  }
  function figures(y,height){
    const cell=932/counts.length;
    counts.forEach(({kind,count,label,unit},i)=>{
      const x=74+cell*(i+.5);
      place(x,y+height/2,collage?[.035,-.032,.023][i]:0,()=>{
        if(collage)paper(-cell*.455,-height*.45,cell*.91,height*.9,white);
        else if(i)rect(-cell/2,-height*.36,2,height*.72,ink);
        const color=kind==='movie'?marker:accent;
        type(count,0,-height*.06,Math.min(cell*.69,height*.6),collage?brush:serif,collage?500:700,color,cell*.8,'center');
        type(label+' / '+unit,0,height*.29,Math.min(37,height*.14),collage?hand:sans,600,ink,cell*.8,'center');
        if(collage)tape(0,-height*.45,-.06,112,pencil?(i%2?lime:blue):ground);
      });
    });
  }
  function montage(top,bottom){
    const n=names.length,cols=n>4?3:Math.min(3,n===4?2:n),lines=Math.ceil(n/cols);
    const cell=(bottom-top)/lines;
    names.forEach((r,i)=>{
      const row=Math.floor(i/cols),col=i%cols,slots=Math.min(n-row*cols,cols);
      const w=Math.min(948/slots,cell*.99),d=Math.min(cell*.87,w*1.31),pw=d*.72;
      const cx=547+(col-(slots-1)/2)*w,cy=top+cell*(row+.5);
      const a=[-.078,.052,-.049,.06,-.04,.073][i];
      place(cx,cy+(i%2===0?6:-6),a,()=>{
        paper(-pw/2,-d/2,pw,d,i%3===1?white:'#fff');
        const filmH=d-70,filmW=pw-22;
        rect(-filmW/2,-d/2+11,filmW,filmH,'#f2f0e9');
        printArt(r,-filmW/2,-d/2+11,filmW,filmH,i);
        type(r.title,0,d/2-29,Math.min(34,d*.111),hand,600,ink,pw-12,'center');
        if(ceramic&&i%2===0)checks(-pw*.28,-d/2-12,6,2,Math.min(18,pw*.1),-.09,'#84c5d9',tint);
        else if(pencil&&i%2===0)tape(-pw*.08,-d/2-1,i%3?.14:-.11,pw*.52,i===2?lime:blue);
        else if(i===1||i===5)clip(pw*.33,-d/2+12);
        else if(pen&&(i===0||i===4))checks(-pw*.3,-d/2-18,6,2,Math.min(18,pw*.1),i===0?-.08:.11,tint,'#c5da6f');
        else tape(-pw*.08,-d/2-1,i%2?-.13:.11,pw*.53,i%3?tint:ground);
        if(i%3===0)spark(-pw/2-30,d*.10,45,pencil?lime:pen?marker:ground);
        if(i===2||i===4)path('M'+(pw/2-9)+' -67 l20 -18 M'+(pw/2-3)+' -54 l25 -5 M'+(pw/2-16)+' -78 l9 -21',accent,5);
      });
    });
  }
  function handHeader(tallyY){
    if(ceramic)checks(-6,-3,38,1,30,0,ground,tint);
    if(pencil){
      checks(57,sq?35:51,4,4,29,-.05,blue,lime);
      checks(902,sq?36:54,4,4,29,.04,lime,blue);
    }
    place(pencil?202:65,sq?99:119,-.045,()=>{
      if(pencil)type(year,0,0,117,brush,500,pigment(accent),211);
      else{
        type(year,4,5,140,brush,500,tint,270);
        type(year,0,0,140,brush,500,accent,270);
      }
    });
    place(pencil?442:358,sq?83:102,.01,()=>{
      if(pencil)path('M5 37 Q226 27 407 33',lime,49);
      type(headline,0,0,pencil?71:86,bold,700,pencil?ink:accent,pencil?423:523);
      if(!pencil)path('M4 64 Q134 57 374 62 L510 60 M327 69 Q394 70 464 65',pen,3);
    });
    if(!ceramic&&!pencil)checks(912,sq?49:76,4,3,26,-.054,accent);
    if(!names.length||heading)return;
    const width=928/counts.length;
    counts.forEach(({label,count,unit},i)=>{
      place(76+width*(i+.5),tallyY,i===1?.018:-.018,()=>{
        const w=Math.min(288,width-78);
        const dot=-w/2-15;
        if(pencil)checks(dot-19,-19,2,2,20,0,i%2?lime:blue,i%2?blue:lime);
        else if(ceramic)place(0,0,0,()=>{
          c.scale(Math.min(1,width/385),1);
          path('M-162 -23 Q-49 -28 166 -24 L161 -14 L168 -5 L162 5 L168 28 Q-67 23 -165 34 L-160 21 L-166 10 L-159 -7 Z',ground,1,ground);
        });
        else{
          path('M'+dot+' -10 q-16 0 -12 17 q12 13 23 -2 q5 -15 -11 -15',accent,3,accent);
          ring(dot,0,22);
        }
        type(label+' '+count+' '+unit,ceramic?0:26,ceramic?-7:-3,55,bold,700,ceramic?accent:marker,w,'center');
      });
    });
  }
  // Two rows of prints; room for award names outside the cover, even in square format.
  function albumArt(top,bottom){
    const n=names.length,cols=n===5?3:Math.min(n,2),rows=Math.ceil(n/cols);
    const cell=(bottom-top)/rows;
    names.forEach((r,i)=>{
      const row=Math.floor(i/cols),slots=Math.min(n-row*cols,cols);
      const width=Math.min(960/slots,cell*1.22);
      const x=540+((i%cols)-(slots-1)/2)*width,y=top+cell*(row+.5);
      const w=Math.min(width*.72,(cell-124)*.73,438),d=w*1.36;
      const font=collage?bold:serif;
      place(x,y,collage?[-.044,.022,-.027,.034,-.035][i]:0,()=>{
        const top=-d/2;
        if(collage){
          paper(-w/2-10,top-10,w+20,d+20,'#fff');
          rect(-w/2,top,w,d,'#f5f4eb');
        }else rect(-w/2-10,top-5,w+20,d+10,ink);
        printArt(r,-w/2,top,w,d,r.rank-1);
        const label=r.prize||'No. '+pad(r.rank);
        const strip=r.prize?width*.91:128;
        if(collage||pencil)tape(0,top-28,-.02,strip,pencil?(i%2?lime:blue):ground);
        else rect(-strip/2,top-47,strip,38,ground);
        const labelSize=r.prize?Math.min(32,Math.floor((strip-14)/Array.from(label).length)):32;
        type(label,0,top-28,labelSize,r.prize?font:mono,700,ink,strip-14,'center');
        type(r.title,0,d/2+33,Math.min(42,width*.108),font,700,ink,width-12,'center');
      });
    });
  }
  function journal(){
    const tallyY=(sq?226:277)-(pen?20:0);
    if(pen){
      rect(0,0,1080,h,white);
      c.save();c.setLineDash([5,5]);
      for(let x=12;x<1080;x+=44)path('M'+x+' 0 v'+h,'#8a928948',1.35);
      for(let y=14;y<h;y+=44)path('M0 '+y+' h1080','#8a928948',1.35);
      c.restore();
      handHeader(tallyY);
    }else{
      rect(0,0,1080,h,ground);
      paper(27,25,1026,h-52,white);
      for(let x=41;x<1050;x+=34)rect(x,25,1,h-52,'#91adba45');
      for(let y=39;y<h-28;y+=34)rect(27,y,1026,1,'#91adba45');
      for(let y=106;y<h-52;y+=104){
        c.beginPath();c.arc(29,y,10,0,2*Math.PI);c.fillStyle=ground;c.fill();
      }
      place(80,sq?104:130,-.05,()=>{
        path('M0 36 Q130 27 257 32',ground,43);
        type(year,0,0,139,brush,500,ink,275);
      });
      place(379,sq?89:120,.012,()=>{
        type(headline,0,0,86,bold,700,ink,550);
        path('M4 66 Q205 55 507 68 Q297 58 127 72',accent,4);
      });
      spark(947,54,48,ground);
    }
    if(heading){
      albumArt(sq?175:225,h-122);
    }else if(names.length&&!pen){
      place(550,tallyY,-.012,()=>{
        rect(-465,-35,930,70,ground);
        type(barText,0,0,46,hand,700,ink,882,'center');
      });
    }else if(!names.length)type('A year in stories',540,tallyY,53,brush,500,pen?marker:accent,800,'center');
    const foot=h-77,base=foot-(additional?85:27)-(pen?17:0),end=base-(months?(sq?142:198):0);
    const start=tallyY+(sq?52:76);
    if(!heading){
      if(names.length)montage(start,end);
      else figures(start+25,end-start-70);
    }
    if(months)chart(end+37,base-51,accent,ink);
    if(additional){
      rect(101,base+6,878,42,tint);
      type(additional,540,base+28,32,hand,600,ink,864,'center');
    }
    const caption=folio?'PAGE  '+folio:names.length?cap+'  /  '+pad(names.length):'全年合计  /  '+total+' 项';
    if(ceramic){
      checks(-9,h-30,38,1,30,0,ground,tint);
      type(caption,80,foot,36,bold,600,accent,388);
      path('M80 '+(foot+30)+' q117 -7 293 0',pen,3);
    }else if(pencil){
      checks(80,foot-33,3,3,24,-.07,blue,lime);
      type(caption,180,foot,35,bold,600,marker,350);
    }else if(pen)captionCloud(caption,222,foot+5);
    else type(caption,80,foot,34,hand,600,ink,380);
    type(mark||'January   /   December',1000,foot,mark?26:35,mark?sans:brush,500,mark?marker:accent,530,'right');
  }
  function press(){
    rect(0,0,1080,h,white);
    const line=sq?160:190;
    if(pencil){
      path('M0 0 H1080 V'+line+' Q570 '+(line-10)+' 0 '+line+' Z',ink,0,blue);
      path('M54 '+(line-20)+' q170 -13 322 -3 m-176 6 q90 -4 140 -1',accent,4);
    }else rect(0,0,1080,line,accent);
    type(year,52,line*.48,line*.8,serif,700,pencil?ink:pen?white:ground,375);
    type(heading||'年度'+subject,1017,line*.37,54,serif,800,pencil?ink:white,403,'right');
    type('THE ANNUAL ISSUE',1015,line*.73,23,mono,600,pencil?ink:pen?white:ground,375,'right');
    const band=sq?68:80;
    rect(52,line,976,band,pen?white:ground);
    rect(52,line+band,976,3,ink);
    type(heading?'个人评选':names.length?cap:'年终特刊',70,line+band/2,34,serif,800,pen?marker:ink,215);
    type(names.length?barText:'全年合计  '+total+' 项',1004,line+band/2,34,sans,600,ink,695,'right');
    const base=h-(additional?157:95),end=base-(months?(sq?146:214):12);
    const top=line+band+18;
    if(heading)albumArt(top,end);
    else if(names.length){
      const cols=names.length===4?2:Math.min(3,names.length),lines=Math.ceil(names.length/cols);
      const section=(end-top)/lines;
      names.forEach((r,i)=>{
        const row=Math.floor(i/cols),slots=Math.min(names.length-row*cols,cols);
        const width=976/slots,x=52+(i%cols)*width,y=top+row*section;
        const slotH=section-70;
        rect(x+5,y+5,width-10,slotH,ink);
        for(const sx of [x+14,x+width-25]){
          for(let j=0;j<Math.floor(slotH/28);j++)rect(sx,y+15+j*28,11,14,white);
        }
        printArt(r,x+30,y+5,width-60,slotH,i);
        if(pencil)rect(x+4,y+section-52,44,34,i%2?blue:lime);
        type(pad(i+1),x+8,y+section-35,26,mono,700,pencil?ink:accent,41);
        type(r.title,x+60,y+section-36,32,serif,700,ink,width-65);
      });
    }else figures(top,end-top-35);
    if(months)chart(end+37,base-48,accent,ink);
    rect(52,base,976,3,ink);
    if(additional)type(additional,54,base+42,33,serif,600,ink,970);
    rect(0,h-77,1080,77,pencil?lime:pen?marker:accent);
    type(folio?'PAGE  '+folio:'VOL. '+year+'   /   01 – 12',53,h-38,26,mono,600,pencil?ink:pen?white:ground,437);
    type(mark||'A YEAR IN STORIES',1020,h-38,26,mono,600,pencil?ink:white,480,'right');
  }
  function wall(){
    const {k,metrics,topic,lead,detail,cols,lines}=data;
    const english={book:'READING',movie:'CINEMA',music:'MUSIC'}[k];
    const margin=46,span=1080-2*margin;
    const accentInk=ceramic?marker:accent;
    const quiet='#536567',rule='#40595540';
    rect(0,0,1080,h,white);
    rect(margin,42,4,17,accentInk);
    type(year+'   /   '+english+' WALL',margin+15,51,16,mono,600,accentInk);
    type(year,margin,109,52,serif,500,ink,134);
    type(subject+'封面墙',194,109,45,serif,600,ink,302);
    metrics.forEach(([value,label],i)=>{
      const cx=974-(metrics.length-1-i)*120;
      type(value,cx,76,37,serif,700,ink,110,'center');
      type(label,cx,116,16,sans,500,quiet,114,'center');
    });
    rect(margin,154,span,1.3,rule);
    if(topic){
      type('年度关键词',margin,183,15,sans,500,quiet);
      const width=Math.min(316,Math.max(150,Array.from(topic).length*62));
      place(margin,249,-.02,()=>{
        path('M0 9 q54 -5 '+width+' 0',pencil?lime:pigment(ground),8);
        type(topic,0,-19,63,bold,600,accentInk,width+10);
      });
      const tx=margin+width+34;
      type(lead,tx,205,27,serif,700,ink,1080-margin-tx);
      type(detail,tx,245,20,sans,400,quiet,1080-margin-tx);
      rect(margin,283,span,1.3,rule);
    }
    const y0=wallRow(data,0)*h,gap=cols>=6?16:22;
    const w=(span-(cols-1)*gap)/cols,cell=(h-57-y0)/lines;
    const meta=names.some(r=>r.date),font=Math.min(20,w*.122);
    const textHeight=font*(meta?3.9:2.65)+13;
    const artH=Math.min(cell-textHeight-13,w*1.48,530);
    const artW=Math.min(w,artH*.8);
    const offset=Math.max(0,(cell-artH-textHeight)/2);
    names.forEach((r,i)=>{
      const x=margin+(i%cols)*(w+gap),y=y0+Math.floor(i/cols)*cell+offset;
      const left=x+(w-artW)/2;
      c.save();c.shadowColor='#0d192327';c.shadowBlur=11;c.shadowOffsetY=4;
      printArt(r,left,y,artW,artH,i);c.restore();
      const labelY=y+artH+9;
      const captionWidth=w-(left-x),tx=left;
      if(meta)type(r.date,tx,labelY+font*.5,font*.87,mono,500,quiet,captionWidth);
      const firstY=labelY+font*(meta?1.88:.65);
      c.font='600 '+font+'px '+sans;
      const chars=Array.from(r.title);
      let cut=0;
      while(cut<chars.length&&c.measureText(chars.slice(0,cut+1).join('')).width<=captionWidth)cut++;
      if(cut===chars.length-1&&cut>2)cut--;
      type(chars.slice(0,cut).join(''),tx,firstY,font,sans,600,ink,captionWidth);
      if(cut<chars.length)type(chars.slice(cut).join(''),tx,firstY+font*1.24,font,sans,600,ink,captionWidth);
    });
    const free=cols*lines-names.length;
    if(free>0&&free<cols){
      const x=1080-margin-free*(w+gap)+gap,mid=h-57-cell*.55;
      const room=1080-margin-x;
      const end=names.at(-1).position===total;
      const tail={book:'阅读',movie:'观影',music:'聆听'}[k];
      const line=year+'   ·   '+(end?'完':'续');
      const note='共 '+total+' '+counts[0].unit+(room>260&&end?'   /   明年继续'+tail:'');
      type(line,x+room/2,mid-17,Math.min(35,room*.17),serif,500,accentInk,room,'center');
      type(note,x+room/2,mid+23,17,sans,400,quiet,room,'center');
    }
    rect(margin,h-55,span,1.3,rule);
    const coverage=data.rated&&data.rated!==total?'已评分 '+data.rated+' '+counts[0].unit:'';
    type([mark||year+'   /   '+subject+'手账',coverage].filter(Boolean).join('   ·   '),margin,h-29,15,sans,500,quiet,570);
    type('Nº '+pad(names[0].position)+' – '+pad(names.at(-1).position)+'     /     '+folio,1080-margin,h-29,15,mono,500,accentInk,430,'right');
  }
  function mountedArt(r,x,top,w,d){
    const ratio=r.image?r.image.naturalWidth/r.image.naturalHeight:.7;
    const width=Math.min(w,d*ratio),height=Math.min(d,w/ratio);
    const xx=x+(w-width)/2,yy=top+d-height;
    c.save();c.shadowColor='#34240f32';c.shadowBlur=9;c.shadowOffsetY=4;
    printArt(r,xx,yy,width,height);c.restore();
    c.strokeStyle='#32210d24';c.lineWidth=.8;c.strokeRect(xx,yy,width,height);
  }
  function annualIssue(){
    const spring=layout==='spring',left=55,right=1025,span=right-left;
    const {k,section}=data;
    const top=section==='top',awards=section==='awards';
    const mat=kind=>kind==='book'?ground:kind==='movie'?tint:issue.music;
    const English={book:'BOOKS',movie:'CINEMA',music:'MUSIC'};
    const name={book:'图书',movie:'电影',music:'音乐'};
    const title=top?(names.length===10?'年度十佳':'年度精选')+name[k]:heading||'我的'+subject+'年报';
    const start=sq?128:164,end=h-(sq?56:70),room=end-start;
    const center=spring?540:left,alignment=spring?'center':'left';
    const rule=y=>rect(left,y,span,1.5,issue.rule);
    c.imageSmoothingQuality='high';
    rect(0,0,1080,h,white);
    if(!spring)rule(26);
    type(title,center,start*.44,sq?42:48,serif,500,ink,740,alignment);
    type(year+'    /    '+(English[k]||'ANNUAL REVIEW'),center,start*.76,18,serif,400,accent,460,alignment);
    if(!spring)type(awards?'Category Awards':top?'Personal Selection':'A Year in Stories',
      right,start*.43,19,serif,'italic',marker,320,'right');
    rule(end+4);
    type([mark,heading&&barText].filter(Boolean).join('    ·    ')||'年度评选',
      left,(end+h)/2,18,sans,400,ink,730);
    type(folio,right,(end+h)/2,20,serif,400,ink,190,'right');
    if(!heading){
      // The first sheet is still the opt-in statistical cover, never a list of works.
      const foot=end-(additional?86:14),mid=start+(foot-start)*(months ? .55 : 1);
      const cell=span/counts.length,band=(mid-start)*.73,base=(start+mid)/2;
      counts.forEach((item,i)=>{
        const x=left+i*cell,tx=x+cell/2;
        rect(x+4,base-band/2,cell-8,band,spring?mat(item.kind):'#f0ece3');
        if(!spring)rect(x+4,base-band/2,cell-8,10,mat(item.kind));
        type(item.count,tx,base-23,Math.min(band*.47,148),serif,400,ink,cell-40,'center');
        type(item.label+'   /   '+item.unit,tx,base+band*.28,26,sans,400,ink,cell-28,'center');
      });
      if(months){
        type('每月合计',left,mid+14,26,serif);
        chart(mid+86,foot-54,accent,ink);
      }
      if(additional)type(additional,540,end-40,25,serif,500,ink,span,'center');
      return;
    }
    const rest=Math.max(0,names.length-2);
    const tiers=top?Math.ceil(rest/4):Math.ceil(names.length/2);
    const lead=top?room*[.84,.57,.46][tiers]:0;
    const y0=start+(top&&!rest?(room-lead)/2:0);
    if(spring&&top)rect(left,y0,span,lead,mat(k));
    if(!spring&&top&&rest)rule(y0+lead);
    function row(entries,y,depth,large){
      const maxWidth=large?span/2:awards?span/2:span/4;
      const cell=Math.min(span/entries.length,maxWidth,depth*1.08);
      const caption=awards?94:large?65:52;
      const height=Math.min(depth-caption-(large?24:16),maxWidth*(large?1.32:awards?1.2:1.08));
      const bottom=y+(depth-caption+height)/2+(large?10:7);
      entries.forEach((r,i)=>{
        const x=540+(i-(entries.length-1)/2)*cell;
        const w=Math.min(cell-22,height*.92);
        mountedArt(r,x-w/2,bottom-height,w,height);
        if(awards)type(r.prize,x,bottom+29,24,serif,600,accent,cell-22,'center');
        const text=awards?r.title:pad(r.rank)+'   '+r.title;
        type(text,x,bottom+(awards?62:large?34:26),large?29:22,serif,500,ink,cell-14,'center');
      });
    }
    if(top)row(names.slice(0,2),y0,lead,true);
    const cols=top?4:2;
    for(let i=0;i<tiers;i++){
      const first=(top?2:0)+i*cols,depth=(room-lead)/tiers;
      row(names.slice(first,first+cols),start+lead+i*depth,depth,false);
    }
  }
  function magazine(){
    const {k,metrics,topic,lead,hero,strip,bands,cols,lines,units}=data;
    const left=56,right=1024,span=right-left,quiet='#73685b',rule='#bcb19f';
    const unit=k==='both'?'项':counts[0].unit,what=k==='both'?'书影':subject;
    const caption=hero?'手册':bands?'月历':'封面墙';
    const divider=(y,x=left,end=right,color=rule)=>rect(x,y,end-x,1.3,color);
    const stats=metrics.map(([v,label],i)=>i?v+' '+label:barText);
    const smallStats=k==='both'?barText:stats.slice(0,2).join('     /     ');
    const note=stats.slice(2).join('     /     ');
    rect(0,0,1080,h,white);
    c.imageSmoothingQuality='high';
    type(year,left,68,36,serif,400,ink,97);
    type(what+caption,164,68,33,serif,500,ink,336);
    type(hero?'年度特写     /     '+smallStats:bands?data.period+'     /     '+smallStats:
      stats.join('     /     '),right,69,18,sans,400,quiet,543,'right');
    divider(111,left,right,ink);
    let y=131;
    if(topic&&!hero&&!bands){
      type('年度关键词',left,156,17,sans,400,quiet);
      type(topic,166,156,25,serif,600,accent,198);
      type(lead+'，共 '+data.relatedCount+' '+unit+'。',right,156,20,serif,400,ink,632,'right');
      divider(199);y=217;
    }
    // Store the actual vertical anchors, including irregular month bands, for list navigation.
    const positions=new Map();
    function art(r,x,top,w,d){
      positions.set(r,top/h);
      mountedArt(r,x,top,w,d);
    }
    function tile(r,x,top,w,d,fs,center){
      const meta=[!center&&pad(r.position),r.date].filter(Boolean).join('   /   ');
      const gap=meta?fs*1.36:0;
      const ah=Math.min(d-gap-fs*2.6-16,w*1.5,510);
      const bottom=top+(d-gap-fs*2.6-16+ah)/2;
      art(r,x,bottom-ah,w,ah);
      const tx=center?x+w/2:x,align=center?'center':'left';
      if(meta)type(meta,tx,bottom+fs*.97,fs*.84,mono,400,quiet,w,align);
      const chars=Array.from(r.title);
      c.font='500 '+fs+'px '+sans;
      let cut=0;
      while(cut<chars.length&&c.measureText(chars.slice(0,cut+1).join('')).width<=w)cut++;
      if(cut===chars.length-1&&cut>2)cut--;
      const lineY=bottom+gap+fs*.99;
      type(chars.slice(0,cut).join(''),tx,lineY,fs,sans,500,ink,w,align);
      if(cut<chars.length)type(chars.slice(cut).join(''),tx,lineY+fs*1.22,fs,sans,500,ink,w,align);
    }
    if(hero){
      const end=lines?(sq?601:722):h-113;
      const x=512,room=right-x,mid=(y+end)/2;
      art(hero,left,y+23,405,end-y-55);
      const base=mid-(strip.length?169:96);
      type(hero.title,x,base,32,serif,600,ink,room);
      type([hero.date,hero.category||'年度选页'].filter(Boolean).join('     /     '),
        x,base+55,18,sans,500,accent,room);
      divider(base+96,x);
      type(data.focusLine,x,base+135,20,serif,400,ink,room);
      type({book:'如果只重读一页，你会翻到哪里？',movie:'闭上眼，最先浮现的是哪一幕？',
        music:'哪一段旋律，你还会哼起？'}[k],x,base+171,20,serif,400,ink,room);
      if(strip.length){
        type('相邻记录',x,base+269,17,serif,500,quiet);
        const start=x+115;
        if(k==='movie'){
          rect(start,base+210,376,125,ink);
          for(let j=0;j<24;j++)for(const offset of [215,324])rect(start+9+j*15.2,base+offset,8,6,white);
        }
        strip.forEach((r,i)=>{
          const tx=start+66+122*i;
          art(r,tx-55,base+227,110,90);
          type(r.title,tx,base+352,14,sans,500,ink,115,'center');
          if(r.date)type(r.date,tx,base+374,13,mono,400,quiet,115,'center');
        });
      }
      if(lines){
        divider(end,left,right,ink);
        type({movie:'银幕回放',book:'书页回放',music:'唱片回放'}[k],left,end+37,22,serif,500);
        type(topic?'年度关键词   /   '+topic:'',right,end+37,17,sans,400,accent,500,'right');
      }
      y=end+72;
    }
    if(bands){
      const cell=Math.min(480,(h-75-y)/units);
      y+=(h-75-y-cell*units)/2;
      const cn=['未注明','一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];
      for(const band of bands){
        const {month,entries,continued}=band;
        if(band!==bands[0])divider(y);
        type(cn[month]+(continued?' · 续':''),left,y+43,25,serif,600,accent,135);
        let line=0;
        for(const t of counts){
          const n=entries.filter(r=>r.kind===t.kind).length;
          if(n)type(t.label+' '+n+' '+t.unit,left,y+81+32*line++,16,sans,400,quiet,130);
        }
        const step=Math.min(834/Math.min(6,entries.length),cell*.6+20),w=step-20;
        entries.forEach((r,i)=>tile(r,210+i%6*step,y+12+Math.floor(i/6)*cell,w,cell-14,15,true));
        if(entries.at(-1)===names.at(-1)&&((entries.length-1)%6+1)*step<718)
          type(data.last?'Fin.':'Suite',right-9,y+cell*(band.lines-.5),24,'Georgia,serif',400,accent,92,'right');
        y+=cell*band.lines;
      }
    }else if(lines){
      const grid=hero?names.slice(1+strip.length):names;
      const gap=cols>5?18:24,w=(span-gap*(cols-1))/cols,cell=(h-65-y)/lines;
      const fs=Math.min(18,w*.126);
      grid.forEach((r,i)=>tile(r,left+i%cols*(w+gap),y+Math.floor(i/cols)*cell,w,cell,fs,!!hero));
      if(!hero&&grid.length%cols){
        const x=left+(grid.length%cols)*(w+gap);
        type(data.last?'Fin.':'Suite',(x+right)/2,h-65-cell*.51,26,serif,400,accent,right-x,'center');
      }
    }
    data.positions=names.map(r=>positions.get(r));
    divider(h-60);
    const rated=data.rated&&data.rated!==total?'已评分 '+data.rated+' '+unit:'';
    const footer=[mark,(hero||bands)&&note,rated,bands&&topic?'年度关键词   /   '+topic:''].filter(Boolean);
    type(footer.join('    ·    ')||what+'年鉴',left,h-32,16,sans,400,quiet,739);
    type('年末特刊     /     '+folio,right,h-32,16,serif,400,ink,211,'right');
  }
  if(issue)annualIssue();else if(editorial)magazine();else if(layout==='wall')wall();else if(collage)journal();else press();
  grain();
  c.restore();
}
