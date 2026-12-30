// Pays proposés (codes ISO) : l'Afrique d'abord, puis les autres marchés courants des cartes cadeaux. Le catalogue affiché reste celui réellement renvoyé pour le pays choisi.
const CODES = 'BJ BF CI CM CD CG GA GH GN KE ML MA NE NG RW SN TD TG TZ UG ZA ZM ZW MZ AO BW ET GM LR MG MW SL AE AT AU BE BR CA CH DE DK ES FI FR GB IE IN IT JP MX NL NO PL PT SA SE TR US'.split(' ');
export const tvCountries = () => { const n = new Intl.DisplayNames(['fr'], { type: 'region' }); return CODES.map(code => ({ code, name: n.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, 'fr')); };
export const countryName = (code: string) => new Intl.DisplayNames(['fr'], { type: 'region' }).of(code) ?? code;
