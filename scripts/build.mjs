/* Builds the SVGs in assets/ and the README for github.com/Om-Bhoye.
   Every card comes in a light and a dark version in GitHub's own neutral colours, and the README picks the one that
   matches the visitor's GitHub theme. The only colour is the portrait: my photo in its real colours, drawn as
   contribution-graph cells (data/portrait.png, made by scripts/portrait.mjs). The type matches my portfolio: the name
   is set in Archivo outlines (data/name.json, made by scripts/type.mjs) and everything else in Figtree.
   All copy is in data/profile.json.
   The contribution calendar is fetched from GitHub on each run; if GitHub can't be reached, the last good copy in
   data/github.json is reused. Plain Node 20+, no dependencies, so the daily workflow needs no install step.
   Motion is played once on load and is off for anyone who asks for reduced motion; every animation starts from its
   finished state, so a viewer that ignores CSS animation still shows the complete card. */
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const at = p => new URL(p, ROOT);
const readJSON = async p => JSON.parse(await readFile(at(p), 'utf8'));
const warn = e => console.warn('  ! ' + ((e && e.message) || e));
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

const PROFILE = await readJSON('data/profile.json');
const NAME = await readJSON('data/name.json');
const PORTRAIT = await readJSON('data/portrait.json');
const PORTRAIT_PNG = (await readFile(at('data/portrait.png'))).toString('base64');
const LOGIN = PROFILE.login;
/* how many libraries, frameworks and tools the stack lists, shown in the hero rounded down to the ten: 80 shows as 80+ */
const TECH = new Set(PROFILE.stack.flatMap(r => r[1])).size;
const NUMBERS = PROFILE.numbers.map(([v, l]) => [v === '{tech}' ? `${Math.floor(TECH / 10) * 10}+` : v, l]);

/* ---------------------------------------------------------------- look
   GitHub's own Primer colours, so the cards sit in the page like part of it. lv is the contribution scale,
   from an empty day to the busiest, in greys. */
const THEMES = {
  light: { ink: '#1F2328', text: '#31373D', muted: '#59636E', rule: '#D1D9E0', band: '#F6F8FA', lv: ['#EFF2F5', '#D1D9E0', '#9EA7B3', '#59636E', '#1F2328'] },
  dark: { ink: '#F0F6FC', text: '#D1D7E0', muted: '#9198A1', rule: '#3D444D', band: '#151B23', lv: ['#151B23', '#2A313C', '#535C67', '#949CA6', '#F0F6FC'] }
};
/* Figtree, the text face of my portfolio, embedded in every card (subset, weight axis kept: data/figtree.woff2), with
   its real advance widths (data/figtree.json) so lines wrap and tags fit exactly. Both are made by a fontTools script
   from the @fontsource-variable/figtree file. The system stack is only a fallback. */
const FIGTREE = (await readFile(at('data/figtree.woff2'))).toString('base64');
const FIG = await readJSON('data/figtree.json');
const SANS = `Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`;
const FACE = `@font-face{font-family:Figtree;font-weight:300 900;src:url(data:font/woff2;base64,${FIGTREE}) format('woff2')}`;
const W = 840;

const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const n2 = v => Math.round(v * 100) / 100;
const dl = s => ` style="animation-delay:${n2(s)}s"`;
/* browsers draw small text a few percent wider than the font's own advances (pixel rounding), so measure 5% wide */
const textWidth = (s, size, bold) => { const adv = FIG.widths[bold ? '600' : '400']; return [...s].reduce((w, ch) => w + (adv[ch] ?? 560), 0) / FIG.upm * size * 1.05; };
const wrapAt = (text, size, max, bold) => { const out = []; let line = ''; for (const w of text.split(' ')) { const next = line ? line + ' ' + w : w; if (textWidth(next, size, bold) > max && line) { out.push(line); line = w; } else line = next; } if (line) out.push(line); return out; };
/* balanced: the narrowest measure that still needs no extra line, so a paragraph never ends on a lone word */
const wrap = (text, size, max, bold) => { const n = wrapAt(text, size, max, bold).length; let m = max; while (m > max * .6 && wrapAt(text, size, m - 4, bold).length === n) m -= 4; return wrapAt(text, size, m, bold); };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
const lum = c => { const [r, g, b] = hex(c); return .2126 * r + .7152 * g + .0722 * b; };
const fmtMonth = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

/* shared motion: fade in, draw a rule from the left, rise out of a clip */
const MOTION = `.f{animation:f .7s ease-out backwards}@keyframes f{from{opacity:0}}
.d{transform-box:fill-box;transform-origin:left;animation:d 1s cubic-bezier(.2,.7,.2,1) backwards}@keyframes d{from{transform:scaleX(0)}}
.u{animation:u .9s cubic-bezier(.2,.75,.2,1) backwards}@keyframes u{from{transform:translateY(40px)}}`;

function svg(w, h, label, t, { defs = '', css = '', body = '' }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${n2(h)}" viewBox="0 0 ${w} ${n2(h)}" fill="none" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<defs>${defs}</defs>
<style>${FACE}text{font-family:${SANS};fill:${t.text}}.ink{fill:${t.ink}}.mu{fill:${t.muted}}.sb{font-weight:600}${MOTION}${css}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
${body}
</svg>`;
}
const rule = (t, x1, x2, y, delay) => `<rect x="${x1}" y="${n2(y)}" width="${n2(x2 - x1)}" height="1" fill="${t.rule}" class="d"${dl(delay)}/>`;

/* ---------------------------------------------------------------- data */
const UA = { 'User-Agent': 'om-bhoye-profile-builder' };
/* the calendar the profile page itself shows, private contributions included when the profile counts them */
async function calendarFromPage() {
  const r = await fetch(`https://github.com/users/${LOGIN}/contributions`, { headers: UA });
  if (!r.ok) throw new Error('contributions page ' + r.status);
  const html = await r.text(), days = [];
  for (const m of html.matchAll(/<td\b[^>]*ContributionCalendar-day[^>]*>/g)) {
    const date = /data-date="([\d-]+)"/.exec(m[0]), lv = /data-level="(\d)"/.exec(m[0]);
    if (date) days.push({ date: date[1], level: lv ? +lv[1] : 0 });
  }
  const t = /([\d,]+)\s+contributions?\s+in the last year/.exec(html.replace(/\s+/g, ' '));
  if (days.length < 300 || !t) throw new Error('contributions page: unexpected markup');
  return { total: +t[1].replace(/,/g, ''), days: days.sort((a, b) => a.date < b.date ? -1 : 1) };
}
async function calendarFromApi() {
  if (!TOKEN) throw new Error('no token for the GraphQL fallback');
  const query = 'query($l:String!){user(login:$l){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionLevel}}}}}}';
  const r = await fetch('https://api.github.com/graphql', { method: 'POST', headers: { ...UA, Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { l: LOGIN } }) });
  const cal = (await r.json()).data.user.contributionsCollection.contributionCalendar;
  const L = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  return { total: cal.totalContributions, days: cal.weeks.flatMap(w => w.contributionDays.map(d => ({ date: d.date, level: L[d.contributionLevel] || 0 }))) };
}
async function gather() {
  const cache = await readJSON('data/github.json').catch(() => ({}));
  let calendar = cache.calendar?.days?.[0]?.level !== undefined ? cache.calendar : null;
  try { calendar = await calendarFromPage(); } catch (e) { warn(e); try { calendar = await calendarFromApi(); } catch (e2) { warn(e2); } }
  if (!calendar) throw new Error('no contribution calendar and no cache to fall back on');
  const g = { calendar, fetched: new Date().toISOString() };
  await writeFile(at('data/github.json'), JSON.stringify(g) + '\n');
  return g;
}

/* ---------------------------------------------------------------- hero */
function hero(t) {
  const defs = [], css = [];
  let b = '';

  /* portrait: an empty contribution graph fills in week by week, first in the graph's greys, then my photo's own
     colours follow a few columns behind. With reduced motion it simply shows the finished photo. */
  const P = 4.8, cols = PORTRAIT.cols, rows = PORTRAIT.rows, pw = n2(cols * P), ph = n2(rows * P);
  const px = n2(W - pw), py = 8, c = n2(P - 1.15), r = .8;
  const asc = [...t.lv].sort((a, b2) => lum(a) - lum(b2)), ch = i => asc.map(col => n2(hex(col)[i])).join(' ');
  const box = `maskUnits="userSpaceOnUse" x="${px}" y="${py}" width="${pw}" height="${ph}"`, full = `x="${px}" y="${py}" width="${pw}" height="${ph}"`;
  defs.push(`<pattern id="cell" x="${px}" y="${py}" width="${P}" height="${P}" patternUnits="userSpaceOnUse"><rect width="${c}" height="${c}" rx="${r}" fill="#fff"/></pattern>`,
    `<pattern id="empty" x="${px}" y="${py}" width="${P}" height="${P}" patternUnits="userSpaceOnUse"><rect width="${c}" height="${c}" rx="${r}" fill="${t.lv[0]}"/></pattern>`,
    `<mask id="cells" ${box}><rect ${full} fill="url(#cell)"/></mask>`,
    `<mask id="m1" ${box}><rect ${full} fill="#fff" class="sweep s1"/></mask>`,
    `<mask id="m2" ${box}><rect ${full} fill="#fff" class="sweep s2"/></mask>`,
    `<filter id="levels" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="discrete" tableValues="${ch(0)}"/><feFuncG type="discrete" tableValues="${ch(1)}"/><feFuncB type="discrete" tableValues="${ch(2)}"/></feComponentTransfer></filter>`,
    `<image id="photo" ${full} preserveAspectRatio="none" image-rendering="optimizeSpeed" xlink:href="data:image/png;base64,${PORTRAIT_PNG}"/>`);
  css.push(`.sweep{transform-box:fill-box;transform-origin:left;animation:sweep 1.7s steps(${cols},end) backwards}.s1{animation-delay:.25s}.s2{animation-delay:1.05s}@keyframes sweep{from{transform:scaleX(0)}to{transform:scaleX(1)}}`);
  b += `<rect ${full} fill="url(#empty)"/>`;
  b += `<g mask="url(#cells)"><g mask="url(#m1)"><use xlink:href="#photo" filter="url(#levels)"/></g><g mask="url(#m2)"><use xlink:href="#photo"/></g></g>`;
  const capY = py + ph + 22;
  b += `<g class="f"${dl(2.6)}><text x="${px}" y="${n2(capY)}" font-size="12.5" class="mu">Drawn in contribution cells</text>`;
  b += `<text x="${n2(W - 5 * 13 - 36)}" y="${n2(capY)}" font-size="12.5" class="mu" text-anchor="end">Less</text>${t.lv.map((col, i) => `<rect x="${n2(W - 5 * 13 - 30 + i * 13)}" y="${n2(capY - 9.5)}" width="10" height="10" rx="2" fill="${col}"${i ? '' : ` stroke="${t.rule}" stroke-width=".6"`}/>`).join('')}<text x="${W}" y="${n2(capY)}" font-size="12.5" class="mu" text-anchor="end">More</text></g>`;

  /* name in Archivo outlines; each letter rises out of the baseline */
  const size = 76, k = n2(size / NAME.upm * 1000) / 1000, base = n2(py + NAME.cap * k);
  defs.push(`<clipPath id="nameclip"><rect x="-10" y="0" width="470" height="${n2(base + 18)}"/></clipPath>`);
  css.push(`.gl{animation:gl .9s cubic-bezier(.2,.75,.2,1) backwards}@keyframes gl{from{transform:translateY(-${Math.round(70 / k)}px)}}`);
  b += `<g clip-path="url(#nameclip)"><g transform="translate(-2 ${base}) scale(${k} ${-k})" fill="${t.ink}">${NAME.glyphs.map((gl, i) => `<g class="gl"${dl(.1 + i * .05)}><path transform="translate(${gl.x} 0)" d="${gl.d}"/></g>`).join('')}</g></g>`;

  /* who, what, where */
  PROFILE.role.forEach((l, i) => { b += `<text x="0" y="${106 + i * 25}" font-size="19.5" class="ink f" font-weight="500"${dl(.55 + i * .08)}>${esc(l)}</text>`; });
  wrap(PROFILE.intro, 15, 440).forEach((l, i) => { b += `<text x="0" y="${170 + i * 23}" font-size="15" class="f"${dl(.75 + i * .06)}>${esc(l)}</text>`; });
  const rowH = 32, bottom = py + ph, top = bottom - PROFILE.facts.length * rowH;
  PROFILE.facts.forEach(([k2, v], i) => {
    const y = top + i * rowH, d = 1 + i * .09;
    b += rule(t, 0, 440, y, d) + `<g class="f"${dl(d + .2)}><text x="0" y="${n2(y + 21)}" font-size="13.5" class="mu">${esc(k2)}</text><text x="96" y="${n2(y + 21)}" font-size="14.5" class="ink">${esc(v)}</text></g>`;
  });
  b += rule(t, 0, 440, bottom, 1 + PROFILE.facts.length * .09);

  /* numbers roll up into place */
  const sy = capY + 30;
  b += rule(t, 0, W, sy, 1.6);
  defs.push(`<clipPath id="numclip"><rect x="0" y="${n2(sy + 8)}" width="${W}" height="46"/></clipPath>`);
  b += `<g clip-path="url(#numclip)">`;
  NUMBERS.forEach(([v], i) => { b += `<text x="${i * 212}" y="${n2(sy + 46)}" font-size="30" class="ink sb u"${dl(1.8 + i * .1)}>${esc(v)}</text>`; });
  b += `</g>`;
  let most = 1;
  NUMBERS.forEach(([, label], i) => { const ls = wrap(label, 13.5, 196); most = Math.max(most, ls.length); ls.forEach((l, k) => { b += `<text x="${i * 212}" y="${n2(sy + 69 + k * 18)}" font-size="13.5" class="mu f"${dl(2 + i * .1)}>${esc(l)}</text>`; }); });
  return svg(W, sy + 80 + (most - 1) * 18, `Om Bhoye. ${PROFILE.role.join(' ')} ${PROFILE.intro} ${NUMBERS.map(([v, l]) => `${v} ${l}`).join(', ')}. Portrait drawn in contribution cells.`, t, { defs: defs.join(''), css: css.join(''), body: b });
}

/* ---------------------------------------------------------------- what I can build */
function build(t) {
  const colW = 396, gap = 48, lh = 21;
  let b = '', y = 0, row = 0;
  for (let i = 0; i < PROFILE.build.length; i += 2, row++) {
    const pair = PROFILE.build.slice(i, i + 2).map(([title, d]) => ({ title, lines: wrap(d, 14.5, colW) }));
    pair.forEach((p, j) => {
      const x = j * (colW + gap), d = .15 + row * .14 + j * .07;
      b += rule(t, x, x + colW, y, d) + `<g class="f"${dl(d + .25)}><text x="${x}" y="${y + 32}" font-size="15.5" class="ink sb">${esc(p.title)}</text>`;
      p.lines.forEach((l, k) => { b += `<text x="${x}" y="${y + 57 + k * lh}" font-size="14.5" class="mu">${esc(l)}</text>`; });
      b += `</g>`;
    });
    y += 57 + (Math.max(...pair.map(p => p.lines.length)) - 1) * lh + 26;
  }
  return svg(W, y, 'What I can build: ' + PROFILE.build.map(s => s[0]).join(', ') + '.', t, { body: b });
}

/* ---------------------------------------------------------------- built so far: nine domains, four features each
   Every feature has a cell that lights up as the card loads; after that a slow wave keeps passing through the
   cells from left to right, like activity moving across a contribution graph. */
function domains(t) {
  const cols = 3, gap = 36, colW = (W - gap * (cols - 1)) / cols, lh = 19, cell = 9, tx = 19;
  const css = `.c{animation:lit .35s ease-out backwards,wv 7s ease-in-out infinite}@keyframes lit{from{fill:${t.lv[0]}}}@keyframes wv{0%,82%,100%{opacity:1}90%{opacity:.25}}`;
  let b = '', y = 0;
  for (let r = 0; r * cols < PROFILE.domains.length; r++) {
    let rowH = 0;
    PROFILE.domains.slice(r * cols, r * cols + cols).forEach(([title, feats], j) => {
      const x = n2(j * (colW + gap)), d = .15 + r * .25 + j * .1;
      b += rule(t, x, x + colW, y, d) + `<text x="${x}" y="${y + 31}" font-size="15.5" class="ink sb f"${dl(d + .2)}>${esc(title)}</text>`;
      let fy = y + 58;
      feats.forEach((f, k) => {
        const lines = wrap(f, 13.5, colW - tx - 2), lit = d + .45 + k * .12, wave = 3 + (j / cols) * 1.4 + r * .45 + k * .12;
        b += `<rect x="${x}" y="${fy - cell}" width="${cell}" height="${cell}" rx="2" fill="${t.ink}" class="c" style="animation-delay:${n2(lit)}s,${n2(wave)}s"/>`;
        b += `<g class="f"${dl(lit + .05)}>` + lines.map((l, m) => `<text x="${n2(x + tx)}" y="${fy + m * lh}" font-size="13.5">${esc(l)}</text>`).join('') + `</g>`;
        fy += lines.length * lh + 7;
      });
      rowH = Math.max(rowH, fy - y);
    });
    y += rowH + 22;
  }
  return svg(W, y - 22, 'Built so far. ' + PROFILE.domains.map(([d, f]) => `${d}: ${f.join(', ')}.`).join(' '), t, { css, body: b });
}

/* ---------------------------------------------------------------- how I work */
function steps(t) {
  const colW = 212, cell = 12, list = PROFILE.process, last = (list.length - 1) * colW;
  let b = `<rect x="${cell / 2}" y="${cell / 2 + 6}" width="${last}" height="1" fill="${t.lv[0]}"/><rect x="${cell / 2}" y="${cell / 2 + 6}" width="${last}" height="1" fill="${t.ink}" class="rail"/>`;
  /* the rail draws through the steps once, then a marker walks from step to step, the way the work moves */
  const css = `.rail{transform-box:fill-box;transform-origin:left;animation:d 1.6s cubic-bezier(.45,0,.2,1) .3s backwards}
.st{animation:st .4s ease-out backwards}@keyframes st{from{fill:${t.lv[0]}}}
.ring{opacity:0;animation:ring ${list.length * 2}s ease-in-out 2.4s infinite}@keyframes ring{0%,2%{opacity:0}6%,22%{opacity:1}26%,100%{opacity:0}}`;
  let h = 0;
  list.forEach(([title, desc], i) => {
    const x = i * colW, d = .3 + i * (1.6 / (list.length - 1)) * .95;
    b += `<rect x="${x}" y="6" width="${cell}" height="${cell}" rx="2.5" fill="${t.ink}" class="st"${dl(d)}/>`;
    b += `<rect x="${x - 4.5}" y="1.5" width="${cell + 9}" height="${cell + 9}" rx="5" stroke="${t.ink}" stroke-width="1.2" class="ring"${dl(2.4 + i * 2)}/>`;
    const heads = wrap(title, 15.5, 186, true), lines = wrap(desc, 14, 186), dy = 96 + (heads.length - 1) * 21;
    b += `<g class="f"${dl(d + .2)}><text x="${x}" y="48" font-size="13" class="mu">Step ${i + 1}</text>`;
    heads.forEach((l, k) => { b += `<text x="${x}" y="${72 + k * 21}" font-size="15.5" class="ink sb">${esc(l)}</text>`; });
    lines.forEach((l, k) => { b += `<text x="${x}" y="${dy + k * 20}" font-size="14" class="mu">${esc(l)}</text>`; });
    b += `</g>`;
    h = Math.max(h, dy + (lines.length - 1) * 20 + 12);
  });
  return svg(W, h, 'How I work: ' + list.map(([s, d], i) => `${i + 1}. ${s}: ${d}`).join(' '), t, { css, body: b });
}

/* ---------------------------------------------------------------- stack */
/* each row's tags drop into place one after another, as if the stack were being typed out */
function stack(t) {
  const lx = 168, chH = 26, pad = 11, gapX = 6, gapY = 7, fs = 13;
  const css = `.cp{animation:cp .45s cubic-bezier(.2,.7,.2,1) backwards}@keyframes cp{from{opacity:0;transform:translateY(7px)}}`;
  let b = '', y = 0;
  PROFILE.stack.forEach(([label, items], i) => {
    const d = .15 + i * .16;
    let cx = lx, cy = y + 12;
    b += rule(t, 0, W, y, d) + `<text x="0" y="${n2(y + 12 + chH / 2 + 4.5)}" font-size="14" class="mu f"${dl(d + .15)}>${esc(label)}</text>`;
    items.forEach((it, j) => {
      const w = n2(textWidth(it, fs) + pad * 2);
      if (cx + w > W && cx > lx) { cx = lx; cy += chH + gapY; }
      b += `<g class="cp"${dl(d + .2 + j * .035)}><rect x="${n2(cx + .5)}" y="${n2(cy + .5)}" width="${n2(w - 1)}" height="${chH - 1}" rx="${(chH - 1) / 2}" stroke="${t.rule}"/><text x="${n2(cx + w / 2)}" y="${n2(cy + chH / 2 + 4.5)}" font-size="${fs}" class="ink" text-anchor="middle">${esc(it)}</text></g>`;
      cx += w + gapX;
    });
    y = cy + chH + 12;
  });
  b += rule(t, 0, W, y, .15 + PROFILE.stack.length * .16);
  return svg(W, y + 1, `Stack, ${TECH} libraries, frameworks and tools. ` + PROFILE.stack.map(([l, v]) => `${l}: ${v.join(', ')}.`).join(' '), t, { css, body: b });
}

/* ---------------------------------------------------------------- the contribution graph, annotated */
function graph(g, t) {
  const N = PROFILE.graphNote, days = g.calendar.days;
  const wd0 = new Date(days[0].date + 'T12:00:00Z').getUTCDay();
  const cells = days.map((d, k) => ({ ...d, w: Math.floor((k + wd0) / 7), wd: (k + wd0) % 7 }));
  const weeks = cells[cells.length - 1].w + 1, x0 = 36, gy = 70, pitch = n2(Math.min(15, (W - x0) / weeks)), cs = n2(pitch * .78);
  let b = '';
  /* the quiet stretch: a band behind those weeks and a bracket over them */
  const inN = cells.filter(c => c.date >= N.from && c.date <= N.to);
  if (inN.length) {
    const w1 = inN[0].w, w2 = inN[inN.length - 1].w, bx1 = n2(x0 + w1 * pitch - 3), bx2 = n2(x0 + w2 * pitch + cs + 3);
    b += `<rect x="${bx1}" y="${gy - 24}" width="${n2(bx2 - bx1)}" height="${n2(7 * pitch + 28)}" rx="6" stroke="${t.rule}" stroke-dasharray="3 3" class="f"${dl(1.4)}/>`;
    b += `<path d="M${bx1} 34V26H${bx2}V34" stroke="${t.ink}" stroke-width="1.2" pathLength="1" stroke-dasharray="1" class="br"/>`;
    b += `<text x="${n2((bx1 + bx2) / 2)}" y="16" font-size="13" class="ink f" text-anchor="middle"${dl(2.3)}>${esc(N.label)}</text>`;
  }
  /* months and weekdays */
  let lastM = '', lastW = -9;
  for (const c of cells) {
    if (c.wd !== 0 && c !== cells[0]) continue;
    const m = c.date.slice(0, 7);
    if (m !== lastM && c.w - lastW >= 3 && c.w <= weeks - 2) { b += `<text x="${n2(x0 + c.w * pitch)}" y="${gy - 8}" font-size="12" class="mu">${fmtMonth(c.date)}</text>`; lastW = c.w; }
    lastM = m;
  }
  [['Mon', 1], ['Wed', 3], ['Fri', 5]].forEach(([d, r]) => { b += `<text x="0" y="${n2(gy + r * pitch + cs - 1)}" font-size="12" class="mu">${d}</text>`; });
  /* the year fills in week by week */
  for (let w = 0; w < weeks; w++) {
    b += `<g class="f"${dl(.2 + w * .02)}>` + cells.filter(c => c.w === w).map(c => `<rect x="${n2(x0 + w * pitch)}" y="${n2(gy + c.wd * pitch)}" width="${cs}" height="${cs}" rx="2.2" fill="${t.lv[c.level]}"/>`).join('') + `</g>`;
  }
  const ly = n2(gy + 7 * pitch + 20);
  b += `<g class="f"${dl(1.4)}><text x="${x0}" y="${ly}" font-size="12.5" class="mu">${g.calendar.total.toLocaleString('en-US')} contributions in the last year on this account</text>`;
  b += `<text x="${n2(W - 5 * 13 - 36)}" y="${ly}" font-size="12.5" class="mu" text-anchor="end">Less</text>${t.lv.map((col, i) => `<rect x="${n2(W - 5 * 13 - 30 + i * 13)}" y="${n2(ly - 9.5)}" width="10" height="10" rx="2" fill="${col}"${i ? '' : ` stroke="${t.rule}" stroke-width=".6"`}/>`).join('')}<text x="${W}" y="${ly}" font-size="12.5" class="mu" text-anchor="end">More</text></g>`;
  const css = `.br{animation:br 1.1s cubic-bezier(.45,0,.2,1) 1.7s backwards}@keyframes br{from{stroke-dashoffset:1}}`;
  return svg(W, ly + 8, `My contribution graph for the last year. Marked: ${N.label}.`, t, { css, body: b });
}

/* ---------------------------------------------------------------- readme */
function readme() {
  const pic = (name, alt) => `<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/${name}-dark.svg"><img src="./assets/${name}-light.svg" width="100%" alt="${esc(alt)}"></picture>`;
  const S = PROFILE.site, M = PROFILE.more, N = PROFILE.graphNote;
  return `<!-- Generated by scripts/build.mjs from data/*.json. Edit those, not this file. -->
<a href="${S}">${pic('hero', `Om Bhoye. ${PROFILE.role.join(' ')} ${PROFILE.intro}`)}</a>

### What I can build

${PROFILE.buildIntro}

${pic('build', 'What I can build: ' + PROFILE.build.map(s => s[0]).join(', ') + '.')}

### Built so far

${PROFILE.domainsIntro}

${pic('domains', 'Built so far, by domain: ' + PROFILE.domains.map(d => d[0]).join(', ') + '.')}

**Industries:** ${PROFILE.industries}

### Building now

**FBI Hotel (working title):** a co-op Roblox game where undercover FBI agents hunt a disguised killer in a busy hotel. Built in Luau. In development.

### How I work

${PROFILE.processIntro}

${pic('process', 'How I work: ' + PROFILE.process.map(([s]) => s).join(', then ') + '.')}

### Stack

${pic('stack', `${TECH} libraries, frameworks and tools I work with, from frontend, backend and Web3 to AI and ML, payments, data and cloud, automation and delivery.`)}

### About my contribution graph

${N.text}

${pic('graph', `My contribution graph for the last year. Marked: ${N.label}.`)}

### ${M.title}

${M.text} **[my portfolio](${S})**. Email: **[${PROFILE.email}](mailto:${PROFILE.email})**
`;
}

/* ---------------------------------------------------------------- run */
const g = await gather();
await mkdir(at('assets'), { recursive: true });
for (const f of await readdir(at('assets'))) if (f.endsWith('.svg')) await unlink(at('assets/' + f));
const out = {};
for (const [mode, t] of Object.entries(THEMES)) {
  out[`hero-${mode}.svg`] = hero(t);
  out[`build-${mode}.svg`] = build(t);
  out[`domains-${mode}.svg`] = domains(t);
  out[`process-${mode}.svg`] = steps(t);
  out[`stack-${mode}.svg`] = stack(t);
  out[`graph-${mode}.svg`] = graph(g, t);
}
for (const [f, s] of Object.entries(out)) await writeFile(at('assets/' + f), s);
await writeFile(at('README.md'), readme());
console.log(`built ${Object.keys(out).length} SVGs: ${g.calendar.total} contributions over ${g.calendar.days.length} days`);
