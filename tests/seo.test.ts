import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SEO_IMAGES, imgId, ogImage, postImage } from '../lib/seo-images';
import { POSTS } from '../lib/blog';
import sitemap from '../app/sitemap';
import { seo } from '../lib/seo';
describe('SEO naturel', () => {
  it('chaque visuel existe (WebP + JPEG), a un alt descriptif et des pages liées valides', () => {
    for (const [id, im] of Object.entries(SEO_IMAGES)) {
      expect(fs.existsSync(`public/img/seo/${id}.webp`), id).toBe(true); expect(fs.existsSync(`public/img/seo/${id}.jpg`), id).toBe(true);
      expect(im.alt.length, id).toBeGreaterThan(30); expect(im.alt.length, id).toBeLessThan(160); expect(im.related.length).toBeGreaterThan(1);
      for (const r of im.related) expect(r.startsWith('/') && !r.includes('//')).toBe(true);
    }
  });
  it('chaque article a une image, des mots-clés non répétés, une description de longueur raisonnable et un slug unique', () => {
    expect(new Set(POSTS.map(p => p.slug)).size).toBe(POSTS.length);
    for (const p of POSTS) { expect(fs.existsSync(`public/img/seo/blog-${p.slug}.webp`), p.slug).toBe(true); expect(p.description.length, p.slug).toBeGreaterThan(70); expect(p.description.length, p.slug).toBeLessThanOrEqual(175); expect(p.title.length, p.slug).toBeLessThanOrEqual(75); expect(new Set(p.keywords).size).toBe(p.keywords.length); expect(postImage(p.slug, p.title).alt.length).toBeGreaterThan(20); }
  });
  it('seo() fournit canonical, Open Graph avec image 1200×630 et Twitter large', () => {
    const m: any = seo({ title: 'Cartes', description: 'd', path: '/cartes' });
    expect(m.alternates.canonical).toBe('/cartes'); expect(m.openGraph.images[0]).toMatchObject({ url: '/img/seo/cartes.jpg', width: 1200, height: 630 }); expect(m.twitter.card).toBe('summary_large_image');
    expect(ogImage('/page-inconnue').url).toBe('/img/seo/home.jpg'); expect(imgId('/blog/x')).toBe('blog');
  });
  it('le sitemap ne contient que des URL uniques, sans date « maintenant »', () => {
    const s = sitemap() as any[]; const urls = s.map(x => x.url); expect(new Set(urls).size).toBe(urls.length);
    expect(urls.some((u: string) => /\/(dashboard|admin|login|api)(\/|$)/.test(u))).toBe(false);
    for (const x of s) expect(x.lastModified.getTime()).toBeLessThan(Date.now());
  });
});
