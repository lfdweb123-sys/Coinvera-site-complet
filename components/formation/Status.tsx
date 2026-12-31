import { STATUS } from '@/lib/formation/status';
export const StatusBadge = ({ s }: { s: string }) => { const [c, t] = STATUS[s] ?? ['info', s]; return <span className={'badge ' + c}>{t}</span>; };
