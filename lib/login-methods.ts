// Méthodes de connexion pouvant être désactivées SANS être supprimées (la liaison reste, on peut la réactiver) : Google, GitHub, formulaire (e-mail + mot de passe).
// L'empreinte (passkey) n'est pas désactivable ici : c'est elle qui permet de n'utiliser que cet appareil. Un jeton « custom » (connexion par empreinte) n'est jamais bloqué.
export const METHODS = ['google.com', 'github.com', 'password'] as const;
export type Method = typeof METHODS[number];
export const LABEL: Record<Method, string> = { 'google.com': 'Google', 'github.com': 'GitHub', password: 'Formulaire (e-mail et mot de passe)' };
export const disabledOf = (prof: Record<string, any> | null | undefined): Method[] => (Array.isArray(prof?.disabledMethods) ? prof!.disabledMethods : []).filter((m: unknown): m is Method => (METHODS as readonly unknown[]).includes(m));
export const isBlocked = (prof: Record<string, any> | null | undefined, provider: unknown) => (METHODS as readonly unknown[]).includes(provider) && disabledOf(prof).includes(provider as Method);
/** Au moins une façon d'entrer doit rester : une méthode liée et active, ou un appareil à empreinte. */
export const keepsAccess = (linked: string[], disabled: Method[], passkeys: number) => passkeys > 0 || linked.some(m => (METHODS as readonly string[]).includes(m) && !disabled.includes(m as Method));
