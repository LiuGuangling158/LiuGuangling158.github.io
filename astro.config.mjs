// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://liuguangling158.github.io',
  base: '/',
  trailingSlash: 'always',
  redirects: {
    '/blog/2026-12-04-langgraph-agent-runtime': '/blog/2026-12-04-granola-product-analysis/',
  },
  vite: {
    plugins: [tailwindcss()],
  },
  integrations: [mdx(), sitemap()],
  markdown: {
    shikiConfig: {
      theme: 'github-light',
    },
  },
});
