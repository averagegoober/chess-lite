const defaults={enabled:true,depth:18,time:500,lines:3,arrows:true,bar:true,reply:false,color:'#23ba96'};
const $=id=>document.getElementById(id);
function refresh(){
  for(const key in defaults) $(key).disabled=key!=='enabled'&&(!$('enabled').checked||(['reply','color'].includes(key)&&!$('arrows').checked));
  $('limit').value=$('depth').value;
}
function show(values){
  for(const [key,value] of Object.entries(values)) $(key)[typeof value==='boolean'?'checked':'value']=value;
  refresh();
}
async function status(){
  let state='Open a position on Chess.com or Lichess';
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    const msg=await chrome.tabs.sendMessage(tab.id,{type:'status'});
    if(msg.status!=='Idle')state=msg.status;
  }catch{}
  $('status').textContent=$('enabled').checked?state:'Analysis paused';
}
chrome.storage.local.get(defaults).then(show);
for(const [key,value] of Object.entries(defaults)){
  $(key).onchange=async()=>{
    const next=typeof value==='boolean'?$(key).checked:typeof value==='number'?Number($(key).value):$(key).value;
    refresh();await chrome.storage.local.set({[key]:next});status();
  };
}
$('depth').oninput=refresh;
$('reset').onclick=async()=>{show(defaults);await chrome.storage.local.set(defaults);status();};
status();setInterval(status,1200);
