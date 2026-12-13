// My Study Hub - current affairs fetcher, PIB (Government of India) only. Node 20, no packages.
const fs = require('fs');

const HOME = 'https://www.pib.gov.in/index.aspx?lang=1&reg=3';
const FEED = 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3';
const SOURCE = 'PIB (Government of India)';
const UA = 'Mozilla/5.0 MyStudyHubBot';
const KEEP = 150;

const FILTERS = {
  central: () => true,
  state: t => /telangana|hyderabad|andhra|amaravati|vijayawada|visakhapatnam/i.test(t),
  global: t => /\b(international|global|world|united nations|BRICS|G20|ASEAN|summit|bilateral|foreign|embassy|ambassador)\b/i.test(t)
};

function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
}

function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'i'));
  if (!m) return '';
  return decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')).trim();
}

const isEnglish = t => (t.match(/[A-Za-z]/g) || []).length > t.length / 2;

async function get(url, cookie) {
  const r = await fetch(url, {
    headers: cookie ? { 'User-Agent': UA, Cookie: cookie } : { 'User-Agent': UA },
    signal: AbortSignal.timeout(20000)
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r;
}

(async () => {
  // PIB remembers the language in a session cookie, so visit the English page first
  let cookie = '';
  try {
    cookie = (await get(HOME)).headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  } catch (e) { console.log('Home page failed:', e.message); }

  const xml = await (await get(FEED, cookie)).text();
  const fresh = [];
  for (const it of xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []) {
    const title = tag(it, 'title');
    const link = tag(it, 'link');
    if (!title || !link || !isEnglish(title)) continue;
    const d = new Date(tag(it, 'pubDate'));
    fresh.push({ title, link, source: SOURCE, date: isNaN(d) ? '' : d.toISOString() });
  }
  console.log('PIB English items:', fresh.length);
  if (!fresh.length) process.exit(1);

  fs.mkdirSync('data', { recursive: true });
  const now = new Date().toISOString();
  for (const cat of Object.keys(FILTERS)) {
    const file = 'data/' + cat + '.json';
    let old = [];
    try { old = JSON.parse(fs.readFileSync(file, 'utf8')).items || []; } catch (e) {}
    old = old.filter(x => x.source === SOURCE); // drops the old newspaper headlines
    const map = new Map(old.map(x => [x.link, x]));
    for (const x of fresh.filter(f => FILTERS[cat](f.title))) {
      // PIB has no date in its feed: keep the date from when we first saw the item
      map.set(x.link, { ...x, date: x.date || (map.get(x.link) || {}).date || now });
    }
    const items = [...map.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, KEEP);
    fs.writeFileSync(file, JSON.stringify({ updated: now, items }, null, 1));
    console.log(cat, items.length);
  }
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
