// My Study Hub - current affairs fetcher (no packages needed, Node 20)
const fs = require('fs');

const FEEDS = {
  state: [
    ['The Hindu - Telangana', 'https://www.thehindu.com/news/national/telangana/feeder/default.rss'],
    ['The Hindu - Andhra Pradesh', 'https://www.thehindu.com/news/national/andhra-pradesh/feeder/default.rss']
  ],
  central: [
    ['The Hindu - National', 'https://www.thehindu.com/news/national/feeder/default.rss'],
    ['Indian Express - India', 'https://indianexpress.com/section/india/feed/']
  ],
  global: [
    ['The Hindu - World', 'https://www.thehindu.com/news/international/feeder/default.rss'],
    ['BBC - World', 'https://feeds.bbci.co.uk/news/world/rss.xml']
  ]
};

const KEEP = 150; // max items kept per category

function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'i'));
  if (!m) return '';
  return decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')).trim();
}

function parse(xml, source) {
  const out = [];
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const it of items) {
    const title = tag(it, 'title');
    const link = tag(it, 'link');
    if (!title || !link) continue;
    const d = new Date(tag(it, 'pubDate'));
    out.push({ title, link, source, date: isNaN(d) ? new Date().toISOString() : d.toISOString() });
  }
  return out;
}

async function getFeed(name, url) {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 MyStudyHubBot' },
      signal: AbortSignal.timeout(20000)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const items = parse(await r.text(), name);
    console.log('OK  ', name, items.length, 'items');
    return items;
  } catch (e) {
    console.log('FAIL', name, e.message);
    return [];
  }
}

(async () => {
  fs.mkdirSync('data', { recursive: true });
  let total = 0;
  for (const cat of Object.keys(FEEDS)) {
    let fresh = [];
    for (const [name, url] of FEEDS[cat]) fresh = fresh.concat(await getFeed(name, url));
    total += fresh.length;
    const file = 'data/' + cat + '.json';
    let old = [];
    try { old = JSON.parse(fs.readFileSync(file, 'utf8')).items || []; } catch (e) {}
    const seen = new Set();
    const merged = fresh.concat(old).filter(x => {
      if (seen.has(x.link)) return false;
      seen.add(x.link);
      return true;
    }).sort((a, b) => b.date.localeCompare(a.date)).slice(0, KEEP);
    fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), items: merged }, null, 1));
  }
  if (total === 0) { console.log('No items fetched from any feed'); process.exit(1); }
})();
