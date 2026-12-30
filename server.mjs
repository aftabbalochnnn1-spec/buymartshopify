import http from 'http';import {execFile} from 'child_process';import fs from 'fs';
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/'){res.end('ok');return}
 if(u.pathname==='/download'||u.pathname==='/api/download'){
  const id=(u.searchParams.get('id')||'').replace(/[^A-Za-z0-9_-]/g,''); if(!id){res.writeHead(400);res.end('no id');return}
  const file='/tmp/'+id+'.mp4'; try{fs.unlinkSync(file)}catch{}
  const bin=fs.existsSync('./yt-dlp')?'./yt-dlp':(fs.existsSync('/tmp/yt-dlp')?'/tmp/yt-dlp':'yt-dlp');
  if(process.env.YT_COOKIES){let c=process.env.YT_COOKIES;if(!c.includes('\n')){const parts=c.split(/\s+(?=\.youtube\.com\s)/);c='# Netscape HTTP Cookie File\n'+parts.map(x=>{const m=x.trim().match(/^(\.youtube\.com)\s+(TRUE|FALSE)\s+(\/)\s+(TRUE|FALSE)\s+(\d+)\s+(\S+)\s+(\S+)$/);return m?m.slice(1).join('\t'):null}).filter(Boolean).join('\n')+'\n'}fs.writeFileSync('/tmp/cookies.txt',c)}execFile(bin,['--no-playlist',...(process.env.YT_COOKIES?['--cookies','/tmp/cookies.txt']:[]),'--js-runtimes','node','--extractor-args','youtube:player_client=android_vr,ios,android,web_safari','-f','18/best[ext=mp4]/best','-o',file,'https://youtube.com/watch?v='+id],{timeout:120000,maxBuffer:10485760},async(e,stdout,stderr)=>{
   if(e||!fs.existsSync(file)){try{const hosts=['https://pipedapi.kavin.rocks','https://pipedapi.adminforge.de','https://api.piped.yt','https://inv.nadeko.net','https://invidious.nerdvpn.de','https://invidious.jing.rocks','https://yt.artemislena.eu'];for(const h of hosts){const r=await fetch(h.includes('piped')?h+'/streams/'+id:h+'/api/v1/videos/'+id);if(!r.ok)continue;const j=await r.json();const v=(j.videoStreams||j.formatStreams||[]).filter(x=>(x.mimeType||x.type||'').includes('mp4')).sort((a,b)=>(b.bitrate||0)-(a.bitrate||0))[0];if(v&&v.url){const vr=await fetch(v.url);if(vr.ok){res.writeHead(200,{'Content-Type':'video/mp4'});res.end(Buffer.from(await vr.arrayBuffer()));return}}}for(const api of ['https://api.cobalt.tools/','https://cobalt-api.meowing.de/','https://api.cobalt.blackcat.sweeux.org/']){try{const cr=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({url:'https://youtube.com/watch?v='+id,videoQuality:'720'})});const cj=await cr.json();if(cj.url){const vr=await fetch(cj.url);if(vr.ok){res.writeHead(200,{'Content-Type':'video/mp4'});res.end(Buffer.from(await vr.arrayBuffer()));return}}}catch(e){}}}catch(err){}res.writeHead(500,{'Content-Type':'text/plain'});res.end('fail '+(stderr||'').slice(-1000));return}
   res.writeHead(200,{'Content-Type':'video/mp4'});fs.createReadStream(file).pipe(res);
  });return}
 res.writeHead(404);res.end('no')});
server.listen(process.env.PORT||3000);
