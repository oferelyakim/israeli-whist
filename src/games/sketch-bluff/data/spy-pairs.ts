/**
 * Odd One Out word pairs. Each pair is two similar but different things:
 * close enough that the odd one out can bluff along without noticing, far
 * enough apart that careful clues give them away. Either side can be the
 * odd word; the engine picks at random.
 *
 * Ids are `s###` and must stay unique across every party game's content
 * (sketch `p###`, quips `q###`), because one `usedPrompts` list tracks them all.
 */
import type { BilingualText } from '../types';

export interface SpyPair {
  id: string;
  words: readonly [BilingualText, BilingualText];
}

function pair(id: string, enA: string, heA: string, enB: string, heB: string): SpyPair {
  return { id, words: [{ en: enA, he: heA }, { en: enB, he: heB }] };
}

export const SPY_PAIRS: readonly SpyPair[] = [
  pair('s001', 'beach', 'חוף ים', 'swimming pool', 'בריכה'),
  pair('s002', 'pizza', 'פיצה', 'burger', 'המבורגר'),
  pair('s003', 'cat', 'חתול', 'dog', 'כלב'),
  pair('s004', 'guitar', 'גיטרה', 'violin', 'כינור'),
  pair('s005', 'coffee', 'קפה', 'tea', 'תה'),
  pair('s006', 'football', 'כדורגל', 'basketball', 'כדורסל'),
  pair('s007', 'train', 'רכבת', 'bus', 'אוטובוס'),
  pair('s008', 'apple', 'תפוח', 'pear', 'אגס'),
  pair('s009', 'doctor', 'רופא', 'nurse', 'אחות'),
  pair('s010', 'moon', 'ירח', 'sun', 'שמש'),
  pair('s011', 'snow', 'שלג', 'rain', 'גשם'),
  pair('s012', 'lion', 'אריה', 'tiger', 'נמר'),
  pair('s013', 'pencil', 'עיפרון', 'pen', 'עט'),
  pair('s014', 'sofa', 'ספה', 'bed', 'מיטה'),
  pair('s015', 'cinema', 'קולנוע', 'theatre', 'תיאטרון'),
  pair('s016', 'chocolate', 'שוקולד', 'candy', 'סוכרייה'),
  pair('s017', 'airplane', 'מטוס', 'helicopter', 'מסוק'),
  pair('s018', 'shark', 'כריש', 'dolphin', 'דולפין'),
  pair('s019', 'birthday', 'יום הולדת', 'wedding', 'חתונה'),
  pair('s020', 'teacher', 'מורה', 'principal', 'מנהל בית ספר'),
  pair('s021', 'mountain', 'הר', 'hill', 'גבעה'),
  pair('s022', 'phone', 'טלפון', 'tablet', 'טאבלט'),
  pair('s023', 'banana', 'בננה', 'mango', 'מנגו'),
  pair('s024', 'hospital', 'בית חולים', 'pharmacy', 'בית מרקחת'),
  pair('s025', 'king', 'מלך', 'president', 'נשיא'),
  pair('s026', 'ice cream', 'גלידה', 'frozen yogurt', 'פרוזן יוגורט'),
  pair('s027', 'bicycle', 'אופניים', 'scooter', 'קורקינט'),
  pair('s028', 'library', 'ספרייה', 'bookshop', 'חנות ספרים'),
  pair('s029', 'ghost', 'רוח רפאים', 'vampire', 'ערפד'),
  pair('s030', 'piano', 'פסנתר', 'drums', 'תופים'),
  pair('s031', 'pasta', 'פסטה', 'rice', 'אורז'),
  pair('s032', 'owl', 'ינשוף', 'eagle', 'נשר'),
  pair('s033', 'camping', 'קמפינג', 'hotel', 'מלון'),
  pair('s034', 'police officer', 'שוטר', 'firefighter', 'כבאי'),
  pair('s035', 'desert', 'מדבר', 'jungle', 'ג׳ונגל'),
  pair('s036', 'socks', 'גרביים', 'gloves', 'כפפות'),
  pair('s037', 'zoo', 'גן חיות', 'safari', 'ספארי'),
  pair('s038', 'cake', 'עוגה', 'cookie', 'עוגייה'),
  pair('s039', 'clock', 'שעון קיר', 'watch', 'שעון יד'),
  pair('s040', 'robot', 'רובוט', 'alien', 'חייזר'),
  pair('s041', 'hat', 'כובע', 'helmet', 'קסדה'),
  pair('s042', 'lemon', 'לימון', 'orange', 'תפוז'),
  pair('s043', 'river', 'נהר', 'lake', 'אגם'),
  pair('s044', 'spoon', 'כף', 'fork', 'מזלג'),
  pair('s045', 'chef', 'שף', 'waiter', 'מלצר'),
  pair('s046', 'umbrella', 'מטרייה', 'raincoat', 'מעיל גשם'),
  pair('s047', 'hamster', 'אוגר', 'rabbit', 'ארנב'),
  pair('s048', 'soup', 'מרק', 'salad', 'סלט'),
  pair('s049', 'castle', 'טירה', 'palace', 'ארמון'),
  pair('s050', 'magician', 'קוסם', 'clown', 'ליצן'),
  pair('s051', 'car', 'מכונית', 'truck', 'משאית'),
  pair('s052', 'tennis', 'טניס', 'ping pong', 'פינג פונג'),
  pair('s053', 'pirate', 'פיראט', 'ninja', 'נינג׳ה'),
  pair('s054', 'milk', 'חלב', 'juice', 'מיץ'),
  pair('s055', 'school', 'בית ספר', 'kindergarten', 'גן ילדים'),
  pair('s056', 'snake', 'נחש', 'lizard', 'לטאה'),
  pair('s057', 'bread', 'לחם', 'pita', 'פיתה'),
  pair('s058', 'museum', 'מוזיאון', 'gallery', 'גלריה'),
  pair('s059', 'sunglasses', 'משקפי שמש', 'glasses', 'משקפיים'),
  pair('s060', 'falafel', 'פלאפל', 'shawarma', 'שווארמה'),
  pair('s061', 'spider', 'עכביש', 'ant', 'נמלה'),
  pair('s062', 'airport', 'שדה תעופה', 'train station', 'תחנת רכבת'),
  pair('s063', 'shower', 'מקלחת', 'bath', 'אמבטיה'),
  pair('s064', 'superhero', 'גיבור על', 'wizard', 'מכשף'),
  pair('s065', 'strawberry', 'תות', 'cherry', 'דובדבן'),
  pair('s066', 'boat', 'סירה', 'submarine', 'צוללת'),
  pair('s067', 'farm', 'חווה', 'garden', 'גינה'),
  pair('s068', 'horse', 'סוס', 'donkey', 'חמור'),
  pair('s069', 'video game', 'משחק מחשב', 'board game', 'משחק קופסה'),
  pair('s070', 'scarf', 'צעיף', 'tie', 'עניבה'),
  pair('s071', 'popcorn', 'פופקורן', 'chips', 'צ׳יפס'),
  pair('s072', 'astronaut', 'אסטרונאוט', 'pilot', 'טייס'),
  pair('s073', 'mall', 'קניון', 'market', 'שוק'),
  pair('s074', 'penguin', 'פינגווין', 'seal', 'כלב ים'),
  pair('s075', 'candle', 'נר', 'flashlight', 'פנס'),
  pair('s076', 'hummus', 'חומוס', 'tahini', 'טחינה'),
  pair('s077', 'park', 'פארק', 'playground', 'גן שעשועים'),
  pair('s078', 'blanket', 'שמיכה', 'pillow', 'כרית'),
  pair('s079', 'singer', 'זמר', 'dancer', 'רקדן'),
  pair('s080', 'watermelon', 'אבטיח', 'melon', 'מלון'),
  pair('s081', 'elephant', 'פיל', 'hippo', 'היפופוטם'),
  pair('s082', 'fridge', 'מקרר', 'freezer', 'מקפיא'),
  pair('s083', 'birthday cake', 'עוגת יום הולדת', 'wedding cake', 'עוגת חתונה'),
  pair('s084', 'skiing', 'סקי', 'surfing', 'גלישה'),
  pair('s085', 'butterfly', 'פרפר', 'bee', 'דבורה'),
  pair('s086', 'TV', 'טלוויזיה', 'computer', 'מחשב'),
  pair('s087', 'carrot', 'גזר', 'cucumber', 'מלפפון'),
  pair('s088', 'dentist', 'רופא שיניים', 'barber', 'ספר'),
  pair('s089', 'rollercoaster', 'רכבת הרים', 'ferris wheel', 'גלגל ענק'),
  pair('s090', 'egg', 'ביצה', 'cheese', 'גבינה'),
  pair('s091', 'frog', 'צפרדע', 'turtle', 'צב'),
  pair('s092', 'backpack', 'תיק גב', 'suitcase', 'מזוודה'),
  pair('s093', 'sandwich', 'כריך', 'toast', 'טוסט'),
  pair('s094', 'volcano', 'הר געש', 'earthquake', 'רעידת אדמה'),
  pair('s095', 'mirror', 'מראה', 'window', 'חלון'),
  pair('s096', 'monkey', 'קוף', 'gorilla', 'גורילה'),
  pair('s097', 'doughnut', 'סופגנייה', 'pancake', 'פנקייק'),
  pair('s098', 'football stadium', 'אצטדיון', 'gym', 'חדר כושר'),
  pair('s099', 'princess', 'נסיכה', 'queen', 'מלכה'),
  pair('s100', 'toothbrush', 'מברשת שיניים', 'hairbrush', 'מברשת שיער'),
];

const BY_ID = new Map(SPY_PAIRS.map((p) => [p.id, p]));

export function spyPairById(id: string): SpyPair | undefined {
  return BY_ID.get(id);
}
