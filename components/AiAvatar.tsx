import { useId } from 'react';
// Illustration de l'assistant Coinvera AI (dessin original) : tête de robot à visière avec casque-micro, antenne lumineuse et étincelle.
// plain : sans pastille de fond (pour être posée sur un fond coloré, comme le bouton flottant).
export default function AiAvatar({ size = 36, plain = false, title }: { size?: number; plain?: boolean; title?: string }) {
  const id = useId().replace(/:/g, '');
  return <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false" style={{ display: 'block', flex: 'none' }}>
    <defs>
      <linearGradient id={'bg' + id} x1="8" y1="4" x2="56" y2="62" gradientUnits="userSpaceOnUse"><stop stopColor="#5B86FF" /><stop offset="1" stopColor="#2255E8" /></linearGradient>
      <linearGradient id={'hd' + id} x1="0" y1="14" x2="0" y2="50" gradientUnits="userSpaceOnUse"><stop stopColor="#FFFFFF" /><stop offset="1" stopColor="#DCE6FD" /></linearGradient>
      <linearGradient id={'vz' + id} x1="0" y1="24" x2="0" y2="42" gradientUnits="userSpaceOnUse"><stop stopColor="#14275F" /><stop offset="1" stopColor="#0A1535" /></linearGradient>
    </defs>
    {!plain && <circle cx="32" cy="32" r="32" fill={`url(#bg${id})`} />}
    <line x1="32" y1="14.5" x2="32" y2="9" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="32" cy="7.2" r="3.6" fill="#7CF0C8" /><circle cx="32" cy="7.2" r="5.8" fill="#7CF0C8" opacity=".25" />
    <rect x="7.5" y="29" width="5.5" height="12" rx="2.75" fill="#fff" opacity=".92" /><rect x="51" y="29" width="5.5" height="12" rx="2.75" fill="#fff" opacity=".92" />
    <path d="M54 40.5c0 6-4 9.5-10 10.2" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".92" /><circle cx="42.6" cy="50.8" r="2.3" fill="#fff" />
    <rect x="12" y="14.5" width="40" height="34" rx="13" fill={`url(#hd${id})`} />
    <rect x="16.5" y="21" width="31" height="20.5" rx="9" fill={`url(#vz${id})`} />
    <rect x="22" y="26.5" width="6" height="8.5" rx="3" fill="#7CF0C8" /><rect x="36" y="26.5" width="6" height="8.5" rx="3" fill="#7CF0C8" />
    <path d="M28 38.2c2.4 1.6 5.6 1.6 8 0" fill="none" stroke="#7CF0C8" strokeWidth="1.8" strokeLinecap="round" opacity=".85" />
    <path d="M52.5 9.5l1.1 2.7 2.7 1.1-2.7 1.1-1.1 2.7-1.1-2.7-2.7-1.1 2.7-1.1z" fill="#fff" />
  </svg>;
}
