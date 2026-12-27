import { execFileSync } from 'node:child_process';
import { getCollection, type CollectionEntry } from 'astro:content';
import { getPostDisplayDate } from './groupPostsByDate';
import { byLesson, courseOf, courses } from './courses';

type Post = CollectionEntry<'blog'>;

function readHistory() {
  const times = new Map<string, Date>();
  try {
    const log = execFileSync('git', [
      '-c', 'core.quotepath=false', 'log', '--format=@%ct', '--name-only',
      '--no-renames', '--', 'src/content/blog',
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    let stamp: Date | undefined;
    for (const line of log.split(/\r?\n/)) {
      if (line.startsWith('@')) stamp = new Date(Number(line.slice(1)) * 1000);
      else if (line && stamp && !times.has(line)) times.set(line, stamp);
    }
  } catch {
    console.warn('无法读取 Git 历史，仅展示文章归档日。');
  }
  return times;
}

const history = readHistory();
const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function committed(post: Post) {
  const file = post.filePath?.replaceAll('\\', '/').split('src/content/blog/').pop();
  const time = history.get('src/content/blog/' + file);
  return time && { iso: time.toISOString(), label: formatter.format(time) };
}

const tracks = [
  ['Linux', /shell|bash/i],
  ['检索与 RAG', /检索|rag\b|向量|rerank|embedding|知识库|召回|分块|切块|运费|langchain|改写三遍/i],
  ['Agent 工程', /agent|多智能体|客服|mcp\b|工具调用|意图识别|大模型/i],
  ['Python 与后端', /python|sqlite|redis|缓存|后端|sql|超时|分页|第二页|接口|streamlit|异步|复习|learnloop/i],
] as const;

export function topic(post: Post) {
  // An explicit topic keeps independent summaries out of numbered courses.
  if (post.data.topic) return post.data.topic;
  return courseOf(post) ?? tracks.find(([, pattern]) => pattern.test(post.data.title))?.[0] ?? post.data.category;
}

// The library arrives newest first. Preserve chronological order for other topics.
export function seriesFor(posts: Post[], name: string) {
  const list = posts.filter(p => topic(p) === name);
  return courses.includes(name) ? list.sort(byLesson) : list.reverse();
}

export function topicIndex(posts: Post[]) {
  const counts = new Map<string, number>();
  for (const post of posts) {
    const name = topic(post);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const rank = (name: string) => courses.includes(name) ? courses.indexOf(name) : courses.length;
  return Array.from(counts, ([name, count]) => ({ name, count }))
    .sort((a,b) => rank(a.name) - rank(b.name) || b.count - a.count);
}

export function day(post: Post) {
  return getPostDisplayDate(post).toISOString().slice(0, 10);
}

export function minutes(post: Post) {
  return Math.max(1, Math.ceil((post.body || '').replace(/\s/g, '').length / 450));
}

export async function library() {
  const posts = await getCollection('blog', ({ data }) => !data.draft);
  return posts.sort((a,b) => day(b).localeCompare(day(a)) ||
    (committed(b)?.iso || '').localeCompare(committed(a)?.iso || '') || a.id.localeCompare(b.id));
}
