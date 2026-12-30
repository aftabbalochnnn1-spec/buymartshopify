import http from 'http';import {execFile} from 'child_process';import fs from 'fs';
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/'){res.end('ok');return}
 if(u.pathname==='/download'||u.pathname==='/api/download'){
  const id=(u.searchParams.get('id')||'').replace(/[^A-Za-z0-9_-]/g,''); if(!id){res.writeHead(400);res.end('no id');return}
  const file='/tmp/'+id+'.mp4'; try{fs.unlinkSync(file)}catch{}
  const bin=fs.existsSync('./yt-dlp')?'./yt-dlp':(fs.existsSync('/tmp/yt-dlp')?'/tmp/yt-dlp':'yt-dlp');
  execFile(bin,['--no-playlist','--js-runtimes','node','--extractor-args','youtube:player_client=android_vr,ios,android,web_safari','-f','18/best[ext=mp4]/best','-o',file,'https://youtube.com/watch?v='+id],{timeout:120000,maxBuffer:10485760},(e,stdout,stderr)=>{
   if(e||!fs.existsSync(file)){res.writeHead(500,{'Content-Type':'text/plain'});res.end('fail bin='+bin+' '+(e?e.message:'')+' '+(stderr||stdout||'').slice(-2000));return}
   res.writeHead(200,{'Content-Type':'video/mp4'});fs.createReadStream(file).pipe(res);
  });return}
 res.writeHead(404);res.end('no')});
server.listen(process.env.PORT||3000);
