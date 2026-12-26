'use strict';

/* The season with the regulars. Every Saturday Ride counts: sprint points, plus 2 for finishing with
   the group. Your best ride of the week is that week's round; eight rounds make a season. The riders
   remember who beat them, and whoever leads wears the leader's jersey. Also the coffee stop after
   the ride. Nothing here touches the ride itself: ride.js asks for a setup and hands back a result. */
const ridgeSeason=(()=>{
  const key='ridge-saturday-season-v1', rounds=8;
  const el=id=>document.getElementById('cafe-'+id);
  function load(){
    try{const v=JSON.parse(localStorage.getItem(key));if(v?.version===1 && Array.isArray(v.rounds))return v;}catch{}
    return {version:1,season:1,rounds:[],past:[],revenge:null,beaten:{},rides:0};
  }
  let state=load();
  function save(){try{localStorage.setItem(key,JSON.stringify(state));window.ridgeAccount?.changed();}catch{}}
  // Monday-to-Sunday week, by the date on this device.
  function weekOf(date=new Date()){
    const day=new Date(date.getFullYear(),date.getMonth(),date.getDate());
    day.setDate(day.getDate()-(day.getDay()+6)%7);
    return day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0')+'-'+String(day.getDate()).padStart(2,'0');
  }
  function standings(list=state.rounds){
    const totals={};
    for(const round of list)for(const [name,points] of Object.entries(round.points))totals[name]=(totals[name] ?? 0)+points;
    // You win ties: you turned up.
    return Object.entries(totals).map(([name,points])=>({name,points})).sort((a,b)=>b.points-a.points || (b.name==='You')-(a.name==='You') || a.name.localeCompare(b.name));
  }
  const leader=()=>standings()[0]?.name ?? null;
  const first=name=>name==='You' ? 'You' : name.startsWith('Big Ray') ? 'Big Ray' : name.split(' ')[0];
  // What the next ride should know about the season so far.
  function setup(names){
    state=load();
    const table=standings(),top=table[0],revenge=names.includes(state.revenge) ? state.revenge : null;
    let greeting='';
    if(revenge)greeting=first(revenge)+' has been talking about your last sprint all week.';
    else if(top?.name==='You' && state.rounds.length)greeting='Look who’s wearing the leader’s jersey.';
    else if(top && state.rounds.length)greeting=first(top.name)+' leads the season by '+(top.points-(table.find(row=>row.name==='You')?.points ?? 0))+'.';
    return {leader:top && top.name!=='You' ? top.name : null,youLead:top?.name==='You',revenge,greeting};
  }
  /* result: {real, seconds, points, tally, stats, names, lastSprint}. A simulated ride gets its coffee
     but doesn't count. */
  function finish(result){
    const before=leader(),card={...result,counted:false,news:[]};
    const points={You:result.points+(result.stats.drops ? 0 : 2)};
    for(const name of result.names)points[name]=(result.tally[name]?.points ?? 0)+(result.tally[name]?.cracks>1 ? 0 : 2);
    card.today=Object.entries(points).map(([name,value])=>({name,points:value})).sort((a,b)=>b.points-a.points || (b.name==='You')-(a.name==='You'));
    if(result.real && result.seconds>=1200){
      card.counted=true;state.rides++;
      const week=weekOf(),old=state.rounds.find(round=>round.week===week);
      if(!old)state.rounds.push({week,at:Date.now(),points});
      else if(points.You>=old.points.You){old.points=points;old.at=Date.now();card.news.push('Better than your last ride this week, so this one counts.');}
      else card.news.push('Your earlier ride this week scored more, so that one stands.');
      // Who's cross with you? The best sprinter you beat in the last sprint you won.
      if(result.stats.wins){
        const loser=result.lastWon?.order?.find(name=>name!=='You');
        if(loser){state.revenge=loser;state.beaten[loser]=(state.beaten[loser] ?? 0)+1;card.news.push(first(loser)+' wants a rematch.');}
      }else if(state.revenge && result.revengeTaken){card.news.push(first(state.revenge)+' got you back.');state.revenge=null;}
      const now=leader();
      if(now==='You' && before!=='You')card.news.unshift('You take the leader’s jersey!');
      else if(before==='You' && now!=='You')card.news.unshift(first(now)+' takes the leader’s jersey off you.');
      card.round=state.rounds.length;
      card.table=standings();
      if(state.rounds.length>=rounds && !old){
        const table=standings(),you=table.findIndex(row=>row.name==='You')+1;
        state.past.unshift({season:state.season,champion:table[0].name,you,points:table.find(row=>row.name==='You').points,at:Date.now()});
        state.past.length=Math.min(state.past.length,12);
        card.champion=table[0].name;
        card.news.unshift(table[0].name==='You' ? 'SEASON CHAMPION! Eight rounds, and the jersey is yours.' : first(table[0].name)+' wins season '+state.season+'. You finished number '+you+'.');
        state.season++;state.rounds=[];
      }
      save();
    }else{
      card.table=standings();card.round=state.rounds.length;
      card.news.push(result.real ? 'Rides of 20 minutes or more count for the season.' : 'Practice ride: the season counts rides on your trainer.');
    }
    card.season=card.champion ? state.season-1 : state.season;
    card.awards=awards(card);
    return card;
  }

  // ---------- Awards and table talk ----------
  function awards({tally,stats,names,today}){
    const most=(field,list=names)=>list.reduce((best,name)=>(tally[name]?.[field] ?? 0)>(tally[best]?.[field] ?? 0) ? name : best,list[0]);
    const minutes=seconds=>seconds>=90 ? Math.round(seconds/60)+' min' : Math.round(seconds)+' s';
    const list=[],puller=most('front'),bot=tally[puller]?.front ?? 0;
    const front=stats.front>=bot && stats.front>30 ? ['You',stats.front] : [puller,bot];
    list.push(['Most Time on the Front',front[0],minutes(front[1])]);
    if(front[0]!=='You'){
      const lazy=names.reduce((best,name)=>(tally[name]?.front ?? 0)<(tally[best]?.front ?? 0) ? name : best,names.find(name=>name.startsWith('Pete')) ?? names[0]);
      list.push(stats.front<20 ? ['Wheelsucker of the Day','You',stats.front<1 ? 'Not one pull' : 'All of '+minutes(stats.front)] :
        ['Wheelsucker of the Day',lazy,'Again']);
    }else list.push(['Wheelsucker of the Day',names.find(name=>name.startsWith('Pete')) ?? names.at(-1),'To nobody’s surprise']);
    if(today[0].points>2)list.push(['King of the Sprints',today[0].name,today[0].points+' points']);
    const surger=most('surges');
    if(tally[surger]?.surges)list.push(['Can’t Hold a Steady Pace',surger,tally[surger].surges+(tally[surger].surges===1 ? ' surge' : ' surges')]);
    if(stats.gaps>1)list.push(['Gap Closer','You',stats.gaps+' gaps shut']);
    const cracked=most('cracks');
    if(tally[cracked]?.cracks)list.push(['Rubber Band Award',cracked,'Off the back and on again'+(tally[cracked].cracks===1 ? '' : ', '+tally[cracked].cracks+' times')]);
    if(stats.santa)list.push(['Santa Hunter','You','Caught him fair and square']);
    return list.slice(0,6);
  }
  function talk(card){
    const {stats,names,today}=card,have=name=>names.find(item=>item.startsWith(name)),lines=[];
    const say=(name,text)=>{const who=have(name);if(who && !lines.some(line=>line[0]===who))lines.push([who,text]);};
    const you=today.findIndex(row=>row.name==='You')+1;
    if(card.champion==='You')say('Big Ray','Champion buys the coffee. That’s the rule. I just made it.');
    if(stats.wins)say('Jen','Enjoy it. I’m not sleeping until I get that sprint back.');
    else if(you>1 && today[0].points>2)say('Jen','You went too early. Or too late. Definitely one of those.');
    if(stats.drops)say('Big Ray',stats.drops>1 ? 'We waited for you '+stats.drops+' times. Next round’s on you.' : 'You got dropped, you came back. That’s what counts.');
    else say('Big Ray','Solid ride. Nobody crashed, nobody cried.');
    if(stats.front>240)say('Pete','You pulled so long I nearly took a nap back there. Thank you.');
    else if(stats.front<30)say('Pete','I like your style. Never saw the front once.');
    if(stats.surges && stats.held===stats.surges)say('Mike','I attacked you '+(stats.surges===1 ? 'once' : stats.surges===2 ? 'twice' : stats.surges+' times')+' and you’re still here. Rude.');
    else if(stats.surges)say('Mike','What surges? That was a steady tempo.');
    if(stats.santa)say('Lisa','I’m telling my kids we chased Santa and they will not believe me.');
    if(stats.gaps>2)say('Tom','I didn’t let the wheel go. The wheel left me.');
    say('Joe','My computer says I burned nine muffins. I’ve ordered two.');
    say('Holly','Same time next week?');
    return lines.slice(0,4);
  }

  // ---------- The coffee stop ----------
  const node=(tag,text,cls)=>{const item=document.createElement(tag);if(text!=null)item.textContent=text;if(cls)item.className=cls;return item;};
  const colours=['#c2410c','#2563eb','#15803d','#b91c6b','#ca8a04','#6d28d9','#0e7490','#b91c1c'];
  function scene(festive){
    const bike=(x,c)=>'<g transform="translate('+x+' 150)" fill="none" stroke="'+c+'" stroke-width="3" stroke-linecap="round"><g stroke="#2b2f33" stroke-width="2.4"><circle cx="0" cy="22" r="15"/><circle cx="42" cy="22" r="15"/></g><path d="M0 22 12 0 34-1 17 22 0 22M12 0 17 22M34-1 42 22M9-5h9M32-8l5-1"/></g>';
    const rider=(x,c,skin,hat)=>'<g transform="translate('+x+' 118)"><path d="M-15 44c0-22 6-30 15-30s15 8 15 30z" fill="'+c+'"/><circle r="10.5" cy="1" fill="'+skin+'"/>'+
      (hat ? '<path d="M-11-3c1-12 9-17 16-15l7 9-3 1-3-5 4 10z" fill="#c4161c"/><rect x="-13" y="-6" width="25" height="5.5" rx="2.7" fill="#fff"/><circle cx="13" cy="-9" r="3.4" fill="#fff"/>' :
        '<path d="M-11-1c0-13 22-13 22 0z" fill="#eef1ea"/><path d="M-6-9v7M0-11v9M6-9v7" stroke="#7b8580" stroke-width="1.6"/>')+
      '<path d="M12 30l9-5" stroke="'+skin+'" stroke-width="5" stroke-linecap="round"/><path d="M19 17h9v8a3 3 0 0 1-3 3h-3a3 3 0 0 1-3-3z" fill="#fff"/><path d="M22 14c-2-3 2-4 0-7" fill="none" stroke="#ffffffaa" stroke-width="1.6"/></g>';
    const awning=Array.from({length:12},(_,i)=>'<path d="M'+(60+i*30)+' 34h30v16a15 9 0 0 1-30 0z" fill="'+(i%2 ? '#fff7ea' : '#c2452d')+'"/>').join('');
    const lights=festive ? Array.from({length:15},(_,i)=>'<circle cx="'+(66+i*25)+'" cy="'+(33+Math.sin(i*1.3)*2)+'" r="3.2" fill="'+['#ffd34d','#ff6b5e','#63d471','#6cb8ff'][i%4]+'"/>').join('') : '';
    return '<svg viewBox="0 0 480 200" role="img" aria-label="The group outside the coffee shop, bikes against the wall"><rect width="480" height="200" fill="#9ed0e8"/>'+
      '<circle cx="420" cy="34" r="17" fill="#ffe08a"/><path d="M0 172h480v28H0z" fill="#b9b2a4"/><rect x="50" y="20" width="380" height="152" fill="#e9d9bd"/><rect x="50" y="12" width="380" height="16" fill="#7a4a33"/>'+
      '<rect x="82" y="58" width="120" height="66" rx="3" fill="#34515e"/><rect x="286" y="58" width="112" height="66" rx="3" fill="#34515e"/><rect x="218" y="60" width="52" height="112" fill="#5d3a28"/><rect x="225" y="68" width="38" height="50" fill="#6f95a3"/>'+
      '<path d="M88 64l28 54M150 60l26 60M300 62l30 58" stroke="#ffffff22" stroke-width="8"/>'+awning+lights+
      '<g fill="#fff7ea" font-family="Georgia,serif" font-weight="700" text-anchor="middle"><text x="240" y="24.5" font-size="11" letter-spacing="3">THE REGROUP · COFFEE</text></g>'+
      bike(16,'#c2452d')+bike(422,'#2f6fb5')+
      rider(108,colours[0],'#c79672',festive)+rider(160,colours[2],'#8d5940',festive)+rider(330,colours[3],'#e0ac83',festive)+rider(378,colours[1],'#ae7858',festive)+
      '<rect x="84" y="156" width="104" height="6" rx="3" fill="#6b4a35"/><path d="M136 162v26" stroke="#6b4a35" stroke-width="5"/><rect x="304" y="156" width="104" height="6" rx="3" fill="#6b4a35"/><path d="M356 162v26" stroke="#6b4a35" stroke-width="5"/></svg>';
  }
  function table(rows,limit=6){
    const list=node('ol',null,'cafe-table'),you=rows.findIndex(row=>row.name==='You');
    rows.forEach((row,i)=>{
      if(i>=limit && i!==you)return;
      const item=node('li');item.value=i+1;
      if(row.name==='You')item.className='you';
      item.append(node('span',(i+1)+'. '+row.name),node('b',row.points+' pts'));
      list.append(item);
    });
    return list;
  }
  function open(card,{festive=false,replay=null}={}){
    const dialog=el('dialog');
    el('scene').innerHTML=scene(festive);
    el('title').textContent=card.champion==='You' ? 'Season champion!' : card.today[0].name==='You' && card.today[0].points>2 ? 'You won the day!' : 'Coffee stop';
    el('news').replaceChildren(...card.news.map(text=>node('p',text)));
    el('awards').replaceChildren(...card.awards.map(([title,name,why])=>{
      const item=node('div',null,name==='You' ? 'you' : '');
      item.append(node('small',title),node('strong',name),node('span',why));return item;
    }));
    el('talk').replaceChildren(...talk(card).map(([name,text])=>{const line=node('p');line.append(node('b',first(name)),node('span',text));return line;}));
    const columns=[['Today',card.today]];
    if(card.table?.length)columns.push(['Season '+card.season+' · round '+Math.max(1,card.round)+' of '+rounds,card.table]);
    el('tables').replaceChildren(...columns.map(([title,rows])=>{const box=node('section');box.append(node('h3',title),table(rows));return box;}));
    el('replay').hidden=!replay;
    el('replay').onclick=()=>replay?.(dialog);
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  return {setup,finish,open,standings,leader,rounds,weekOf,get state(){return state;}};
})();
