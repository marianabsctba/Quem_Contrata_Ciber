'use strict';
const AGENTE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36';
const LIMITE = 6e6;

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* Busca com prazo e uma segunda tentativa só para falha de rede. */
async function buscar(url, opcoes = {}, tentativas = 2) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { ...opcoes, headers: { 'user-agent': AGENTE, 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.7', ...opcoes.headers }, signal: AbortSignal.timeout(15000) });
      const texto = await r.text();
      return { codigo: r.status, url: r.url, texto: texto.slice(0, LIMITE) };
    } catch (erro) {
      if (n >= tentativas) return { codigo: 0, url, texto: '', erro: erro.cause?.code || erro.name };
      await esperar(1500);
    }
  }
}

async function buscarJson(url, opcoes) {
  const r = await buscar(url, opcoes);
  if (r.codigo !== 200) throw new Error(`${r.codigo || r.erro} em ${new URL(url).host}`);
  return JSON.parse(r.texto);
}

/* Roda as tarefas com poucas ao mesmo tempo, para não pesar em ninguém. */
async function emFila(itens, simultaneas, tarefa) {
  let i = 0;
  await Promise.all(Array.from({ length: simultaneas }, async () => { while (i < itens.length) await tarefa(itens[i++]); }));
}

module.exports = { esperar, buscar, buscarJson, emFila };
