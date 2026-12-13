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
