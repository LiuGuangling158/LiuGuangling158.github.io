(()=>{
const $=s=>document.querySelector('#glow '+s), pet=$('#pet'),desk=$('#desk'),pick=$('#pick'),input=$('textarea'),reply=$('#reply'),note=$('#notice'),body=document.querySelector('.prose-blog, .manual article');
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
const home=document.getElementById('home-guide');
const opsIndex=!!document.querySelector('.ops #ops-search');
const opsDoc=!!document.querySelector('.manual article');
const directoryPage=home||opsIndex;
const ops=JSON.parse(document.getElementById('glow').dataset.ops);
const groups=[...new Set(ops.map(d=>d[2]))];
const posts=home?JSON.parse(home.dataset.posts):[];
const skills=home?JSON.parse(home.dataset.skills):[];
const dashboard=document.querySelector('#site-nav a[href*="/architecture/"]')?.href || '/architecture/?v=current';
const guides=[
 ['网站架构','从写作到阅读，文章先以 Markdown 或 MDX 文件保存在 src/content/blog/。推送到 main 后，GitHub Actions 用 Astro 构建静态页面，再发布到 GitHub Pages。\n\n主页导览和笔记搜索都在浏览器中完成。站长通过 GitHub OAuth 登录后，Cloudflare Worker 验证 D1 中的会话，再把问题交给 DeepSeek Flash。后台发文使用独立凭据。架构图随博客构建更新，Worker 单独部署。',[['查看网站架构图',dashboard]]],
 ['建站技术','页面用 Astro 组件和 TypeScript 组织，Tailwind CSS 与自定义样式负责布局。搜索在浏览器里读取构建时生成的全文索引，评论由 Giscus 接入 GitHub Discussions。\n\n我的表情用一张六格立绘切换，聊天交互用 JavaScript 实现，登录用 GitHub OAuth，回答由 DeepSeek Flash 生成。',[['浏览学习笔记','/#blog-main'],['查看网站架构图',dashboard]]],
 ['找学习笔记','全站有 '+posts.length+' 篇文章。按主题复习可以进学习专题，记得月份就用首页日历筛选。也可以在下面搜标题，或点「搜全文」查正文。',[['首页日历','/#blog-main'],['学习专题','/series/'],['分类目录','/categories/']]],
 ['博主技术栈','博主在首页列出了这些技术和工具。\n'+[
 ['后端和数据',['Java','Spring Boot','Python','FastAPI','MySQL','Redis']],
 ['AI 应用',['LangChain','LangGraph']],
 ['网页开发',['HTML','CSS','JavaScript']],
 ['部署和开发方式',skills.filter(s=>!['Java','Spring Boot','Python','FastAPI','MySQL','Redis','LangChain','LangGraph','HTML','CSS','JavaScript'].includes(s))]
 ].map(([label,items])=>[label,items.filter(v=>skills.includes(v))]).filter(([,items])=>items.length).map(([label,items])=>label+' · '+items.join('、')).join('\n'),[['关于博主','/about/'],['浏览学习专题','/series/']]]
];
const opsGuide=guides.length;
guides.push(['运维知识库','按技术主题整理了 '+groups.length+' 个分区、'+ops.length+' 篇文档。输入命令或故障关键词，点结果跳到对应段落。',[['浏览全部运维文档','/ops/']]]);
function links(node,items){
 const box=document.createElement('div');box.className='guide-links';
 for(const [label,url] of items){
  const a=document.createElement('a');a.href=url;a.textContent=label;box.append(a)
 }
 node.append(box);return box
}
function matching(q){
 const tokens=q.toLowerCase().replace(/(我的|博主的?|作者的?|这个|什么|关于|一篇|帮我|学习|笔记|文章|在哪|位置|有没有|技术栈|网站架构|博客架构|如何|怎么|哪些|相关|介绍|一下)/g,' ').replace(/k8s/g,'kubernetes').match(/[a-z0-9+#.]+|[\u4e00-\u9fff]+/g)||[];
 if(!tokens.length&&q.trim().length<=6)tokens.push(q.trim().toLowerCase());
 const terms=[...new Set(tokens.flatMap(t=>/^[\u4e00-\u9fff]{3,}$/.test(t)?[t,...Array.from({length:t.length-1},(_,i)=>t.slice(i,i+2))]:[t]))];
 return posts.map(p=>[p,terms.reduce((score,t)=>score+(p[0].toLowerCase().includes(t)?3:p[2].toLowerCase().includes(t)?1:0),0)])
  .filter(([,score])=>score>0).sort((a,b)=>b[1]-a[1]).map(([p])=>p)
}
let opsData;
async function findOps(query){
 const q=query.toLowerCase().trim().replace(/k8s/g,'kubernetes');
 if(!q)return [];
 const terms=[...new Set([q,...(q.replace(/怎么|哪些|帮我|查询一下|如何|为什么|是什么|有没有|在哪|查一下|请问|知识库/g,' ').match(/[a-z0-9][a-z0-9_.-]*|[\u4e00-\u9fff]{2,}/g)||[])])];
 for(const term of [...terms])if(/^[\u4e00-\u9fff]{4,}$/.test(term))
  for(let i=0;i<term.length-1;i++)terms.push(term.slice(i,i+2));
 const keys=[...new Set(terms)].slice(0,16);
 opsData??=fetch('/ops/search.json').then(r=>{if(!r.ok)throw Error();return r.json()}).catch(()=>{opsData=null;return {}});
 const data=await opsData;
 function score(text){
  const s=text.toLowerCase();
  return keys.reduce((n,k)=>n+(s.includes(k)?(k===q?30:Math.min(k.length,8)):0),0);
 }
 return ops.map(([slug,title,group,summary])=>{
  const blocks=data[slug]||[];
  let best=0,index=-1;
  blocks.forEach((block,i)=>{
   const n=score(block);
   if(n>best){best=n;index=i}
  });
  const block=blocks[index]||summary;
  const pos=Math.max(0,block.toLowerCase().indexOf(q)-80);
  const snippet=(block.slice(pos,pos+280)+(block.length<100?'\n'+(blocks[index+1]||''):'')).slice(0,340);
  return {label:'运维 · '+title,url:'/ops/'+slug+'/'+(index<0?'':'#b'+index),snippet,
   rank:score(title)*2+score(group+' '+summary)+best};
 }).filter(hit=>hit.rank>0).sort((a,b)=>b.rank-a.rank).slice(0,5);
}
function opsSearch(msg){
 const field=document.createElement('input'), list=document.createElement('div');
 field.type='search';field.className='guide-search';field.maxLength=80;
 field.placeholder='如 nginx、主从复制、systemctl';field.setAttribute('aria-label','搜索运维知识库');
 list.setAttribute('aria-live','polite');msg.append(field,list);
 let version=0;
 field.oninput=async()=>{
  const q=field.value.trim(),current=++version;
  list.replaceChildren();
  if(!q)return;
  list.textContent='正在搜索…';
  const hits=await findOps(q);
  if(version!==current)return;
  list.textContent=!opsData?'正文索引不可用，已查标题与简介。':hits.length?'':'没有匹配的文档，换个关键词试试。';
  links(list,hits.map(h=>[h.label,h.url]));
  reply.scrollTop=reply.scrollHeight;
 };
 field.focus({preventScroll:true});
}
function showGuide(index){
 const [label,text,items]=guides[index];
 bubble(label,true);pose(index===2?1:3);
 const msg=bubble(text);links(msg,items);if(index!==opsGuide)last=label+'\n'+text;
 if(index===opsGuide) opsSearch(msg);
 if(index===2){
  const search=document.createElement('input');search.type='search';search.maxLength=80;search.placeholder='搜标题或专题，如 K8s、RAG';search.className='guide-search';search.setAttribute('aria-label','查找学习笔记');msg.append(search);
  const results=document.createElement('div');msg.append(results);
  search.oninput=()=>{
   const q=search.value.trim();results.replaceChildren();
   const found=q?matching(q):posts;
   if(!found.length)results.textContent='标题里没找到，试试搜全文。';
   links(results,[...found.slice(0,3),...(q?[['搜全文 · '+q,'/?q='+encodeURIComponent(q)+'#blog-main']]:[])]);
   reply.scrollTop=reply.scrollHeight
  };
  search.oninput();search.focus({preventScroll:true})
 }
 reply.scrollTop=reply.scrollHeight
}
if(directoryPage){
 const chips=$('.chips');chips.classList.add('home');chips.replaceChildren();
 guides.forEach(([label],i)=>{if(opsIndex && i!==opsGuide)return;const b=document.createElement('button');b.textContent=label;b.onclick=()=>showGuide(i);chips.append(b)});
 input.placeholder='问问小流光，或点上方导览';
 if(opsIndex){
  chips.firstChild.textContent='搜索运维文档';
  const b=document.createElement('button');b.textContent='浏览分区';
  b.onclick=()=>{links(bubble('按分区浏览'),groups.map(g=>[g,'/ops/#'+ops.find(d=>d[2]===g)[0]]));reply.scrollTop=reply.scrollHeight};
  chips.append(b);
 }
}
function capture(){
 if(opsIndex){
  context=guides[opsGuide][1]+'\n'+groups.join('、');
  $('.sourceBox').hidden=true;return
 }
 if(home){
  context=guides.map(([name,text,items])=>name+' '+text+' '+items.map(v=>v.join(' ')).join(' ')).join('\n');
  $('#source').textContent='首页导览 · '+posts.length+' 篇文章 · 技术栈与架构';
  $('.sourceBox').hidden=true;return
 }
 const blocks=[...body.querySelectorAll(opsDoc?'h2[id],p[id],pre[id]':'h2,h3,p,pre,li,table')];
 const index=blocks.findIndex(b=>b.getBoundingClientRect().bottom>innerHeight*.25);
 const part=blocks.slice(Math.max(index,0),Math.max(index,0)+6).map(b=>b.innerText).join('\n');
 const heading=opsDoc?blocks.slice(0,index<0?blocks.length:index+1).reverse().find(b=>b.tagName==='H2')?.innerText:'';
 context=((heading&&!quote?heading+'\n':'')+(quote||part||body.innerText)).slice(0,3000);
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
 document.querySelectorAll('#glow .chips button,#glow #auth,#glow #clearQuote').forEach(b=>b.disabled=busy);
 $('#send').disabled=busy||!input.value.trim()||(ready&&!signed);
 note.textContent=!ready&&opsDoc?'本地预览 · 可查运维文档，未连接模型':!ready&&directoryPage?'导览和检索在本机完成':!ready?'本地示例 · 试试问「Pod 是什么？」':signed?'发送时会附带引用和上一轮问答给 DeepSeek':'登录并获得授权后才能提问';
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
  bubble(opsIndex?'想查哪条命令？可以试试「慢查询」或「磁盘空间」。':opsDoc?'正在阅读《'+document.querySelector('.manual h1').textContent+'》。选中命令或段落可以引用提问，也可以在知识库里查相关资料。':home?'你好，我是小流光。可以帮你查运维文档、找学习笔记，或介绍网站。':isKube?'读到 Kubernetes 啦。你想先理清 Pod 和 Deployment 的关系，还是做一道端口映射题？':'读到哪儿卡住了？选中一段笔记，我们一起拆开看。');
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
 if(!body||!s?.rangeCount||s.isCollapsed||!body.contains(s.getRangeAt(0).commonAncestorContainer))return;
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
  let answer,buttons,state,matches=[];
  if(!ready&&(opsDoc||directoryPage)){const hits=await findOps(question);matches=hits.map(h=>[h.label,h.url]);answer='本地预览未连接模型。'+(hits.length?'以下是相关运维文档。':'可以使用「运维知识库」搜索文档。')}
  else if(!ready){await pause(quiet.matches?0:580);[answer,buttons,state]=local(question,action)}
  else{
   matches=home&&(!/技术栈|网站架构|博客架构/.test(question)||/笔记|文章/.test(question))?matching(question).slice(0,5):[];
   if(!directoryPage)capture();
   const hits=directoryPage?await findOps(question):[];
   const snippets=hits.slice(0,3).map(h=>[h.label,h.url,h.snippet]);
   const directory=directoryPage?'站内匹配资料，仅引用下列真实路径。运维文档摘录和博客目录：'+JSON.stringify([snippets,matches]):'';
   matches=[...hits.slice(0,home?2:3).map(h=>[h.label,h.url]),...matches];
   const res=await post('/ask',{question,context:[document.title.slice(0,160),context,directory,last].join('\n').slice(0,5000)});
   if(res.status===401||res.status===403)store.removeItem('glowKey');
   if(!res.ok)throw Error(({401:'登录已过期，请重新登录。',403:'账号未获授权。',503:'服务尚未配置。'})[res.status]||'请求未完成，请稍后再试。');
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
  if(matches.length){
   const related=matches.slice(0,3);
   if(related.length){links(msg,related);reply.scrollTop=reply.scrollHeight}
  }
  if(state===4)motion(msg,[{transform:'scale(.93)'},{transform:'scale(1.035)'},{transform:'scale(1)'}],350);
 }catch(e){wait.remove();bubble(e.message);if(!input.value)input.value=question;pose(0)}
 finally{busy=false;size()}
}
$('#send').onclick=()=>ask();
input.oninput=()=>{size();if(!busy)pose(input.value?2:1)};
input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask()}};
if(!directoryPage){
 for(const action of ['explain','quiz','more'])$('#'+(action==='more'?'example':action)).onclick=()=>ask(action);
 const search=document.createElement('button');search.textContent='查运维';search.onclick=()=>showGuide(opsGuide);$('.chips').append(search);
}
pose(0);
if(store.glowReturn){
 const draft=JSON.parse(store.glowDraft||'{}');quote=draft.quote||'';input.value=draft.question||'';
 scrollTo(0,draft.y||0);open();bubble(store.glowReturn);size();
 store.removeItem('glowReturn');store.removeItem('glowDraft')
}
})();
