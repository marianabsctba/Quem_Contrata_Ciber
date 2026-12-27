'use strict';
/* Confere os links e lê as vagas abertas. Uso: node robo/atualizar.js [id da empresa ...] */
const fs = require('node:fs'), path = require('node:path');
const { esperar, buscar, emFila } = require('./rede');
const { leitores } = require('./plataformas');
const { fontes } = require('./mercado');
const { atualizarPublicos } = require('./publicos');
const { dia, datasDe, completarDatas } = require('./datas');
const { ehEntrada, noBrasil, naAmericaLatina, ehCiber, ehBanco, ehTeste, paginaInexistente } = require('./filtros');

const PASTA = path.join(__dirname, '..', 'dados'), SAIDA = path.join(PASTA, 'vagas.json');
/* Plataformas em que a falta de país no anúncio quer dizer Brasil. */
const NACIONAIS = new Set(['gupy', 'inhire', 'solides']);

const paginaInicial = (url) => /^\/([a-z]{2}([-_][a-z]{2})?\/?)?$/i.test(new URL(url).pathname);

function situacao(r) {
  if (/perfdrive\.com|captcha/i.test(new URL(r.url).host)) return 'bloqueia-robo';
  if (r.codigo === 404 || r.codigo === 410) return 'quebrado';
  if (r.codigo === 200) return paginaInexistente((r.texto.match(/<title[^>]*>([^<]*)/i) || [])[1] || '') ? 'quebrado' : 'ok';
  if ([202, 401, 403, 406, 429, 503].includes(r.codigo)) return 'bloqueia-robo';
  return 'sem-resposta';
}

function escolher(vagas, empresa) {
  const vistas = new Set(), saida = [];
  for (const v of vagas) {
    const titulo = String(v.titulo || '').replace(/\s+/g, ' ').trim(), local = String(v.local || '').trim();
    if (!titulo || ehTeste(titulo) || !/^https:\/\//.test(v.url || '') || vistas.has(v.url)) continue;
    const igual = `${titulo}|${local}`.toLowerCase();
    if (vistas.has(igual)) continue;
    const brasil = noBrasil({ titulo, local, pista: v.pista }) || (NACIONAIS.has(empresa.plataforma.nome) && !/argentina|col[oô]mbia|chile|m[eé]xico|peru|portugal|espanha|spain/i.test(local));
    const latina = !brasil && naAmericaLatina({ titulo, local });
    if (!brasil && !latina) continue;
    const ciber = ehCiber(titulo);
    if (empresa.foco === 'geral' && !ciber) continue;
    vistas.add(v.url).add(igual);
    const s = { titulo, local, url: v.url };
    if (v.remoto) s.remoto = true;
    if (ciber) s.ciber = true;
    if (latina) s.latam = true;
    if (ehBanco(titulo)) s.banco = true;
    else if (ehEntrada(titulo)) s.entrada = true;
    saida.push(Object.assign(s, datasDe(v, dia(Date.now()))));
  }
  return saida.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR') || a.url.localeCompare(b.url));
}

async function conferir(empresa, antes = {}, hoje, soLink) {
  const agora = { ...antes };
  const [link, leitura] = await Promise.all([
    buscar(empresa.vagas || empresa.site),
    empresa.plataforma && !soLink ? leitores[empresa.plataforma.nome](empresa.plataforma.conta, empresa).then((v) => ({ vagas: escolher(v, empresa), lidas: v.length }), (erro) => ({ erro: erro.message })) : null,
  ]);
  agora.link = situacao(link);
  if (agora.link === 'ok') agora.conferido = hoje;
  if (leitura?.vagas) { agora.vagas = leitura.vagas; agora.lido = hoje; }
  /* Se a leitura falhou, fica a última boa, com a data dela. */
  if (!empresa.plataforma) { delete agora.vagas; delete agora.lido; }
  /* Página de vagas que passou a cair na página inicial costuma ter sido retirada. */
  const mudou = empresa.vagas && link.codigo === 200 && paginaInicial(link.url) && !paginaInicial(empresa.vagas) ? link.url : '';
  return { agora, mudou, falha: leitura?.erro || '', lidas: leitura?.lidas, detalhe: link.codigo || link.erro };
}

/* Vagas de ciber em empresas que não estão na lista. Se a busca falhar, fica a anterior. */
async function lerMercado(antes, hoje) {
  const saida = {};
  await Promise.all(Object.entries(fontes).map(async ([nome, ler]) => {
    try {
      const vagas = await ler(), porUrl = new Map(vagas.map((v) => [v.url, v]));
      saida[nome] = { lido: hoje, vagas: escolher(vagas, { foco: 'geral', plataforma: { nome } }).map((v) => { const { empresa, pagina, fechada } = porUrl.get(v.url); return { ...v, empresa, pagina, ...(fechada && { fechada }) }; }) };
      console.log(`busca geral ${nome}: ${vagas.length} lidas, ${saida[nome].vagas.length} de ciber`);
    } catch (erro) {
      console.log(`busca geral ${nome}: ${erro.message}`);
      saida[nome] = antes[nome] || { vagas: [] };
    }
  }));
  return { gupy: saida.gupy, solides: saida.solides, inhire: saida.inhire };
}

async function principal() {
  const empresas = JSON.parse(fs.readFileSync(path.join(PASTA, 'empresas.json'), 'utf8'));
  const salvo = fs.existsSync(SAIDA) ? JSON.parse(fs.readFileSync(SAIDA, 'utf8')) : {}, antes = salvo.empresas || {};
  const so = new Set(process.argv.slice(2)), hoje = new Date().toISOString().slice(0, 10), depois = {};
  for (const e of empresas) if (antes[e.id]) depois[e.id] = antes[e.id];
  const tarefa = async (e, soLink) => {
    const r = await conferir(e, antes[e.id], hoje, soLink === true);
    depois[e.id] = r.agora;
    if (r.mudou && r.agora.link === 'ok') console.log(`${e.nome}: a página de vagas agora leva a ${r.mudou}`);
    if (r.agora.link !== 'ok' || r.falha || r.lidas === 0) console.log([e.nome, r.agora.link, r.detalhe, r.falha, r.lidas ?? ''].join(' | '));
    return r.falha;
  };
  const pedidas = empresas.filter((e) => !so.size || so.has(e.id)), devagar = (e) => e.plataforma?.nome === 'workday';
  /* O Workday pede calma: uma empresa por vez, começando pela leitura mais antiga.
     No primeiro 429 as consultas a ele param; as que faltaram vão na frente amanhã. */
  const antiga = (e) => antes[e.id]?.lido || '';
  let cheio = false;
  const [mercado] = await Promise.all([
    so.size ? salvo.mercado : lerMercado(salvo.mercado || {}, hoje),
    so.size ? null : atualizarPublicos(),
    emFila(pedidas.filter((e) => !devagar(e)), 20, tarefa),
    emFila(pedidas.filter(devagar).sort(() => Math.random() - 0.5).sort((a, b) => antiga(a).localeCompare(antiga(b))), 1, async (e) => {
      const falha = await tarefa(e, cheio);
      if (/^429/.test(falha)) cheio = true;
      else if (!cheio) await esperar(1500);
    }),
  ]);
  const juntas = (lista, geral) => [...Object.values(lista), ...Object.values(geral || {})].flatMap((x) => x.vagas || []);
  const abertas = juntas(depois, mercado);
  await completarDatas(abertas, new Map(juntas(antes, salvo.mercado).map((v) => [v.url, v])), dia(Date.now()));
  console.log(`datas ${abertas.filter((v) => v.publicada || v.antes).length}/${abertas.length}`);
  const todas = Object.values(depois), rapidas = empresas.filter((e) => e.plataforma && !devagar(e));
  const lidas = rapidas.filter((e) => depois[e.id]?.lido === hoje).length, comLeitura = rapidas.length;
  console.log(`links ok ${todas.filter((x) => x.link === 'ok').length}/${empresas.length}; leituras ${lidas}/${comLeitura}; vagas ${todas.reduce((s, x) => s + (x.vagas?.length || 0), 0)}`);
  /* Se quase nada respondeu, o problema é a rede do robô: não publica. */
  if (!so.size && lidas < comLeitura * 0.5) { console.error('Menos da metade das leituras deu certo. Nada foi gravado.'); process.exit(1); }
  const ordenadas = Object.fromEntries(empresas.filter((e) => depois[e.id]).map((e) => [e.id, depois[e.id]]));
  fs.writeFileSync(SAIDA, JSON.stringify({ atualizado: new Date().toISOString(), empresas: ordenadas, mercado }, null, 1) + '\n');
}

module.exports = { paginaInicial, situacao, escolher };
if (require.main === module) principal().then(() => process.exit(0));
