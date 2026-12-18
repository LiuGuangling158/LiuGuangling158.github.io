// Refresh public data after Astro has built the site. No article bodies or secrets are exported.
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { parse } from 'yaml';

const read = p => readFileSync(p, 'utf8');
const graph = JSON.parse(read('.understand-anything/knowledge-graph.json'));
const snapshot = process.argv.includes('--snapshot');
const now = new Date().toISOString();
let hash = process.env.GITHUB_SHA;
if (!hash) {
  try { hash = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(); }
  catch { hash = 'local'; }
}
const blog = 'src/content/blog/';
const layer = (id,name,description) => ({id:'layer:'+id,name,description,nodeIds:[]});
graph.layers = [
 layer('pages','页面与导航','首页日历与文章检索、学习专题、分类、文章详情，以及 RSS 和全文索引端点。'),
 layer('components','阅读界面','BaseLayout 负责站点框架，PostLayout 组织阅读进度、目录、同专题导航和 Giscus 评论。'),
 layer('config','站点配置','站点资料、技术栈、分类、轮播、外链和 Astro 内容集合定义。'),
 layer('content','公开笔记',''),
 layer('assistant','小流光与身份验证','首页导览和笔记查找在浏览器内完成。站长登录后，Worker 校验会话并调用 DeepSeek Flash。'),
 layer('admin','博客管理','后台使用独立的 GitHub 凭据，通过 Contents API 维护文章、配置和图片。小流光登录不提供写入权限。'),
 layer('styles','样式与数据工具','Tailwind CSS、明暗主题、文章排序、专题归类、阅读时间与 Git 提交时间。'),
 layer('infrastructure','构建与发布','GitHub Actions 构建静态站并发布到 GitHub Pages。Cloudflare Worker 单独使用 Wrangler 部署。')
];
const byPath=new Map();
const nodes=[], edges=[], seen=new Set();
function add(file,group,summary,tags,type='file',name=path.basename(file)){
 const id=type+':'+file;
 if(byPath.has(file))throw Error(file);
 byPath.set(file,id);
 nodes.push({id,type,name,filePath:file,summary,tags,complexity:'moderate'});
 graph.layers.find(l=>l.id==='layer:'+group).nodeIds.push(id);
}
const descriptions={
 'src/pages/index.astro':'首页使用 BaseLayout，展示轮播、最近六篇、专题、搜索、技能和 GitHub 卡片。公开目录与技能数据供小流光导览。',
 'src/pages/blog/index.astro':'按日期和分类组合筛选，每次显示十篇。需要搜索正文时再请求 /search.json。',
 'src/pages/series.astro':'按专题聚合，专题内从早到晚排列。支持用链接定位到特定专题。',
 'src/pages/search.json.ts':'构建 /search.json，以公开文章 ID 为键保存小写正文，供归档页检索。',
 'src/utils/library.ts':'过滤草稿，按展示日与最近提交排序，按标题和分类划分专题。读取 Git 历史并以曼谷时间显示真实提交时刻。',
 'src/layouts/BaseLayout.astro':'页面骨架、SEO 元信息、页头页尾与明暗主题初始化。',
 'src/layouts/PostLayout.astro':'组合阅读进度、文章目录、提交时间、同专题前后篇、Giscus 和小流光。',
 'src/components/Entry.astro':'首页与归档共用的文章条目，显示专题、阅读时长、日期和最近一次 Git 提交。',
 'src/components/PostCard.astro':'为文章条目 Entry 添加卡片外观。',
 'src/components/BlogCalendar.astro':'使用统一展示日期聚合每日文章，支持跳转和归档筛选。',
 'src/components/Header.astro':'提供首页、博客、专题、分类、外链、关于和架构图入口，以及主题切换。',
 'src/components/HeroSlideshow.astro':'从轮播配置读取背景图，在首页展示并切换。',
 'src/styles/global.css':'全局主题、暗色模式、响应式布局、阅读进度、代码块和文章样式。',
 'public/admin/js/auth.js':'管理后台在 sessionStorage 中保存当前标签页的 GitHub 凭据，退出时移除。',
 'public/admin/js/sections/posts.js':'文章统计、搜索、编辑、隔离预览、本地暂存与恢复，发布通过 GitHub API 完成。',
 'public/admin/admin.css':'管理后台的布局、表格、编辑表单与统计展示。',
 'src/components/Companion.astro':'首页和文章页共用的浮动助手。展示六种状态、聊天气泡和选段入口，并尊重减少动态效果偏好。',
 'public/assistant/glow.js':'浏览器端负责拖动、划词、首页导览、查找笔记和提问。GitHub 授权使用 PKCE，登录会话保存在当前标签页。',
 'public/assistant/config.js':'公开的 GitHub OAuth Client ID 和 Worker 服务地址。客户端不含模型密钥或 OAuth 密钥。',
 'public/assistant/return/index.html':'验证授权状态和返回路径，将授权码与 PKCE 验证值交给 Worker，回到首页或原文章。',
 'public/assistant/six.png':'待机、阅读、思考、讲解、庆祝、睡眠六种状态的透明立绘。',
 'assistant/worker.mjs':'Cloudflare Workers 提供 /login、/ask、/logout。按 GitHub 数字 ID 核验站长，通过 D1 检查会话，向 DeepSeek Flash 请求回答。应用不设提问次数上限。',
 'assistant/schema.sql':'D1 的 sessions 表保存会话令牌摘要、用户 ID 和过期时间。会话有效期八小时，不保存问题与答案。',
 'assistant/wrangler.toml':'绑定 D1 和 Worker 入口，声明站点来源与公开身份配置。密钥由 Cloudflare Secrets 管理。',
 'assistant/test.mjs':'使用内存 SQLite 和模拟接口验证身份、来源、输入长度、连续请求和退出。',
 'assistant/README.md':'小流光配置、授权范围与会话说明。',
 'scripts/architecture.mjs':'在静态站构建后同步架构图、公开文章、源码相对导入与版本信息。',
 'public/architecture/index.html':'/architecture/ 的交互式知识图谱入口，读取构建时生成的图谱和版本数据。',
 'README.md':'记录站点开发、内容发布、后台和架构导航。',
 'package.json':'Astro 6、MDX、Tailwind CSS 4、RSS、Sitemap 和架构图生成脚本。',
 '.github/workflows/deploy.yml':'推送到 main 后检出完整 Git 历史，安装依赖，构建并发布静态站点。不会自动部署 Worker。'
};
const old=graph.nodes.filter(n=>!n.filePath.startsWith(blog)&&existsSync(n.filePath));
const symbols=new Set(['function','class','step']);
for(const n of old.filter(n=>!symbols.has(n.type))){
 const p=n.filePath;
 if(p==='public/images/.gitkeep')continue;
 const group=p.startsWith('src/pages/')?'pages':p.startsWith('public/admin/')?'admin':
  /^(assistant|public\/assistant)\//.test(p)||p.endsWith('/Companion.astro')?'assistant':
  /^src\/(components|layouts)\//.test(p)?'components':/^src\/(styles|utils)\//.test(p)?'styles':
  /^src\/config|^src\/content.config|^(astro.config.mjs|package.json|tsconfig.json)$/.test(p)?'config':'infrastructure';
 add(p,group,descriptions[p]||n.summary,n.tags,n.type,n.name);
}
for(const [p,summary] of Object.entries(descriptions)){
 if(byPath.has(p))continue;
 const group=p.includes('assistant/')||p.endsWith('Companion.astro')?'assistant':p.includes('pages/')?'pages':p.includes('components/')?'components':p.includes('utils/')?'styles':'infrastructure';
 add(p,group,summary,[group,path.extname(p).slice(1)],p.endsWith('.md')?'document':p.endsWith('.toml')?'config':'file');
}
const categories=new Set();
for(const relative of readdirSync(blog,{recursive:true}).sort()){
 if(!/\.mdx?$/.test(relative))continue;
 const file=blog+relative.replaceAll('\\','/');
 const front=read(file).match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\s*(?:\n|$)/);
 if(!front)continue;
 const data=parse(front[1]);
 if(data.draft)continue;
 const category=data.category||'未分类';
 categories.add(category);
 add(file,'content',data.description||data.title,[category,'文章'],'document',data.title);
}
const count=graph.layers.find(l=>l.id==='layer:content').nodeIds.length;
const contentSummary=count+' 篇公开文章，分属 '+categories.size+' 个分类。归档按日期浏览，专题用于连续学习。';
graph.layers.find(l=>l.id==='layer:content').description=contentSummary;
Object.assign(graph.project,{name:'流光靈の博客',languages:['astro','typescript','javascript','markdown','css','html','sql','yaml','json','toml','powershell'],frameworks:['Astro','Tailwind CSS','MDX','GitHub Actions','Cloudflare Workers','D1','GitHub OAuth','DeepSeek Flash'],description:'Astro 静态博客与小流光学习助手。'+contentSummary+' GitHub Pages 提供页面与搜索索引，Cloudflare Worker 处理授权问答。',analyzedAt:now,gitCommitHash:hash});

for(const n of old.filter(n=>symbols.has(n.type)&&byPath.has(n.filePath))){
 if(n.type!=='step'&&!read(n.filePath).includes(n.name))continue;
 delete n.lineRange;
 nodes.push(n);
}
const ids=new Set(nodes.map(n=>n.id));
function edge(a,b,type='depends_on',weight=0.8){
 const source=byPath.get(a)||a,target=byPath.get(b)||b;
 if(!ids.has(source)||!ids.has(target))throw Error(a+' -> '+b);
 const key=[source,target,type].join('|');
 if(!seen.has(key)){edges.push({source,target,type,weight,direction:'forward'});seen.add(key)}
}
for(const e of graph.edges){
 if(ids.has(e.source)&&ids.has(e.target)&&[e.source,e.target].some(k=>/^(function|class|step):/.test(k))&&['contains','exports','calls','triggers'].includes(e.type))edge(e.source,e.target,e.type,e.weight)
}
for(const p of byPath.keys()){
 if(p.startsWith(blog)){edge(p,'src/content.config.ts');continue}
 if(!/\.(astro|[cm]?js|ts)$/.test(p))continue;
 for(const [,spec] of read(p).matchAll(/(?:from\s+|import\s*)['"]([.][^'"]+)['"]/g)){
  const dep=path.posix.join(path.posix.dirname(p),spec);
  const dest=[dep,dep+'.ts',dep+'.js'].find(k=>byPath.has(k));
  if(dest)edge(p,dest,'imports')
 }
}
const ui='src/components/Companion.astro',js='public/assistant/glow.js',config='public/assistant/config.js',cb='public/assistant/return/index.html',worker='assistant/worker.mjs',db='assistant/schema.sql',cf='assistant/wrangler.toml',home='src/pages/index.astro',layout='src/layouts/PostLayout.astro',archive='src/pages/blog/index.astro',index='src/pages/search.json.ts',lib='src/utils/library.ts',series='src/pages/series.astro',build='.github/workflows/deploy.yml',guide='public/architecture/index.html',generator='scripts/architecture.mjs',admin='src/pages/admin/index.astro';
for(const p of [js,config,'public/assistant/six.png'])edge(ui,p);
edge(js,cb,'triggers');edge(cb,config);edge(cb,worker,'calls');edge(js,worker,'calls');edge(worker,db);edge(cf,worker,'configures');edge(cf,db,'configures');edge('assistant/README.md',worker,'documents');
edge(archive,index,'calls');edge(lib,'src/content.config.ts');edge('src/pages/blog/[...slug].astro','src/content.config.ts');
edge(admin,'public/admin/js/main.js');edge(admin,'public/admin/admin.css');
edge('public/admin/js/sections/posts.js','public/admin/js/api.js','calls');
edge('public/admin/js/api.js',build,'triggers');
edge('README.md',guide,'documents');edge('deploy.ps1',build,'triggers');
edge('astro.config.mjs',build,'configures');edge('tsconfig.json','src/utils/library.ts','configures');
edge(build,'package.json');edge('package.json',generator,'triggers');edge(guide,generator);edge('src/components/Header.astro',guide,'related');edge(js,guide,'related');
for(const n of nodes.filter(n=>/^(HomeLayout|CategoryFilter|DateTimeline|SakuraPetals)\.astro$/.test(n.name))){
 if(!edges.some(e=>e.target===n.id&&e.type==='imports'))n.summary='保留组件，当前页面未导入。'+n.summary.replace(/^保留组件，当前页面未导入。/,'');
}
graph.nodes=nodes;graph.edges=edges;
graph.tour=[
 ['网站全貌','首页和文章由 Astro 预先构建，访客阅读时无需连接模型。管理后台和小流光分别有自己的身份验证流程。',[home,layout,admin,worker]],
 ['文章发布','Markdown 或 MDX 通过内容集合校验，草稿不进入公开文章目录。推送 main 后，Actions 读取完整 Git 历史并构建站点。',['src/content.config.ts',lib,build]],
 ['首页与专题','最近六篇、学习专题、技能徽章和搜索框共用首页。专题按学习顺序排列，技能清单来自博主配置。',[home,series,'src/config/skills.ts','src/components/Entry.astro']],
 ['归档与全文检索','日期与分类筛选在浏览器中完成。搜索正文时再获取静态索引。'+contentSummary,[archive,'src/components/BlogCalendar.astro',index]],
 ['文章阅读','静态路由加载文章，布局提供目录、进度、相邻笔记和评论。归档日期与真实 Git 提交时间分别展示。',['src/pages/blog/[...slug].astro',layout,'src/components/TableOfContents.astro','src/components/Giscus.astro']],
 ['小流光的两种入口','首页按目录查找文章，也可了解架构与博主技术栈。文章页支持选中正文提问。打开窗口和浏览导览均不请求模型。',[home,layout,ui,js]],
 ['GitHub 登录与回跳','浏览器创建随机状态和 PKCE 挑战值。回调页核对状态，Worker 换取身份并比对站长 ID，用户返回原页面。',[js,cb,worker]],
 ['会话与模型请求','D1 只用于验证八小时会话。Worker 通过验证后将问题和相关资料交给 DeepSeek Flash。站内不设问答次数上限，模型按用量计费。',[worker,db,cf,'assistant/test.mjs']],
 ['管理后台','后台使用 GitHub Contents API 发布文章。小流光的会话没有编辑仓库的权限。',[admin,'public/admin/js/auth.js','public/admin/js/sections/posts.js','public/admin/js/api.js']],
 ['两条部署路径','GitHub Actions 发布静态站点并刷新本图。修改 Worker 后还需通过 Wrangler 单独部署，密钥留在 Cloudflare。',[build,generator,guide,cf,worker]]
].map(([title,description,files],i)=>({order:i+1,title,description,nodeIds:files.map(p=>byPath.get(p))}));
if(ids.size!==nodes.length||graph.tour.some(t=>t.nodeIds.some(id=>!ids.has(id))))throw Error('Invalid graph');
const meta={lastAnalyzedAt:now,gitCommitHash:hash,version:graph.version,analyzedFiles:byPath.size};
for(const dir of snapshot?['.understand-anything','public/architecture']:['dist/architecture']){
 for(const [file,obj] of [['knowledge-graph',graph],['meta',meta]])writeFileSync(dir+'/'+file+'.json',JSON.stringify(obj,null,2)+'\n');
}
console.log({files:byPath.size,posts:count,nodes:nodes.length,edges:edges.length,layers:graph.layers.length});

if (!snapshot) {
  // GitHub Pages caches the shell and each JSON response independently.
  const version=hash.slice(0,12);
  const root='dist/architecture/';
  const html=read(root+'index.html');
  const date=new Date(now).toLocaleString('sv-SE',{timeZone:'Asia/Bangkok'}).slice(0,16);
  const bar='<div id="build-info"><a href="/">← 博客</a><strong>网站架构</strong><span>'+graph.layers.length+' 层 · '+count+' 篇笔记</span><span class="wide">'+nodes.length+' 个节点 · '+edges.length+' 条关联</span><time datetime="'+now+'"><span class="wide">更新于 '+date+' (UTC+7) · </span>'+version.slice(0,7)+'</time></div>';
  writeFileSync(root+'index.html',html.replace('data-release="current"','data-release="'+version+'"').replace('<div id="build-info" hidden></div>',bar));
}
