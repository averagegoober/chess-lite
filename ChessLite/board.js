(() => {
  const prefs={enabled:true,depth:18,time:500,lines:3,arrows:true,bar:true,reply:false,color:'#23ba96'};
  let board,root,flip,port,observer,layout,token=0,timer,host,ui,grid='',fen='',start='',moves=[],result,side='?',status='Idle',drag;
  const $=id=>ui.getElementById(id);
  const files='abcdefgh';
  const names={pawn:'p',knight:'n',bishop:'b',rook:'r',queen:'q',king:'k'};
  function index(el,rect) {
    if (board.localName!=='cg-board') {
      const m=String(el.className).match(/\bsquare-([1-8])([1-8])\b/);
      return m ? (8-Number(m[2]))*8+Number(m[1])-1 : -1;
    }
    const r=el.getBoundingClientRect();
    const x=Math.round((r.left-rect.left)*8/rect.width),y=Math.round((r.top-rect.top)*8/rect.height);
    if (x<0||x>7||y<0||y>7) return -1;
    return flip?63-y*8-x:y*8+x;
  }
  function scan() {
    if (!board?.isConnected || document.hidden || !prefs.enabled) return;
    const rect=board.getBoundingClientRect();
    if (!rect.width) return;
    flip=!!board.closest('.flipped,.orientation-black,[flipped]');
    place();
    const squares=Array(64).fill('.');
    const lichess=board.localName==='cg-board';
    const pieces=root.querySelectorAll(lichess?'piece:not(.ghost)':'.piece:not(.ghost)');
    for (const el of pieces) {
      if (el.matches('.dragging,.anim,.animating')) {schedule();return;}
      let p;
      if (lichess) {
        const type=Object.keys(names).find(k=>el.classList.contains(k));
        if (!type) continue;
        p=names[type];
        if (el.classList.contains('white')) p=p.toUpperCase();
      } else {
        const m=String(el.className).match(/\b([wb])([pnbrqk])\b/);
        if (!m) continue;
        p=m[1]==='w'?m[2].toUpperCase():m[2];
      }
      const i=index(el,rect);
      if (i<0||squares[i]!=='.') return;
      squares[i]=p;
    }
    const next=squares.join('');
    if (!next.includes('K')||!next.includes('k')) return;
    if (grid===next && port) { paint();return; }
    grid=next;
    let turn=side;
    if (turn==='?') {
      const marked=Array.from(root.querySelectorAll(lichess?'square.last-move':'.highlight'),el=>squares[index(el,rect)]).filter(p=>p&&p!=='.');
      if (marked.length===1) turn=marked[0]===marked[0].toUpperCase()?'b':'w';
    }
    if (!port) {
      const p=chrome.runtime.connect({name:'lite'});
      port=p;
      p.onMessage.addListener(msg=>{if (p===port&&msg.token===token) receive(msg);});
      p.onDisconnect.addListener(()=>{
        if (port!==p) return;
        port=null;status='Reconnecting';
        if (chrome.runtime?.id) schedule();else release();
      });
    }
    result=null; paint();status='Analyzing';
    $('state').textContent=status;
    port.postMessage({...prefs,grid,turn,previous:fen,token:++token});
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(scan,170);}
  function receive(m) {
    if (m.error) {status=m.error;$('state').textContent=status;return;}
    if (m.fen) {
      if (m.san) moves.push(m.san);
      else if (m.fen!==fen) {moves=[];start=m.fen;}
      fen=m.fen;
      $('side').textContent=fen.split(' ')[1]==='w'?'White to move':'Black to move';
      $('opening').textContent=m.opening||'Position analysis';
      $('history').textContent=moves.slice(-8).join(' ');
      if (m.status) {status=m.status;$('state').textContent=status;}
      return;
    }
    result=m;status=m.done?'Ready':'Analyzing';
    $('state').textContent='Depth '+m.depth+'  ·  '+m.nodes.toLocaleString()+' nodes'+(m.done?'':' …');
    paint();
  }
  function score(cp) {
    if (Math.abs(cp)>29000) return (cp<0?'−':'')+'M'+Math.ceil((30000-Math.abs(cp))/2);
    return (cp>0?'+':'')+(cp/100).toFixed(2);
  }
  function paint() {
    if (!ui) return;
    const rows=$('rows'),svg=$('svg');
    rows.replaceChildren();svg.replaceChildren();
    $('bar').hidden=!prefs.bar||!result?.pv.length;
    if (!result?.pv.length) return;
    $('white').style.height=(50+48*Math.tanh(result.pv[0].score/470))+'%';
    $('bar').style.transform=flip?'rotate(180deg)':'';
    for (const [i,p] of result.pv.entries()){
      const line=document.createElement('div'),v=document.createElement('b'),san=document.createElement('span');
      v.textContent=score(p.score);san.textContent=p.san;line.append(v,san);rows.append(line);
      if (prefs.arrows) arrow(p.move,i?'#78a6ff':prefs.color,i?0.55:0.94);
      if (!i&&prefs.arrows&&prefs.reply&&p.reply) arrow(p.reply,'#fa7666',0.72);
    }
  }
  function arrow(move,color,opacity) {
    const point=sq=>{
      let x=files.indexOf(sq[0])+0.5,y=8.5-Number(sq[1]);
      return flip?[8-x,8-y]:[x,y];
    };
    const [x,y]=point(move),[a,b]=point(move.slice(2));
    const l=Math.hypot(a-x,b-y),angle=Math.atan2(b-y,a-x)*180/Math.PI;
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d','M0 -.075 H'+(l-.42)+' V-.21 L'+l+' 0 L'+(l-.42)+' .21 V.075 H0 Z');
    path.setAttribute('transform','translate('+x+' '+y+') rotate('+angle+')');
    path.setAttribute('fill',color);path.setAttribute('opacity',opacity);
    $('svg').append(path);
  }
  function exportGame(){
    if(!start) return;
    const parts=start.split(' ');let black=parts[1]==='b',num=Number(parts[5]);
    const text=moves.map((mv,i)=>{
      const prefix=black?(i===0?num+'... ':''):num+'. ';
      if(black) ++num;
      black=!black;return prefix+mv;
    }).join(' ');
    const pgn='[Event "Chess Lite"]\n[SetUp "1"]\n[FEN "'+start+'"]\n[Result "*"]\n\n'+text+' *\n';
    const a=document.createElement('a');a.download='analysis.pgn';a.href=URL.createObjectURL(new Blob([pgn],{type:'application/x-chess-pgn'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }
  function mount(){
    host=document.createElement('div');
    host.style.cssText='all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483600';
    ui=host.attachShadow({mode:'closed'});
    ui.innerHTML=`<style>
    *{box-sizing:border-box} #layer{position:absolute}svg{width:100%;height:100%}
    #bar{position:absolute;right:100%;top:0;width:8px;height:100%;background:#1e2938;border:1px solid #8894a0;border-radius:5px;overflow:hidden}
    #white{background:white;width:100%;position:absolute;bottom:0;transition:height .18s}
    aside{position:absolute;width:min(256px,96vw);font:13px/1.45 'Segoe UI',sans-serif;color:#eef6fa;background:#121e28;border:1px solid #344451;border-radius:14px;box-shadow:0 8px 32px #0003;pointer-events:auto;overflow:hidden}
    header,footer,#rows div{display:flex;align-items:center;gap:8px}header{padding:10px 14px;background:#1b2b36;font-weight:650;cursor:move;touch-action:none;user-select:none}
    header span{flex:1}button{font:inherit;color:#7de5c9;border:none;background:none;cursor:pointer;padding:2px 4px}
    #opening{font-weight:600;margin-bottom:6px}main{padding:12px 14px}#rows div{padding:6px 0;border-top:1px solid #ffffff12}#rows span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    b{color:#80e8cf;min-width:44px;font-variant-numeric:tabular-nums}footer{justify-content:space-between;margin-top:6px}#state,#history{color:#acbfcc;font-size:11px}
    </style><div id="layer"><svg id="svg" viewBox="0 0 8 8"></svg><div hidden id="bar"><div id="white"></div></div></div>
    <aside id="panel"><header id="handle">♞ Stockfish 18<span></span><button id="fold" aria-label="Collapse or expand">−</button></header>
    <main id="main"><div id="opening">Position analysis</div><div id="rows"></div><div id="history"></div>
    <footer><button id="side" title="Correct the side to move">Turn</button><button id="pgn" title="Download recorded moves">PGN ↓</button></footer><div id="state">Reading board…</div></main></aside>`;
    document.body.append(host);
    $('side').onclick=()=>{side=fen.split(' ')[1]==='w'?'b':'w';grid=fen='';scan();side='?';};
    $('pgn').onclick=exportGame;
    $('fold').onclick=()=>{$('main').hidden=!$('main').hidden;$('fold').textContent=$('main').hidden?'+':'−';place();};
    const handle=$('handle');
    handle.onpointerdown=e=>{
      if(e.target.closest('button')) return;
      const r=$('panel').getBoundingClientRect();
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove=ev=>{drag=[r.left+ev.clientX-e.clientX,r.top+ev.clientY-e.clientY];place();};
      handle.onlostpointercapture=()=>handle.onpointermove=null;
    };
  }
  function place(){
    if(!board||!ui) return;
    const r=board.getBoundingClientRect(),p=$('panel');
    Object.assign($('layer').style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
    const x=r.right+p.offsetWidth+16<=innerWidth?r.right+12:r.left-p.offsetWidth-12;
    p.style.left=Math.max(4,Math.min(innerWidth-p.offsetWidth-4,drag?.[0]??x))+'px';
    p.style.top=Math.max(4,Math.min(innerHeight-p.offsetHeight-4,drag?.[1]??r.top))+'px';
  }
  function release(){
    clearTimeout(timer);observer?.disconnect();layout?.disconnect();
    const old=port;port=null;old?.disconnect();host?.remove();host=ui=board=root=result=null;grid='';status='Idle';
  }
  let lastBoard;
  function find(){
    if(!chrome.runtime?.id){release();clearInterval(poll);return;}
    if(document.hidden||!prefs.enabled){if(board)release();return;}
    const el=document.querySelector('wc-chess-board,chess-board,cg-board')||document.querySelector('.board:has(.piece)');
    if(el===board&&el){const f=!!el.closest('.flipped,.orientation-black,[flipped]');if(f!==flip)schedule();return;}
    if(board)release();
    if(!el)return;
    if(el!==lastBoard){moves=[];fen=start='';drag=null;}
    lastBoard=board=el;root=el.shadowRoot||el;
    mount();
    observer=new MutationObserver(schedule);
    observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','transform']});
    layout=new ResizeObserver(()=>{place();schedule();});layout.observe(board);schedule();
  }
  let poll;
  chrome.runtime.onMessage.addListener((m,_,reply)=>{if(m.type==='status')reply({status});});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    for(const k of Object.keys(prefs))if(changes[k])prefs[k]=changes[k].newValue;
    if(!prefs.enabled){release();return;}
    if(['lines','depth','time'].some(k=>changes[k]))grid='';
    find();if(board)scan();
  });
  addEventListener('scroll',place,{passive:true,capture:true});addEventListener('resize',place);
  document.addEventListener('visibilitychange',find);
  chrome.storage.local.get(prefs).then(saved=>{Object.assign(prefs,saved);poll=setInterval(find,1600);find();});
})();
