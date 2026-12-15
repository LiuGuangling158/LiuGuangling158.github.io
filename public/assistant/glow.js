(()=>{
const $=s=>document.querySelector('#glow '+s), pet=$('#pet'),desk=$('#desk'),pick=$('#pick'),input=$('textarea'),reply=$('#reply'),note=$('#notice'),body=document.querySelector('.prose-blog');
const {api,clientId}=window.glowConfig||{}, localLogin=window.glowConfig?.local===true&&location.hostname==='127.0.0.1', ready=!!(api&&(clientId||localLogin)),store=sessionStorage;
let quote='',context='',last='',timer,busy=false,drag,moved=false;
const quiet=matchMedia('(prefers-reduced-motion: reduce)');
const motion=(node,frames,ms)=>!quiet.matches&&node.animate(frames,{duration:ms,easing:'cubic-bezier(.23,.83,.26,1)'});
const labels=['待机','阅读','思考','回答','开心','睡觉'];
function pose(n){
 clearTimeout(timer);
 $('span').style.backgroundPosition=(n%3*50)+'% '+(n>2?100:0)+'%';
 $('.portrait').style.setProperty('--face',(-17-74*(n%3))+'px '+(n===5?-78:n>2?-73:1)+'px');
 if(pet.dataset.pose!==String(n)&&!desk.hidden){
  motion(pet,[{transform:'translateY(0)'},{transform:'translateY(-8px) rotate(-4deg)'},{transform:'none'}],360);
  motion($('.portrait'),[{transform:'scale(.86)'},{transform:'scale(1.08)'},{transform:'none'}],310)
 }
 pet.dataset.pose=n;
 pet.title='小流光 · '+labels[n];
 if(desk.hidden&&n!==5)timer=setTimeout(()=>pose(5),45000);
}
function place(x,y){
 pet.style.left=Math.max(0,Math.min(innerWidth-pet.offsetWidth,x))+'px';
 pet.style.top=Math.max(0,Math.min(innerHeight-pet.offsetHeight,y))+'px';
}
pet.onpointerdown=e=>{
 if(e.button!==0||!desk.hidden)return;
 const rect=pet.getBoundingClientRect();moved=false;
 drag={x:e.clientX,y:e.clientY,left:rect.left,top:rect.top};pet.setPointerCapture(e.pointerId);
};
pet.onpointermove=e=>{
 if(!drag)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(Math.hypot(dx,dy)>5)moved=true;
 if(moved)place(drag.left+dx,drag.top+dy);
};
pet.onpointerup=pet.onpointercancel=()=>{drag=null};
function dock(){
 if(innerWidth>720)desk.style.right='136px';else desk.style.right='';
 pet.style.left=pet.style.top='';
}
window.addEventListener('resize',dock);
function capture(){
 const blocks=[...body.querySelectorAll('h2,h3,p,pre,li,table')];
 const index=blocks.findIndex(b=>b.getBoundingClientRect().bottom>innerHeight*.25);
 const part=blocks.slice(Math.max(index,0),Math.max(index,0)+6).map(b=>b.innerText).join('\n');
 context=(quote||part||body.innerText).slice(0,3000);
 $('#source').textContent=(quote?'选中 · ':'正在读 · ')+context;
 $('#source').setAttribute('aria-expanded','false');
 $('#clearQuote').hidden=!quote;
}

$('#source').onclick=()=>{const b=$('#source');b.setAttribute('aria-expanded',String(b.getAttribute('aria-expanded')!=='true'))};
const isKube=/Kubernetes/i.test(document.title);
let closing,topic='',attempt=0;
function refresh(){
 const signed=ready&&store.glowKey;
 $('#identity').textContent=busy?'正在想你的问题…':!ready?'陪你读笔记 · 本地演示':signed?'已登录 · DeepSeek Flash':'访客模式';
 $('#auth').hidden=!ready;
 $('#auth').textContent=signed?'退出':localLogin?'本机登录':'GitHub 登录';
 for(const id of ['#auth','#quiz','#explain','#more','#clearQuote'])$(id).disabled=busy;
 $('#send').disabled=busy||!input.value.trim()||(ready&&!signed);
 note.textContent=!ready?'本地示例 · 试试问「Pod 是什么？」':signed?'发送时会附带引用和上一轮问答给 DeepSeek':'登录并获得授权后才能提问';
}
function bubble(text,mine=false){
 const node=document.createElement('div');
 node.className='msg'+(mine?' mine':'');node.textContent=text;
 reply.append(node);reply.scrollTop=reply.scrollHeight;return node
}
function open(){
 closing?.cancel();closing=null;
 const first=desk.hidden;desk.hidden=false;pick.hidden=true;pet.setAttribute('aria-expanded','true');dock();capture();refresh();
 if(first)motion(desk,[{opacity:0,transform:'translateY(16px) scale(.87)'},{opacity:1,transform:'none'}],310);
 if(!busy)pose(1);
 if(!reply.childElementCount){
  bubble(isKube?'读到 Kubernetes 啦。你想先理清 Pod 和 Deployment 的关系，还是做一道端口映射题？':'读到哪儿卡住了？选中一段笔记，我们一起拆开看。');
 }
 reply.scrollTop=reply.scrollHeight
}
function close(){
 if(closing)return;
 const finish=()=>{desk.hidden=true;closing=null;pet.setAttribute('aria-expanded','false');pose(0);pet.focus({preventScroll:true})};
 closing=motion(desk,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(14px) scale(.9)'}],170);
 if(closing)closing.onfinish=finish;else finish()
}
pet.onclick=e=>{if(moved&&e.detail){moved=false;return}desk.hidden?open():close()};
$('#closeDesk').onclick=close;
document.addEventListener('keydown',e=>{if(e.key==='Escape'){pick.hidden=true;if(!desk.hidden)close()}});
window.addEventListener('scroll',()=>{pick.hidden=true;if(desk.hidden&&!busy)pose(1)},{passive:true});
let selected='';
document.addEventListener('selectionchange',()=>{
 const s=getSelection();
 pick.hidden=true;
 if(!s?.rangeCount||s.isCollapsed||!body.contains(s.getRangeAt(0).commonAncestorContainer))return;
 selected=s.toString().trim().slice(0,3000);if(!selected)return;
 const r=s.getRangeAt(0).getBoundingClientRect();
 pick.style.left=Math.max(6,Math.min(innerWidth-112,r.left))+'px';
 pick.style.top=Math.max(6,Math.min(innerHeight-48,r.top<55?r.bottom+4:r.top-45))+'px';
 pick.hidden=false
});
pick.onpointerdown=e=>e.preventDefault();

pick.onclick=()=>{if(busy)return;quote=selected;last='';topic='';open();bubble('这段已经选好了。想弄懂哪一句？');input.focus()};
$('#clearQuote').onclick=()=>{quote='';last='';topic='';capture();pose(1)};
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
async function post(path,data){
 return fetch(api+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+store.glowKey},body:JSON.stringify(data),signal:AbortSignal.timeout(55000)})
}
$('#auth').onclick=async()=>{
 if(!ready)return;
 if(store.glowKey){
  try{const request=post('/logout',{});store.removeItem('glowKey');last='';reply.replaceChildren();bubble('已退出登录。');refresh();await request}catch{note.textContent='已清除本机登录，远程会话可能尚未撤销。'}return
 }
 if(localLogin){
  const code=prompt('请输入小流光启动窗口中的一次性登录码。');
  if(!code)return;
  try{
   const res=await fetch(api+'/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:code.trim()})});
   if(!res.ok)throw Error();
   store.glowKey=(await res.json()).key;refresh();bubble('已登录。现在可以问我这篇笔记里的问题了。');
  }catch{bubble('登录码错误或已过期，请查看启动窗口。')}
  return
 }
 const state=random(),verifier=random();
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
 const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 store.glowPending=JSON.stringify({state,verifier,url:location.href,at:Date.now()});
 store.glowDraft=JSON.stringify({quote,question:input.value,context,y:scrollY});
 location.assign('https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:clientId,redirect_uri:location.origin+'/assistant/return/',state,code_challenge:challenge,code_challenge_method:'S256'}))
};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function local(q,action){
 if(action==='quiz'||/考考|出题|练习/.test(q)){
  topic='port';attempt=1;
  return ['执行这条命令后，浏览器该访问本机的哪个端口？\n\nkubectl port-forward svc/web-svc 9090:8080',['8080','9090']]
 }
 if(attempt&&/^(8080|9090)$/.test(q)){
  if(q==='9090'){attempt=0;return ['答对了！打开 http://localhost:9090，请求就会被转发到服务对应的后端。',null,4]}
  return ['8080 是 Service 的端口。冒号左边留给本机，再选一次？',['9090','看解析']]
 }
 attempt=0;
 const sample=action==='more'||/例子|举例/.test(q);
 const key=action==='explain'?quote||context:q;
 if(!sample){
  if(/port-forward|端口|解析|8080|9090/i.test(key))topic='port';
  else if(/deployment|副本/i.test(key))topic='deployment';
  else if(/pod/i.test(key))topic='pod';
  else if(/service/i.test(key))topic='service';
  else if(/namespace/i.test(key))topic='namespace';
  else if(action==='explain'&&isKube&&!quote)topic='pod';
  else return ['这条问题需要接入模型后才能细讲。现在可以试试下面两个本地示例。',['Pod 是什么？','考考我']]
 }
 const examples={
  port:['冒号左边是本机端口，右边是 Service 的端口。两个数字可以不同，只要右边能对应服务声明的端口。','如果本机的 8080 已经被占用，可以改用 9090:8080。浏览器访问 localhost:9090，服务端口仍然是 8080。'],
  pod:['Pod 是 Kubernetes 调度的最小单位。一个 Pod 可以运行多个容器，它们共享网络，可以通过 localhost 互相访问。','比如一个容器运行网站，另一个容器负责更新静态页面。把它们放进同一个 Pod，挂载同一个卷，就能共享页面文件。'],
  deployment:['Pod 负责运行容器。Deployment 通过 ReplicaSet 维持你希望运行的 Pod 数量，还能管理版本更新。','把副本数设成 3。一个 Pod 被删除后，ReplicaSet 会创建一个新的 Pod 来补足数量。新 Pod 的名字和 IP 都可能变化。'],
  service:['Pod 重建后 IP 可能改变。Service 给客户端提供稳定的访问入口，通常用标签选择后端 Pod。','同一命名空间里的客户端可以访问 web-svc:8080，不需要逐个记录后端 Pod 的 IP。'],
  namespace:['Namespace 给集群里的资源划分命名范围。查找 Pod 时，记得指定它所在的命名空间。','要看 study 里的 Pod，运行 kubectl get pods -n study。默认命名空间里没看到它，并不代表它没有运行。']
 };
 return [examples[topic||'pod'][Number(sample)]]
}
function size(){input.style.height='auto';input.style.height=Math.min(86,input.scrollHeight)+'px';refresh()}
async function ask(action='',chosen=''){
 const prompts={explain:'解释这段笔记',quiz:'考考我，先别告诉我答案。',more:'能举个具体例子吗？'};
 const question=chosen||prompts[action]||input.value.trim();
 if(!question||busy)return;
 if(ready&&(!store.glowKey||action)){input.value=question;size();input.focus();return}
 if(!action&&!chosen){input.value='';size()}
 reply.querySelectorAll('button').forEach(b=>b.disabled=true);
 busy=true;refresh();pose(2);bubble(question,true);
 const wait=bubble('');wait.classList.add('dots');wait.setAttribute('aria-label','思考中');
 wait.append(...Array.from({length:3},()=>document.createElement('i')));
 try{
  let answer,buttons,state;
  if(!ready){await pause(quiet.matches?0:580);[answer,buttons,state]=local(question,action)}
  else{
   const res=await post('/ask',{question,context:[document.title.slice(0,160),context,last].join('\n').slice(0,5000)});
   if(res.status===401||res.status===403)store.removeItem('glowKey');
   if(!res.ok)throw Error(({401:'登录已过期，请重新登录。',403:'账号未获授权。',429:'已达到每分钟或每日上限。',503:'服务尚未配置。'})[res.status]||'请求未完成，请稍后再试。');
   answer=(await res.json()).text;
  }
  last=question+'\n'+answer.slice(0,900);
  wait.remove();pose(state||3);const msg=bubble('');
  const chars=Array.from(answer),step=Math.max(2,Math.ceil(chars.length/50));
  let skip=quiet.matches;
  msg.onclick=()=>skip=true;
  $('#identity').textContent='正在回答…';
  for(let n=0;n<chars.length;){
   const follow=reply.scrollHeight-reply.scrollTop-reply.clientHeight<40;
   n=skip||desk.hidden?chars.length:n+step;msg.textContent=chars.slice(0,n).join('');
   if(follow)reply.scrollTop=reply.scrollHeight;
   if(n<chars.length)await pause(24)
  }
  msg.onclick=null;
  if(buttons){
   msg.append(document.createElement('br'));
   for(const label of buttons){const b=document.createElement('button');b.textContent=label;b.onclick=()=>ask('',label);msg.append(b)}
   reply.scrollTop=reply.scrollHeight
  }
  if(state===4)motion(msg,[{transform:'scale(.93)'},{transform:'scale(1.035)'},{transform:'scale(1)'}],350);
 }catch(e){wait.remove();bubble(e.message);if(!input.value)input.value=question;pose(0)}
 finally{busy=false;size()}
}
$('#send').onclick=()=>ask();
input.oninput=()=>{size();if(!busy)pose(input.value?2:1)};
input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask()}};
for(const action of ['explain','quiz','more'])$('#'+action).onclick=()=>ask(action);
pose(0);
if(store.glowReturn){
 const draft=JSON.parse(store.glowDraft||'{}');quote=draft.quote||'';input.value=draft.question||'';
 scrollTo(0,draft.y||0);open();bubble(store.glowReturn);size();
 store.removeItem('glowReturn');store.removeItem('glowDraft')
}
})();
