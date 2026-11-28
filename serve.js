const http=require('http'),fs=require('fs'),p=require('path');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
http.createServer((q,r)=>{let f=p.join(__dirname,'frontend',q.url==='/'?'index.html':q.url.split('?')[0]);
fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end('no')}r.writeHead(200,{'Content-Type':types[p.extname(f)]||'text/plain'});r.end(d)})}).listen(5173);
