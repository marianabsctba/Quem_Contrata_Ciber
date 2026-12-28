'use strict';
/* Datas da vaga, sempre as que a fonte informa: `publicada`, `atualizada` ou, no Workday antigo, `antes` (publicada antes de). */
const { buscar, buscarJson, emFila } = require('./rede');

const DIA = 864e5;
/* Dia no horário de Brasília, em AAAA-MM-DD. Aceita data, data com hora e milissegundos. */
function dia(valor) {
  if (typeof valor === 'string' && /^\d{4}-\d\d-\d\d$/.test(valor)) return valor;
  const d = valor ? new Date(typeof valor === 'string' ? valor.replace(/^(\S+) (\S+) UTC$/, '$1T$2Z') : valor) : null;
  return d && !Number.isNaN(+d) ? d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : '';
}

/* O Workday só diz "Publicado há 24 dias" ou "Posted 30+ Days Ago". */
function diaWorkday(texto, agora = Date.now()) {
  const t = String(texto || '').toLowerCase();
  const n = /today|hoje/.test(t) ? 0 : /yesterday|ontem/.test(t) ? 1 : Number((t.match(/\d+/) || [NaN])[0]);
  if (Number.isNaN(n)) return {};
  return { [/\d\s*\+|mais de/.test(t) ? 'antes' : 'publicada']: dia(agora - n * DIA) };
}

function datasDe(v, hoje) {
  const publicada = dia(v.publicada), atualizada = dia(v.atualizada), s = {};
  if (publicada && publicada <= hoje) s.publicada = publicada;
  if (atualizada && atualizada <= hoje && atualizada > (publicada || '')) s.atualizada = atualizada;
  if (!publicada && v.antes) s.antes = v.antes;
  return s;
}

/* No InHire, `updatedAt` muda sozinho, até de madrugada e sem ninguém editar a vaga. Vale o dia em que a empresa publicou de novo. */
const datasInhire = (d) => ({ publicada: d.publishedAt, atualizada: d.lastPublishedAt });

/* Plataformas que só mostram a data na página da própria vaga. */
const paginas = {
  async inhire(url) {
    const [, conta, id] = url.match(/^https:\/\/([^.]+)\.inhire\.app\/vagas\/([^/]+)/);
    const d = await buscarJson(`https://api.inhire.app/job-posts/public/pages/${id}`, { headers: { 'x-tenant': conta } });
    return datasInhire(d);
  },
  async gupy(url) {
    return { publicada: ((await buscar(url)).texto.match(/"publishedAt":"([^"]+)"/) || [])[1] };
  },
};
const paginaDe = (url) => (/\.inhire\.app\//.test(url) ? 'inhire' : /\.gupy\.io\//.test(url) ? 'gupy' : '');

/* Completa as vagas sem data. A da Gupy não muda, então só é lida uma vez; se a leitura falhar, fica a anterior. */
async function completarDatas(vagas, antigas, hoje) {
  for (const v of vagas) {
    const a = antigas.get(v.url);
    if (!a) continue;
    if (v.antes && a.antes) v.antes = a.antes;
    if (!v.publicada && !v.antes) for (const k of ['publicada', 'atualizada']) if (a[k]) v[k] = a[k];
  }
  const faltam = vagas.filter((v) => { const p = paginaDe(v.url); return p === 'inhire' || (p === 'gupy' && !v.publicada); });
  await emFila(faltam, 10, async (v) => {
    try {
      const novas = datasDe(await paginas[paginaDe(v.url)](v.url), hoje);
      if (novas.publicada) { delete v.atualizada; Object.assign(v, novas); }
    } catch { /* fica a anterior */ }
  });
}

module.exports = { dia, diaWorkday, datasDe, datasInhire, completarDatas };
