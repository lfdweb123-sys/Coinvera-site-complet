// Les services internationaux : un seul endroit pour les deux pages de présentation (publique et espace client).
export const SERVICES: { id: string; title: string; text: string; public: string; app: string }[] = [
  { id: 'gift-cards', title: 'Cartes cadeaux', text: 'Choisissez une carte, payez et recevez le code dans votre compte.', public: '/services/gift-cards', app: '/dashboard/services/gift-cards' },
  { id: 'tv', title: 'TV et streaming', text: 'Réabonnez-vous avec le prix détaillé avant de payer.', public: '/services/tv-streaming', app: '/dashboard/services/tv' },
  { id: 'exchange', title: 'Échange crypto', text: 'Achetez ou vendez des cryptomonnaies et suivez vos ordres.', public: '/services/crypto-exchange', app: '/dashboard/services/exchange' },
  { id: 'formation', title: 'Création d’entreprise', text: 'États-Unis, Royaume-Uni, Allemagne, Émirats arabes unis et Estonie.', public: '/services/company-formation', app: '/dashboard/services/company-formation' },
  { id: 'translation', title: 'Appels traduits', text: 'Parlez chacun dans votre langue, la traduction suit en direct.', public: '/services/live-translation', app: '/dashboard/services/live-translation' },
  { id: 'vpn', title: 'VPN', text: 'Abonnements de 1, 3, 6 ou 12 mois.', public: '/services/vpn', app: '/dashboard/services/vpn' },
  { id: 'ip', title: 'IP fixes dédiées', text: 'Une adresse IP réservée à un seul client.', public: '/services/dedicated-ip', app: '/dashboard/services/dedicated-ip' },
];
