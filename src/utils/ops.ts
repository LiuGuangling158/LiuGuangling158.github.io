type Block = {type: 'heading' | 'code' | 'text' | 'figure'; text: string; url?: string};
type Doc = {slug: string; title: string; summary: string; blocks: Block[]};
type Section = {group: string; description: string; docs: Doc[]};

const files = import.meta.glob<Section>('../data/ops/*.json', {eager: true, import: 'default'});
export const sections = Object.keys(files).sort().map(key => files[key]);
export const documents = sections.flatMap(section => section.docs);
