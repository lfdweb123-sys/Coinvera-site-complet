// Formulaires de création d'entreprise, un par pays et type de société. Chaque champ indique s'il est exigé par la loi (ou le registre)
// ou demandé par le prestataire. Version et date de vérification : à changer quand une formalité change.
export const FORM_VERSION = '2026-12-31';
export const VERIFIED_AT = '2026-12-31';
export type Origin = 'legal' | 'provider';
export type Answers = Record<string, string>;
export type Person = { id: string; kind: 'individual' | 'company'; director: boolean; shareholder: boolean; percent: string; data: Answers };
export type Dossier = { company: Answers; people: Person[] };
export type FieldType = 'text' | 'textarea' | 'email' | 'phone' | 'date' | 'number' | 'select' | 'country' | 'check';
export type Field = { key: string; label: string; type: FieldType; required: boolean; origin: Origin; help?: string; options?: [string, string][]; when?: { key: string; is: string[] } };
export type Doc = { key: string; label: string; required: boolean; origin: Origin; help?: string; who: 'company' | 'individual' | 'corporate' | 'director'; when?: { key: string; is: string[] } };
export type Form = { id: string; country: CountryCode; type: string; countryName: string; title: string; eligibility: string[]; info: string[]; sources: [string, string][]; company: Field[]; person: Field[]; corporate: Field[]; docs: Doc[]; directorLabel: string; shareholderLabel: string };
export type CountryCode = 'US' | 'GB' | 'DE' | 'AE' | 'EE';

const f = (key: string, label: string, type: FieldType = 'text', o: Partial<Field> = {}): Field => ({ key, label, type, required: true, origin: 'legal', ...o });
const p = (key: string, label: string, type: FieldType = 'text', o: Partial<Field> = {}) => f(key, label, type, { origin: 'provider', ...o });
const opt = (x: Field): Field => ({ ...x, required: false });
const yesNo: [string, string][] = [['yes', 'Oui'], ['no', 'Non']];

const US_STATES = 'Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming'.split(',').map(s => [s, s] as [string, string]);
const EMIRATES: [string, string][] = ['Abu Dhabi', 'Dubaï', 'Charjah', 'Ajman', 'Oumm al Qaïwaïn', 'Ras el Khaïmah', 'Fujaïrah'].map(s => [s, s]);

// Champs communs : noms proposés, activité, contact, besoins (demandés par le prestataire sauf le nom et l'activité).
const names = (help: string): Field[] => [f('name1', 'Nom souhaité de l’entreprise', 'text', { help }), opt(p('name2', 'Deuxième choix de nom')), opt(p('name3', 'Troisième choix de nom'))];
const activity: Field[] = [f('activity', 'Activité principale', 'text'), p('description', 'Description de l’activité', 'textarea'), p('sector', 'Secteur d’activité')];
const contact: Field[] = [p('contactEmail', 'Adresse e-mail de contact', 'email'), p('contactPhone', 'Téléphone avec indicatif (ex. +229…)', 'phone')];
const extras: Field[] = [
  opt(p('desiredDate', 'Date souhaitée de constitution', 'date')),
  p('localTrade', 'Aurez-vous une activité commerciale dans le pays ?', 'select', { options: yesNo }),
  p('international', 'Exercerez-vous des activités internationales ?', 'select', { options: yesNo }),
  p('employees', 'L’entreprise aura-t-elle des employés ?', 'select', { options: yesNo }),
  p('accounting', 'Souhaitez-vous un service comptable ?', 'select', { options: yesNo }),
  p('taxHelp', 'Souhaitez-vous une assistance fiscale ?', 'select', { options: yesNo }),
];
const identity: Field[] = [
  f('firstName', 'Prénom'), opt(f('middleName', 'Deuxième prénom')), f('lastName', 'Nom'),
  f('dob', 'Date de naissance', 'date'), f('nationality', 'Nationalité', 'country'), f('residence', 'Pays de résidence', 'country'),
  f('street', 'Adresse personnelle (rue et numéro)'), f('city', 'Ville'), opt(f('postalCode', 'Code postal')), f('addressCountry', 'Pays de l’adresse', 'country'),
  p('email', 'Adresse e-mail', 'email'), p('phone', 'Téléphone avec indicatif', 'phone'), opt(p('job', 'Profession')),
];
const idDocument: Field[] = [
  p('idType', 'Type de pièce d’identité', 'select', { options: [['passport', 'Passeport'], ['id_card', 'Carte d’identité']] }),
  p('idNumber', 'Numéro de la pièce'), p('idCountry', 'Pays émetteur', 'country'), p('idIssued', 'Date d’émission', 'date'), p('idExpiry', 'Date d’expiration', 'date'),
];
const corporate: Field[] = [f('legalName', 'Dénomination de la société actionnaire'), f('registryNumber', 'Numéro d’immatriculation'), f('registryCountry', 'Pays d’immatriculation', 'country'), f('street', 'Adresse du siège'), f('city', 'Ville'), opt(f('postalCode', 'Code postal')), p('representative', 'Représentant (nom complet)'), p('email', 'Adresse e-mail', 'email')];
const passport: Doc = { key: 'passport', label: 'Passeport ou pièce d’identité (toutes les informations lisibles)', required: true, origin: 'provider', who: 'individual' };
const proofAddress: Doc = { key: 'address', label: 'Justificatif de domicile de moins de 3 mois', required: true, origin: 'provider', who: 'individual' };
const corpRegistration: Doc = { key: 'registration', label: 'Extrait d’immatriculation de la société actionnaire', required: true, origin: 'provider', who: 'corporate' };
const translation: Doc = { key: 'translation', label: 'Traduction certifiée (si vos documents ne sont ni en anglais ni dans la langue du pays)', required: false, origin: 'provider', who: 'company' };

const person = (extra: Field[] = []) => [...identity, ...idDocument, ...extra];
const NO_GUARANTEE = 'L’immatriculation est décidée par le registre du pays. Aucun compte bancaire n’est garanti.';

export const FORMS: Form[] = [
  {
    id: 'gb_ltd', country: 'GB', countryName: 'Royaume-Uni', type: 'ltd', title: 'Private limited company (Ltd)', directorLabel: 'Directeur', shareholderLabel: 'Actionnaire',
    eligibility: ['Les non-résidents peuvent créer une société.', 'Au moins un directeur personne physique et un actionnaire.', 'Une adresse officielle au Royaume-Uni et une adresse e-mail enregistrée.', 'Chaque directeur doit vérifier son identité auprès de Companies House (code personnel).'],
    info: [NO_GUARANTEE, 'Les personnes détenant plus de 25 % sont déclarées comme personnes exerçant un contrôle significatif (PSC).', 'La société devra déposer ses comptes et ses déclarations chaque année.'],
    sources: [['Création d’une société', 'https://www.gov.uk/limited-company-formation/register-your-company'], ['Conditions', 'https://www.gov.uk/set-up-limited-company']],
    company: [...names('Le nom se termine généralement par « Limited » ou « Ltd ».'), ...activity, f('sic', 'Code SIC (5 chiffres)', 'text', { help: 'Liste des codes sur gov.uk ; indiquez 62012 pour le développement logiciel, par exemple.' }),
      f('jurisdiction', 'Lieu de l’adresse officielle', 'select', { options: [['england_wales', 'Angleterre et pays de Galles'], ['scotland', 'Écosse'], ['northern_ireland', 'Irlande du Nord']] }),
      p('needAddress', 'Voulez-vous que le prestataire fournisse l’adresse officielle ?', 'select', { options: yesNo }),
      f('officeAddress', 'Votre adresse officielle au Royaume-Uni', 'textarea', { when: { key: 'needAddress', is: ['no'] } }),
      f('registeredEmail', 'Adresse e-mail enregistrée de la société', 'email'),
      f('shareCount', 'Nombre d’actions', 'number'), f('shareValue', 'Valeur d’une action (en livres)', 'number'),
      ...contact, ...extras],
    person: person([opt(f('chCode', 'Code personnel Companies House', 'text', { help: 'Obtenu après vérification d’identité sur GOV.UK One Login ; nécessaire au dépôt.' })), f('serviceAddress', 'Adresse de service (visible au registre)', 'textarea')]),
    corporate, docs: [passport, proofAddress, corpRegistration, translation],
  },
  ...(['llc', 'corp'] as const).map((type): Form => ({
    id: 'us_' + type, country: 'US', countryName: 'États-Unis', type, title: type === 'llc' ? 'LLC (Limited Liability Company)' : 'C-Corporation', directorLabel: type === 'llc' ? 'Manager' : 'Directeur', shareholderLabel: type === 'llc' ? 'Membre' : 'Actionnaire',
    eligibility: ['Les non-résidents peuvent créer une société dans un État.', 'Un agent enregistré avec une adresse physique dans l’État choisi est obligatoire.', 'Le nom doit porter la mention exigée par l’État.'],
    info: [NO_GUARANTEE, 'L’EIN (numéro fiscal fédéral) n’est pas accordé automatiquement : sans numéro américain (SSN ou ITIN), la demande se fait par fax, courrier ou téléphone auprès de l’IRS et aucun délai n’est garanti.',
      type === 'llc' ? 'Une LLC à associé unique étranger a des obligations déclaratives auprès de l’IRS (formulaire 5472).' : 'Une C-Corp est imposée sur ses bénéfices et dépose une déclaration fédérale chaque année.', 'Des frais annuels sont dus à l’État et à l’agent enregistré.'],
    sources: [['Immatriculation (SBA)', 'https://www.sba.gov/business-guide/launch-your-business/register-your-business'], ['Numéro EIN (IRS)', 'https://www.irs.gov/businesses/employer-identification-number'], ['Déclaration BOI (FinCEN)', 'https://www.fincen.gov/boi']],
    company: [...names(type === 'llc' ? 'Le nom doit contenir « LLC » ou « Limited Liability Company ».' : 'Le nom porte généralement « Inc. » ou « Corporation ».'), ...activity,
      f('state', 'État de constitution', 'select', { options: US_STATES }),
      p('needAgent', 'Voulez-vous que le prestataire fournisse l’agent enregistré ?', 'select', { options: yesNo }),
      f('agent', 'Votre agent enregistré (nom et adresse dans l’État)', 'textarea', { when: { key: 'needAgent', is: ['no'] } }),
      p('needAddress', 'Avez-vous besoin d’une adresse professionnelle ?', 'select', { options: yesNo }),
      f('mailing', 'Adresse postale de la société', 'textarea', { when: { key: 'needAddress', is: ['no'] } }),
      ...(type === 'llc' ? [f('management', 'Gestion de la LLC', 'select', { options: [['members', 'Par les membres'], ['manager', 'Par un manager']] }), p('operatingAgreement', 'Souhaitez-vous un Operating Agreement ?', 'select', { options: yesNo })]
        : [f('authorizedShares', 'Nombre d’actions autorisées', 'number'), f('parValue', 'Valeur nominale d’une action (en dollars)', 'number'), p('president', 'President (nom complet)'), p('secretary', 'Secretary (nom complet)'), p('treasurer', 'Treasurer (nom complet)')]),
      p('ein', 'Voulez-vous demander un EIN ?', 'select', { options: yesNo }),
      ...contact, ...extras],
    person: person([p('hasTin', 'Cette personne a-t-elle un SSN ou un ITIN ?', 'select', { options: yesNo, help: 'Ne saisissez pas le numéro ici.' })]),
    corporate, docs: [passport, proofAddress, corpRegistration, translation],
  })),
  ...(['gmbh', 'ug'] as const).map((type): Form => ({
    id: 'de_' + type, country: 'DE', countryName: 'Allemagne', type, title: type === 'gmbh' ? 'GmbH' : 'UG (haftungsbeschränkt)', directorLabel: 'Gérant', shareholderLabel: 'Associé',
    eligibility: ['Les statuts doivent être passés devant un notaire (en personne, en visioconférence lorsque c’est possible, ou par procuration notariée).', 'Au moins un gérant, personne physique, capable juridiquement.', 'Une adresse commerciale en Allemagne est obligatoire.',
      type === 'gmbh' ? 'Capital d’au moins 25 000 €, dont au moins 12 500 € versés avant le dépôt.' : 'Capital de 1 € à 24 999 €, entièrement versé en espèces avant le dépôt.'],
    info: [NO_GUARANTEE, 'Étapes nécessitant un notaire et un compte pour déposer le capital : elles peuvent demander votre présence ou un représentant.', 'Inscription au registre du commerce (Handelsregister), puis déclaration auprès de l’administration fiscale.',
      ...(type === 'ug' ? ['Une UG met un quart de son bénéfice annuel en réserve tant que son capital reste inférieur à 25 000 €.'] : [])],
    sources: [['Loi GmbHG', 'https://www.gesetze-im-internet.de/gmbhg/BJNR004770892.html'], ['Pièces du dépôt (§ 8)', 'https://www.gesetze-im-internet.de/gmbhg/__8.html']],
    company: [...names(type === 'gmbh' ? 'Le nom porte « GmbH ».' : 'Le nom porte « UG (haftungsbeschränkt) ».'), ...activity,
      f('purpose', 'Objet social (tel qu’il figurera dans les statuts)', 'textarea'), f('seat', 'Ville du siège'),
      p('needAddress', 'Voulez-vous que le prestataire fournisse l’adresse commerciale en Allemagne ?', 'select', { options: yesNo }),
      f('officeAddress', 'Votre adresse commerciale en Allemagne', 'textarea', { when: { key: 'needAddress', is: ['no'] } }),
      f('capital', 'Capital social (en euros, nombre entier)', 'number'), f('paidIn', 'Montant que vous verserez avant le dépôt (en euros)', 'number'),
      f('template', 'Voulez-vous les statuts simplifiés (modèle légal) ?', 'select', { options: yesNo, help: 'Possible jusqu’à 3 associés et 1 gérant.' }),
      f('notary', 'Comment signerez-vous chez le notaire ?', 'select', { options: [['in_person', 'En personne'], ['video', 'Par visioconférence'], ['proxy', 'Par procuration notariée']] }),
      f('noDisqualification', 'Aucun gérant n’est frappé d’une interdiction de gérer prévue par la loi', 'check'),
      ...contact, ...extras],
    person: person([f('birthPlace', 'Lieu de naissance')]), corporate,
    docs: [passport, proofAddress, corpRegistration, { key: 'proxy', label: 'Procuration notariée', required: true, origin: 'legal', who: 'company', when: { key: 'notary', is: ['proxy'] } }, translation],
  })),
  {
    id: 'ae_freezone', country: 'AE', countryName: 'Émirats arabes unis', type: 'freezone', title: 'Société en Free Zone', directorLabel: 'Manager', shareholderLabel: 'Actionnaire',
    eligibility: ['Les non-résidents peuvent créer une société en Free Zone.', 'La forme exacte, l’activité autorisée et les pièces dépendent de la Free Zone.', 'Certaines activités demandent l’accord d’une autorité.'],
    info: [NO_GUARANTEE, 'Des pièces notariées et certifiées peuvent être demandées par la Free Zone.', 'Les visas ne sont pas garantis et demandent généralement une présence sur place.', 'La licence se renouvelle chaque année.'],
    sources: [['Créer en Free Zone (ministère de l’Économie)', 'https://www.moet.gov.ae/en/establishing-business-in-free-zones']],
    company: [...names('La Free Zone vérifie et peut refuser le nom.'), ...activity,
      f('emirate', 'Émirat', 'select', { options: EMIRATES }), opt(p('zone', 'Free Zone souhaitée')),
      f('legalForm', 'Forme souhaitée', 'select', { options: [['fze', 'Free Zone Establishment (un actionnaire)'], ['fzco', 'Free Zone Company'], ['fzllc', 'Free Zone LLC']] }),
      f('office', 'Bureau', 'select', { options: [['virtual', 'Bureau virtuel ou flexible'], ['office', 'Bureau physique']] }),
      p('visas', 'Nombre de visas souhaités', 'number'), opt(f('capital', 'Capital social envisagé (en dirhams)', 'number')),
      ...contact, ...extras],
    person: person([p('uaeResident', 'Cette personne réside-t-elle aux Émirats ?', 'select', { options: yesNo })]), corporate,
    docs: [{ ...passport, label: 'Copie couleur du passeport', origin: 'legal' },
      { key: 'photo', label: 'Photo d’identité sur fond blanc', required: true, origin: 'legal', who: 'director' },
      { key: 'noc', label: 'Lettre de non-objection du sponsor actuel', required: true, origin: 'legal', who: 'individual', when: { key: 'uaeResident', is: ['yes'] } },
      { key: 'bankref', label: 'Lettre de référence bancaire', required: false, origin: 'legal', who: 'individual' },
      { key: 'plan', label: 'Plan d’affaires', required: false, origin: 'legal', who: 'company' },
      corpRegistration, { key: 'audits', label: 'Deux années de comptes audités', required: true, origin: 'legal', who: 'corporate' }, { key: 'resolution', label: 'Résolution du conseil (notariée)', required: true, origin: 'legal', who: 'corporate' }, translation],
  },
  {
    id: 'ee_ou', country: 'EE', countryName: 'Estonie', type: 'ou', title: 'Private limited company (OÜ)', directorLabel: 'Membre du directoire', shareholderLabel: 'Associé',
    eligibility: ['Les non-résidents peuvent créer une OÜ.', 'La demande en ligne se signe avec une carte d’identité estonienne, une carte e-resident, Smart-ID ou Mobile-ID : sinon, une démarche chez un notaire est nécessaire.', 'Une adresse légale en Estonie et, si la direction est à l’étranger, une personne de contact.'],
    info: [NO_GUARANTEE, 'L’e-Residency est une identité numérique : ce n’est ni une résidence, ni un permis de séjour, ni un visa, ni la garantie d’un compte bancaire. Elle se demande à part et ses frais d’État ne sont pas inclus.', 'Les bénéficiaires effectifs sont déclarés à la création. Un rapport annuel est à déposer chaque année.'],
    sources: [['Création d’une OÜ (registre)', 'https://abiinfo.rik.ee/en/applications-and-dashboard/establishment-new-legal-person/establishment-private-limited-company'], ['Frais (e-Residency)', 'https://learn.e-resident.gov.ee/hc/en-gb/articles/360000625118-Costs-fees']],
    company: [...names('Le nom commence ou se termine par « OÜ » ou « Osaühing ».'), ...activity,
      f('emtak', 'Activité principale selon la classification EMTAK', 'text', { help: 'Code ou intitulé ; le prestataire confirme le code.' }),
      f('registeredEmail', 'Adresse e-mail de la société', 'email'), f('capital', 'Capital social (en euros)', 'number'), f('financialYear', 'Fin de l’exercice comptable', 'select', { options: [['calendar', '31 décembre'], ['other', 'Autre date (à préciser dans les messages)']] }),
      p('needAddress', 'Voulez-vous que le prestataire fournisse l’adresse légale et la personne de contact ?', 'select', { options: yesNo }),
      f('officeAddress', 'Votre adresse légale en Estonie et votre personne de contact', 'textarea', { when: { key: 'needAddress', is: ['no'] } }),
      ...contact, ...extras],
    person: person([f('signing', 'Moyen de signature électronique', 'select', { options: [['eresident', 'Carte e-resident'], ['estonian_id', 'Carte d’identité estonienne, Smart-ID ou Mobile-ID'], ['none', 'Aucun pour le moment']] })]),
    corporate, docs: [passport, { ...proofAddress, required: false }, { key: 'eresidency', label: 'Carte e-resident (recto)', required: true, origin: 'legal', who: 'individual', when: { key: 'signing', is: ['eresident'] } }, corpRegistration, translation],
  },
];
export const formOf = (country: string, type: string) => FORMS.find(x => x.country === country && x.type === type) ?? null;
export const formId = (id: string) => FORMS.find(x => x.id === id) ?? null;
export const shown = (x: { when?: { key: string; is: string[] } }, values: Answers) => !x.when || x.when.is.includes(values[x.when.key] ?? '');
/** Documents à fournir : clé unique « company.plan » ou « <personne>.passport ». */
export function docSlots(form: Form, d: Dossier) {
  const out: { key: string; label: string; required: boolean; origin: Origin; help?: string }[] = [];
  const add = (key: string, x: Doc, suffix = '') => out.push({ key, label: x.label + suffix, required: x.required, origin: x.origin, help: x.help });
  for (const x of form.docs) if (x.who === 'company' && shown(x, d.company)) add('company.' + x.key, x);
  d.people.forEach((pp, i) => { const name = (pp.kind === 'company' ? pp.data.legalName : [pp.data.firstName, pp.data.lastName].filter(Boolean).join(' ')) || `Personne ${i + 1}`;
    for (const x of form.docs) {
      const ok = x.who === 'individual' ? pp.kind === 'individual' : x.who === 'director' ? pp.kind === 'individual' && pp.director : x.who === 'corporate' ? pp.kind === 'company' : false;
      if (ok && shown(x, pp.data)) add(`${pp.id}.${x.key}`, x, ' : ' + name);
    } });
  return out;
}
