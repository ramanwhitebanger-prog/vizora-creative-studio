import { phonemize } from 'phonemizer';
import type { FreeTtsLanguage } from '../lib/freeTtsCatalog.ts';

// Pure-TypeScript Devanagari + Hinglish + English G2P pipeline producing IPA
// strictly filtered to Kokoro-82M's verified tokens.txt vocabulary.
// Zero GPL espeak-ng binary dependency — uses Apache-2.0 `phonemizer` WASM for English.

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const INDEPENDENT_VOWELS: Record<string, string> = {
  अ: 'ə',
  आ: 'ɑː',
  इ: 'ɪ',
  ई: 'iː',
  उ: 'ʊ',
  ऊ: 'uː',
  ऋ: 'ɾɪ',
  ए: 'eː',
  ऐ: 'ɛː',
  ओ: 'oː',
  औ: 'ɔː',
  ऑ: 'ɔː',
  ऍ: 'æ',
};

const MATRAS: Record<string, string> = {
  '\u093E': 'ɑː', // ा
  '\u093F': 'ɪ', // ि
  '\u0940': 'iː', // ी
  '\u0941': 'ʊ', // ु
  '\u0942': 'uː', // ू
  '\u0943': 'ɾɪ', // ृ
  '\u0947': 'eː', // े
  '\u0948': 'ɛː', // ै
  '\u094B': 'oː', // ो
  '\u094C': 'ɔː', // ौ
  '\u0949': 'ɔː', // ॉ
  '\u0945': 'æ', // ॅ
};

const CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kʰ',
  ग: 'ɡ',
  घ: 'ɡʰ',
  ङ: 'ŋ',
  च: 'ʧ',
  छ: 'ʧʰ',
  ज: 'ʤ',
  झ: 'ʤʰ',
  ञ: 'ɲ',
  ट: 'ʈ',
  ठ: 'ʈʰ',
  ड: 'ɖ',
  ढ: 'ɖʰ',
  ण: 'ɳ',
  त: 't',
  थ: 'tʰ',
  द: 'd',
  ध: 'dʰ',
  न: 'n',
  प: 'p',
  फ: 'pʰ',
  ब: 'b',
  भ: 'bʰ',
  म: 'm',
  य: 'j',
  र: 'ɾ',
  ल: 'l',
  व: 'ʋ',
  श: 'ʃ',
  ष: 'ʂ',
  स: 's',
  ह: 'h',
  ळ: 'ɭ',
  // Precomposed nukta forms
  क़: 'q',
  ख़: 'x',
  ग़: 'ɣ',
  ज़: 'z',
  ड़: 'ɽ',
  ढ़: 'ɽʰ',
  फ़: 'f',
  य़: 'j',
};

const NUKTA_MAP: Record<string, string> = {
  क: 'q',
  ख: 'x',
  ग: 'ɣ',
  ज: 'z',
  ड: 'ɽ',
  ढ: 'ɽʰ',
  फ: 'f',
};

const HINDI_DIGITS: Record<string, string> = {
  '0': 'शून्य',
  '1': 'एक',
  '2': 'दो',
  '3': 'तीन',
  '4': 'चार',
  '5': 'पाँच',
  '6': 'छह',
  '7': 'सात',
  '8': 'आठ',
  '9': 'नौ',
  '०': 'शून्य',
  '१': 'एक',
  '२': 'दो',
  '३': 'तीन',
  '४': 'चार',
  '५': 'पाँच',
  '६': 'छह',
  '७': 'सात',
  '८': 'आठ',
  '९': 'नौ',
};

const ENGLISH_DIGITS: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
};

// High-frequency Roman-script Hindi lexicon -> Devanagari for authentic Hinglish pronunciation
const HINGLISH_LEXICON: Record<string, string> = {
  namaste: 'नमस्ते',
  namaskar: 'नमस्कार',
  pranam: 'प्रणाम',
  dosto: 'दोस्तों',
  doston: 'दोस्तों',
  dost: 'दोस्त',
  bhai: 'भाई',
  behen: 'बहन',
  yaar: 'यार',
  mitron: 'मित्रों',
  swagat: 'स्वागत',
  aaj: 'आज',
  kal: 'कल',
  parso: 'परसों',
  ab: 'अब',
  abhi: 'अभी',
  jab: 'जब',
  tab: 'तब',
  kab: 'कब',
  subah: 'सुबह',
  shaam: 'शाम',
  raat: 'रात',
  din: 'दिन',
  waqt: 'वक़्त',
  samay: 'समय',
  hum: 'हम',
  ham: 'हम',
  aap: 'आप',
  aapka: 'आपका',
  aapke: 'आपके',
  aapki: 'आपकी',
  aapko: 'आपको',
  aapse: 'आपसे',
  tum: 'तुम',
  tumhara: 'तुम्हारा',
  tumhare: 'तुम्हारे',
  tumhari: 'तुम्हारी',
  main: 'मैं',
  mein: 'में',
  mera: 'मेरा',
  mere: 'मेरे',
  meri: 'मेरी',
  mujhe: 'मुझे',
  hamara: 'हमारा',
  hamare: 'हमारे',
  hamari: 'हमारी',
  hume: 'हमें',
  humein: 'हमें',
  ye: 'ये',
  yeh: 'यह',
  wo: 'वो',
  woh: 'वह',
  unka: 'उनका',
  unke: 'उनके',
  unki: 'उनकी',
  uska: 'उसका',
  uske: 'उसके',
  uski: 'उसकी',
  iska: 'इसका',
  iske: 'इसके',
  iski: 'इसकी',
  is: 'इस',
  in: 'इन',
  un: 'उन',
  ka: 'का',
  ke: 'के',
  ki: 'की',
  ko: 'को',
  se: 'से',
  me: 'में',
  pe: 'पे',
  par: 'पर',
  aur: 'और',
  ya: 'या',
  bhi: 'भी',
  hi: 'ही',
  toh: 'तो',
  lekin: 'लेकिन',
  magar: 'मगर',
  agar: 'अगर',
  phir: 'फिर',
  fir: 'फिर',
  kyu: 'क्यूँ',
  kyun: 'क्यूँ',
  kyunki: 'क्योंकि',
  kyuki: 'क्योंकि',
  kya: 'क्या',
  kaise: 'कैसे',
  kaisa: 'कैसा',
  kaisi: 'कैसी',
  kahan: 'कहाँ',
  yahan: 'यहाँ',
  wahan: 'वहाँ',
  kuch: 'कुछ',
  kuchh: 'कुछ',
  koi: 'कोई',
  sab: 'सब',
  sabhi: 'सभी',
  sabse: 'सबसे',
  har: 'हर',
  sirf: 'सिर्फ़',
  bas: 'बस',
  bilkul: 'बिल्कुल',
  zaroor: 'ज़रूर',
  jaroor: 'ज़रूर',
  zaroori: 'ज़रूरी',
  jaruri: 'ज़रूरी',
  hai: 'है',
  hain: 'हैं',
  hoon: 'हूँ',
  hun: 'हूँ',
  hu: 'हूँ',
  ho: 'हो',
  tha: 'था',
  the: 'थे',
  thi: 'थी',
  hoga: 'होगा',
  hogi: 'होगी',
  honge: 'होंगे',
  hona: 'होना',
  hota: 'होता',
  hoti: 'होती',
  hote: 'होते',
  nahi: 'नहीं',
  nahin: 'नहीं',
  mat: 'मत',
  na: 'ना',
  haan: 'हाँ',
  ha: 'हाँ',
  ji: 'जी',
  bahut: 'बहुत',
  bohot: 'बहुत',
  zyada: 'ज़्यादा',
  jyada: 'ज़्यादा',
  thoda: 'थोड़ा',
  thodi: 'थोड़ी',
  thode: 'थोड़े',
  kam: 'कम',
  accha: 'अच्छा',
  achha: 'अच्छा',
  acchi: 'अच्छी',
  achhi: 'अच्छी',
  acche: 'अच्छे',
  achhe: 'अच्छे',
  bura: 'बुरा',
  bada: 'बड़ा',
  badi: 'बड़ी',
  bade: 'बड़े',
  chota: 'छोटा',
  chhota: 'छोटा',
  choti: 'छोटी',
  naya: 'नया',
  nayi: 'नयी',
  naye: 'नये',
  purana: 'पुराना',
  aasaan: 'आसान',
  asan: 'आसान',
  mushkil: 'मुश्किल',
  khaas: 'ख़ास',
  shandaar: 'शानदार',
  shandar: 'शानदार',
  behtareen: 'बेहतरीन',
  behtarin: 'बेहतरीन',
  zabardast: 'ज़बरदस्त',
  kamaal: 'कमाल',
  kamal: 'कमाल',
  dhamaka: 'धमाका',
  sundar: 'सुंदर',
  khubsurat: 'ख़ूबसूरत',
  pyara: 'प्यारा',
  pyaar: 'प्यार',
  pyar: 'प्यार',
  khushi: 'ख़ुशी',
  zindagi: 'ज़िंदगी',
  duniya: 'दुनिया',
  bharat: 'भारत',
  desh: 'देश',
  shahar: 'शहर',
  ghar: 'घर',
  naam: 'नाम',
  kaam: 'काम',
  baat: 'बात',
  saath: 'साथ',
  sath: 'साथ',
  sapna: 'सपना',
  madad: 'मदद',
  jankari: 'जानकारी',
  tarika: 'तरीका',
  tareeka: 'तरीका',
  shukriya: 'शुक्रिया',
  dhanyavaad: 'धन्यवाद',
  dhanyawad: 'धन्यवाद',
  maaf: 'माफ़',
  karna: 'करना',
  karta: 'करता',
  karti: 'करती',
  karte: 'करते',
  karo: 'करो',
  kare: 'करें',
  karein: 'करें',
  karen: 'करें',
  karenge: 'करेंगे',
  kiya: 'किया',
  kiye: 'किये',
  dekhna: 'देखना',
  dekho: 'देखो',
  dekhe: 'देखें',
  dekhen: 'देखें',
  dekhenge: 'देखेंगे',
  dekh: 'देख',
  sunna: 'सुनना',
  suno: 'सुनो',
  suniye: 'सुनिये',
  bolna: 'बोलना',
  bolo: 'बोलो',
  batao: 'बताओ',
  bataye: 'बतायें',
  batayenge: 'बतायेंगे',
  chalo: 'चलो',
  chaliye: 'चलिये',
  seekho: 'सीखो',
  sikho: 'सीखो',
  seekhna: 'सीखना',
  sikhna: 'सीखना',
  seekhenge: 'सीखेंगे',
  sikhenge: 'सीखेंगे',
  banana: 'बनाना',
  banao: 'बनाओ',
  banaye: 'बनायें',
  banayein: 'बनायें',
  banayenge: 'बनायेंगे',
  bana: 'बना',
  milega: 'मिलेगा',
  milta: 'मिलता',
  milti: 'मिलती',
  chahiye: 'चाहिये',
  sakte: 'सकते',
  sakti: 'सकती',
  sakta: 'सकता',
  raha: 'रहा',
  rahi: 'रही',
  rahe: 'रहे',
  jaana: 'जाना',
  jana: 'जाना',
  jaao: 'जाओ',
  jao: 'जाओ',
  aao: 'आओ',
  aaiye: 'आइये',
  pehle: 'पहले',
  pahle: 'पहले',
  baad: 'बाद',
  andar: 'अंदर',
  bahar: 'बाहर',
  upar: 'ऊपर',
  neeche: 'नीचे',
  niche: 'नीचे',
  shuru: 'शुरू',
  khatam: 'ख़त्म',
  taiyaar: 'तैयार',
  taiyar: 'तैयार',
  tayyar: 'तैयार',
  paise: 'पैसे',
  paisa: 'पैसा',
  muft: 'मुफ़्त',
  bilkull: 'बिल्कुल',
  apna: 'अपना',
  apni: 'अपनी',
  apne: 'अपने',
  ek: 'एक',
  teen: 'तीन',
  chaar: 'चार',
  paanch: 'पाँच',
  dusra: 'दूसरा',
  doosra: 'दूसरा',
  teesra: 'तीसरा',
  pura: 'पूरा',
  poora: 'पूरा',
  puri: 'पूरी',
  poori: 'पूरी',
  tarah: 'तरह',
  bhasha: 'भाषा',
  hindi: 'हिंदी',
  awaz: 'आवाज़',
  aawaz: 'आवाज़',
  awaaz: 'आवाज़',
  tez: 'तेज़',
  tezi: 'तेज़ी',
  dheere: 'धीरे',
  sidha: 'सीधा',
  seedha: 'सीधा',
  wahi: 'वही',
  yahi: 'यही',
  lagta: 'लगता',
  lagti: 'लगती',
  lagega: 'लगेगा',
  diya: 'दिया',
  liya: 'लिया',
  dena: 'देना',
  lena: 'लेना',
  gaya: 'गया',
  gayi: 'गयी',
  gaye: 'गये',
  aaya: 'आया',
  aayi: 'आयी',
  aaye: 'आये',
  hua: 'हुआ',
  hui: 'हुई',
  hue: 'हुए',
  rakho: 'रखो',
  rakhna: 'रखना',
  samjho: 'समझो',
  samajh: 'समझ',
  socho: 'सोचो',
  jaano: 'जानो',
  jaante: 'जानते',
  pata: 'पता',
  waala: 'वाला',
  wala: 'वाला',
  wali: 'वाली',
  wale: 'वाले',
  waale: 'वाले',
  taraf: 'तरफ़',
  jagah: 'जगह',
  cheez: 'चीज़',
  chiz: 'चीज़',
  log: 'लोग',
  logo: 'लोगों',
  logon: 'लोगों',
  baccho: 'बच्चों',
  dhyan: 'ध्यान',
  sahi: 'सही',
  galat: 'ग़लत',
  mazaa: 'मज़ा',
  maza: 'मज़ा',
  mazedar: 'मज़ेदार',
  mast: 'मस्त',
  bindaas: 'बिंदास',
  jald: 'जल्द',
  jaldi: 'जल्दी',
  turant: 'तुरंत',
  hamesha: 'हमेशा',
  kabhi: 'कभी',
  shayad: 'शायद',
  yaani: 'यानी',
  matlab: 'मतलब',
  jaise: 'जैसे',
  waise: 'वैसे',
  jitna: 'जितना',
  utna: 'उतना',
  baharhal: 'बहरहाल',
  vizora: 'विज़ोरा',
  khatarnaak: 'ख़तरनाक',
  bhaiya: 'भैया',
  didi: 'दीदी',
};

// Rule-based Devanagari word -> IPA converter with Hindi schwa deletion
function devanagariWordToIpa(rawWord: string): string {
  const chars = Array.from(rawWord);
  interface Unit {
    kind: 'vowel' | 'consonant' | 'symbol';
    ipa: string;
    hasExplicitVowel: boolean;
    hasHalant: boolean;
    inherentSchwa: boolean;
    nasalize?: boolean;
  }

  const units: Unit[] = [];

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    // Pre-composed or base + nukta
    if (next === '\u093C' && NUKTA_MAP[ch]) {
      units.push({
        kind: 'consonant',
        ipa: NUKTA_MAP[ch],
        hasExplicitVowel: false,
        hasHalant: false,
        inherentSchwa: true,
      });
      i++; // skip nukta
      continue;
    }

    if (CONSONANTS[ch]) {
      units.push({
        kind: 'consonant',
        ipa: CONSONANTS[ch],
        hasExplicitVowel: false,
        hasHalant: false,
        inherentSchwa: true,
      });
      continue;
    }

    if (INDEPENDENT_VOWELS[ch]) {
      units.push({
        kind: 'vowel',
        ipa: INDEPENDENT_VOWELS[ch],
        hasExplicitVowel: true,
        hasHalant: false,
        inherentSchwa: false,
      });
      continue;
    }

    if (MATRAS[ch] && units.length > 0 && units[units.length - 1].kind === 'consonant') {
      const prev = units[units.length - 1];
      prev.ipa += MATRAS[ch];
      prev.hasExplicitVowel = true;
      prev.inherentSchwa = false;
      continue;
    }

    if (ch === '\u094D' && units.length > 0 && units[units.length - 1].kind === 'consonant') {
      const prev = units[units.length - 1];
      prev.hasHalant = true;
      prev.inherentSchwa = false;
      continue;
    }

    // Anusvara (ं) -> homorganic nasal based on next consonant, else nasalization/n
    if (ch === '\u0902') {
      const upcoming = next || '';
      if (['क', 'ख', 'ग', 'घ'].includes(upcoming)) {
        units.push({ kind: 'symbol', ipa: 'ŋ', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      } else if (['च', 'छ', 'ज', 'झ'].includes(upcoming)) {
        units.push({ kind: 'symbol', ipa: 'ɲ', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      } else if (['ट', 'ठ', 'ड', 'ढ'].includes(upcoming)) {
        units.push({ kind: 'symbol', ipa: 'ɳ', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      } else if (['प', 'फ', 'ब', 'भ', 'म'].includes(upcoming)) {
        units.push({ kind: 'symbol', ipa: 'm', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      } else if (i === chars.length - 1) {
        // Word-final anusvara (e.g., हैं, में, नहीं) -> nasalized vowel
        units.push({ kind: 'symbol', ipa: '\u0303', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      } else {
        units.push({ kind: 'symbol', ipa: 'n', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      }
      continue;
    }

    // Chandrabindu (ँ) -> vowel nasalization
    if (ch === '\u0901') {
      units.push({ kind: 'symbol', ipa: '\u0303', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      continue;
    }

    // Visarga (ः)
    if (ch === '\u0903') {
      units.push({ kind: 'symbol', ipa: 'h', hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
      continue;
    }

    if (HINDI_DIGITS[ch]) {
      units.push({ kind: 'symbol', ipa: devanagariWordToIpa(HINDI_DIGITS[ch]), hasExplicitVowel: false, hasHalant: false, inherentSchwa: false });
    }
  }

  // Standard Hindi schwa deletion rule:
  // 1) Delete final inherent schwa unless the word is a single consonant or preceded by a consonant cluster.
  if (units.length >= 2) {
    const last = units[units.length - 1];
    const prev = units[units.length - 2];
    if (last.kind === 'consonant' && last.inherentSchwa && !prev.hasHalant) {
      last.inherentSchwa = false;
    }
  }
  // 2) Delete medial inherent schwa in VCəCV context (when preceded by vowel-bearing unit & followed by vowel-bearing consonant).
  for (let i = 1; i < units.length - 1; i++) {
    const prev = units[i - 1];
    const curr = units[i];
    const next = units[i + 1];
    if (
      curr.kind === 'consonant' &&
      curr.inherentSchwa &&
      !prev.hasHalant &&
      (prev.kind === 'vowel' || prev.hasExplicitVowel || prev.inherentSchwa) &&
      next.kind === 'consonant' &&
      (next.hasExplicitVowel || next.inherentSchwa)
    ) {
      curr.inherentSchwa = false;
    }
  }

  return units.map((u) => (u.inherentSchwa ? `${u.ipa}ə` : u.ipa)).join('');
}

async function englishTextToIpa(text: string, accent: 'US' | 'UK' = 'US'): Promise<string> {
  const expanded = text
    .replace(/\b\d+\b/g, (num) => {
      if (num.length <= 4) {
        return num.split('').map((d) => ENGLISH_DIGITS[d] || d).join(' ');
      }
      return num.split('').map((d) => ENGLISH_DIGITS[d] || d).join(' ');
    })
    .replace(/&/g, ' and ')
    .replace(/%/g, ' percent ')
    .replace(/₹/g, ' rupees ');

  const langCode = accent === 'UK' ? 'en-gb' : 'en-us';
  try {
    const arr = await phonemize(expanded, langCode);
    if (Array.isArray(arr) && arr.length > 0) {
      return arr.join(' ');
    }
  } catch {
    // fallback to basic ASCII word phonemization below
  }
  return expanded.toLowerCase();
}

export async function textToKokoroIpa(
  text: string,
  language: FreeTtsLanguage,
  accent: 'US' | 'UK' = 'US'
): Promise<string> {
  const cleaned = text
    .replace(/।/g, '. ') // Devanagari danda -> sentence break
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  if (language === 'English' && !DEVANAGARI_RE.test(cleaned)) {
    return englishTextToIpa(cleaned, accent);
  }

  // Tokenize keeping punctuation intact for natural pauses
  const parts = cleaned.match(/[\u0900-\u097F]+|[A-Za-z0-9']+|[.,!?;:\-—()]+/g) || [];
  const out: string[] = [];
  let englishBuffer: string[] = [];

  const flushEnglish = async () => {
    if (englishBuffer.length === 0) return;
    const joined = englishBuffer.join(' ');
    englishBuffer = [];
    const ipa = await englishTextToIpa(joined, accent);
    if (ipa) out.push(ipa);
  };

  for (const token of parts) {
    if (/^[.,!?;:\-—()]+$/.test(token)) {
      await flushEnglish();
      out.push(token === '—' ? ', ' : token);
      continue;
    }

    if (DEVANAGARI_RE.test(token)) {
      await flushEnglish();
      const ipa = devanagariWordToIpa(token);
      if (ipa) out.push(ipa);
      continue;
    }

    // In Hindi/Hinglish mode, map recognized Roman Hindi words to Devanagari IPA
    if (/^[A-Za-z']+$/.test(token)) {
      const lower = token.toLowerCase().replace(/[^a-z]/g, '');
      const mapped = HINGLISH_LEXICON[lower];
      if (mapped && (language === 'Hinglish' || language === 'Hindi')) {
        await flushEnglish();
        out.push(devanagariWordToIpa(mapped));
        continue;
      }
      englishBuffer.push(token);
      continue;
    }

    // Digits in Hindi/Hinglish mode
    if (/^\d+$/.test(token) && (language === 'Hindi' || language === 'Hinglish')) {
      await flushEnglish();
      for (const d of token) {
        if (HINDI_DIGITS[d]) out.push(devanagariWordToIpa(HINDI_DIGITS[d]));
      }
      continue;
    }

    englishBuffer.push(token);
  }

  await flushEnglish();

  return out
    .join(' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function splitIntoSentences(text: string, maxChars = 220): string[] {
  const normalized = text.replace(/।/g, '. ').replace(/\r?\n+/g, '. ').trim();
  if (!normalized) return [];
  const raw = normalized.match(/[^.!?;]+[.!?;]?/g) || [normalized];
  const chunks: string[] = [];
  let buf = '';
  for (const part of raw) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if ((buf + ' ' + trimmed).trim().length <= maxChars) {
      buf = (buf ? `${buf} ${trimmed}` : trimmed).trim();
    } else {
      if (buf) chunks.push(buf);
      if (trimmed.length <= maxChars) {
        buf = trimmed;
      } else {
        // Hard wrap by words for very long clauses
        const words = trimmed.split(/\s+/);
        let wbuf = '';
        for (const w of words) {
          if ((wbuf + ' ' + w).trim().length <= maxChars) {
            wbuf = (wbuf ? `${wbuf} ${w}` : w).trim();
          } else {
            if (wbuf) chunks.push(wbuf);
            wbuf = w;
          }
        }
        buf = wbuf;
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export function ipaToCodepoints(ipa: string, validChars: Set<string>): number[] {
  const cps: number[] = [];
  for (const ch of Array.from(ipa)) {
    if (validChars.has(ch)) {
      const cp = ch.codePointAt(0);
      if (typeof cp === 'number') cps.push(cp);
    }
  }
  return cps;
}
