'use strict';
// Shared by the two local readers. Only mood can use a genre as a proxy.
const filmFilters=(()=>{
  const moods={
    轻松一点:['喜剧','歌舞'],搞笑:['喜剧','喜剧片','搞笑','搞笑喜剧','爆笑','幽默','脱口秀'],
    温暖治愈:['家庭','亲情与家庭','成长'],想动脑:['思想实验','科幻','悬疑推理','悬疑'],
    慢下来:['纪录片','爱情'],想刺激:['动作','惊悚','灾难','恐怖'],想冒险:['冒险','探险'],
    想听故事:['剧情','传记','小说改编'],想涨知识:['纪录片','历史','传记','科普']
  };
  const styles=['喜剧','剧情','爱情','动作','悬疑','惊悚','恐怖','犯罪','冒险','奇幻','科幻','歌舞','纪录片'];
  const exclusions=['恐怖','惊悚','犯罪','战争','灾难','情色','鬼怪'];
  const ratings={
    G:'全年龄可看',PG:'建议家长指导','PG-13':'未满 13 岁慎选',
    R:'未满 17 岁须家长或成年监护人陪同','NC-17':'17 岁及以下不得入场'
  };
  const ratingOptions=[['family','亲子 G / PG'],...Object.keys(ratings).map(code=>[code,code]),
    ['unknown','分级未知']];
  const has=(tags,value)=>tags.includes(value)||tags.includes(value+'片');
  const ratingOf=r=>Object.hasOwn(ratings,r.usRating)?r.usRating:'';
  function accepts(r,tags,p){
    if(p.style&&!has(tags,p.style))return false;
    if(p.exclude.some(t=>has(tags,t)))return false;
    const code=ratingOf(r);
    if(p.rating==='family')return code==='G'||code==='PG';
    return !p.rating||(p.rating==='unknown'?!code:p.rating===code);
  }
  function label(r){
    const code=ratingOf(r);
    return code?'美国 '+code+' · '+ratings[code]:'美国分级未知';
  }
  return {moods,styles,exclusions,ratingOptions,accepts,label,ratingOf};
})();
