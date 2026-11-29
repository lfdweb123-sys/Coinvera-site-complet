// Traduction automatique des pages publiques dans la langue du navigateur (sans aucune dépendance : utilisable côté client et en test).
// Le site est écrit en français. Si le navigateur préfère une autre langue prise en charge, un popup propose de traduire ; rien n'est chargé chez Google avant l'accord du visiteur.
export const LANGS = ['en', 'es', 'pt', 'ar', 'de', 'it', 'nl', 'ru', 'tr', 'zh-CN', 'zh-TW', 'ja', 'ko', 'hi', 'id', 'pl', 'vi', 'sw'] as const;
export type Lang = typeof LANGS[number];
export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);
// Zones privées : jamais traduites (données de marchands, soldes, e-mails). Elles portent aussi translate="no" (voir Shell et AuthShell).
export const PRIVATE = /^\/(dashboard|admin|login|register|forgot-password|verify-email|verification|pay)(\/|$)/;
// Première langue du navigateur prise en charge ; null si le navigateur préfère le français (ou aucune langue proposée).
export function detect(tags: readonly string[] | undefined): Lang | null {
  for (const raw of tags ?? []) {
    const t = String(raw).toLowerCase().replace('_', '-'), base = t.split('-')[0];
    if (base === 'fr') return null;
    if (base === 'zh') return /tw|hk|mo|hant/.test(t) ? 'zh-TW' : 'zh-CN';
    const b = base === 'in' ? 'id' : base;
    if (isLang(b)) return b;
  }
  return null;
}
export const RTL = (l: Lang) => l === 'ar';
// Choix mémorisé : « code|date ». Un refus (« fr ») n'est valable que 30 jours, puis le popup peut revenir.
const KEY = 'cv_lang', DAY = 86_400_000;
export function readChoice(raw: string | null, now = Date.now()): { lang: Lang } | { declined: true } | null {
  if (!raw) return null; const [v, at] = raw.split('|'), age = now - Number(at || 0);
  if (v === 'fr') return age < 30 * DAY ? { declined: true } : null;
  return isLang(v) ? { lang: v } : null;
}
export const choiceValue = (v: Lang | 'fr', now = Date.now()) => `${v}|${now}`;
export const STORE_KEY = KEY;
// Cookie lu par le traducteur : /langue-source/langue-cible.
export const cookieValue = (l: Lang) => `/fr/${l}`;
// Textes du popup, dans la langue du visiteur ({l} = nom de la langue). Moins de mots = plus lisible sur mobile.
export type Txt = { title: string; body: string; yes: string; no: string; orig: string; note: string; close: string };
export const T: Record<Lang, Txt> = {
  en: { title: 'Translate this page?', body: 'This site is written in French. Translate it automatically into {l}?', yes: 'Translate', no: 'Keep French', orig: 'View original (French)', note: 'Automatic translation by Google. Legal texts: the French version prevails.', close: 'Close' },
  es: { title: '¿Traducir esta página?', body: 'Este sitio está escrito en francés. ¿Traducirlo automáticamente al {l}?', yes: 'Traducir', no: 'Mantener francés', orig: 'Ver original (francés)', note: 'Traducción automática de Google. En los textos legales prevalece la versión francesa.', close: 'Cerrar' },
  pt: { title: 'Traduzir esta página?', body: 'Este site está escrito em francês. Traduzir automaticamente para {l}?', yes: 'Traduzir', no: 'Manter francês', orig: 'Ver original (francês)', note: 'Tradução automática do Google. Nos textos legais, prevalece a versão francesa.', close: 'Fechar' },
  ar: { title: 'هل تريد ترجمة هذه الصفحة؟', body: 'هذا الموقع مكتوب بالفرنسية. هل تريد ترجمته تلقائيًا إلى {l}؟', yes: 'ترجمة', no: 'إبقاء الفرنسية', orig: 'عرض الأصل (الفرنسية)', note: 'ترجمة آلية من Google. في النصوص القانونية تسود النسخة الفرنسية.', close: 'إغلاق' },
  de: { title: 'Diese Seite übersetzen?', body: 'Diese Website ist auf Französisch verfasst. Automatisch ins {l} übersetzen?', yes: 'Übersetzen', no: 'Französisch behalten', orig: 'Original anzeigen (Französisch)', note: 'Automatische Übersetzung durch Google. Bei Rechtstexten gilt die französische Fassung.', close: 'Schließen' },
  it: { title: 'Tradurre questa pagina?', body: 'Questo sito è scritto in francese. Tradurlo automaticamente in {l}?', yes: 'Traduci', no: 'Mantieni il francese', orig: 'Mostra originale (francese)', note: 'Traduzione automatica di Google. Per i testi legali prevale la versione francese.', close: 'Chiudi' },
  nl: { title: 'Deze pagina vertalen?', body: 'Deze site is in het Frans geschreven. Automatisch vertalen naar het {l}?', yes: 'Vertalen', no: 'Frans houden', orig: 'Origineel tonen (Frans)', note: 'Automatische vertaling door Google. Bij juridische teksten geldt de Franse versie.', close: 'Sluiten' },
  ru: { title: 'Перевести эту страницу?', body: 'Сайт написан на французском. Перевести его автоматически на {l}?', yes: 'Перевести', no: 'Оставить французский', orig: 'Показать оригинал (французский)', note: 'Автоматический перевод Google. В юридических текстах приоритет у французской версии.', close: 'Закрыть' },
  tr: { title: 'Bu sayfa çevrilsin mi?', body: 'Bu site Fransızca yazılmıştır. {l} diline otomatik olarak çevrilsin mi?', yes: 'Çevir', no: 'Fransızca kalsın', orig: 'Orijinali göster (Fransızca)', note: 'Google otomatik çevirisi. Hukuki metinlerde Fransızca sürüm geçerlidir.', close: 'Kapat' },
  'zh-CN': { title: '翻译此页面？', body: '本网站使用法语编写。是否自动翻译为{l}？', yes: '翻译', no: '保持法语', orig: '查看原文（法语）', note: '由 Google 自动翻译。法律文本以法语版本为准。', close: '关闭' },
  'zh-TW': { title: '翻譯此頁面？', body: '本網站以法語撰寫。是否自動翻譯為{l}？', yes: '翻譯', no: '保持法語', orig: '檢視原文（法語）', note: '由 Google 自動翻譯。法律文本以法語版本為準。', close: '關閉' },
  ja: { title: 'このページを翻訳しますか？', body: 'このサイトはフランス語で書かれています。{l}に自動翻訳しますか？', yes: '翻訳する', no: 'フランス語のまま', orig: '原文を表示（フランス語）', note: 'Google による自動翻訳です。法的文書はフランス語版が優先されます。', close: '閉じる' },
  ko: { title: '이 페이지를 번역할까요?', body: '이 사이트는 프랑스어로 작성되었습니다. {l}(으)로 자동 번역할까요?', yes: '번역', no: '프랑스어 유지', orig: '원문 보기(프랑스어)', note: 'Google 자동 번역입니다. 법적 문서는 프랑스어 버전이 우선합니다.', close: '닫기' },
  hi: { title: 'क्या इस पेज का अनुवाद करें?', body: 'यह साइट फ़्रेंच में लिखी है। क्या इसे स्वचालित रूप से {l} में अनुवाद करें?', yes: 'अनुवाद करें', no: 'फ़्रेंच रखें', orig: 'मूल देखें (फ़्रेंच)', note: 'Google द्वारा स्वचालित अनुवाद। कानूनी पाठों में फ़्रेंच संस्करण मान्य है।', close: 'बंद करें' },
  id: { title: 'Terjemahkan halaman ini?', body: 'Situs ini ditulis dalam bahasa Prancis. Terjemahkan otomatis ke bahasa {l}?', yes: 'Terjemahkan', no: 'Tetap Prancis', orig: 'Lihat asli (Prancis)', note: 'Terjemahan otomatis oleh Google. Untuk teks hukum, versi Prancis yang berlaku.', close: 'Tutup' },
  pl: { title: 'Przetłumaczyć tę stronę?', body: 'Ta strona jest napisana po francusku. Przetłumaczyć ją automatycznie na język: {l}?', yes: 'Przetłumacz', no: 'Zostaw francuski', orig: 'Pokaż oryginał (francuski)', note: 'Tłumaczenie automatyczne Google. W tekstach prawnych obowiązuje wersja francuska.', close: 'Zamknij' },
  vi: { title: 'Dịch trang này?', body: 'Trang web này được viết bằng tiếng Pháp. Tự động dịch sang {l}?', yes: 'Dịch', no: 'Giữ tiếng Pháp', orig: 'Xem bản gốc (tiếng Pháp)', note: 'Dịch tự động bởi Google. Với văn bản pháp lý, bản tiếng Pháp được ưu tiên.', close: 'Đóng' },
  sw: { title: 'Tafsiri ukurasa huu?', body: 'Tovuti hii imeandikwa kwa Kifaransa. Itafsiriwe kiotomatiki kwa {l}?', yes: 'Tafsiri', no: 'Weka Kifaransa', orig: 'Tazama asili (Kifaransa)', note: 'Tafsiri ya kiotomatiki na Google. Kwa maandishi ya kisheria, toleo la Kifaransa ndilo linalotumika.', close: 'Funga' },
};
