"""Audit the static site with Python 3.10+ before deployment. Run from the site root."""
import json
import re
import struct
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
BASE = 'https://' + (ROOT / 'CNAME').read_text().strip() + '/'
NS = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9',
      'i': 'http://www.google.com/schemas/sitemap-image/1.1'}


def local(url):
    assert url.startswith(BASE), url
    path = ROOT / (urlsplit(url).path.lstrip('/') or 'index.html')
    assert path.is_file(), url
    return path


def png_dimensions(url):
    data = local(url).read_bytes()
    assert data.startswith(b'\x89PNG\r\n\x1a\n'), url
    return struct.unpack('>II', data[16:24])


class Page(HTMLParser):
    def __init__(self, url):
        super().__init__()
        self.ids = set()
        self.links = []
        self.images = set()
        self.meta = {}
        self.text = {'title': '', 'json': ''}
        self.collect = None
        self.headings = 0
        self.url = url
        self.feed(local(url).read_text(encoding='utf8'))
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, (self.url, attrs['id'])
            self.ids.add(attrs['id'])
        if tag == 'script' and attrs.get('type') == 'application/ld+json':
            self.collect = 'json'
        if tag == 'title':
            self.collect = 'title'
        if tag == 'h1':
            self.headings += 1
        if tag == 'meta':
            key = attrs.get('name') or attrs.get('property')
            if key:
                assert key not in self.meta, (self.url, key)
                self.meta[key] = attrs['content']
        if tag == 'link':
            self.meta[attrs['rel']] = urljoin(self.url, attrs['href'])
        if tag == 'img':
            assert 'alt' in attrs and 'width' in attrs and 'height' in attrs
            self.images.add(urljoin(self.url, attrs['src']))
        for key in ('src', 'href'):
            if key in attrs:
                link = urljoin(self.url, attrs[key])
                if link.startswith(BASE):
                    local(link)
                    if tag == 'a':
                        self.links.append(link)

    def handle_data(self, data):
        if self.collect:
            self.text[self.collect] += data

    def handle_endtag(self, tag):
        if tag in ('title', 'script'):
            self.collect = None


def audit():
    robots = RobotFileParser()
    robots.parse((ROOT / 'robots.txt').read_text(encoding='utf8').splitlines())
    assert robots.site_maps() == [BASE + 'sitemap.xml']
    urls = ET.parse(ROOT / 'sitemap.xml').findall('s:url', NS)
    pages = {node.findtext('s:loc', namespaces=NS): node for node in urls}
    assert len(pages) == len(urls)
    expected = {BASE + ('' if p.name == 'index.html' else p.name)
                for p in ROOT.glob('*.html') if not p.name.startswith('google')}
    assert set(pages) == expected, set(pages) ^ expected
    docs = {url: Page(url) for url in pages}
    assert len(set(p.text['title'] for p in docs.values())) == len(docs)
    assert len(set(p.meta['description'] for p in docs.values())) == len(docs)
    images = set()
    reachable = {BASE}
    for url, page in docs.items():
        meta = page.meta
        assert page.headings == 1 and page.text['title'] and meta['description'], url
        assert url == meta['canonical'] == meta['og:url']
        assert page.text['title'] == meta['og:title'] == meta['twitter:title']
        assert meta['description'] == meta['og:description'] == meta['twitter:description']
        assert 'noindex' not in meta['robots'] and 'nofollow' not in meta['robots']
        assert meta['og:image'] == meta['twitter:image'] and meta['og:image:alt']
        local(meta['og:image'])
        assert png_dimensions(meta['icon']) == (96, 96)
        assert png_dimensions(meta['apple-touch-icon']) == (180, 180)
        graph = json.loads(page.text['json'])['@graph']
        web = next(obj for obj in graph if obj.get('url') == url and obj['@type'].endswith('Page'))
        assert web['description'] == meta['description'] and web['name'] == page.text['title']
        if url != BASE:
            assert web['breadcrumb']['itemListElement'][-1]['item'] == url
        logo = next(obj['logo'] for obj in graph if obj['@type'] == 'Organization')
        assert logo['url'] in page.images and logo['url'] == BASE + 'brand.png'
        assert png_dimensions(logo['url']) == (logo['width'], logo['height']) == (256, 256)
        for node in pages[url].findall('i:image/i:loc', NS):
            assert node.text in page.images, (url, node.text)
            images.add(node.text)
        for link in page.links:
            dest = BASE + urlsplit(link).path.lstrip('/')
            assert dest in docs, (url, link)
            fragment = urlsplit(link).fragment
            assert not fragment or fragment in docs[dest].ids, (url, link)
        for agent in ('Googlebot', 'Googlebot-Image', 'bingbot', 'OAI-SearchBot'):
            for target in (url, meta['icon'], meta['og:image'], *page.images):
                assert robots.can_fetch(agent, target), (target, agent)
    assert BASE + 'brand.png' in images
    for _ in docs:
        reachable.update(link for key in list(reachable)
                         for link in docs[key].links if link in docs)
    assert reachable == expected, expected - reachable
    for url in re.findall(r'\]\((https://[^)]+)\)', (ROOT / 'llms.txt').read_text(encoding='utf8')):
        local(url)
    for file in ROOT.glob('google*.html'):
        assert file.read_text().strip() == 'google-site-verification: ' + file.name
    print(f'Passed local checks for {len(docs)} pages and {len(images)} unique sitemap images.')


if __name__ == '__main__':
    audit()
