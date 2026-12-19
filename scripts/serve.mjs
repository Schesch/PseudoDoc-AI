import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {securityHeaders,mime} from './headers.mjs';
const root=resolve(process.env.DIST_DIR||'dist');const port=Number(process.env.PORT||4175);
const server=createServer(async(req,res)=>{
 for(const [k,v] of Object.entries(securityHeaders))res.setHeader(k,v);
 if(process.env.SINGLE_THREAD==='1')res.removeHeader('Cross-Origin-Embedder-Policy');
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
 try{
  const url=new URL(req.url,'http://localhost'),path=decodeURIComponent(url.pathname);
  if(path==='/'){res.writeHead(302,{Location:'/de/'}).end();return;}
  let file=resolve(root,'.'+path);if(!file.startsWith(root+sep)){res.writeHead(404).end();return;}
  let s=await stat(file);if(s.isDirectory()){if(!path.endsWith('/')){res.writeHead(308,{Location:path+'/'+url.search}).end();return;}file=resolve(file,'index.html');s=await stat(file);}
  if(!s.isFile())throw Error();
  res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
  res.setHeader('Cache-Control',path.startsWith('/app/assets/')?'public, max-age=31536000, immutable':'no-cache');
  if(path.startsWith('/app/'))res.setHeader('X-Robots-Tag','noindex, nofollow');
  const etag=`"${s.size.toString(16)}-${Math.trunc(s.mtimeMs).toString(16)}"`;res.setHeader('ETag',etag);res.setHeader('Accept-Ranges','bytes');
  if(req.headers['if-none-match']===etag){res.writeHead(304).end();return;}
  let start=0,end=s.size-1,status=200;
  if(req.headers.range){const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);if(!m||(!m[1]&&!m[2])){res.writeHead(416,{'Content-Range':`bytes */${s.size}`}).end();return;}start=m[1]?Number(m[1]):Math.max(0,s.size-Number(m[2]));end=m[1]?(m[2]?Math.min(Number(m[2]),end):end):end;if(start>end||start>=s.size){res.writeHead(416,{'Content-Range':`bytes */${s.size}`}).end();return;}status=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${s.size}`);}
  res.writeHead(status,{'Content-Length':end-start+1});if(req.method==='HEAD')res.end();else createReadStream(file,{start,end}).pipe(res);
 }catch{res.writeHead(404,{'Content-Type':'text/plain'}).end('Not found');}
});
server.listen(port,'127.0.0.1',()=>console.log(`PseudoDoc lokal: http://127.0.0.1:${port}/de/`));
