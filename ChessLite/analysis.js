// A worker belongs to one board. Never reuse a worker with an unfinished search.
const sessions = new Map();
function discard(id) {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  clearTimeout(s.timer);
  s.worker.terminate();
  if (s.reply) s.reply({error:'Analysis interrupted'});
}
function variation(fen, moves) {
  const game = new Chess(fen), text = [];
  for (const move of moves.slice(0,8)) {
    const m = game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});
    if (!m) break;
    text.push(m.san);
  }
  return {move:moves[0],reply:moves[1],san:text.join(' ')||moves[0]};
}
function analyze(job,reply) {
  const {id,fen,lines,depth,time}=job;
  if (sessions.get(id)?.reply) discard(id);
  let s=sessions.get(id);
  if (!s) {
    s={worker:new Worker('stockfish.js')};
    sessions.set(id,s);
  }
  clearTimeout(s.timer);
  s.reply=reply;
  const send=text=>s.worker.postMessage(text);
  const fail=()=>{
    if (sessions.get(id)!==s) return;
    const cb=s.reply;
    s.reply=null;
    discard(id);
    cb?.({error:'Stockfish failed to start or timed out'});
  };
  s.timer=setTimeout(fail,15000+time);
  const levels=new Map();
  let nodes=0;
  s.worker.onerror=fail;
  s.worker.onmessage=({data})=>{
    if (!s.reply || typeof data!=='string') return;
    if (data==='uciok') {
      send('setoption name Hash value 8');
      send('isready');
    } else if (data==='readyok') {
      s.ready=true;
      send('setoption name MultiPV value '+lines);
      send('position fen '+fen);
      send('go depth '+depth+' movetime '+time);
    } else if (data.startsWith('info ')) {
      const d=Number(data.match(/\bdepth (\d+)/)?.[1]);
      const rank=Number(data.match(/\bmultipv (\d+)/)?.[1]||1);
      const score=data.match(/\bscore (cp|mate) (-?\d+)/);
      const pv=data.split(' pv ')[1]?.trim().split(/\s+/);
      if (!d||!score||!pv?.length||rank>lines) return;
      nodes=Math.max(nodes,Number(data.match(/\bnodes (\d+)/)?.[1]||0));
      const v=Number(score[2]);
      const cp=score[1]==='cp'?Math.max(-28999,Math.min(28999,v)):Math.sign(v)*(30000-2*Math.abs(v));
      if (!levels.has(d)) levels.set(d,[]);
      levels.get(d)[rank-1]={score:fen.split(' ')[1]==='w'?cp:-cp,moves:pv};
    } else if (data.startsWith('bestmove ')) {
      const best=data.split(' ')[1];
      const candidates=[...levels].reverse().filter(([,rows])=>rows[0]?.moves[0]===best);
      const selected=candidates.find(([,rows])=>rows.filter(Boolean).length===lines)||candidates[0];
      clearTimeout(s.timer);
      s.reply=null;
      s.timer=setTimeout(()=>discard(id),20000);
      if (!selected) return reply({error:'No Stockfish evaluation. Increase the search time.'});
      const pv=selected[1].filter(Boolean).map(r=>({...variation(fen,r.moves),score:r.score}));
      reply({pv,depth:selected[0],nodes,done:true});
    }
  };
  send(s.ready?'isready':'uci');
}
chrome.runtime.onMessage.addListener((job,sender,reply)=>{
  if (job.target!=='stockfish'||sender.tab) return;
  if (job.cancel) {discard(job.id);reply({});return;}
  analyze(job,reply);
  return true;
});
