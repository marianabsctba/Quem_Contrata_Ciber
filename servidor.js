/* Servidor local simples: node servidor.js [porta] */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const porta = +process.argv[2] || 8137;
http.createServer((req, res) => {
  const nome = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), arquivo = path.join(__dirname, nome.endsWith(path.sep) ? nome + 'index.html' : nome);
  if (!arquivo.startsWith(__dirname + path.sep) || !TIPOS[path.extname(arquivo)]) return res.writeHead(404).end();
  fs.readFile(arquivo, (erro, b) => (erro ? res.writeHead(404).end() : res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)], 'Cache-Control': 'no-store' }).end(b)));
}).listen(porta, '127.0.0.1', () => console.log('http://localhost:' + porta));
