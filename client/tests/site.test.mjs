import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const origin = 'https://mareeez-com.vercel.app';
const config = JSON.parse(read('vercel.json'));
const urls = [...read('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
const paths = new Map(config.rewrites.map(r => [r.source,r.destination]));
const html = path => read(path === '/' ? 'index.html' : 'public' + paths.get(path));
test('public sitemap pages have unique titles, canonical metadata and one heading', () => {
  assert.ok(urls.includes(origin + '/'));
  const titles = new Set();
  for(const url of urls){
    const path = new URL(url).pathname;
    assert.notEqual(paths.get(path),'/clinic.html');
    const body = html(path);
    assert.equal(body.match(/<h1[ >]/g)?.length,1);
    assert.ok(body.includes('rel="canonical" href="' + url + '"'));
    assert.ok(!body.includes('noindex'));
    titles.add(body.match(/<title>(.+?)<\/title>/)[1]);
    JSON.parse(body.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  }
  assert.equal(titles.size,urls.length);
});
test('clinic pages and guide routes are distinct and internal links resolve', () => {
  assert.equal(paths.size,config.rewrites.length);
  assert.equal(paths.get('/phc-registers'),'/clinic.html');
  assert.match(read('clinic.html'),/noindex/);
  assert.match(read('index.html'),/google-site-verification/);
  assert.ok(read('public/robots.txt').includes(origin+'/sitemap.xml'));
  const linked=new Set();
  for(const url of urls) for(const [,href] of html(new URL(url).pathname).matchAll(/<a [^>]*?href="([^"]+)"/g)){
    const target=new URL(href,url);
    if(target.origin!==origin) continue;
    if(target.pathname==='/clinic-tour.mp4'){assert.equal(readFileSync(new URL('../public/clinic-tour.mp4',import.meta.url)).toString('ascii',4,8),'ftyp');continue;}
    assert.ok(target.pathname==='/'||paths.has(target.pathname),href);
    linked.add(target.pathname);
    if(target.hash) assert.ok(html(target.pathname).includes('id="'+target.hash.slice(1)+'"'),href);
  }
  for(const url of urls) assert.ok(linked.has(new URL(url).pathname));
});
test('tour has a local MP4, poster and text alternative without autoplay',()=>{
  const video=html('/').match(/<video[^>]+>/)?.[0] || '';
  assert.match(video,/preload="none"/);
  assert.match(video,/src="\/clinic-tour\.mp4"/);
  assert.match(video,/poster="\/clinic-tour\.webp"/);
  assert.doesNotMatch(video,/autoplay/);
  assert.match(html('/'),/id="tour-description"/);
  assert.equal(readFileSync(new URL('../public/clinic-tour.webp',import.meta.url)).toString('ascii',8,12),'WEBP');
});
