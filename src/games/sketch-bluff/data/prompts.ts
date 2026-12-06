import type { BilingualText } from '../types';

export interface Prompt extends BilingualText {
  id: string;
}

/**
 * Drawing prompts, written as pairs so each player gets theirs in their own
 * language. Kept as TS data (not JSON) because tsconfig.app.json does not
 * enable resolveJsonModule.
 *
 * Every line should be drawable in 90 seconds on a phone and funny enough to
 * invite bluffs. Edit freely — ids only need to stay unique.
 */
export const PROMPTS: readonly Prompt[] = [
  { id: 'p001', en: 'cat riding a bike', he: 'חתול רוכב על אופניים' },
  { id: 'p002', en: 'dog in a bathtub', he: 'כלב באמבטיה' },
  { id: 'p003', en: 'grandma on a skateboard', he: 'סבתא על סקייטבורד' },
  { id: 'p004', en: 'snowman at the beach', he: 'איש שלג על החוף' },
  { id: 'p005', en: 'shark at the dentist', he: 'כריש אצל רופא השיניים' },
  { id: 'p006', en: 'pizza with wings', he: 'פיצה עם כנפיים' },
  { id: 'p007', en: 'robot making falafel', he: 'רובוט מכין פלאפל' },
  { id: 'p008', en: 'giraffe in an elevator', he: 'ג׳ירפה במעלית' },
  { id: 'p009', en: 'banana superhero', he: 'בננה גיבורת־על' },
  { id: 'p010', en: 'camel stuck in traffic', he: 'גמל תקוע בפקק' },
  { id: 'p011', en: 'penguin selling ice cream', he: 'פינגווין מוכר גלידה' },
  { id: 'p012', en: 'monster under the bed', he: 'מפלצת מתחת למיטה' },
  { id: 'p013', en: 'dinosaur birthday party', he: 'מסיבת יום הולדת לדינוזאור' },
  { id: 'p014', en: 'alien ordering hummus', he: 'חייזר מזמין חומוס' },
  { id: 'p015', en: 'fish walking a dog', he: 'דג מטייל עם כלב' },
  { id: 'p016', en: 'hippo doing ballet', he: 'היפופוטם רוקד בלט' },
  { id: 'p017', en: 'king lost his crown', he: 'מלך שאיבד את הכתר' },
  { id: 'p018', en: 'cow on the moon', he: 'פרה על הירח' },
  { id: 'p019', en: 'chicken crossing the road', he: 'תרנגולת חוצה את הכביש' },
  { id: 'p020', en: 'ghost afraid of the dark', he: 'רוח רפאים שמפחדת מהחושך' },
  { id: 'p021', en: 'octopus playing drums', he: 'תמנון מתופף' },
  { id: 'p022', en: 'sleepy volcano', he: 'הר געש מנומנם' },
  { id: 'p023', en: 'angry cloud', he: 'ענן כועס' },
  { id: 'p024', en: 'snail winning a race', he: 'חילזון מנצח במרוץ' },
  { id: 'p025', en: 'pirate with a parrot', he: 'פיראט עם תוכי' },
  { id: 'p026', en: 'dad burning the barbecue', he: 'אבא שורף את המנגל' },
  { id: 'p027', en: 'mermaid in a swimming pool', he: 'בתולת ים בבריכה' },
  { id: 'p028', en: 'bear eating honey', he: 'דוב אוכל דבש' },
  { id: 'p029', en: 'tired superhero', he: 'גיבור־על עייף' },
  { id: 'p030', en: 'wizard at the supermarket', he: 'קוסם בסופרמרקט' },
  { id: 'p031', en: 'frog wearing a crown', he: 'צפרדע עם כתר' },
  { id: 'p032', en: 'elephant on a tiny chair', he: 'פיל על כיסא קטנטן' },
  { id: 'p033', en: 'vampire at the beach', he: 'ערפד על החוף' },
  { id: 'p034', en: 'baby driving a car', he: 'תינוק נוהג במכונית' },
  { id: 'p035', en: 'hedgehog hugging a balloon', he: 'קיפוד מחבק בלון' },
  { id: 'p036', en: 'sun wearing sunglasses', he: 'שמש עם משקפי שמש' },
  { id: 'p037', en: 'mouse scaring an elephant', he: 'עכבר מפחיד פיל' },
  { id: 'p038', en: 'lion at the hairdresser', he: 'אריה אצל הספר' },
  { id: 'p039', en: 'zombie doing homework', he: 'זומבי מכין שיעורי בית' },
  { id: 'p040', en: 'flying carpet with a seatbelt', he: 'שטיח מעופף עם חגורת בטיחות' },
  { id: 'p041', en: 'teacher asleep in class', he: 'מורה נרדם בכיתה' },
  { id: 'p042', en: 'turtle in a hurry', he: 'צב ממהר' },
  { id: 'p043', en: 'duck with an umbrella', he: 'ברווז עם מטריה' },
  { id: 'p044', en: 'pineapple in a tuxedo', he: 'אננס בחליפה' },
  { id: 'p045', en: 'kangaroo with a backpack', he: 'קנגורו עם תיק גב' },
  { id: 'p046', en: 'cactus wants a hug', he: 'קקטוס רוצה חיבוק' },
  { id: 'p047', en: 'astronaut fishing', he: 'אסטרונאוט דג דגים' },
  { id: 'p048', en: 'bird building a house', he: 'ציפור בונה בית' },
  { id: 'p049', en: 'spaghetti monster', he: 'מפלצת ספגטי' },
  { id: 'p050', en: 'traffic light having a bad day', he: 'רמזור ביום רע' },
  { id: 'p051', en: 'sheep counting people', he: 'כבשה סופרת אנשים' },
  { id: 'p052', en: 'owl reading a newspaper', he: 'ינשוף קורא עיתון' },
  { id: 'p053', en: 'Shabbat dinner on a boat', he: 'ארוחת שישי על סירה' },
  { id: 'p054', en: 'dragon blowing out candles', he: 'דרקון מכבה נרות' },
  { id: 'p055', en: 'worm with a mustache', he: 'תולעת עם שפם' },
  { id: 'p056', en: 'tree getting a haircut', he: 'עץ מסתפר' },
  { id: 'p057', en: 'goat on a roof', he: 'עז על הגג' },
  { id: 'p058', en: 'pencil drawing itself', he: 'עיפרון מצייר את עצמו' },
  { id: 'p059', en: 'crocodile brushing its teeth', he: 'תנין מצחצח שיניים' },
  { id: 'p060', en: 'refrigerator running away', he: 'מקרר בורח' },
  { id: 'p061', en: 'bee at a flower shop', he: 'דבורה בחנות פרחים' },
  { id: 'p062', en: 'gorilla taking a selfie', he: 'גורילה מצטלמת סלפי' },
  { id: 'p063', en: 'dancing broccoli', he: 'ברוקולי רוקד' },
  { id: 'p064', en: 'house on chicken legs', he: 'בית על רגלי תרנגולת' },
  { id: 'p065', en: 'mosquito with a straw', he: 'יתוש עם קשית' },
  { id: 'p066', en: 'whale in a fish tank', he: 'לוויתן באקווריום' },
  { id: 'p067', en: 'cat boss at the office', he: 'חתול בוס במשרד' },
  { id: 'p068', en: 'potato on vacation', he: 'תפוח אדמה בחופשה' },
  { id: 'p069', en: 'knight afraid of a spider', he: 'אביר שמפחד מעכביש' },
  { id: 'p070', en: 'moon eating cheese', he: 'ירח אוכל גבינה' },
  { id: 'p071', en: 'horse on roller skates', he: 'סוס על גלגיליות' },
  { id: 'p072', en: 'rainbow with a cold', he: 'קשת מצוננת' },
  { id: 'p073', en: 'chef chasing a chicken', he: 'שף רודף אחרי תרנגולת' },
  { id: 'p074', en: 'smartphone with legs', he: 'סמארטפון עם רגליים' },
  { id: 'p075', en: 'bunny doing karate', he: 'ארנב עושה קראטה' },
  { id: 'p076', en: 'mummy at the laundromat', he: 'מומיה במכבסה' },
  { id: 'p077', en: 'flamingo on one ski', he: 'פלמינגו על סקי אחד' },
  { id: 'p078', en: 'soup that is too hot', he: 'מרק חם מדי' },
  { id: 'p079', en: 'clown in the rain', he: 'ליצן בגשם' },
  { id: 'p080', en: 'squirrel with a treasure map', he: 'סנאי עם מפת אוצר' },
];

const BY_ID = new Map(PROMPTS.map((p) => [p.id, p]));

export function promptById(id: string): Prompt | undefined {
  return BY_ID.get(id);
}
