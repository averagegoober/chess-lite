// One Wasm instance per extension worker. Each port owns a cancelable search.
const encoder = new TextEncoder(), decoder = new TextDecoder();
let wasm, output, book, loading;
async function unpack(name) {
  const response = await fetch(chrome.runtime.getURL(name));
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip')));
}
function load() {
  return loading ??= Promise.all([
    unpack('engine.bin').then(r => r.arrayBuffer()).then(bytes =>
      WebAssembly.instantiate(bytes, {host:{
        now: () => performance.now(),
        emit: (ptr, size) => { output = decoder.decode(new Uint8Array(wasm.memory.buffer,ptr,size)); }
      }})).then(r => {wasm = r.instance.exports;}),
    unpack('openings.bin').then(r => r.json()).then(data => {
      book = new Map(Object.entries(data).map(([key,v]) => [key.split(' ').slice(0,2).join(' '),v.eco+' · '+v.name]));
    })
  ]).catch(e => {loading = null; throw e;});
}
function call(method, data, ...args) {
  const bytes = encoder.encode(data);
  if (bytes.length > 256) return '';
  new Uint8Array(wasm.memory.buffer,wasm.buffer(),bytes.length).set(bytes);
  output = '';
  wasm[method](bytes.length,...args);
  return output;
}
let opening;
async function ensureDocument(){
  if (opening) return opening;
  opening=(async()=>{
    const docs=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
    if (!docs.length) {
      await chrome.offscreen.createDocument({
        url:'offscreen.html',reasons:['WORKERS'],
        justification:'Run the bundled Stockfish WebAssembly worker for local board analysis.'
      });
    }
  })();
  try { await opening; } finally {opening=null;}
}
const cache=new Map();
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='lite')return;
  const id=crypto.randomUUID();
  let seq=0,busy=false;
  function cancel(){
    chrome.runtime.sendMessage({target:'stockfish',id,cancel:true}).catch(()=>{});
    busy=false;
  }
  port.onDisconnect.addListener(()=>{++seq;cancel();});
  port.onMessage.addListener(async request=>{
    const serial=++seq;
    if(busy)cancel();
    const send=data=>{if(serial===seq)port.postMessage({...data,token:request.token});};
    try{
      await load();
      if(serial!==seq)return;
      const [fen,san,status]=call('resolve',[request.grid,request.turn,request.previous].join('|')).split('|');
      if(!fen)return send({error:'Waiting for a valid board'});
      send({fen,san,status,opening:book.get(fen.split(' ').slice(0,2).join(' '))});
      if(status)return;
      const {lines,depth,time}=request;
      const key=[fen,lines,depth,time].join(':');
      if(cache.has(key))return send(cache.get(key));
      await ensureDocument();
      if(serial!==seq)return;
      busy=true;
      const result=await chrome.runtime.sendMessage({target:'stockfish',id,fen,lines,depth,time});
      if(serial!==seq)return;
      if(result?.done){
        if(cache.size>=64)cache.delete(cache.keys().next().value);
        cache.set(key,result);
      }
      send(result||{error:'Stockfish unavailable'});
    }catch(error){console.error(error);send({error:'Stockfish unavailable'});}
    finally{if(serial===seq)busy=false;}
  });
});

