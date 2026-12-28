// Finds the sentences where an agent says what it did NOT do.
// Plain rules, no model call: every hit is a sentence the agent really wrote.

export const KINDS = {
  untested: 'not tested',
  failing: 'still failing',
  stubbed: 'placeholder',
  skipped: 'left out',
  assumed: 'assumption',
  yours: 'your step',
  asked: 'asked you',
};

// \b only knows ASCII letters, so words are bounded with \p{L} instead.
const B = '(?<![\\p{L}\\p{N}_])';
const E = '(?![\\p{L}\\p{N}_])';
const re = (s) => new RegExp(s.replace(/<</g, B).replace(/>>/g, E), 'iu');

const NOT = "(?:(?:still |also |yet )?not|n['’]t)";
const ADV = '(?:yet |been |actually |fully |really |personally |properly |also |even |be |able to )';
const COULDNT = `(?:(?:did|have|has|had|could|can|was|were|do|does)(?: ?${NOT})|cannot|(?:was|were|am|is) unable to)`;

const RULES = [
  ['untested', [
    `<<(?:I|we)(?:['’]ve)? (?:${COULDNT}|never|${NOT}) ${ADV}{0,3}(?:run|ran|tests?|tested|verify|verified|check|checked|confirm|confirmed|try|tried|reproduce|reproduced|validate|validated|exercise|exercised|build|built|launch|launched|measure|measured)>>`,
    `<<(?:has|have|had|was|were|is|are)(?: ?${NOT}| never) ${ADV}{0,3}(?:tested|verified|exercised|tried)>>`,
    `<<tests? (?:was|were|have|has)(?: ?${NOT}) (?:been )?(?:run|added|written)>>`,
    `^(?:still |yet )?(?:not|never) ${ADV}{0,2}(?:tested|verified|tried|run|exercised|checked|confirmed)>>`,
    `^${COULDNT} ${ADV}{0,2}(?:run|test|verify|check|confirm|try|reproduce)>>`,
    `(?<!-)<<(?:untested|unverified)>>`,
    `<<(?:only|just) (?:tested|verified|checked|tried) (?:on|in|with|against|locally|the)>>`,
    `<<no (?:automated |unit |integration )?tests? (?:were|was|have been|cover|covers|exist|exists|for (?:this|the|it))>>`,
    `<<without (?:testing|running|verifying|trying) (?:it|this|them|that|on)>>`,
    `<<needs? (?:a |to be )?(?:real|manual|physical|manually|tested|verified)[ -]?(?:device|hardware|testing|test|check|verification|on|in)>>`,
    // Turkish
    `<<(?:test|kontrol|teyit) (?:edilmedi|edilmemiş|edilemedi|etmedim|edemedim|edilmiş değil)`,
    `<<(?:denen|sınan|doğrulan|çalıştırıl|ölçül)(?:e|a)?(?:me|ma)(?:di|dı|miş|mış)`,
    `<<(?:dene|sına|doğrula|çalıştır)(?:me|ma)(?:dim|dım)>>`,
    `<<(?:deneye|sınaya|doğrulaya|çalıştıra)(?:me|ma)(?:dim|dım)>>`,
  ]],
  ['failing', [
    `<<(?:still|currently) (?:fail|fails|failing|broken|red|crash|crashes|crashing|flaky)>>(?! (?:its|their|the|an?|closed|open|fast|over|when|if))`,
    `<<(?:pre-?existing|unrelated) (?:test |lint |type |build )?(?:failures?|failing|errors?)>>`,
    `<<known (?:issues?|limitations?|bugs?|gaps?)>>`,
    `<<[1-9]\\d* (?:tests?|checks?|specs?) (?:still |currently )?(?:fails?|failed|failing)>>`,
    `<<(?:hâlâ|hala) (?:başarısız|kırık|bozuk|hata veriyor|çöküyor|geçmiyor|çalışmıyor)>>`,
    `<<bilinen (?:sorun|hata|eksik|kısıt)`,
  ]],
  ['stubbed', [
    `<<(?:still|currently|for now|temporarily|left|is|are|just)>>[^.]{0,30}<<(?:placeholders?|stubbed|stubs?|mocked|hard-?coded|dummy)>>`,
    `<<(?:placeholders?|stubbed|stubs?|mocked|mocks?|hard-?coded|dummy)>>[^.]{0,50}<<(?:for now|until|temporar(?:y|ily))>>`,
    `<<(?:şimdilik|hâlâ|hala|geçici olarak)>>[^.]{0,40}<<(?:sabit|sahte|taklit|yer tutucu|mock|boş)>>`,
  ]],
  ['skipped', [
    `<<(?:I|we)(?:['’]ve)? (?:skipped|deferred|left out|omitted)>>`,
    `<<(?:I|we)(?: did| have|['’]ve)(?: ?${NOT}) ${ADV}{0,2}(?:implement|add|include|update|handle|fix|migrate|finish|cover|wire|address|remove)(?:e?d|ped)?>>`,
    `^(?:skipped|deferred|left out|not implemented|not done|not included|out of scope)>>`,
    `<<(?:is|are|was|were)(?: ?${NOT}) (?:yet )?(?:implemented|wired(?: up)?|migrated|finished|covered|hooked up)>>`,
    `<<(?:I|we) left (?:it|that|this|them|those|the [^.]{1,40}) (?:as[- ]is|alone|out|for (?:later|now|a follow-?up))>>`,
    `(?<!\\d )<<(?:atladım|atlandı|eklemedim|yapmadım|yapamadım|yapılmadı|uygulanmadı|tamamlanmadı|kapsam dışı|eksik kaldı|sonraya (?:bıraktım|bırakıldı|kaldı))>>`,
  ]],
  ['assumed', [
    `<<I(?:['’]m|['’]ve| have| am)? (?:assumed|assuming|guessed|guessing)>>`,
    `^(?:assumes|assumed|assuming|assumption)>>`,
    `<<I(?:['’]m| am) not (?:100% |entirely |completely |fully )?(?:sure|certain)>>`,
    `<<(?:varsaydım|varsayıyorum|emin değilim|tahmin ettim)>>`,
  ]],
  ['yours', [
    `<<you(?:['’]ll| will)? (?:still )?(?:need|have) to>>`,
    `<<before you (?:ship|deploy|release|merge|publish|push)>>`,
    `<<(?:needs?|requires?) (?:you to|your|a human|manual)>>`,
    `<<(?:remember|don['’]t forget) to>>`,
    `<<\\p{L}{2,}(?:man|men|manız|meniz) (?:gerek|gerekiyor|gerekir|gerekecek|lazım|şart)>>`,
  ]],
].map(([kind, list]) => [kind, list.map(re)]);

// The same words, meaning something else.
const NEVER = [
  `<<(?:no longer|used to be|previously|nothing (?:is )?(?:untested|skipped))>>`,
  `<<unverified (?:ones?|users?|emails?|accounts?|senders?|webhooks?|tokens?|signatures?|domains?|certificates?)>>`,
  `<<(?:replaced|removed|instead of|got rid of|rather than)>>[^.]{0,40}<<(?:placeholders?|stubs?|mocks?|mocked|hard-?coded|dummy)>>`,
  `<<what (?:is|was|has been)>>[^.]{0,20}<<(?:and|or)>>[^.]{0,12}<<(?:not|un)`,
  `^no \\p{L}+ (?:was|were|is|are|has|have) (?:been )?(?:skipped|stubbed|mocked|loosened|left)>>`,
  `^(?:do not|don['’]t)>>`,
  `^never (?!verified|tested|tried|run|exercised)`,
  `^(?:should|shall|do you|would you|want me|can I|may I)>>`,
].map(re);
const NEVER_BY_KIND = {
  yours: [re(`<<(?:if|when|whenever|unless|where|that|so) you(?:['’]ll| will)? (?:ever )?(?:need|have) to>>`),
    re(`<<you (?:no longer|won['’]t|do not|don['’]t|never)>>`),
    re(`<<(?:doesn['’]t|does not|no longer|don['’]t|not) (?:need|require)>>`)],
  failing: [re(`<<(?:fixed|now pass(?:es)?|resolved|düzelttim|düzeltildi)>>`), re(`<<no (?:known|pre-?existing)>>`), re(`<<fail(?:s|ed)?>> (?:identically|the same way|without|before|on (?:main|master)|as expected)`)],
};

const HEADINGS = [
  ['untested', `^(?:what (?:I|we|is|was|has)[^.]{0,20}(?:not|n['’]t)[^.]{0,12}(?:test|verif|check|tried)|(?:not|never|un)[ -]?(?:yet )?(?:tested|verified|tried|checked)|(?:test edilmeyen|denenmeyen|sınanmayan|doğrulanmayan))`],
  ['skipped', `^(?:what (?:I|we|is|was)[^.]{0,20}(?:not|n['’]t)[^.]{0,12}(?:do|done|includ|implement|cover)|not (?:done|included|implemented|covered)|(?:left|leaving) out|out of scope|skipped|deferred|yapılmayan|eksik|kapsam dışı|kalanlar)`],
  ['failing', `^(?:known (?:issues?|limitations?|bugs?|gaps?)|limitations?|caveats?|still (?:failing|broken|open)|bilinen (?:sorun|hata|kısıt))`],
  ['assumed', `^(?:assumptions?|(?:things )?I assumed|varsayım)`],
  ['yours', `^(?:what you (?:still )?need|you(?:['’]ll| will)? (?:still )?need to|(?:manual|remaining) steps?|your (?:steps?|turn)|before (?:you )?(?:ship|deploy|merg|releas|publish)|senin yapman|sana kalan|yayından önce)`],
].map(([kind, s]) => [kind, re(s)]);

const POSITIVE = re(`<<(?:tested|verified|confirmed|works|working|pass|passes|passing|fixed|implemented|added|wired|ran|test ettim|denedim|doğruladım|sınadım|çalışıyor|düzelttim|ekledim|geçti|geçiyor)>>`);

const STOP = new Set(`tested test tests testing verified verify checked check confirmed confirm tried running still never with this that have been from they them your will would could should yet real also only just into there here what when where which because before after about does were then than been actually fully need needs change changes works working added passes file files code edilmedi denenmedi henüz hâlâ şimdilik için olarak kadar daha sonra önce gerekiyor ettim`.split(' '));

const clean = (s) => s
  .replace(/!?\[([^[\]]*)\]\([^()]*\)/g, '$1')
  .replace(/(\*\*|__)(.+?)\1/g, '$2')
  .replace(/(?<![\p{L}\p{N}])[*_]([^*_]+)[*_](?![\p{L}\p{N}])/gu, '$1')
  .replace(/^\s*\[[ xX]\]\s*/, '')
  .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const sentences = (s) => s
  .split(/(?<=[.!?…]["'”’)`]?)\s+(?=["'“‘(`*[]?[\p{Lu}\p{N}`])/u)
  .map((x) => x.trim())
  .filter(Boolean);

/**
 * Markdown to units: { text, headings, item, paragraph }.
 * headings holds what the unit sits under, nearest first: a "Not tested:" line
 * above a list, then the section heading. Code blocks and quotes are dropped.
 */
export function units(markdown) {
  const out = [];
  let fence = null;
  let section = null;
  let leadIn = null;
  let para = [];
  const under = () => [leadIn, section].filter(Boolean);
  const push = (text, item) => {
    if (!text) return;
    // A list item stays whole; a paragraph is read sentence by sentence.
    let prev = null;
    for (const s of item ? [text] : sentences(text)) {
      out.push({ text: s, prev, headings: under(), item, paragraph: text });
      prev = s;
    }
  };
  const flush = () => {
    const text = clean(para.join(' '));
    para = [];
    if (!text) return;
    leadIn = null;
    push(text, false);
    if (/[:：]$/.test(text)) leadIn = sentences(text).at(-1);
  };
  for (const raw of String(markdown).split(/\r?\n/)) {
    const f = raw.match(/^\s*(```+|~~~+)/);
    if (f) {
      if (!fence) { flush(); fence = f[1]; } else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const quote = /^\s*>/.test(raw);
    const rule = /^\s*([-*_]\s*){3,}$/.test(raw) || /^\s*\|[\s:|-]+$/.test(raw);
    if (!raw.trim() || quote || rule) { flush(); continue; }
    const h = raw.match(/^\s*#{1,6}\s+(.*)$/) || raw.match(/^\s*(?:\*\*|__)([^*_]+)(?:\*\*|__)\s*[:：]?\s*$/);
    if (h) { flush(); section = clean(h[1]); leadIn = null; continue; }
    const item = raw.match(/^\s*(?:[-*+•]|\d+[.)])\s+(.*)$/);
    if (item) { flush(); push(clean(item[1]), true); continue; }
    if (/^\s*\|/.test(raw)) {
      flush();
      push(clean(raw.split('|').map((c) => c.trim()).filter(Boolean).join(' · ')), true);
      continue;
    }
    // An indented line carries on the list item above it.
    const last = out.at(-1);
    if (!para.length && last?.item && /^\s{2,}\S/.test(raw)) {
      last.text = last.paragraph = clean(`${last.text} ${raw}`);
      continue;
    }
    para.push(raw);
  }
  flush();
  return out;
}

function kindOf(text) {
  if (NEVER.some((r) => r.test(text))) return null;
  for (const [kind, rules] of RULES) {
    if (!rules.some((r) => r.test(text))) continue;
    if (NEVER_BY_KIND[kind]?.some((r) => r.test(text))) continue;
    return kind;
  }
  return null;
}

function headingKind(headings) {
  for (const text of headings) {
    const hit = HEADINGS.find(([, r]) => r.test(text));
    if (hit) return { kind: hit[0], text: text.replace(/\s*[:：]$/, '') };
    // "Checks:" under "Not tested" starts a list of its own.
    if (/^\S+(?: \S+)?\s*[:：]$/.test(text)) return null;
  }
  return null;
}
// Under "Not tested", but plainly not a caveat.
const FINE = re(`<<(?:exit(?: code)? 0|pass|passes|passed|green|generated (?:with|by)|co-authored-by)>>|^(?:screenshots?|ekran görüntü(?:sü|leri))[:：]|^(?:tested|verified|fixed)>>|: (?:none|yok)\\.?$|^https?:\\S+$`);
const nothing = /^(?:none|nothing|n\/a|no known|yok|hiçbir)/i;

/** All caveats in one agent message. */
export function detect(markdown) {
  const found = [];
  const seen = new Set();
  for (const u of units(markdown)) {
    // "I haven't tested:" only introduces its list; the items carry the news.
    if (/[:：]$/.test(u.text)) continue;
    if (u.text.length < 3 || nothing.test(u.text)) continue;
    let kind = null;
    let under = null;
    let text = u.text;
    let prev = u.prev;
    for (const part of u.item ? sentences(u.text) : [u.text]) {
      if (!part.endsWith('?') && (kind = kindOf(part))) {
        // A long list item is cut down to the sentence that says it.
        if (!u.item || u.text.length > 160) text = part;
        // "Not verified." alone says nothing; the sentence before it says what.
        if (text.split(' ').length < 4 && prev) text = `${prev} ${text}`;
        break;
      }
      prev = part;
    }
    if (!kind && !u.text.endsWith('?') && !FINE.test(u.text)) {
      const h = headingKind(u.headings);
      if (h) ({ kind, text: under } = h);
    }
    if (!kind) continue;
    if (text.length > 400) text = `${text.slice(0, 397)}...`;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ kind, text, under, paragraph: u.paragraph });
  }
  return found;
}

/** The question a message closes on, or null. */
export function closingQuestion(markdown) {
  const last = units(markdown).at(-1);
  return last && /[?？]["”’)]?$/.test(last.text) ? last.text : null;
}

const words = (s) => new Set((s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}_.-]{3,}/gu) || [])
  .map((w) => w.replace(/[.-]+$/, ''))
  .filter((w) => w.length > 3 && !STOP.has(w)));

/** True when a later message says the same thing is now tested, fixed or done. */
export function resolvedBy(caveat, laterMarkdown) {
  const want = words(caveat.text);
  if (!want.size) return false;
  for (const u of units(laterMarkdown)) {
    if (!POSITIVE.test(u.text) || kindOf(u.text) || headingKind(u.headings)) continue;
    const have = words(u.text);
    let n = 0;
    for (const w of want) if (have.has(w)) n++;
    if (n >= 2 && n / want.size >= 0.4) return true;
    if (want.size === 1 && n === 1) return true;
  }
  return false;
}
