'use strict';
/* Mantém em dia as abas Concursos e Pesquisa. O que a pessoa escreveu à mão fica em
   concursos.json e pesquisa.json; o que o robô acha vai para publicos.json, com a fonte.
   Se uma fonte falha, fica a última leitura boa dela, com a data. */
const fs = require('node:fs'), path = require('node:path');
const { buscar, emFila } = require('./rede');
const { paginaInexistente } = require('./filtros');

const PASTA = path.join(__dirname, '..', 'dados'), SAIDA = path.join(PASTA, 'publicos.json');
const PCI = 'https://www.pciconcursos.com.br', FAPESP = 'https://oportunidades.fapesp.br/';
const UFMG = 'https://dcc.ufmg.br', ICMC = 'https://www.icmc.usp.br/oportunidades/bolsas';
const UNB = 'https://www.latitude.unb.br/?page_id=19261', UFRN = 'https://www.metropoledigital.ufrn.br', SMARTNESS = 'https://smartness2030.tech/';
const TERMOS = ['seguranca-da-informacao', 'seguranca-de-dados', 'seguranca-cibernetica', 'ciberseguranca', 'cibernetica', 'seguranca-digital', 'seguranca-de-redes', 'informatica-forense', 'computacao-forense', 'perito-informatica', 'perito-computacao', 'perito-sistemas', 'protecao-de-dados', 'privacidade', 'encarregado-de-dados'];
const NOTICIAS = [
  ['Clavis', 'https://clavis.com.br/?s=universidade&feed=rss2'],
  ['Poli-USP', 'https://www.poli.usp.br/?s=ciberseguran%C3%A7a&feed=rss2'],
  ['Convergência Digital', 'https://convergenciadigital.com.br/?s=ciberseguran%C3%A7a+universidade&feed=rss2'],
  ['UFC, Computação', 'https://dc.ufc.br/?s=ciberneti&feed=rss2'],
];
const MESES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const LETRAS = { amp: '&', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', ccedil: 'ç', Ccedil: 'Ç', ordm: 'º', ordf: 'ª' };
const ACENTOS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308' };
function limpar(html) {
  return String(html || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-zA-Z])(acute|grave|circ|tilde|uml);/g, (_, l, a) => (l + ACENTOS[a]).normalize('NFC'))
    .replace(/&([a-zA-Z]+);/g, (tudo, n) => LETRAS[n] ?? tudo).replace(/\s+/g, ' ').trim();
}
const simples = (t) => limpar(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const CARGO = /ciber|seguranca d[aeo]s? (informac|dados|ti\b|redes?\b|sistemas)|seguranca digital|(informatica|computa|digital|sistemas).*forense|forense.*(informatica|computa|digital)|perito.*(informatica|computa|sistemas)|protecao de dados|encarregado.*dados|privacidade/;
const cargoDeCiber = (t) => CARGO.test(simples(t)) && !/professor formador|do trabalho|trafego/.test(simples(t));
const PESQUISA = /ciberseg|cybersec|seguranca (cibern|computac|digital|d[aeo]s? (informac|dados|redes?\b|software|sistemas))|criptogra|malware|privacidade|forense digital|computacao forense|golpes digitais|quantum-safe|post-quantum|intrusion detection|fuzzing|\bcyber\b/;
const temaDeCiber = (t) => PESQUISA.test(simples(t));
const noticiaDeParceria = (t) => temaDeCiber(t) && /parceri|universidade|bolsas? (de|para) (pesquisa|mestrado|doutorado|iniciacao)|residencia|\balun[oa]s?\b|pesquisador|projeto de pesquisa|centro de pesquisa|laboratorio|convenio/.test(simples(t));

/* "Prorrogado de 02/12 a 04/01/2027" vira { inicio, fim, prorrogado }. O ano que falta sai da data final. */
function prazoPci(texto) {
  const t = simples(texto);
  if (/suspenso/.test(t)) return { suspenso: true };
  const f = t.match(/^(?:.*? a )?\D*(\d{2})\/(\d{2})\/(\d{4})(?! a )/) || t.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!f) return null;
  const fim = `${f[3]}-${f[2]}-${f[1]}`, i = t.match(/(\d{2})(?:\/(\d{2}))?(?:\/(\d{4}))? a \d{2}\/\d{2}\/\d{4}/);
  let inicio = '';
  if (i) {
    inicio = `${i[3] || f[3]}-${i[2] || f[2]}-${i[1]}`;
    if (inicio > fim) inicio = `${f[3] - 1}${inicio.slice(4)}`;
  }
  return { ...(inicio && { inicio }), fim, ...(/prorrogado|reabert/.test(t) && { prorrogado: true }) };
}

const MINUSCULAS = /^(a|e|o|d[aeo]s?|em|n[ao]s?|para|com)$/, SIGLAS = /^(ti|lgpd|tic|sti)$/;
const comoTitulo = (t) => limpar(t).toLowerCase().replace(/\p{L}+/gu, (p, i) => (SIGLAS.test(p) ? p.toUpperCase() : i && MINUSCULAS.test(p) ? p : p[0].toUpperCase() + p.slice(1)));

/* Lista de concursos abertos: endereço da notícia → órgão, estado, vagas e prazo. */
function abertosPci(html) {
  const saida = new Map();
  for (const b of html.split(/<div class="\w+"(?=[^>]*data-url=)/).slice(1)) {
    const url = (b.match(/data-url="([^"]+)"/) || [])[1], prazo = prazoPci((b.match(/class="ce">([\s\S]*?)<\/div>/) || [])[1]);
    if (!url || !prazo) continue;
    const uf = limpar((b.match(/class="cc">([\s\S]*?)<\/div>/) || [])[1]);
    saida.set(url, { orgao: limpar((b.match(/rel="bookmark"[^>]*>([\s\S]*?)<\/a>/) || [])[1]), uf: /^[A-Z]{2}$/.test(uf) ? uf : '', vagas: limpar((b.match(/class="cd">([\s\S]*?)<(br|span)/) || [])[1]), ...prazo });
  }
  return saida;
}
function cargosPci(html) {
  return [...html.matchAll(/href="([^"]+)"[^>]*class="noticia_desc[^>]*>([^<]*)[\s\S]*?<ul class="link-i">([\s\S]*?)<\/ul>/g)]
    .map(([, url, orgao, lista]) => ({ url, orgao: limpar(orgao), cargos: [...lista.matchAll(/<\/i>([^<]+)<\/a>/g)].map((m) => limpar(m[1])).filter(cargoDeCiber) }))
    .filter((x) => x.cargos.length);
}

/* Separa o que já está na lista feita à mão (só atualiza o prazo) do que é novo. */
function separar(achados, conhecidos, hoje) {
  const prazos = {}, novos = [];
  for (const a of achados) {
    const c = conhecidos.find((k) => k.pci && k.uf === a.uf && simples(a.orgao).startsWith(simples(k.pci)));
    if (c) {
      const { fim, prorrogado, suspenso } = a, antes = prazos[c.id];
      if (!antes || (fim || '') > (antes.fim || '')) prazos[c.id] = { ...(fim && { fim }), ...(prorrogado && { prorrogado }), ...(suspenso && { suspenso }) };
    } else if (a.suspenso || a.fim >= hoje) novos.push(a);
  }
  return { prazos, novos };
}

async function lerPagina(url, erro) {
  const r = await buscar(url);
  if (r.codigo !== 200) throw new Error(`${erro} (${r.codigo || r.erro})`);
  return r.texto;
}

async function concursos(conhecidos, hoje) {
  const abertos = abertosPci(await lerPagina(`${PCI}/concursos/`, 'PCI sem lista'));
  if (abertos.size < 50) throw new Error(`PCI com só ${abertos.size} concursos: a página mudou`);
  const porUrl = new Map();
  await emFila(TERMOS, 3, async (termo) => {
    const html = await lerPagina(`${PCI}/cargos/${termo}`, `PCI sem busca de ${termo}`);
    if (!/Pesquisa por Cargos/.test(html)) throw new Error('PCI: a busca por cargo mudou');
    for (const { url, orgao, cargos } of cargosPci(html)) {
      const aberto = abertos.get(url);
      if (!aberto || !url.startsWith(`${PCI}/noticias/`)) continue;
      const uf = aberto.uf || (orgao.match(/ - ([A-Z]{2})$/) || [])[1] || '';
      const item = porUrl.get(url) || { ...aberto, orgao: orgao.replace(/ - [A-Z]{2}$/, ''), uf, cargos: [], link: url };
      item.cargos = [...new Set([...item.cargos, ...cargos.map(comoTitulo)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      porUrl.set(url, item);
    }
  });
  return separar([...porUrl.values()].sort((a, b) => a.link.localeCompare(b.link)), conhecidos, hoje);
}

function listaFapesp(html) {
  return [...html.matchAll(/<li class="box_col aberta[^"]* pt">([\s\S]*?)<\/li>/g)].map(([, b]) => {
    const campo = (nome) => limpar((b.match(new RegExp(`<strong>${nome}:</strong>([\\s\\S]*?)<br`)) || [])[1]);
    const caminho = (b.match(/href="\/Control\/\.\.\/([\w-]+\/\d+\/)"/) || [])[1], fim = campo('Inscrições até').split('/').reverse().join('-');
    return caminho && { titulo: limpar((b.match(/class="title">([\s\S]*?)<\/strong>/) || [])[1]), onde: campo('Instituição'), cidade: campo('Cidade'), fim, link: FAPESP + caminho };
  }).filter((b) => b && b.titulo && /^20\d\d-\d\d-\d\d$/.test(b.fim));
}
/* O resumo cita "segurança de dados" até em bolsa de lixo urbano. Valem só o título, o projeto e a área. */
function assuntoFapesp(html) {
  const t = limpar(html);
  return [/Título do projeto: (.*?) Project title:/, /Área de atuação: (.*?) Working area:/].map((r) => (t.match(r) || [])[1] || '').join(' ');
}
async function bolsas(hoje) {
  const lista = listaFapesp(await lerPagina(FAPESP, 'FAPESP sem lista')), saida = [];
  if (!lista.length) throw new Error('FAPESP sem bolsas: a página mudou');
  await emFila(lista.filter((b) => b.fim >= hoje), 5, async (b) => {
    if (temaDeCiber(b.titulo) || temaDeCiber(assuntoFapesp((await buscar(b.link)).texto))) saida.push(b);
  });
  return { olhadas: lista.length, itens: saida.sort((a, b) => a.fim.localeCompare(b.fim) || a.link.localeCompare(b.link)) };
}

/* Mural da Computação da UFMG: só o bloco "Chamadas abertas". */
function muralUfmg(html) {
  const i = html.indexOf('Chamadas abertas'), f = html.indexOf('Chamadas fechadas');
  if (i < 0 || f < i) return [];
  return html.slice(i, f).split('<article').slice(1).map((b) => {
    const caminho = (b.match(/href="(?:https:\/\/dcc\.ufmg\.br)?(\/oportunidade\/[\w-]+\/)"/) || [])[1];
    return { titulo: limpar((b.match(/<h3[\s\S]*?<\/h3>/) || [])[0]), onde: 'UFMG, Ciência da Computação', cidade: 'Belo Horizonte', ...prazoMural(limpar(b.split('</h3>')[1])), link: caminho && UFMG + caminho };
  }).filter((b) => b.titulo && b.link);
}
/* Mural do ICMC-USP: anúncios de várias instituições na mesma página, separados por uma linha. */
function muralIcmc(html) {
  return html.split(/<hr\b[^>]*>/).map((b) => {
    const t = limpar(b), campo = (nome, seguinte) => (t.match(new RegExp(`${nome}: ?(.*?) ?${seguinte}:`)) || [])[1] || '';
    const quem = t.split('Público-alvo:')[0].trim();
    return { titulo: campo('Título da oportunidade', 'Data-limite'), onde: quem.length < 80 ? quem : 'Mural do ICMC-USP', cidade: campo('Local de atuação', 'Descrição da oportunidade'), ...prazoMural(campo('Data-limite', 'Remuneração')), link: ICMC };
  }).filter((b) => b.titulo);
}
function prazoMural(t) {
  const m = t.match(/(\d{2})\/(\d{2})\/(20\d\d)/);
  return m ? { fim: `${m[3]}-${m[2]}-${m[1]}` } : {};
}
/* LATITUDE, da UnB: chamadas com inscrição contínua. O tema aparece no texto da chamada, não no título. */
function muralUnb(html) {
  return html.split(/class="[^"]*\be-loop-item-\d+/).slice(1).filter((b) => /^[^"]*situacao_chamada-vigentes/.test(b)).map((b) => {
    const t = limpar(b.replace(/^[^>]*>/, '')), titulo = limpar((b.match(/<h3[\s\S]*?<\/h3>/) || [])[0]);
    return { titulo, onde: 'UnB, laboratório LATITUDE', cidade: 'Brasília', resumo: (t.split(titulo)[1] || '').split(/Fluxo contínuo|Início das inscrições/)[0].trim(), ...prazoMural((t.match(/Prazo das inscrições (\S+)/) || [])[1] || ''),
      ciber: temaDeCiber(t), nota: 'Segurança é um dos temas do projeto. Veja no edital quem pode concorrer.', link: (b.match(/href="(https:\/\/www\.latitude\.unb\.br\/wp-content\/uploads\/[^"]+\.pdf)"/) || [])[1] || UNB };
  }).filter((b) => b.titulo);
}
/* Centro Smartness: Unicamp, USP e outras. Só o bloco das vagas abertas. */
function muralSmartness(html) {
  const i = html.indexOf('Open Opportunities'), f = html.indexOf('Closed Opportunities');
  if (i < 0 || f < i) return [];
  return html.slice(i, f).split('<article').slice(1).map((b) => {
    const m = b.match(/<p class="elementor-heading-title[^>]*><a href="(https:\/\/smartness2030\.tech\/opportunities\/[\w-]+\/)">([\s\S]*?)<\/a>/), nivel = limpar((b.match(/terms-list-item">([^<]*)/) || [])[1]);
    return m && { titulo: `${{ PhD: 'Doutorado', MSc: 'Mestrado', 'Post-doc': 'Pós-doutorado' }[nivel] || nivel}: ${limpar(m[2])}`, onde: 'Centro de pesquisa Smartness', link: m[1] };
  }).filter(Boolean);
}
/* A página não mostra a data do anúncio; ela vem da lista pública do próprio site. */
function detalheSmartness(html, lista, link) {
  const cidade = (limpar(html).match(/Location: (.{2,40}?) Funding:/) || [])[1], desde = lista.find((x) => x.link === link)?.date;
  return { ...(cidade && { cidade }), ...(desde && { nota: `Anúncio de ${desde.slice(0, 4)}, ainda na lista de vagas abertas. Confirme antes.` }) };
}
/* Instituto Metrópole Digital, da UFRN: o tema só aparece na página de cada edital. */
function muralUfrn(html) {
  return [...html.matchAll(/<a [^>]*href="(\/portal\/visualizar\/\d+)">([\s\S]*?)<\/a>/g)].map(([, caminho, b]) => {
    const edital = limpar((b.match(/<span class="badge[^>]*>([\s\S]*?)<\/span>/) || [])[1]);
    return { titulo: `Edital ${edital}`, onde: 'UFRN, Instituto Metrópole Digital', cidade: 'Natal', ...prazoMural(limpar(b)), link: UFRN + caminho, edital };
  }).filter((b) => b.edital && b.fim).map(({ edital, ...b }) => b);
}
const editalUfrn = (html) => limpar(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')).split('Outros Editais')[0];

const ciberNoTitulo = (b) => temaDeCiber(b.titulo) || /seguranca, criptografia/.test(simples(b.titulo));
const MURAIS = {
  ufmg: { url: `${UFMG}/oportunidades/`, ler: muralUfmg },
  icmc: { url: ICMC, ler: muralIcmc, vazio: /Bolsas/ },
  unb: { url: UNB, ler: muralUnb, vazio: /Chamadas Públicas/ },
  smartness: { url: SMARTNESS + 'opportunities/', ler: muralSmartness, detalhe: async (b) => Object.assign(b, detalheSmartness((await buscar(b.link)).texto, JSON.parse(await lerPagina(SMARTNESS + 'wp-json/wp/v2/opportunities?per_page=100&_fields=date,link', 'datas do Smartness')), b.link)) },
  ufrn: { url: `${UFRN}/portal/editais`, ler: muralUfrn, abrir: async (b) => temaDeCiber(editalUfrn(await lerPagina(b.link, 'edital da UFRN'))) },
};
/* Cada mural é lido sozinho: se um cair, ficam as vagas da última leitura dele, por até 7 dias. */
async function murais(hoje, antes = {}) {
  const lidos = {}, itens = [], limite = new Date(Date.parse(hoje) - 7 * 864e5).toISOString().slice(0, 10);
  let olhadas = 0;
  const partes = await Promise.all(Object.entries(MURAIS).map(async ([mural, m]) => {
    try {
      const html = await lerPagina(m.url, 'sem leitura'), lista = m.ler(html), ficam = [];
      if (!lista.length && !m.vazio?.test(html)) throw new Error('a página mudou');
      for (const b of lista.filter((b) => !b.fim || b.fim >= hoje)) if (b.ciber || ciberNoTitulo(b) || await m.abrir?.(b)) ficam.push(b);
      for (const b of ficam) { delete b.ciber; await m.detalhe?.(b); }
      olhadas += lista.length;
      lidos[mural] = hoje;
      return ficam.map((b) => ({ mural, ...b }));
    } catch (erro) {
      console.log(`mural ${mural}: ${erro.message}; fica a leitura anterior`);
      if (!(antes.fontes?.[mural] >= limite)) return [];
      lidos[mural] = antes.fontes[mural];
      return antes.itens.filter((b) => b.mural === mural);
    }
  }));
  if (!Object.values(lidos).includes(hoje)) throw new Error('nenhum mural respondeu');
  itens.push(...partes.flat());
  return { fontes: Object.fromEntries(Object.keys(MURAIS).filter((n) => lidos[n]).map((n) => [n, lidos[n]])), olhadas, itens };
}

const diaIngles = (t) => { const m = t.match(/([A-Z][a-z]+) (\d{1,2}), (20\d\d)/), mes = m ? MESES.indexOf(m[1].toLowerCase()) + 1 : 0; return mes ? `${m[3]}-${String(mes).padStart(2, '0')}-${m[2].padStart(2, '0')}` : ''; };
/* Programas em que a própria página diz quando a inscrição abre e fecha. */
const PRAZOS = {
  google: (t) => ({ inicio: diaIngles((t.match(/Applications open (.{0,30})/) || [])[1] || ''), fim: diaIngles((t.match(/Applications close (.{0,30})/) || [])[1] || '') }),
  bloomberg: (t) => ({ fim: diaIngles((t.match(/necessary documents by \w+, (.{0,30})/) || [])[1] || '') }),
};
async function paginas(itens, antes) {
  const saida = {};
  await emFila(itens, 5, async (i) => {
    const r = await buscar(i.link), t = limpar(r.texto), titulo = (r.texto.match(/<title[^>]*>([^<]*)/i) || [])[1] || '';
    const s = { link: r.codigo === 404 || r.codigo === 410 || (r.codigo === 200 && paginaInexistente(titulo)) ? 'quebrado' : r.codigo === 200 ? 'ok' : 'sem-leitura' };
    const prazo = i.prazo && r.codigo === 200 ? PRAZOS[i.prazo](t) : null;
    if (prazo?.fim) Object.assign(s, { fim: prazo.fim }, prazo.inicio && { inicio: prazo.inicio });
    else if (antes[i.id]?.fim) Object.assign(s, { fim: antes[i.id].fim }, antes[i.id].inicio && { inicio: antes[i.id].inicio });
    if (i.prazo && !prazo?.fim) console.log(`${i.id}: não achei o prazo (${r.codigo || r.erro})`);
    if (s.link !== 'ok') console.log(`${i.id}: ${s.link} (${r.codigo || r.erro})`);
    saida[i.id] = s;
  });
  return Object.fromEntries(itens.map((i) => [i.id, saida[i.id]]));
}

function itensRss(xml, fonte) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, b]) => {
    const campo = (n) => limpar((b.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`)) || [])[1]), quando = Date.parse(campo('pubDate'));
    return { titulo: campo('title'), link: campo('link'), dia: quando ? new Date(quando).toISOString().slice(0, 10) : '', fonte };
  });
}
/* Notícia de parceria dos últimos 18 meses que ainda não é fonte de um item da lista. */
async function noticias(conhecidos, hoje) {
  const usados = new Set(conhecidos.map((i) => i.link)), corte = new Date(Date.parse(hoje) - 548 * 864e5).toISOString().slice(0, 10), saida = new Map();
  let lidas = 0;
  await Promise.all(NOTICIAS.map(async ([fonte, url]) => {
    const r = await buscar(url);
    if (r.codigo !== 200 || !/<rss/.test(r.texto)) { console.log(`notícias ${fonte}: ${r.codigo || r.erro}`); return; }
    lidas++;
    for (const n of itensRss(r.texto, fonte)) if (/^https:\/\//.test(n.link) && n.dia >= corte && n.dia <= hoje && !usados.has(n.link) && noticiaDeParceria(n.titulo)) saida.set(n.link, n);
  }));
  if (lidas < NOTICIAS.length) throw new Error(`só ${lidas} de ${NOTICIAS.length} fontes responderam`);
  return { itens: [...saida.values()].sort((a, b) => b.dia.localeCompare(a.dia) || a.link.localeCompare(b.link)) };
}

async function atualizarPublicos() {
  const ler = (n) => JSON.parse(fs.readFileSync(path.join(PASTA, n), 'utf8'));
  const listaC = ler('concursos.json').concursos, listaP = ler('pesquisa.json').itens;
  const antes = fs.existsSync(SAIDA) ? JSON.parse(fs.readFileSync(SAIDA, 'utf8')) : {};
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), depois = {};
  const tarefas = {
    concursos: () => concursos(listaC, hoje),
    bolsas: () => bolsas(hoje),
    murais: () => murais(hoje, antes.murais),
    paginas: async () => ({ itens: await paginas([...listaC, ...listaP], antes.paginas?.itens || {}) }),
    noticias: () => noticias(listaP, hoje),
  };
  const resultado = Object.fromEntries(await Promise.all(Object.entries(tarefas).map(async ([nome, fazer]) => {
    try { return [nome, { lido: hoje, ...await fazer() }]; } catch (erro) { console.log(`${nome}: ${erro.message}; fica a leitura anterior`); return [nome, antes[nome]]; }
  })));
  for (const nome of Object.keys(tarefas)) if (resultado[nome]) depois[nome] = resultado[nome];
  console.log(`concursos: ${Object.keys(depois.concursos?.prazos || {}).length} prazos conferidos, ${depois.concursos?.novos.length ?? 0} novos; bolsas ${depois.bolsas?.itens.length ?? 0} de ${depois.bolsas?.olhadas ?? 0} na FAPESP, ${depois.murais?.itens.length ?? 0} de ${depois.murais?.olhadas ?? 0} nos murais; notícias ${depois.noticias?.itens.length ?? 0}`);
  fs.writeFileSync(SAIDA, JSON.stringify(depois, null, 1) + '\n');
}

module.exports = { limpar, cargoDeCiber, temaDeCiber, noticiaDeParceria, prazoPci, comoTitulo, abertosPci, cargosPci, separar, listaFapesp, muralUfmg, muralIcmc, muralUnb, muralSmartness, detalheSmartness, muralUfrn, editalUfrn, murais, MURAIS, assuntoFapesp, PRAZOS, itensRss, atualizarPublicos };
if (require.main === module) atualizarPublicos().then(() => process.exit(0));
