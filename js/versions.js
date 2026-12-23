// The ways one card was printed: reverse holo, Poké Ball pattern, 1st Edition and so on.
// The `finish` saved with a card says which one it is. Nothing there means the regular card.
(() => {
  const word = s => (s || '').trim().toLowerCase().replace(/ /g, '-');
  // Patterns some sets have on top of, or instead of, a plain reverse holo. Collectors count these as part of a master set.
  const PATTERNS = { energy: 'energy pattern', pokeball: 'Poké Ball', greatball: 'Great Ball', ultraball: 'Ultra Ball', masterball: 'Master Ball', loveball: 'Love Ball', friendball: 'Friend Ball', quickball: 'Quick Ball', duskball: 'Dusk Ball', 'team-rocket': 'Team Rocket' };
  const NAMES = { ...PATTERNS, 'reverse-holofoil': 'reverse holo', reverse: 'reverse holo', holo: 'holo', 'non-holo': 'non-holo',
    cosmos: 'cosmos holo', 'cracked-ice': 'cracked ice holo', tinsel: 'tinsel holo', galaxy: 'galaxy holo', crosshatch: 'crosshatch holo', mirror: 'mirror holo', starlight: 'starlight holo', league: 'League', 'player-reward': 'Player Rewards',
    'player-rewards-program': 'Prize Pack', staff: 'staff', 'set-logo': 'set logo stamp', 'pre-release': 'prerelease', snowflake: 'snowflake stamp', 'w-promo': 'W stamp', wotc: 'WotC stamp', gamestop: 'GameStop', 'eb-games': 'EB Games', mcdonalds: 'McDonald’s',
    'toys-r-us': 'Toys “R” Us', 'no-e-reader': 'no e-Reader strip', '1999-2000-copyright': '1999–2000 print', 'missing-expansion-symbol': 'no set symbol', 'no-rarity': 'no rarity mark', shadowless: 'shadowless', 'red-cheeks': 'red cheeks', 'pikachu-tail': 'Pikachu tail stamp' };
  const WORDS = { pokemon: 'Pokémon', poke: 'Poké', ny: 'NY', hp: 'HP', jr: 'JR' };
  const title = s => s.split('-').map(w => WORDS[w] || w.replace(/^[a-z]/, x => x.toUpperCase())).join(' ');       // worlds-2024 -> Worlds 2024
  // 'cosmos+reverse' -> 'cosmos holo, reverse holo', and with a capital for on its own
  const words = key => key ? key.split('+').map(k => NAMES[k] || title(k)).join(', ') : 'regular';
  const name = key => words(key).replace(/^./, x => x.toUpperCase());

  // Versions that aren't part of any set someone could complete: oversized cards, misprints, prizes for the best
  // players, and the reprints in World Championships decks, which have a player's signature on them.
  const ODD = /error|^missing-|inverted|japanese-back|shifted|1999-copyright$|^(winner|finalist|semi-finalist|quarter-finalist|champion|judge|distributor-meeting|top-.+|\d(st|nd|rd|th)-place)$/;
  const SIGNED = new Set(('chris-fulop tsuguyoshi-yamato reed-weichler kevin-nguyen takashi-yoneda michael-gonzalez curran-hill jeremy-maron jimmy-ballard miska-saari hiroki-yano jason-klaczynski liao-fu-guan jeremy-scharff-kim akira-miyazaki tom-roos jun-hasebe '
    + 'dylan-lefavour tristan-robinson paul-atanassov david-cohen tsubasa-nakamura michael-pramawat mychael-bryan stephen-silvestro yuka-furusawa jason-martinez yuta-komatsuda ross-cawthorn gustavo-wada christopher-kan igor-costa zachary-bokhari shuto-itagaki '
    + 'chase-moloney jesse-parker gabriel-fernandez sakuya-ota shao-tong-yen jose-cruz-galindo-resendiz').split(' '));
  const isOdd = v => v.size === 'jumbo' || [...v.stamp, v.subtype].some(x => ODD.test(x) || SIGNED.has(x));

  // from: 'reverse|pokeball' in our own card lists, or { type, foil, stamp, subtype, size } from TCGdex
  function read(from, set) {
    let v;
    if (typeof from === 'string') { const [type, foil = '', stamp, subtype = '', size = ''] = from.split('|'); v = { type, foil, stamp: stamp ? stamp.split('+') : [], subtype, size }; }
    else v = { type: from.type || 'normal', foil: word(from.foil), stamp: (from.stamp || []).map(word), subtype: word(from.subtype), size: from.size === 'jumbo' ? 'jumbo' : '' };
    if (v.subtype === 'unlimited') v.subtype = '';
    if (v.subtype === 'shadowless' && v.stamp.includes('1st-edition')) v.subtype = '';                     // every 1st Edition card of Base Set is
    if (v.subtype === 'shadowless-red-cheek') v.subtype = v.stamp.includes('1st-edition') ? 'red-cheeks' : 'shadowless+red-cheeks';
    if (['gold', 'rainbow', 'firework'].includes(v.foil) || v.foil === 'energy' && set === 'ex6') v.foil = '';       // that's just how the whole card, or every reverse holo in the set, looks
    if (/^ex\d/.test(set) && v.stamp.join() === 'set-logo') { v.type = 'reverse'; v.stamp = []; }                    // the reverse holos of these sets have its logo on them
    return v;
  }

  // Every version of one card, the regular one first: [{ key, name, level, shiny, i }]
  // level 1: the card. 2: its reverse holo and patterns. 3: 1st Edition, cosmos holo, stamps and so on. 4: the odd ones.
  // i: which one of `from` it was.
  function list(from, set = '', rarity = '') {
    const fancy = !/^(|common|uncommon|rare|promo|[curp])$/i.test(rarity);           // a full art is shiny, whatever the data says
    const all = from.map((f, i) => ({ ...read(f, set), i })); if (!all.length) return [{ key: '', name: name(''), level: 1, shiny: fancy, i: -1 }];
    const real = all.filter(v => !isOdd(v)), plain = real.filter(v => v.type !== 'reverse' && !v.foil && !v.stamp.length && !v.subtype);
    const base = /holo|double/i.test(rarity) && plain.find(v => v.type === 'holo') || plain[0] || real[0] || all[0];
    const first = all.some(v => v.stamp.includes('1st-edition')) ? 'Unlimited' : base.type === 'holo' ? 'Holo' : 'Regular';
    const out = [{ key: '', name: first, level: 1, shiny: fancy || base.type !== 'normal', i: base.i }], used = new Set(['']);
    for (const v of all) {
      if (v === base) continue;
      // What's different from the regular card
      const parts = [...v.stamp.filter(s => !base.stamp.includes(s)), v.subtype !== base.subtype && v.subtype, v.foil !== base.foil && v.foil].filter(Boolean), reverse = v.type === 'reverse' && base.type !== 'reverse';
      const pattern = reverse && parts.length === 1 && PATTERNS[parts[0]];
      if (reverse && !pattern) parts.push(parts.length ? 'reverse' : 'reverse-holofoil');
      if (v.size === 'jumbo') parts.push('jumbo');
      if (!parts.length) parts.push(v.type === 'normal' ? 'non-holo' : v.type);
      let key = parts.join('+').slice(0, 60); if (used.has(key)) key = [...parts, v.type].join('+').slice(0, 60);
      if (used.has(key)) continue; used.add(key);
      out.push({ key, name: name(key), level: isOdd(v) ? 4 : reverse && (pattern || key === 'reverse-holofoil') ? 2 : 3, shiny: v.type !== 'normal' || !!v.foil, i: v.i });
    }
    const place = v => v.key ? v.key === 'reverse-holofoil' ? 0 : Object.keys(PATTERNS).indexOf(v.key) + 1 || 99 : -1;
    return out.sort((a, b) => a.level - b.level || place(a) - place(b));
  }

  // Cards saved before versions had names of their own have TCGplayer's word for the regular one.
  const clean = finish => !finish || /^(normal|holofoil|unlimited(-holofoil)?)$/.test(finish) ? '' : finish.replace(/^1st-edition-holofoil$/, '1st-edition');
  // The name on the little tag in a pocket. The regular card has none.
  const tag = finish => { const key = clean(finish); return key === 'reverse-holofoil' ? 'Reverse' : key && name(key); };

  globalThis.VERSIONS = { list, name, words, tag, clean };
})();
