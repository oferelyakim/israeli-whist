/**
 * Quick Wits prompts. Hand-written in both languages, family friendly (teens
 * and parents in the same room). Players answer in their own language and the
 * answer is translated; the prompt itself is shown from this list.
 *
 * Ids are `q###` and must stay unique across every party game's content
 * (sketch `p###`, spy `s###`), because one `usedPrompts` list tracks them all.
 */
export interface QuipPrompt {
  id: string;
  en: string;
  he: string;
}

export const QUIP_PROMPTS: readonly QuipPrompt[] = [
  { id: 'q001', en: 'The worst thing to hear from your pilot', he: 'הדבר הכי גרוע לשמוע מהטייס' },
  { id: 'q002', en: 'A terrible name for a pet goldfish', he: 'שם נוראי לדג זהב' },
  { id: 'q003', en: 'What your dog actually thinks about you', he: 'מה הכלב שלכם באמת חושב עליכם' },
  { id: 'q004', en: 'The worst flavour of ice cream', he: 'הטעם הכי גרוע של גלידה' },
  { id: 'q005', en: 'A bad slogan for a dentist', he: 'סלוגן גרוע לרופא שיניים' },
  { id: 'q006', en: 'Something you should never say on the first day at a new school', he: 'משהו שאסור להגיד ביום הראשון בבית ספר חדש' },
  { id: 'q007', en: 'The real reason dinosaurs went extinct', he: 'הסיבה האמיתית שהדינוזאורים נכחדו' },
  { id: 'q008', en: 'A weird thing to find in your sandwich', he: 'דבר מוזר למצוא בתוך הכריך' },
  { id: 'q009', en: 'The worst superpower to have', he: 'כוח העל הכי גרוע שיש' },
  { id: 'q010', en: 'What the cat is planning right now', he: 'מה החתול מתכנן עכשיו' },
  { id: 'q011', en: 'A terrible name for a new phone', he: 'שם נוראי לטלפון חדש' },
  { id: 'q012', en: 'The last thing you want to hear from the hairdresser', he: 'הדבר האחרון שתרצו לשמוע מהספר' },
  { id: 'q013', en: 'A new rule that would make school way better', he: 'חוק חדש שישפר את בית הספר בטירוף' },
  { id: 'q014', en: 'What aliens would think is our weirdest habit', he: 'מה חייזרים יחשבו שהוא ההרגל הכי מוזר שלנו' },
  { id: 'q015', en: 'A bad excuse for being late', he: 'תירוץ גרוע לאיחור' },
  { id: 'q016', en: 'The worst thing to shout in a library', he: 'הדבר הכי גרוע לצעוק בספרייה' },
  { id: 'q017', en: 'A totally useless invention', he: 'המצאה חסרת תועלת לגמרי' },
  { id: 'q018', en: 'What grandma really keeps in her handbag', he: 'מה סבתא באמת מחזיקה בתיק' },
  { id: 'q019', en: 'The title of the most boring movie ever', he: 'השם של הסרט הכי משעמם אי פעם' },
  { id: 'q020', en: 'A weird thing to put on pizza', he: 'תוספת מוזרה לפיצה' },
  { id: 'q021', en: 'The worst gift to get for your birthday', he: 'המתנה הכי גרועה ליום הולדת' },
  { id: 'q022', en: 'What your fridge would say if it could talk', he: 'מה המקרר היה אומר אם היה יכול לדבר' },
  { id: 'q023', en: 'A bad name for a rock band', he: 'שם גרוע ללהקת רוק' },
  { id: 'q024', en: 'The worst thing to find under your bed', he: 'הדבר הכי גרוע למצוא מתחת למיטה' },
  { id: 'q025', en: 'A strange new Olympic sport', he: 'ענף אולימפי חדש ומוזר' },
  { id: 'q026', en: 'What really happens to the socks that go missing', he: 'מה באמת קורה לגרביים שנעלמות' },
  { id: 'q027', en: 'The worst thing to say to a teacher', he: 'הדבר הכי גרוע להגיד למורה' },
  { id: 'q028', en: 'A secret talent nobody wants', he: 'כישרון סודי שאף אחד לא רוצה' },
  { id: 'q029', en: 'The worst job in the world', he: 'העבודה הכי גרועה בעולם' },
  { id: 'q030', en: 'A bad name for a restaurant', he: 'שם גרוע למסעדה' },
  { id: 'q031', en: 'Something you would never want to hear at the doctor', he: 'משהו שלעולם לא תרצו לשמוע אצל הרופא' },
  { id: 'q032', en: 'The real reason the chicken crossed the road', he: 'הסיבה האמיתית שהתרנגולת חצתה את הכביש' },
  { id: 'q033', en: 'A weird thing to collect', he: 'דבר מוזר לאסוף' },
  { id: 'q034', en: 'What babies are actually thinking', he: 'מה תינוקות באמת חושבים' },
  { id: 'q035', en: 'The worst theme for a birthday party', he: 'הנושא הכי גרוע למסיבת יום הולדת' },
  { id: 'q036', en: 'A new emoji the world really needs', he: 'אימוג׳י חדש שהעולם באמת צריך' },
  { id: 'q037', en: 'The worst thing to forget on a trip', he: 'הדבר הכי גרוע לשכוח בטיול' },
  { id: 'q038', en: 'A terrible name for a superhero', he: 'שם נוראי לגיבור על' },
  { id: 'q039', en: 'What the WiFi router does all night', he: 'מה הראוטר עושה כל הלילה' },
  { id: 'q040', en: 'The worst thing to say during a job interview', he: 'הדבר הכי גרוע להגיד בראיון עבודה' },
  { id: 'q041', en: 'A suspicious thing to see on the menu', he: 'מנה חשודה בתפריט' },
  { id: 'q042', en: 'The worst ringtone for a phone', he: 'הרינגטון הכי גרוע לטלפון' },
  { id: 'q043', en: 'What pigeons are secretly talking about', he: 'על מה יונים מדברות בסוד' },
  { id: 'q044', en: 'A strange thing to bring to the beach', he: 'דבר מוזר להביא לים' },
  { id: 'q045', en: 'The worst advice to give a new driver', he: 'העצה הכי גרועה לנהג חדש' },
  { id: 'q046', en: 'A bad name for a perfume', he: 'שם גרוע לבושם' },
  { id: 'q047', en: 'What the moon would complain about', he: 'על מה הירח היה מתלונן' },
  { id: 'q048', en: 'The most useless school subject', he: 'מקצוע הלימוד הכי חסר תועלת' },
  { id: 'q049', en: 'Something you should never do in an elevator', he: 'משהו שאסור לעשות במעלית' },
  { id: 'q050', en: 'A terrible name for a hotel', he: 'שם נוראי למלון' },
  { id: 'q051', en: 'The worst reason to wake someone up at 3am', he: 'הסיבה הכי גרועה להעיר מישהו בשלוש בלילה' },
  { id: 'q052', en: 'What would be written on a robot\'s shopping list', he: 'מה כתוב ברשימת הקניות של רובוט' },
  { id: 'q053', en: 'A weird new holiday', he: 'חג חדש ומוזר' },
  { id: 'q054', en: 'The worst thing to say at a wedding', he: 'הדבר הכי גרוע להגיד בחתונה' },
  { id: 'q055', en: 'A bad name for a toothpaste', he: 'שם גרוע למשחת שיניים' },
  { id: 'q056', en: 'What your shoes would say about you', he: 'מה הנעליים שלכם היו אומרות עליכם' },
  { id: 'q057', en: 'The most annoying sound in the world', he: 'הצליל הכי מעצבן בעולם' },
  { id: 'q058', en: 'A strange thing to see a giraffe doing', he: 'דבר מוזר לראות ג׳ירפה עושה' },
  { id: 'q059', en: 'The worst text to get from your mom', he: 'ההודעה הכי גרועה לקבל מאמא' },
  { id: 'q060', en: 'A terrible idea for a reality show', he: 'רעיון נוראי לתוכנית ריאליטי' },
  { id: 'q061', en: 'What a snowman worries about', he: 'ממה איש שלג דואג' },
  { id: 'q062', en: 'The worst thing to step on barefoot', he: 'הדבר הכי גרוע לדרוך עליו יחפים' },
  { id: 'q063', en: 'A bad name for a cereal', he: 'שם גרוע לדגני בוקר' },
  { id: 'q064', en: 'What the teacher really does in the staff room', he: 'מה המורים באמת עושים בחדר המורים' },
  { id: 'q065', en: 'The least scary monster ever', he: 'המפלצת הכי פחות מפחידה אי פעם' },
  { id: 'q066', en: 'A weird thing to say when you answer the phone', he: 'משהו מוזר להגיד כשעונים לטלפון' },
  { id: 'q067', en: 'The worst thing to put in a time capsule', he: 'הדבר הכי גרוע לשים בקפסולת זמן' },
  { id: 'q068', en: 'A new flavour of chips nobody asked for', he: 'טעם חדש של חטיף שאף אחד לא ביקש' },
  { id: 'q069', en: 'What a penguin would post online', he: 'מה פינגווין היה מעלה לרשת' },
  { id: 'q070', en: 'The worst name for a city', he: 'השם הכי גרוע לעיר' },
  { id: 'q071', en: 'Something you should never do at a sleepover', he: 'משהו שאסור לעשות בפיג׳מה פרטי' },
  { id: 'q072', en: 'A bad thing to hear from your GPS', he: 'משהו רע לשמוע מהניווט' },
  { id: 'q073', en: 'The real reason the teacher gave homework', he: 'הסיבה האמיתית שהמורה נתנה שיעורי בית' },
  { id: 'q074', en: 'A strange thing to keep in your pocket', he: 'דבר מוזר להחזיק בכיס' },
  { id: 'q075', en: 'What the sun does on its day off', he: 'מה השמש עושה ביום החופש שלה' },
  { id: 'q076', en: 'The worst thing to name a boat', he: 'השם הכי גרוע לסירה' },
  { id: 'q077', en: 'A useless app idea', he: 'רעיון לאפליקציה חסרת תועלת' },
  { id: 'q078', en: 'What your pillow knows about you', he: 'מה הכרית יודעת עליכם' },
  { id: 'q079', en: 'The worst thing to say to a lifeguard', he: 'הדבר הכי גרוע להגיד למציל' },
  { id: 'q080', en: 'A terrible mascot for a sports team', he: 'קמע נוראי לקבוצת ספורט' },
];

const BY_ID = new Map(QUIP_PROMPTS.map((p) => [p.id, p]));

export function quipById(id: string): QuipPrompt | undefined {
  return BY_ID.get(id);
}
