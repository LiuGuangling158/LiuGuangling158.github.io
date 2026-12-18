export const courses = ['Linux', 'Kubernetes'];

type Note = { id: string; data: { title: string; category: string; pubDate: Date } };

export function courseOf(post: Note) {
  // Prefer the title. Fall back to the category or filename for short titles.
  for (const label of [post.data.title, post.data.category, post.id]) {
    const match = label.match(/(?:^|[^a-z])(kubernetes|k8s|kubectl|linux)(?![a-z])/i);
    if (match) return match[1].toLowerCase() === 'linux' ? 'Linux' : 'Kubernetes';
  }
}

function lesson(post: Note) {
  const title = post.data.title.normalize('NFKC').replace(/\s+/g, '');
  // Match a lesson marker or parenthesized number, never a date or software version.
  const token = title.match(/(?:第|\()([0-9零〇一二三四五六七八九十百两]+)(?=[课节章讲篇回期)上中下~～至—–-])/)?.[1]
    ?? title.match(/(?:lesson|part)(\d+)/i)?.[1]
    ?? post.id.match(/(?:^|[-_])(?:lesson|part)[-_]?(\d+)/i)?.[1];
  if (!token) return Infinity;
  if (/^\d+$/.test(token)) return Number(token);
  let total = 0, digit = 0;
  for (const c of token.replaceAll('两', '二').replaceAll('〇', '零')) {
    if (c === '百' || c === '十') {
      total += (digit || 1) * (c === '百' ? 100 : 10);
      digit = 0;
    } else {
      digit = '零一二三四五六七八九'.indexOf(c);
    }
  }
  return total + digit;
}

export function byLesson(a: Note, b: Note) {
  return lesson(a) - lesson(b) || a.data.pubDate.getTime() - b.data.pubDate.getTime()
    || a.id.localeCompare(b.id, 'en', { numeric: true });
}
