// Picks an emoji sticker for a lyric word. Only a hand-picked set of concrete words gets one, so
// the stickers stay meaningful. Every emoji here is from Emoji 12 or earlier, so it shows up on
// Windows 10 as well as newer systems.

const GROUPS = [
  ['❤️', 'love loved loving lover lovers beloved heart hearts valentine romance'],
  ['💔', 'heartbreak heartbroken broken breakup hurt pain'],
  ['💓', 'heartbeat pulse'],
  ['💋', 'kiss kisses kissed lips'],
  ['🤗', 'hug hugs embrace'],
  ['🔥', 'fire fires flame flames burn burning burned blaze fireplace'],
  ['🥵', 'hot sweat sweating'],
  ['❄️', 'snow snowing snowflake cold freeze freezing frozen winter chill'],
  ['🧊', 'ice icy'],
  ['🌧️', 'rain raining raindrop raindrops drizzle'],
  ['⛈️', 'storm storms thunder thunderstorm'],
  ['⚡', 'lightning electric electricity power voltage bolt energy'],
  ['☁️', 'cloud clouds cloudy'],
  ['☀️', 'sun sunshine sunny sunlight sunrise sunset'],
  ['🌙', 'moon moonlight midnight night nights tonight'],
  ['⭐', 'star stars starlight'],
  ['✨', 'sparkle sparkles shine shining glitter glow glowing shimmer bright light lights magic spell fireflies'],
  ['🌌', 'galaxy universe milky'],
  ['🌈', 'rainbow color colors colour colours'],
  ['🌃', 'neon city skyline downtown'],
  ['🌆', 'dusk twilight'],
  ['🌊', 'wave waves ocean sea tide'],
  ['💧', 'water drop drops tear droplets'],
  ['💦', 'splash melt melting sweat'],
  ['🏖️', 'beach sand shore summer'],
  ['🏔️', 'mountain mountains peak'],
  ['🌲', 'tree trees forest woods pine'],
  ['🌹', 'rose roses'],
  ['🌸', 'flower flowers blossom bloom petals spring cherry'],
  ['🍂', 'autumn leaf leaves'],
  ['🌍', 'earth world globe'],
  ['🪐', 'planet saturn'],
  ['🚀', 'rocket space spaceship launch'],
  ['👽', 'alien aliens'],
  ['🤖', 'robot robots machine'],
  ['💨', 'wind breeze smoke'],
  ['🌪️', 'tornado hurricane twister'],
  ['🌋', 'volcano lava'],
  ['🏜️', 'desert'],
  ['🏝️', 'island paradise'],
  ['✈️', 'plane planes airplane flight fly flying jet airport'],
  ['🕊️', 'dove freedom peace'],
  ['🐦', 'bird birds sparrow'],
  ['🦋', 'butterfly butterflies'],
  ['🐶', 'dog dogs puppy'],
  ['🐱', 'cat cats kitten'],
  ['🐴', 'horse horses'],
  ['🐺', 'wolf wolves howl'],
  ['🦁', 'lion lions'],
  ['🐍', 'snake snakes'],
  ['🐟', 'fish'],
  ['🚗', 'car cars drive driving drove ride'],
  ['🛣️', 'road roads highway street streets'],
  ['🚆', 'train trains railway'],
  ['🚲', 'bike bicycle'],
  ['⛵', 'boat ship sail sailing'],
  ['🗺️', 'map maps'],
  ['🧳', 'travel suitcase luggage journey'],
  ['🏠', 'home house'],
  ['🚪', 'door doors'],
  ['🛏️', 'bed bedroom'],
  ['😴', 'sleep sleeping asleep tired dream dreams'],
  ['⏰', 'time clock hour hours alarm'],
  ['⏳', 'wait waiting'],
  ['♾️', 'forever eternity infinite'],
  ['💵', 'money cash dollar dollars rich paid'],
  ['🥇', 'gold golden win winner champion'],
  ['🏆', 'trophy'],
  ['💎', 'diamond diamonds jewel'],
  ['👑', 'crown king queen royal'],
  ['💍', 'ring wedding marry'],
  ['🔑', 'key keys'],
  ['🔒', 'lock locked'],
  ['⛓️', 'chain chains'],
  ['🎁', 'gift present'],
  ['🎄', 'christmas'],
  ['🎂', 'birthday cake'],
  ['🎉', 'party celebrate celebration confetti'],
  ['🎆', 'fireworks'],
  ['🕯️', 'candle candles'],
  ['💣', 'bomb explode explosion'],
  ['⚔️', 'war battle sword'],
  ['🥊', 'fight fighting punch'],
  ['💀', 'skull dead death die dying'],
  ['👻', 'ghost ghosts haunt haunted'],
  ['😈', 'devil demon'],
  ['😇', 'angel angels'],
  ['🙏', 'pray prayer god heaven church'],
  ['😢', 'cry crying cried tears sad'],
  ['😄', 'smile smiling laugh laughing happy joy'],
  ['😠', 'angry anger rage mad'],
  ['😱', 'scream screaming afraid scared fear'],
  ['🤪', 'crazy insane wild'],
  ['🤡', 'fool clown'],
  ['😎', 'cool sunglasses'],
  ['🤫', 'whisper silence silent quiet hush secret'],
  ['🔊', 'echo echoes loud noise sound voice'],
  ['📢', 'shout shouting scream yell'],
  ['✋', 'hand hands palm'],
  ['👀', 'eyes eye look looking watch watching stare'],
  ['👂', 'ear ears listen listening hear'],
  ['🧠', 'brain mind think thinking thought thoughts'],
  ['💪', 'strong stronger strength muscle'],
  ['👣', 'walk walking footsteps feet step steps'],
  ['🏃', 'run running race chase'],
  ['💃', 'dance dancing dancer'],
  ['🎵', 'music song songs sing singing melody tune'],
  ['🎤', 'microphone mic karaoke'],
  ['🎸', 'guitar'],
  ['🎹', 'piano keys'],
  ['🥁', 'drum drums beat'],
  ['🎧', 'headphones'],
  ['🍷', 'wine'],
  ['🍺', 'beer'],
  ['🥂', 'champagne toast glass'],
  ['🍾', 'bottle'],
  ['☕', 'coffee tea'],
  ['🍎', 'apple'],
  ['🍓', 'strawberry strawberries'],
  ['🍒', 'cherries'],
  ['🍋', 'lemon lemonade'],
  ['🍯', 'honey'],
  ['🍬', 'candy sweet sugar'],
  ['🍕', 'pizza'],
  ['🍽️', 'food eat eating hungry dinner'],
  ['📞', 'phone call calling telephone'],
  ['💬', 'text message messages talk'],
  ['📸', 'camera photo photograph picture'],
  ['📰', 'paper newspaper news headline headlines'],
  ['📖', 'book books read story'],
  ['✉️', 'letter letters mail envelope'],
  ['🔌', 'wire wires plug cable'],
  ['💡', 'idea bulb'],
  ['🎨', 'paint painting canvas'],
  ['🌑', 'dark darkness shadow shadows black'],
  ['🔴', 'red'],
  ['🔵', 'blue'],
  ['🟢', 'green'],
  ['🟡', 'yellow'],
  ['🟣', 'purple violet'],
  ['⚪', 'white'],
  ['🧥', 'coat jacket'],
  ['👗', 'dress'],
  ['👟', 'shoes sneakers'],
  ['🎩', 'hat'],
  ['👖', 'jeans'],
  ['👶', 'baby babies'],
  ['👩', 'mother mom mama woman lady girl'],
  ['👨', 'father dad papa man guy boy'],
  ['👪', 'family'],
  ['🤝', 'friend friends friendship'],
  ['👥', 'crowd people'],
  ['😔', 'alone lonely lonesome'],
  ['🤒', 'sick'],
  ['🛑', 'stop'],
  ['🎮', 'game games'],
  ['⚽', 'ball soccer football'],
  ['🏊', 'swim swimming'],
  ['☂️', 'umbrella'],
];

const MAP = new Map();
for (const [emoji, words] of GROUPS) {
  for (const w of words.split(' ')) if (!MAP.has(w)) MAP.set(w, emoji);
}

// Possible base forms of a word: "burning" -> "burn", "lights" -> "light", "dancing" -> "dance"/"danc".
function forms(w) {
  const out = [w];
  const cut = (n) => w.length > n + 2 && out.push(w.slice(0, -n));
  if (w.endsWith('ies')) out.push(`${w.slice(0, -3)}y`);
  if (w.endsWith('es')) cut(2);
  if (w.endsWith('s')) cut(1);
  if (w.endsWith('ing')) {
    cut(3);
    out.push(`${w.slice(0, -3)}e`);
    if (/(.)\1ing$/.test(w)) out.push(w.slice(0, -4));
  }
  if (w.endsWith('ed')) {
    cut(2);
    out.push(`${w.slice(0, -2)}e`);
    if (/(.)\1ed$/.test(w)) out.push(w.slice(0, -3));
  }
  return out;
}

const cache = new Map();

export function emojiFor(word) {
  const w = (word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (w.length < 3) return '';
  if (cache.has(w)) return cache.get(w);
  let hit = '';
  for (const f of forms(w)) {
    if (MAP.has(f)) {
      hit = MAP.get(f);
      break;
    }
  }
  cache.set(w, hit);
  return hit;
}
