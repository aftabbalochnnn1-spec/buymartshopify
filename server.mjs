import http from 'http';import {execFile} from 'child_process';import fs from 'fs';
const channels=['CobbleClass','AshsDen','hiqly','Midmysticx'];
const seen=new Set(["W_lD7unkzJY","btwGvYBWtIU","x8cU3UnR4kQ","iHSlVOLZqKA","t43GsSxkX7s","aWwOx4Scuhg","GSLkfBzZG-Y","A-WHp-X1BNE","NhgjluMSHzc","ONrHq7NESYo","hC-g7SfNEs4","DsRy5_AY2xI","mriL2lfQJWU","uUDaMeTxEc8","4S5AKvmB3Rk","hq9kcjVSAk0","ZV0beU12GSI","1Uf2BIOA33E","m7z-Wy-4mdQ","UDB5CswGpkU","Uw7Va3Izlk4","v9dZMGmH0qA"]);
let pending=[];let lastCheck=null;let lastError=null;
function check(){
 const bin=fs.existsSync('./yt-dlp')?'./yt-dlp':'yt-dlp';
 for(const c of channels){
  execFile(bin,['--flat-playlist','--playlist-end','3','--print','%(id)s\t%(title)s','https://www.youtube.com/@'+c+'/shorts'],{timeout:60000},(e,out,err)=>{
   lastCheck=new Date().toISOString();
   if(e){lastError=String(err||e).slice(-500);return}
   for(const line of out.trim().split('\n')){const [id,...t]=line.split('\t');if(id&&!seen.has(id)&&!pending.find(p=>p.id===id)){pending.push({channel:c,id,title:t.join('\t'),detectedAt:new Date().toISOString()});}}
  });
 }
}
check();setInterval(check,60000);
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');res.setHeader('Content-Type','application/json');
 if(u.pathname==='/health'){res.end(JSON.stringify({ok:true}));return}
 if(u.pathname==='/'){res.end(JSON.stringify({ok:true,watcher:'minecraft',channels,pending:pending.length,lastCheck,lastError}));return}
 if(u.pathname==='/pending'){res.end(JSON.stringify({pending,lastCheck}));return}
 if(u.pathname==='/ack'){const id=u.searchParams.get('id');pending=pending.filter(p=>p.id!==id);if(id)seen.add(id);res.end(JSON.stringify({ok:true,pending:pending.length}));return}
 res.writeHead(404);res.end('{}')});
server.listen(process.env.PORT||3000);
