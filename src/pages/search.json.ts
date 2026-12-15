import { library } from '../utils/library';

export async function GET() {
  const posts = await library();
  return Response.json(Object.fromEntries(posts.map(post => [post.id, post.body?.toLowerCase() || ''])));
}
