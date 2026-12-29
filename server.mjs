import http from 'http';import {execFile} from 'child_process';import fs from 'fs';
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/'){res.end('ok');return}
 if(u.pathname==='/download'){
  const id=u.searchParams.get('id'); if(!id){res.writeHead(400);res.end('no id');return}
  const file='/tmp/'+id+'.mp4';
  execFile('yt-dlp',['-f','18/best[ext=mp4]/best','-o',file,'https://youtube.com/watch?v='+id],{timeout:120000},(e)=>{
   if(e||!fs.existsSync(file)){res.writeHead(500);res.end('fail '+(e?e.message:''));return}
   res.writeHead(200,{'Content-Type':'video/mp4'});fs.createReadStream(file).pipe(res);
  });return}
 res.writeHead(404);res.end('no')});
server.listen(process.env.PORT||3000);
