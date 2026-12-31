// Les 13 langues que le service de traduction sait parler. `say` : voix utilisée pour l'annonce au téléphone.
export type Lang = { code: string; name: string; say: string; notice: string; accept: string };
const l = (code: string, name: string, say: string, notice: string, accept: string): Lang => ({ code, name, say, notice, accept });
export const LANGUAGES: Lang[] = [
  l('fr', 'Français', 'fr-FR', 'Cet appel Coinvera est traduit par une intelligence artificielle. Votre voix est traitée par ce service.', 'Appuyez sur 1 pour accepter.'),
  l('en', 'Anglais', 'en-US', 'This Coinvera call is translated by artificial intelligence. Your voice is processed by this service.', 'Press 1 to accept.'),
  l('es', 'Espagnol', 'es-ES', 'Esta llamada de Coinvera se traduce con inteligencia artificial. Su voz es procesada por este servicio.', 'Pulse 1 para aceptar.'),
  l('de', 'Allemand', 'de-DE', 'Dieser Coinvera-Anruf wird von einer künstlichen Intelligenz übersetzt. Ihre Stimme wird von diesem Dienst verarbeitet.', 'Drücken Sie die 1, um zuzustimmen.'),
  l('it', 'Italien', 'it-IT', 'Questa chiamata Coinvera è tradotta da un’intelligenza artificiale. La sua voce viene elaborata da questo servizio.', 'Prema 1 per accettare.'),
  l('pt', 'Portugais', 'pt-PT', 'Esta chamada Coinvera é traduzida por inteligência artificial. A sua voz é processada por este serviço.', 'Prima 1 para aceitar.'),
  l('ru', 'Russe', 'ru-RU', 'Этот звонок Coinvera переводится искусственным интеллектом. Ваш голос обрабатывается этим сервисом.', 'Нажмите 1, чтобы согласиться.'),
  l('zh', 'Chinois', 'cmn-CN', '本次 Coinvera 通话由人工智能翻译。您的语音将由该服务处理。', '同意请按 1。'),
  l('ja', 'Japonais', 'ja-JP', 'この Coinvera の通話は人工知能が翻訳します。あなたの音声はこのサービスで処理されます。', '同意する場合は 1 を押してください。'),
  l('ko', 'Coréen', 'ko-KR', '이 Coinvera 통화는 인공지능이 통역합니다. 귀하의 음성은 이 서비스에서 처리됩니다.', '동의하시면 1번을 누르세요.'),
  l('hi', 'Hindi', 'hi-IN', 'इस Coinvera कॉल का अनुवाद कृत्रिम बुद्धिमत्ता करती है। आपकी आवाज़ इस सेवा द्वारा संसाधित की जाती है।', 'स्वीकार करने के लिए 1 दबाएँ।'),
  l('id', 'Indonésien', 'id-ID', 'Panggilan Coinvera ini diterjemahkan oleh kecerdasan buatan. Suara Anda diproses oleh layanan ini.', 'Tekan 1 untuk menyetujui.'),
  l('vi', 'Vietnamien', 'vi-VN', 'Cuộc gọi Coinvera này được trí tuệ nhân tạo phiên dịch. Giọng nói của bạn được dịch vụ này xử lý.', 'Nhấn phím 1 để đồng ý.'),
];
export const langOf = (c: string) => LANGUAGES.find(x => x.code === c) ?? null;
