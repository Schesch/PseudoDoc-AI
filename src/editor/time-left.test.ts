import {it,expect} from 'vitest';
import {secondsLeft} from './time-left';
it('schätzt nach vollständigen, vergleichbaren Seiten dieses Laufs und rundet',()=>{
  expect(secondsLeft([900,1100],30)).toBeNull();expect(secondsLeft([900,1100,1050],28)).toBe(30);expect(secondsLeft([200,300,2400],10)).toBeNull();expect(secondsLeft([],22)).toBeNull();
 });
