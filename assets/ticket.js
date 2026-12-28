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
  {label:'水绿蓝',ground:'#a2ebd9',accent:'#1d52ad',ink:'#122e55',marker:'#087b74',paper:'#f8fffc',tint:'#bad8fc'},
  {label:'海盐蓝',ground:'#bad8fc',accent:'#126b72',ink:'#112e4b',marker:'#214cb2',paper:'#f8fcff',tint:'#8aebd0'},
  {label:'桃粉',ground:'#f2cec4',accent:'#aa3749',ink:'#3d2532',marker:'#ac4531',paper:'#fffdf5',tint:'#ffe490'}
];
function drawPrint(canvas,{year,counts,months,names,stars,tags,demo,partial,highlights},layout,colors){
  const c=canvas.getContext('2d'),h=canvas.height,sq=h===1080,collage=layout==='journal';
  const {ground,accent,ink,marker,paper:white,tint}=colors;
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
      c.drawImage(r.image,x+(w-width)/2,y+(d-height)/2,width,height);
    }else{
      rect(x,y,w,d,[ground,tint,white][i%3]);
      type('Nº '+pad(i+1),x+w/2,y+d*.18,d*.084,mono,600,ink,w-12,'center');
      type(r.title,x+w/2,y+d*.49,Math.min(46,d*.19),serif,800,ink,w-18,'center');
      type('字 卡',x+w/2,y+d*.86,Math.min(22,d*.11),sans,500,ink,w-12,'center');
    }
  }
  function grain(){
    // A fixed, subtle paper tooth stays identical from preview to download.
    let rand=27;
    const p=c.createImageData(152,146);
    for(let i=0;i<p.data.length;i+=4){
      rand=rand*16807%2_147_483_647;
      p.data[i]=p.data[i+1]=p.data[i+2]=rand%2?255:0;p.data[i+3]=rand%13;
    }
    const tile=document.createElement('canvas');tile.width=p.width;tile.height=p.height;
    tile.getContext('2d').putImageData(p,0,0);
    rect(0,0,1080,h,c.createPattern(tile,'repeat'));
  }
  function chart(top,bottom,color,background){
    const max=Math.max(...months,1);
    const w=936/12;
    months.forEach((n,i)=>{
      const x=72+(i+.5)*w,y=bottom-(bottom-top)*n/max;
      const half=collage?12:21;
      if(n)rect(x-half,y,half*2,bottom-y,n===max?marker:color);
      type(n,x,y-22,24,collage?brush:mono,600,n===max?marker:background,66,'center');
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
        if(collage)tape(0,-height*.45,-.06,112,ground);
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
        if(i===1||i===5)clip(pw*.33,-d/2+12);
        else tape(-pw*.08,-d/2-1,i%2?-.13:.11,pw*.53,i%3?tint:ground);
        if(i%3===0)spark(-pw/2-30,d*.10,45,ground);
        if(i===2||i===4)path('M'+(pw/2-9)+' -67 l20 -18 M'+(pw/2-3)+' -54 l25 -5 M'+(pw/2-16)+' -78 l9 -21',accent,5);
      });
    });
  }
  function journal(){
    rect(0,0,1080,h,ground);
    paper(27,25,1026,h-52,white);
    for(let x=41;x<1050;x+=34)rect(x,25,1,h-52,'#91adba45');
    for(let y=39;y<h-28;y+=34)rect(27,y,1026,1,'#91adba45');
    for(let y=106;y<h-52;y+=104){
      c.beginPath();c.arc(29,y,10,0,2*Math.PI);c.fillStyle=ground;c.fill();
    }
    place(80,sq?104:130,-.05,()=>{
      path('M0 36 Q130 27 257 32',ground,43);
      type(year,0,0,139,brush,500,accent,275);
    });
    place(379,sq?89:120,.012,()=>{
      type('我的'+subject+'手账',0,0,86,bold,700,ink,550);
      path('M4 66 Q205 55 507 68 Q297 58 127 72',accent,4);
    });
    spark(947,54,48,ground);
    const tallyY=sq?226:277;
    if(names.length){
      place(550,tallyY,-.012,()=>{
        rect(-465,-35,930,70,ground);
        type(barText,0,0,46,hand,700,ink,882,'center');
      });
    }else{
      type('A year in stories',540,tallyY,53,brush,500,accent,800,'center');
    }
    const foot=h-77,base=foot-(additional?85:27),end=base-(months?(sq?142:198):0);
    const start=tallyY+(sq?52:76);
    if(names.length)montage(start,end);
    else figures(start+25,end-start-70);
    if(months)chart(end+37,base-51,accent,ink);
    if(additional){
      rect(101,base+6,878,42,tint);
      type(additional,540,base+28,32,hand,600,ink,864,'center');
    }
    type(names.length?cap+'  /  '+pad(names.length):'全年合计  /  '+total+' 项',80,foot,34,hand,600,ink,380);
    type(mark||'January   /   December',1000,foot,mark?26:35,mark?sans:brush,500,mark?marker:accent,530,'right');
  }
  function press(){
    rect(0,0,1080,h,white);
    const line=sq?221:276;
    rect(0,0,1080,line,accent);
    type(year,43,line*.5,line*.95,serif,700,ground,565);
    type('年度'+subject,1017,line*.39,74,serif,800,white,392,'right');
    type('THE ANNUAL ISSUE',1015,line*.74,29,mono,600,ground,375,'right');
    const band=sq?92:109;
    rect(52,line,976,band,ground);
    rect(52,line+band,976,3,ink);
    type(names.length?cap:'年终特刊',70,line+band/2,41,serif,800,ink,215);
    type(names.length?barText:'全年合计  '+total+' 项',1004,line+band/2,41,sans,600,ink,695,'right');
    const base=h-(additional?157:95),end=base-(months?(sq?146:214):12);
    const top=line+band+18;
    if(names.length){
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
        type(pad(i+1),x+8,y+section-35,26,mono,700,accent,41);
        type(r.title,x+60,y+section-36,32,serif,700,ink,width-65);
      });
    }else figures(top,end-top-35);
    if(months)chart(end+37,base-48,accent,ink);
    rect(52,base,976,3,ink);
    if(additional)type(additional,54,base+42,33,serif,600,ink,970);
    rect(0,h-77,1080,77,accent);
    type('VOL. '+year+'   /   01 – 12',53,h-38,26,mono,600,ground,437);
    type(mark||'A YEAR IN STORIES',1020,h-38,26,mono,600,white,480,'right');
  }
  if(collage)journal();else press();
  grain();
}
