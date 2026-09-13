// lib/scraper.js
//
// Shared logic used by both /api/rates.js and /api/latest-iqd-rate.js.
//
// CHANGED: this now extracts a rate PER CITY from each post, instead of only
// matching بغداد. Cities the channels don't post about simply come back
// absent — never guessed, and never filled in with another city's number.

// Add or remove channels here — the only thing you touch to change sources.
//
// `type` selects the parser:
//   'telegram' (default) — public t.me/s/ channel preview, multi-city
//   'exchange'           — an exchange company's own rate board (HTML), single city
//   'json'               — a JSON endpoint, for sites that render rates with
//                          JavaScript (their HTML contains no numbers, so the
//                          'exchange' parser would find nothing)
//   'facebook'           — a Facebook Page's posts via the Graph API. NOT
//                          scraping facebook.com (that's blocked and against
//                          their ToS) — this needs a Page access token, so it
//                          only works for a Page you own or have been granted
//                          access to. See README.
const CHANNELS = [
  { id: 'dollariraqi', label: 'بورصة الكفاح والحارثية (@dollariraqi)', url: 'https://t.me/s/dollariraqi' },
  { id: 'dollar_price', label: 'سعر الدولار اليوم (@dollar_price)', url: 'https://t.me/s/dollar_price' },
  {
    id: 'azura_gold',
    label: 'ئازورا گۆڵد - هەولێر (@azura_gold)',
    url: 'https://t.me/s/azura_gold',
    // Kurdistan region only — restricting the city pool means a passing
    // mention of بغداد in a post can never be published as a Baghdad rate
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    // Its usual post gives ONE dollar rate ("نرخی دۆلار ••• 154.000 دینار")
    // with the city only in the signature (زێڕینگری ئازورا ــ هەولێر).
    //
    // That single rate is published for ALL THREE Kurdistan cities, because
    // the channel covers the region rather than just its own shop. This is a
    // deliberate, per-channel exception to the usual rule that a city never
    // borrows another city's number — it is opt-in via `defaultCities` and
    // applies to this source only.
    //
    // If a post ever names cities individually, the city-adjacency extractor
    // handles it and this fallback never fires.
    defaultCities: ['erbil', 'sulaymaniyah', 'duhok']
  },
  {
    id: 'kukh_alomlat',
    label: 'شركة القصر للصرافة (@Kukh_alomlat)',
    url: 'https://t.me/s/Kukh_alomlat',
    // Posts a full buy/sell board rather than a single figure, in two
    // different layouts. Needs the dedicated reader, not the labelled-line one.
    format: 'buySell',
    side: 'mid',
    // a Baghdad exchange (حي العدل). Its posts quote buy and sell 150 apart;
    // the first figure on the dollar line is taken, and averaging across the
    // Baghdad sources smooths any buy/sell difference
    cities: ['baghdad'],
    defaultCities: ['baghdad']
  },
  {
    id: 'iqborsa',
    label: 'بورصة العراق (@iqborsa)',
    url: 'https://t.me/s/iqborsa',
    cities: ['baghdad'],
    defaultCities: ['baghdad']
  },
  {
    id: 'nrxidolar',
    label: 'نرخی دۆلار (@nrxidolar)',
    url: 'https://t.me/s/nrxidolar',
    // Names the city next to the number ("بۆڕسەی هەولێر 154,000"), so
    // city-adjacency does the work. The fallback is still configured for the
    // posts that give one regional figure without naming a city.
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    defaultCities: ['erbil', 'sulaymaniyah', 'duhok']
  },
  {
    id: 'pmcgroup',
    label: 'PMC نرخی دۆلار (@PMCgroup)',
    url: 'https://t.me/s/PMCgroup',
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    defaultCities: ['erbil', 'sulaymaniyah', 'duhok']
  },
  {
    id: 'bazari_dolaraka',
    label: 'بازاڕی دۆلارەکە (@bazari_dolaraka)',
    url: 'https://t.me/s/bazari_dolaraka',
    // posts are just "$100=154,050" — no city, no dollar word
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    defaultCities: ['erbil', 'sulaymaniyah', 'duhok']
  },
  {
    id: 'pashagoldd',
    label: 'Pasha Gold - نرخی دراوەکان (@pashagoldd)',
    url: 'https://t.me/s/pashagoldd',
    // "#دۆلار بەرامبەر #دیناری_عێراقی" then "$100 = 154,150"
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    defaultCities: ['erbil', 'sulaymaniyah', 'duhok']
  },
  {
    id: 'khaki_shaqlawa',
    label: 'خاكي شقلاوة - أربيل (khakishaqlawa.com)',
    url: 'https://khakishaqlawa.com/',
    type: 'exchange',
    // This is an Erbil exchange company, so its board IS the Erbil rate —
    // the Telegram channels only publish Baghdad, so this fills a real gap.
    city: 'erbil',
    // Their board quotes buy/sell per $100. 'mid' is the fairest single number
    // for budgeting; set to 'sell' if you'd rather use what you'd pay to buy
    // dollars, or 'buy' for what you'd get selling them.
    side: 'mid'
  }

  ,
  {
    id: 'tekan',
    label: 'صرافة تيكان - أربيل (tekanexchange.net)',
    url: 'https://tekanexchange.net/api/rates',
    type: 'json',
    city: 'erbil',
    side: 'mid',
    // The response is a BARE ARRAY (no wrapper object), so listPath is empty.
    // Rates are already per $1 — buyRate 1560 / sellRate 1565 — not per $100.
    listPath: '',
    match: { field: 'currencyCode', value: 'USD' },
    buyField: 'buyRate',
    sellField: 'sellRate',
    // Each row carries its own `updatedAt`, and this endpoint has been seen
    // serving a USD figure months out of date. A stale rate published as live
    // is worse than no rate, so anything older than this is rejected and the
    // channel reports success:false with the age in its error.
    updatedAtField: 'updatedAt',
    maxAgeDays: 7,
    // OFF for now: when checked, their USD row was 66 days old while the
    // market had moved ~20 dinars. Leaving it on would fetch and fail on every
    // request and show a permanent "unavailable" source in the app, which is
    // misleading for something known-stale rather than temporarily down.
    //
    // Flip to true once their endpoint updates regularly — check the USD row's
    // `updatedAt` at https://tekanexchange.net/api/rates. Everything else is
    // already configured and tested; no other change is needed.
    enabled: false
  }
];

/** Channels actually in use. `enabled: false` keeps config without fetching. */
const ACTIVE_CHANNELS = CHANNELS.filter(c => c.enabled !== false);

// The Central Bank peg barely moves (it's policy-set, not market-set), so
// a constant is fine — just double check it every so often.
const OFFICIAL_RATE_IQD = 1310;

const CACHE_MS = 5 * 60 * 1000; // re-scrape each channel at most every 5 min

// ---------------------------------------------------------------------
// Cities
// ---------------------------------------------------------------------
// `id` is what the app matches on, so keep these stable.
//
// `aliases` covers the spelling variants these channels actually use:
// with/without the ال- prefix, أ/ا at the start (very common in casual
// posts), and the Kurdish-Arabic forms for the northern cities. Aliases are
// matched against text that has already been normalised by normalizeArabic()
// below, so diacritics and letter variants don't need separate entries.
const CITIES = [
  { id: 'baghdad',      label: 'بغداد',      aliases: ['بغداد'] },
  // Kurdish spellings sit alongside the Arabic ones; normalizeArabic() is
  // applied to aliases as well as to post text, so both forms converge.
  { id: 'erbil',        label: 'أربيل',      aliases: ['اربيل', 'اربل', 'هولير', 'هەولێر', 'ھەولێر'] },
  { id: 'sulaymaniyah', label: 'السليمانية', aliases: ['السليمانيه', 'سليمانيه', 'سليماني', 'سلێمانی', 'سلێمانی', 'سليماني'] },
  { id: 'duhok',        label: 'دهوك',       aliases: ['دهوك', 'دهك', 'دهۆک', 'دھۆک'] },
  { id: 'mosul',        label: 'الموصل',     aliases: ['الموصل', 'موصل', 'نينوى'] },
  { id: 'basra',        label: 'البصرة',     aliases: ['البصره', 'بصره'] },
  { id: 'kirkuk',       label: 'كركوك',      aliases: ['كركوك'] },
  { id: 'najaf',        label: 'النجف',      aliases: ['النجف', 'نجف'] },
  { id: 'karbala',      label: 'كربلاء',     aliases: ['كربلاء', 'كربلا'] },
  { id: 'anbar',        label: 'الأنبار',    aliases: ['الانبار', 'انبار', 'الرمادي', 'رمادي'] },
  { id: 'diyala',       label: 'ديالى',      aliases: ['ديالى', 'بعقوبة', 'بعقوبه'] },
  { id: 'babil',        label: 'بابل',       aliases: ['بابل', 'الحلة', 'الحله'] }
];

/**
 * Normalises Arabic text so alias matching doesn't need to account for every
 * spelling: strips diacritics/tatweel, unifies أإآ→ا, ى→ي, ة→ه, and converts
 * Arabic-Indic digits (٠-٩ and ۰-۹) to ASCII so the number regex works on
 * posts that use them.
 */
function normalizeArabic(text) {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '') // diacritics
    .replace(/\u0640/g, '')                                          // tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    // Kurdish (Sorani) letters — Kurdistan channels write هەولێر / سلێمانی /
    // دھۆک with characters that don't exist in Arabic. Aliases are normalised
    // through this same function, so both sides land on the same form and the
    // Arabic and Kurdish spellings of a city match each other.
    .replace(/ک/g, 'ك')
    .replace(/[یێ]/g, 'ي')
    .replace(/ۆ/g, 'و')
    .replace(/ە/g, 'ه')
    .replace(/ھ/g, 'ه')
    .replace(/ڵ/g, 'ل')
    .replace(/ڕ/g, 'ر')
    .replace(/پ/g, 'ب')
    .replace(/[ڤﭬ]/g, 'ف')
    .replace(/گ/g, 'ك')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

// A price like 154.100 / 154,100 (IQD per $100) or 1541 / 1,541 (per $1).
const RATE_NUMBER = /(\d{2,3}[.,]\d{3}|\d{4,6})/;

/**
 * Converts a matched number to IQD-per-USD.
 *
 * Channels quote per $100 ("154.100") far more often than per $1, so the
 * result is sanity-checked against a plausible band and rescaled if needed.
 * Anything still outside the band is rejected rather than published — a bad
 * number is worse than a missing one.
 */
function toRatePerUsd(raw) {
  const digits = parseInt(String(raw).replace(/[.,]/g, ''), 10);
  if (!Number.isFinite(digits)) return null;

  const candidates = [digits / 100, digits, digits / 1000];
  for (const value of candidates) {
    // parallel-market USD/IQD has sat roughly between 1,100 and 2,500
    if (value >= 1000 && value <= 3000) return +value.toFixed(2);
  }
  return null;
}

// Words that mark a line as being about something OTHER than the USD rate.
// Gold channels post ounce prices and per-karat gold prices in the same
// message, and some of those numbers fall inside a plausible rate range —
// e.g. "زێڕی عەیار 22 به 1.000 ملیۆن" parses to 1000, which would otherwise be
// published as a dollar rate. Anchoring on the label is the only safe way.
const NOT_A_RATE_WORDS = [
  'عەیار', 'عيار', 'ئۆنسە', 'اونصة', 'اونص', 'ounce',
  'زێڕ', 'زير', 'ذهب', 'گرام', 'غرام', 'ملیۆن', 'مليون', 'هەزار',
  // these channels also post news, which is full of "155 billion dollars"
  // style figures; excluding the scale words keeps them out
  'ملیار', 'مليار', 'بلیۆن', 'بليون', 'trillion', 'billion',
  // and market/stock chatter that mentions dollars without being a rate
  'پشک', 'سهم', 'کۆمپانیا', 'شركة',
  // @iqborsa's boilerplate quotes the CBI's official 132,000 per $100. That
  // parses to a plausible 1320 and would be published as a MARKET rate, which
  // is exactly what the source picker exists to keep separate.
  'المركزي', 'مركزي', 'الرسمي', 'رسمي', 'ناوەندی', 'فەرمی',
  // Exchange boards list every currency they trade. Lines like
  // "دولار كندي ... الشراء 100 كندي = 67$" contain a dollar word AND numbers,
  // so without this they get read as the USD rate.
  'كندي', 'استرالي', 'استرالي', 'اردني', 'أردني', 'اماراتي', 'إماراتي',
  'سعودي', 'كويتي', 'تركي', 'يورو', 'استرليني', 'إسترليني', 'جنيه',
  'ليرة', 'درهم', 'ريال', 'كەنەدی', 'ئۆسترالی'
];
// '$' matters as much as the words: several channels post nothing but
// "100$=154,100" or "$100 = 154,150", with no دۆلار anywhere on the line.
const DOLLAR_WORDS = ['دۆلار', 'دولار', 'dollar', 'usd', '$'];
const RATE_WORDS = ['نرخ', 'سعر', 'rate'];

/**
 * True when the text names a city the channel is NOT scoped to.
 *
 * Guards the labeled-rate fallback: if a Kurdistan-scoped channel posts
 * "بغداد 154.100", city-adjacency finds nothing (Baghdad is filtered out) and
 * the fallback would otherwise publish that Baghdad number as a Kurdistan
 * rate. Seeing an excluded city named at all means the post isn't a
 * region-wide rate, so the fallback stays out of it.
 */
function mentionsExcludedCity(rawText, allowedCities) {
  if (!allowedCities || !allowedCities.length) return false;
  const text = normalizeArabic(rawText);
  return CITIES
    .filter(c => !allowedCities.includes(c.id))
    .some(c => c.aliases.some(a => text.includes(normalizeArabic(a))));
}

/**
 * Finds the USD rate on a line identified by its LABEL rather than by an
 * adjacent city name.
 *
 * Needed for channels that post a single regional rate with the city only in
 * the signature — e.g. @azura_gold, whose message reads
 * "💵 نرخی دۆلار ••• 154.000 دینار" with "هەولێر" many lines below, next to a
 * phone number. City-adjacency matching finds nothing there, and grabbing any
 * number would pick up the gold prices.
 */
/** Currency markers that mean "the USD block has ended". */
const OTHER_CURRENCY_MARKERS = [
  '🇪🇺', '🇹🇷', '🇬🇧', '🇯🇴', '🇦🇪', '🇸🇦', '🇨🇦', '🇦🇺', '🇰🇼',
  '€', '£', 'يورو', 'تركي', 'استرليني', 'اردني', 'اماراتي', 'سعودي',
  'كندي', 'استرالي', 'درهم', 'ريال', 'دينار اردني',
];

/**
 * Reads a buy/sell exchange board posted as Telegram text.
 *
 * @Kukh_alomlat posts the same board in several shapes:
 *
 *   "$$🇺🇸🇺🇸$"                    ← header
 *   "البيع 155,000 الشراء 154,500"  ← both on one line
 *
 * ...or, on other days:
 *
 *   "$$$$🇺🇸🇺🇸$$$"
 *   ""                              ← blank line
 *   "البيع     154,750"             ← one per line
 *   "الشراء    154,500"
 *
 * The old single-line reader took whichever number came first — the SELL
 * price — and the blank-line variant defeated it entirely, returning nothing.
 *
 * @param {string} rawText
 * @param {'mid'|'buy'|'sell'} side
 * @returns {number|null} rate per 1 USD
 */
function extractBuySellRate(rawText, side) {
  const lines = normalizeArabic(rawText).split('\n').map(l => l.trim());

  // find the USD header: a line with the flag or a $ run, and no other currency
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const isUsdHeader = (l.includes('🇺🇸') || /\${2,}/.test(l))
      && !OTHER_CURRENCY_MARKERS.some(m => l.includes(m));
    if (isUsdHeader) { start = i; break; }
  }
  if (start === -1) return null;

  let sell = null;
  let buy = null;

  // scan the USD block: stop at the next currency, or after a few lines
  for (let i = start; i < Math.min(lines.length, start + 8); i++) {
    const line = lines[i];
    if (i > start && OTHER_CURRENCY_MARKERS.some(m => line.includes(m))) break;
    if (NOT_A_RATE_WORDS.some(w => line.includes(w))) continue;

    const hasSell = line.includes('البيع') || line.includes('بيع');
    const hasBuy = line.includes('الشراء') || line.includes('شراء');
    if (!hasSell && !hasBuy) continue;

    // numbers on this line, else on the next non-empty one (the stacked layout)
    let nums = (line.match(/\d[\d.,]*/g) || []);
    if (!nums.length) {
      for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
        if (!lines[j]) continue;                                   // skip blanks
        if (OTHER_CURRENCY_MARKERS.some(m => lines[j].includes(m))) break;
        nums = (lines[j].match(/\d[\d.,]*/g) || []);
        break;
      }
    }
    const parsed = nums.map(toRatePerUsd).filter(Boolean);
    if (!parsed.length) continue;

    // both labels on one line: they appear in the order البيع … الشراء
    if (hasSell && hasBuy && parsed.length >= 2) {
      const sellFirst = line.indexOf('بيع') < line.indexOf('شراء');
      sell = sellFirst ? parsed[0] : parsed[1];
      buy = sellFirst ? parsed[1] : parsed[0];
    } else if (hasSell && sell === null) {
      sell = parsed[0];
    } else if (hasBuy && buy === null) {
      buy = parsed[0];
    }
  }

  if (sell === null && buy === null) return null;
  if (side === 'sell') return sell !== null ? sell : buy;
  if (side === 'buy') return buy !== null ? buy : sell;
  // 'mid' is the fairest single number for budgeting, and matches how the
  // exchange-board sources (khaki, tekan) already report
  if (sell !== null && buy !== null) return (sell + buy) / 2;
  return sell !== null ? sell : buy;
}

/**
 * True for a line that is a calendar date rather than a price.
 *
 * Azura's posts open with "ئەمڕۆ 12 - 09 - 2026". When the dollar label lands
 * on its own line, the "numbers are on the next line" fallback below would
 * read that date and publish the YEAR as the rate — 2026 is a plausible-looking
 * per-dollar figure, so it passed every sanity check and surfaced as a
 * 202,600 exchange rate.
 */
function looksLikeDateLine(line) {
  const t = String(line || '');
  return /\d{1,2}\s*[-\/.]\s*\d{1,2}\s*[-\/.]\s*\d{2,4}/.test(t)      // 12-09-2026
    || /\d{4}\s*[-\/.]\s*\d{1,2}\s*[-\/.]\s*\d{1,2}/.test(t);          // 2026-09-12
}

function extractLabeledRate(rawText) {
  const norm = (v) => normalizeArabic(String(v));
  const excluded = NOT_A_RATE_WORDS.map(norm);
  const dollars = DOLLAR_WORDS.map(norm);
  const rates = RATE_WORDS.map(norm);

  const lines = normalizeArabic(rawText).split('\n');
  const candidates = [];

  const numbersIn = (line) => (line.match(/\d[\d.,]{2,}/g) || [])
    .map(toRatePerUsd)
    .filter(Boolean);

  lines.forEach((line, i) => {
    if (!dollars.some(w => line.includes(w))) return;      // must mention dollars
    if (excluded.some(w => line.includes(w))) return;      // ...but not gold/ounce/official
    if (looksLikeDateLine(line)) return;                   // ...and never a date

    let nums = numbersIn(line);

    // Bourse-style posts put the label on one line and the figures on the
    // next ("سعر الدولار" / "بيع 154,250  شراء 154,100"), so fall through to
    // the following line when this one carries no usable number — but only if
    // that line isn't itself excluded.
    if (!nums.length) {
      const next = lines[i + 1];
      if (next && !excluded.some(w => next.includes(w)) && !looksLikeDateLine(next)) nums = numbersIn(next);
    }
    if (!nums.length) return;

    // a line that also says "price/نرخ/سعر" is the strongest signal
    candidates.push({ rate: nums[0], strong: rates.some(w => line.includes(w)) });
  });

  if (!candidates.length) return null;
  const strong = candidates.find(c => c.strong);
  return (strong || candidates[0]).rate;
}

/**
 * Pulls every city rate out of one message.
 *
 * Scans for city names, then looks for a number in the text BETWEEN that city
 * and the next city mention (capped at 60 chars). Bounding at the next city
 * is what stops "أربيل ... بغداد 154.100" from wrongly assigning Baghdad's
 * number to Erbil.
 */
function extractCityRates(rawText, allowedCities) {
  const text = normalizeArabic(rawText);
  const hits = [];

  // A channel can declare which cities it covers. A Kurdistan-only channel
  // must never publish a Baghdad number just because a post happens to
  // mention بغداد in passing (a comparison, a news line, an ad).
  const pool = allowedCities && allowedCities.length
    ? CITIES.filter(c => allowedCities.includes(c.id))
    : CITIES;

  pool.forEach(city => {
    city.aliases.forEach(alias => {
      const needle = normalizeArabic(alias);
      let from = 0;
      for (;;) {
        const at = text.indexOf(needle, from);
        if (at === -1) break;
        hits.push({ city: city.id, at, end: at + needle.length });
        from = at + needle.length;
      }
    });
  });

  if (!hits.length) return {};
  hits.sort((a, b) => a.at - b.at);

  const out = {};
  hits.forEach((hit, i) => {
    const next = hits[i + 1];
    const limit = Math.min(next ? next.at : text.length, hit.end + 60);
    let window = text.slice(hit.end, limit);

    // Strip any calendar date out of the window before looking for a number.
    // A city name sitting next to "ئەمڕۆ 12 - 09 - 2026" would otherwise
    // publish the YEAR as that city's rate — the same 202,600 fault the
    // labelled path had, reached by a different route.
    window = window
      .replace(/\d{1,2}\s*[-\/.]\s*\d{1,2}\s*[-\/.]\s*\d{2,4}/g, ' ')
      .replace(/\d{4}\s*[-\/.]\s*\d{1,2}\s*[-\/.]\s*\d{1,2}/g, ' ');

    const match = window.match(RATE_NUMBER);
    if (!match) return;
    const rate = toRatePerUsd(match[1]);
    // first mention of a city in a post wins — later ones are usually
    // yesterday's comparison or a buy/sell second figure
    if (rate && out[hit.city] === undefined) out[hit.city] = rate;
  });

  return out;
}

// ---------------------------------------------------------------------
// Scraping
// ---------------------------------------------------------------------
// NOTE on Vercel: this cache lives in memory for as long as a given
// function instance stays "warm". Vercel may spin up a fresh, empty-cache
// instance between requests if traffic is light — that's fine, it just
// means occasional requests take slightly longer while it re-scrapes,
// never a broken response.
const cache = {}; // { [channelId]: { data, fetchedAt } }

// Pulls the plain text out of each Telegram message bubble without an
// HTML-parsing library.
function extractMessages(html) {
  const blocks = [...html.matchAll(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/g)];
  return blocks.map(m =>
    m[1]
      .replace(/<br\s*\/?>/gi, '\n')   // line breaks matter for the "number on next line" case
      .replace(/<[^>]+>/g, '')          // strip remaining tags (links, bold, emoji spans)
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  );
}

/**
 * Parses an exchange company's rate board (e.g. khakishaqlawa.com).
 *
 * Deliberately markup-agnostic: rather than depending on a particular table
 * structure, it strips tags to plain text and finds the IQD row by its label,
 * then reads the next two numbers as buy and sell. A site redesign that keeps
 * the same visible content therefore keeps working.
 *
 * Boards quote per $100 (e.g. 153,725), which toRatePerUsd() normalises.
 */
function parseExchangeBoard(html, channel) {
  // collapse to text, keeping row boundaries so labels stay next to numbers
  const text = normalizeArabic(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(tr|div|p|li)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/[ \t]+/g, ' ')
  );

  // the USD/IQD row: labelled IQD or دینار (Kurdish دینار / Arabic دينار)
  const lines = text.split('\n');
  for (const line of lines) {
    if (!/IQD|دينار|دينار|دينار/i.test(line) && !/دينار/.test(line) && !/IQD/i.test(line)) continue;
    const nums = (line.match(/\d[\d.,]{2,}/g) || [])
      .map(n => toRatePerUsd(n))
      .filter(Boolean);
    if (nums.length >= 2) {
      const [buy, sell] = nums;
      const side = channel.side || 'mid';
      const rate = side === 'buy' ? buy
        : side === 'sell' ? sell
          : +((buy + sell) / 2).toFixed(2);
      return { rate, buy, sell };
    }
    if (nums.length === 1) return { rate: nums[0], buy: nums[0], sell: nums[0] };
  }
  return null;
}

async function scrapeExchangeBoard(channel) {
  const response = await fetch(channel.url, {
    headers: {
      // these boards commonly reject requests without a browser-like UA
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en,ar;q=0.9,ku;q=0.8'
    }
  });
  if (!response.ok) throw new Error(`${channel.id} returned HTTP ${response.status}`);

  const parsed = parseExchangeBoard(await response.text(), channel);
  if (!parsed) throw new Error(`No IQD rate found on ${channel.id}`);

  const city = channel.city || 'erbil';
  return {
    id: channel.id,
    label: channel.label,
    ratePerUsd: parsed.rate,
    ratePer100Usd: Math.round(parsed.rate * 100),
    buyPerUsd: parsed.buy,
    sellPerUsd: parsed.sell,
    cityRates: { [city]: parsed.rate },
    cities: [city],
    sourceSnippet: `buy ${parsed.buy} / sell ${parsed.sell}`,
    fetchedAt: new Date().toISOString()
  };
}

/** Walks a dotted path ("data.rates") through an object, tolerating gaps. */
function atPath(obj, path) {
  if (!path) return obj;
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
}

/**
 * Reads a rate from a JSON endpoint — for sites that render their board with
 * JavaScript, where there is nothing to scrape in the HTML.
 *
 * Configured rather than hardcoded, because every site's JSON differs: point
 * `listPath` at the array, `match` at the USD row, and name the buy/sell
 * fields. Falls back to scanning for a USD-looking entry if `match` is absent.
 */
async function scrapeJsonSource(channel) {
  const response = await fetch(channel.url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*'
    }
  });
  if (!response.ok) throw new Error(`${channel.id} returned HTTP ${response.status}`);

  const data = await response.json();
  const list = atPath(data, channel.listPath);
  if (!Array.isArray(list)) throw new Error(`${channel.id}: no array at "${channel.listPath || '(root)'}"`);

  const m = channel.match || { field: 'code', value: 'USD' };
  const row = list.find(r => r && String(r[m.field] || '').toUpperCase().includes(String(m.value).toUpperCase()));
  if (!row) throw new Error(`${channel.id}: no ${m.value} row found`);

  const buy = toRatePerUsd(row[channel.buyField || 'buy']);
  const sell = toRatePerUsd(row[channel.sellField || 'sell']);
  const usable = [buy, sell].filter(Boolean);
  if (!usable.length) throw new Error(`${channel.id}: ${m.value} row had no usable rate`);

  // Reject data that is too old to be a live rate. Some endpoints keep serving
  // their last value indefinitely, with only `updatedAt` revealing that it
  // hasn't moved in months — publishing that as today's rate would be wrong.
  let ageDays = null;
  const stampField = channel.updatedAtField;
  if (stampField && row[stampField]) {
    const stamp = new Date(row[stampField]);
    if (!isNaN(stamp)) {
      ageDays = Math.floor((Date.now() - stamp.getTime()) / 86400000);
      const limit = channel.maxAgeDays || 7;
      if (ageDays > limit) {
        throw new Error(
          `${channel.id}: ${m.value} rate is ${ageDays} days old `
          + `(updated ${row[stampField]}), older than the ${limit}-day limit`
        );
      }
    }
  }

  const side = channel.side || 'mid';
  const rate = (side === 'buy' && buy) ? buy
    : (side === 'sell' && sell) ? sell
      : +(usable.reduce((a, b) => a + b, 0) / usable.length).toFixed(2);

  const city = channel.city || 'erbil';
  return {
    id: channel.id,
    label: channel.label,
    ratePerUsd: rate,
    ratePer100Usd: Math.round(rate * 100),
    buyPerUsd: buy || null,
    sellPerUsd: sell || null,
    cityRates: { [city]: rate },
    cities: [city],
    sourceSnippet: `buy ${buy || '—'} / sell ${sell || '—'}`,
    fetchedAt: new Date().toISOString()
  };
}

/**
 * Reads recent posts from a Facebook Page via the Graph API and runs the same
 * per-city extraction used for Telegram — a rate post is a rate post,
 * whichever platform it's on.
 *
 * Requires a Page access token in `process.env.FB_PAGE_TOKEN` (or a per-channel
 * `tokenEnv`). Deliberately NOT a facebook.com scrape: that is blocked for
 * datacenter IPs and violates Facebook's terms.
 */
async function scrapeFacebookPage(channel) {
  const tokenVar = channel.tokenEnv || 'FB_PAGE_TOKEN';
  const token = process.env[tokenVar];
  if (!token) {
    throw new Error(`${channel.id}: ${tokenVar} is not set — see README on getting a Page token`);
  }

  const version = channel.graphVersion || 'v21.0';
  const limit = channel.postLimit || 15;
  const url = `https://graph.facebook.com/${version}/${encodeURIComponent(channel.pageId)}/posts`
    + `?fields=message,created_time&limit=${limit}&access_token=${encodeURIComponent(token)}`;

  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  const body = await response.json().catch(() => null);

  if (!response.ok || (body && body.error)) {
    // surface Facebook's own message — token expiry and permission problems
    // are by far the most common failure, and they're self-explanatory
    const msg = body && body.error ? body.error.message : `HTTP ${response.status}`;
    throw new Error(`${channel.id}: ${msg}`);
  }

  const posts = (body && body.data) || [];
  // newest first from Graph, so scan forward and merge — same approach as
  // Telegram, where the newest post may only cover one city
  const rates = {};
  let sourceSnippet = null;
  for (const post of posts) {
    if (!post.message) continue;
    const found = extractCityRates(post.message, channel.cities);
    Object.keys(found).forEach(city => {
      if (rates[city] === undefined) rates[city] = found[city];
    });
    if (!sourceSnippet && Object.keys(found).length) {
      sourceSnippet = post.message.trim().slice(0, 120);
    }
    if (channel.cities && Object.keys(rates).length === channel.cities.length) break;
  }

  if (!Object.keys(rates).length) {
    throw new Error(`No city rate found in the last ${limit} posts from ${channel.id}`);
  }

  return {
    id: channel.id,
    label: channel.label,
    ratePerUsd: rates.baghdad !== undefined ? rates.baghdad : null,
    ratePer100Usd: rates.baghdad !== undefined ? Math.round(rates.baghdad * 100) : null,
    cityRates: rates,
    cities: Object.keys(rates),
    sourceSnippet,
    fetchedAt: new Date().toISOString()
  };
}

async function scrapeChannel(channel) {
  if (channel.type === 'facebook') return scrapeFacebookPage(channel);
  if (channel.type === 'json') return scrapeJsonSource(channel);
  if (channel.type === 'exchange') return scrapeExchangeBoard(channel);
  const response = await fetch(channel.url, {
    headers: { 'User-Agent': 'Mozilla/5.0' } // some hosts block requests with no UA
  });
  if (!response.ok) throw new Error(`Telegram page returned HTTP ${response.status}`);
  const html = await response.text();

  const messages = extractMessages(html);

  // Posts run oldest -> newest. Scan backwards and merge: the newest post
  // usually covers Baghdad only, while a slightly older one may list the
  // other cities, so taking just the first match would lose them. Each city
  // keeps its NEWEST value, and we stop early once every city is filled.
  const rates = {};
  const seenAt = {};
  let sourceSnippet = null;
  const expectedCityCount = (channel.cities && channel.cities.length) || CITIES.length;

  for (let i = messages.length - 1; i >= 0; i--) {
    const text = messages[i];
    const found = extractCityRates(text, channel.cities);

    // Channels that post one regional rate label it rather than naming a city
    // on the same line. `defaultCities` (or `defaultCity`) says which cities
    // that one rate should be published for.
    const fallbackCities = channel.defaultCities
      || (channel.defaultCity ? [channel.defaultCity] : null)
      // a buy/sell board is that shop's rate for the city it trades in
      || (channel.format === 'buySell' ? (channel.cities || null) : null);

    if (!Object.keys(found).length && fallbackCities
        && !mentionsExcludedCity(text, channel.cities)) {
      const labeled = channel.format === 'buySell'
        ? extractBuySellRate(text, channel.side || 'mid')
        : extractLabeledRate(text);
      if (labeled) fallbackCities.forEach(c => { found[c] = labeled; });
    }

    const keys = Object.keys(found);
    if (!keys.length) continue;

    keys.forEach(city => {
      if (rates[city] === undefined) {
        rates[city] = found[city];
        seenAt[city] = i;
      }
    });
    if (!sourceSnippet) sourceSnippet = text.trim().slice(0, 120);
    if (Object.keys(rates).length === expectedCityCount) break;
  }

  if (!Object.keys(rates).length) {
    throw new Error(`No city rate found in recent posts from ${channel.id}`);
  }

  return {
    id: channel.id,
    label: channel.label,
    // Baghdad stays the headline figure for backwards compatibility with any
    // existing consumer of ratePerUsd / ratePer100Usd.
    ratePerUsd: rates.baghdad !== undefined ? rates.baghdad : null,
    ratePer100Usd: rates.baghdad !== undefined ? Math.round(rates.baghdad * 100) : null,
    cityRates: rates,                       // { baghdad: 1541, erbil: 1545, ... }
    cities: Object.keys(rates),
    sourceSnippet,
    fetchedAt: new Date().toISOString()
  };
}

async function getChannelRate(channel) {
  const entry = cache[channel.id] || { data: null, fetchedAt: 0 };
  const isStale = Date.now() - entry.fetchedAt > CACHE_MS;

  if (!isStale && entry.data) return { ...entry.data, success: true, stale: false };

  try {
    const data = await scrapeChannel(channel);
    cache[channel.id] = { data, fetchedAt: Date.now() };
    return { ...data, success: true, stale: false };
  } catch (err) {
    // Scrape failed for this one channel — fall back to its last good
    // value if we have one, rather than dropping it from the response.
    if (entry.data) return { ...entry.data, success: true, stale: true, warning: err.message };
    return { id: channel.id, label: channel.label, success: false, error: err.message };
  }
}

module.exports = {
  CHANNELS,
  ACTIVE_CHANNELS,
  parseExchangeBoard,
  scrapeJsonSource,
  scrapeFacebookPage,
  atPath,
  CITIES,
  OFFICIAL_RATE_IQD,
  getChannelRate,
  // exported for testing
  extractCityRates,
  extractLabeledRate,
  looksLikeDateLine,
  extractBuySellRate,
  mentionsExcludedCity,
  normalizeArabic,
  toRatePerUsd
};
