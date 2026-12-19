import {brand} from './config';

export function BrandLockup(){
 return <span className="brand-lockup"><span className="brand-symbol" aria-hidden="true"/><span>{brand.name}</span></span>;
}
