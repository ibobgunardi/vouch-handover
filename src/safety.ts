// A person in danger must reach the top of the handover even when the model misses it, so code looks for it too.
// The list leans towards too many hits: a false alarm costs one glance, a missed one can cost a life.
const PERSON_AT_RISK = new RegExp(
  [
    // English
    String.raw`\b(?:chest (?:pain|tight)\w*|pain in (?:his|her|their|the|my) chest|heart attack|cardiac|stroke|seizures?|convuls\w+|unconscious|unresponsive|faint(?:ed|ing|s)?|passed out|collaps(?:ed|ing) (?:in|on|at|near|by|while|after|outside)|(?:guest|staff|man|woman|child|he|she|they) (?:has |have |had )?collapsed)\b`,
    String.raw`\b(?:(?:not|stopped|trouble|difficulty|struggling|hard)(?: to)? breath(?:e|ing)|(?:can(?:'|’)?t|cannot|could(?:n(?:'|’)t| not)) breathe|short(?:ness)? of breath|breathless|chok(?:ed|ing)|allergic reaction|anaphyla\w+|overdos\w+|poison\w+)\b`,
    String.raw`\b(?:ambulance|paramedics?|cpr|defibrillator|hospital|unwell|dizz(?:y|iness)|vomit\w*|bleeding|injur(?:y|ies|ed)|concussion|suicid\w+|self[- ]harm\w*|drown\w*)\b`,
    String.raw`\b(?:slipped|(?:fell|fallen) (?:down|over|off|on|in|from)|assault\w*|stabbed|domestic violence|attacked|(?:guest|child|elderly \w+) (?:is |was )?missing|trapped|electrocut\w+|electric shock)\b`,
    String.raw`\b(?:on fire|caught fire|(?:small|kitchen|electrical) fire|gas leak|smell(?:s|ed)? (?:of )?gas|carbon monoxide|smoke (?:coming|from|in))\b`,
    // Indonesian and Malay
    String.raw`\b(?:nyeri dada|sakit dada|sesak na[fp]as|serangan jantung|pingsan|tidak sadar|kejang|ambulan(?:s|ce)?|rumah sakit|terluka|cedera|berdarah|keracunan|kebakaran|terjebak)\b`,
    // Chinese and Japanese
    "胸痛|胸口[痛疼]|呼吸困难|呼吸困難|心脏病|心臟病|晕倒|暈倒|昏迷|抽搐|救护车|救護車|受伤|受傷|流血|不舒服|着火|失火|煤气泄漏|胸が痛|胸の痛み|救急車|意識不明|倒れた|けが|怪我|火事|ガス漏れ",
  ].join("|"),
  "iu",
);
const TYPES = /^(?:medical|health|safety|emergency|injury|accident|fire)\b/i;

export const personAtRisk = (e: { text: string; type?: string }) => PERSON_AT_RISK.test(e.text.normalize("NFKC")) || TYPES.test((e.type ?? "").replaceAll("_", " "));
