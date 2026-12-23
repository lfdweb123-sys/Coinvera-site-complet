import { LogoMark } from '@/components/Illustrations';
import BrandType from '@/components/BrandType';
export const Spinner = ({ s = 22 }: { s?: number }) => <span className="spin" style={{ width: s, height: s }} role="status" aria-label="Chargement" />;
export const PageLoader = ({ full }: { full?: boolean }) => <div className={'pl' + (full ? ' full' : '')}><div className="pl-in"><LogoMark s={44} /><BrandType /><Spinner s={26} /></div></div>;
