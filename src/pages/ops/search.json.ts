import { documents } from '../../utils/ops';

export function GET() {
  return Response.json(Object.fromEntries(documents.map(doc => [
    doc.slug, doc.blocks.map(b => b.text)
  ])));
}
