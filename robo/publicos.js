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
      const { fim, prorrogado, suspenso, noticia } = a, antes = prazos[c.id];
      if (!antes || (fim || '') > (antes.fim || '')) prazos[c.id] = { ...(fim && { fim }), ...(prorrogado && { prorrogado }), ...(suspenso && { suspenso }), ...(noticia && { noticia }) };
    } else if (a.suspenso || a.fim >= hoje) novos.push(a);
  }
  return { prazos, novos };
}

async function lerPagina(url, erro) {
  const r = await buscar(url);
  if (r.codigo !== 200) throw new Error(`${erro} (${r.codigo || r.erro})`);
  return r.texto;
}

/* Dia da notícia do concurso, escrito na página dela. O PCI troca a data quando refaz a notícia, como na prorrogação. */
const diaDaNoticia = (html) => (html.match(/"datePublished":\s*"(20\d\d-\d\d-\d\d)/) || [])[1] || '';

async function concursos(conhecidos, hoje, antes = {}) {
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
  await emFila([...porUrl.values()], 3, async (item) => {
    const noticia = diaDaNoticia((await buscar(item.link)).texto || '');
    if (noticia && noticia <= hoje) item.noticia = noticia;
  });
  const feito = separar([...porUrl.values()].sort((a, b) => a.link.localeCompare(b.link)), conhecidos, hoje);
  /* Se a notícia não abriu hoje, fica o dia lido antes. */
  for (const [id, p] of Object.entries(feito.prazos)) if (!p.noticia && antes.prazos?.[id]?.noticia) p.noticia = antes.prazos[id].noticia;
  for (const n of feito.novos) { const a = antes.novos?.find((x) => x.link === n.link); if (!n.noticia && a?.noticia) n.noticia = a.noticia; }
  return feito;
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
    const { texto } = await buscar(b.link);
    if (temaDeCiber(b.titulo) || temaDeCiber(assuntoFapesp(texto))) saida.push({ ...b, ...publicadaEm(limpar(texto)) });
  });
  return { olhadas: lista.length, itens: saida.sort((a, b) => a.fim.localeCompare(b.fim) || a.link.localeCompare(b.link)) };
}

/* Dia em que o anúncio saiu, sempre escrito pela própria fonte. A data da leitura do robô não entra aqui. */
function publicadaEm(texto) {
  const m = texto.match(/(?:Publicad[oa] em|Período do Processo):? (\d{2})\/(\d{2})\/(20\d\d)/);
  return m ? { publicada: `${m[3]}-${m[2]}-${m[1]}` } : {};
}
/* O mural não mostra a data, mas a busca em RSS do mesmo site mostra. */
async function publicadaNoRss(b, site, tipo) {
  const termo = simples(b.titulo).split(/[^a-z0-9]+/).filter((p) => p.length > 3).slice(0, 6).join(' ');
  const r = await buscar(`${site}/?post_type=${tipo}&feed=rss2&s=${encodeURIComponent(termo)}`);
  const n = itensRss(r.texto, '').find((x) => simples(x.titulo) === simples(b.titulo));
  return n?.dia ? { publicada: n.dia } : {};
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
  return { ...(cidade && { cidade }), ...(desde && { publicada: desde.slice(0, 10) }) };
}
/* Instituto Metrópole Digital, da UFRN: o tema só aparece na página de cada edital. */
function muralUfrn(html) {
  return [...html.matchAll(/<a [^>]*href="(\/portal\/visualizar\/\d+)">([\s\S]*?)<\/a>/g)].map(([, caminho, b]) => {
    const edital = limpar((b.match(/<span class="badge[^>]*>([\s\S]*?)<\/span>/) || [])[1]);
    return { titulo: `Edital ${edital}`, onde: 'UFRN, Instituto Metrópole Digital', cidade: 'Natal', ...prazoMural(limpar(b)), link: UFRN + caminho, edital };
  }).filter((b) => b.edital && b.fim).map(({ edital, ...b }) => b);
}
const editalUfrn = (html) => limpar(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')).split('Outros Editais')[0];

/* CNPq: chamadas abertas, com o período de inscrição em cada uma. */
function muralCnpq(html) {
  return html.split('<h2 class="headline">').slice(1).map((b) => {
    const m = b.match(/href="(https:\/\/www\.gov\.br\/cnpq\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/), prazo = limpar(b).match(/Inscrições: ?\S+ a (\S+)/);
    return m && { titulo: limpar(m[2]), onde: 'CNPq', cidade: '', ...prazoMural(prazo?.[1] || ''), link: m[1] };
  }).filter(Boolean);
}
/* RNP: só o que está entre "abertos" e "anteriores". */
function muralRnp(html) {
  const i = html.indexOf('EDITAIS ABERTOS'), f = html.indexOf('EDITAIS ANTERIORES');
  if (i < 0 || f < i) return [];
  return [...html.slice(i, f).matchAll(/<h2 class="entry-title">\s*<a href="(https:\/\/www\.rnp\.br\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ titulo: limpar(m[2]), onde: 'RNP', cidade: '', link: m[1] }));
}

/* IACR: mural mundial de criptografia. Só interessam as vagas no Brasil. */
function muralIacr(html) {
  return [...html.matchAll(/id="position-(\d+)">([\s\S]*?)<\/span>[\s\S]*?<h6 id="place-\1"[^>]*>([\s\S]*?)<\/h6>/g)].filter((m) => /bra[sz]il/.test(simples(m[3])))
    .map((m) => ({ titulo: limpar(m[2]), onde: limpar(m[3]), cidade: '', ciber: true, link: `https://iacr.org/jobs/item/${m[1]}`, ...((d) => d && { publicada: d[1] })(html.slice(m.index).split('<hr')[0].match(/posted on (20\d\d-\d\d-\d\d)/)) }));
}

/* Sites que respondem à busca em RSS. A maioria não tem mural: a vaga sai como notícia. */
const SITES = {
  cpqd: ['CPQD', 'www.cpqd.com.br'], each: ['USP, EACH', 'www5.each.usp.br'], facepe: ['Facepe', 'www.facepe.br'], facti: ['Facti', 'facti.com.br'], fapesc: ['Fapesc', 'fapesc.sc.gov.br'],
  finatec: ['Finatec', 'www.finatec.org.br'], ime: ['USP, IME', 'www.ime.usp.br'], larc: ['USP, LARC', 'www.larc.usp.br'], lsitec: ['LSI-TEC', 'www.lsitec.org.br'], poli: ['USP, Escola Politécnica', 'www.poli.usp.br'],
  pucrio: ['PUC-Rio, Informática', 'www.inf.puc-rio.br'], rnpnoticias: ['RNP', 'www.rnp.br'], sbc: ['Sociedade Brasileira de Computação', 'www.sbc.org.br'], cimatec: ['SENAI CIMATEC', 'www.senaicimatec.com.br'],
  uece: ['UECE', 'www.uece.br'], uerj: ['UERJ, IME', 'www.ime.uerj.br'], ufc: ['UFC, Computação', 'dc.ufc.br'], great: ['UFC, GREat', 'www.great.ufc.br'], insight: ['UFC, Insight Lab', 'www.insightlab.ufc.br'],
  ufcg: ['UFCG, Computação', 'www.computacao.ufcg.edu.br'], ufersa: ['UFERSA', 'ufersa.edu.br'], uffic: ['UFF, Computação', 'www.ic.uff.br'], uff: ['UFF', 'www.uff.br'], ufjf: ['UFJF, Computação', 'www2.ufjf.br/deptocomputacao'],
  ufjfpos: ['UFJF, pós em Computação', 'www2.ufjf.br/pgcc'], ufms: ['UFMS, Computação', 'www.facom.ufms.br'], ufpb: ['UFPB, Informática', 'ci.ufpb.br'], ufpe: ['UFPE, Informática', 'portal.cin.ufpe.br'], ufpel: ['UFPel, Computação', 'wp.ufpel.edu.br/computacao'],
  ufpr: ['UFPR, Informática', 'web.inf.ufpr.br'], ufrgs: ['UFRGS, Informática', 'www.inf.ufrgs.br/site'], ufrgspos: ['UFRGS, pós em Computação', 'www.inf.ufrgs.br/ppgc'], ufrrj: ['UFRRJ', 'portal.ufrrj.br'],
  ufsc: ['UFSC', 'noticias.ufsc.br'], ufscine: ['UFSC, Informática', 'ine.ufsc.br'], labsec: ['UFSC, LabSEC', 'labsec.ufsc.br'], ufv: ['UFV, pós em Computação', 'ppgcc.ufv.br'],
  unbcic: ['UnB, Computação', 'cic.unb.br'], unbdpg: ['UnB, pós-graduação', 'dpg.unb.br'], unbppee: ['UnB, Engenharia Elétrica', 'ppee.unb.br'], unicamp: ['Unicamp, Computação', 'ic.unicamp.br'],
};
const VAGA = /bolsa|bolsista|mestrado|doutorado|pos-doc|iniciacao cientifica|residencia|processo seletivo|vagas? (de|para) (pesquis|estagi)|selecao (de|para) (pesquis|estudant|alun)/;
const NAO_VAGA = /resultado|homologa|selecionad|classifica|aprovad|conquista|recebe|premi|defesa|palestra|seminario|banca|para empresas|servidores|exclusiv|hackers do bem|\bcursos? (gratuit|livre|online|de extensao)/;
/* Título de vaga com o tema no título ou no texto. "Edital" e "chamada" sozinhos só valem com o tema no título. */
function vagaNoSite(titulo, texto) {
  const t = simples(titulo);
  if (NAO_VAGA.test(t)) return false;
  return temaDeCiber(titulo) ? VAGA.test(t) || /edital|chamada|inscric|selecao|vagas?\b/.test(t) : VAGA.test(t) && temaDeCiber(texto);
}
/* Último dia de inscrição escrito no texto: "até 18/01/2027", "de 19 a 30 de outubro". Sem ano, vale o da publicação. */
function prazoNoTexto(texto, publicada) {
  const t = simples(texto).replace(/(homologacao|deferimento|resultado) das inscricoes/g, ' '), dias = [];
  for (const m of t.matchAll(/inscric(?:ao|oes)|inscrever|candidatura|\bprazo\b/g)) {
    const trecho = t.slice(m.index, m.index + 110).split(/homologa|divulga|resultado|entrevista|inicio das (aulas|atividades)/)[0];
    for (const d of trecho.matchAll(/(\d{1,2})(?:º|o)?(?:\/(\d{1,2})(?:\/(20\d\d|\d\d)\b)?| de ([a-z]+)(?: de (20\d\d))?)/g)) {
      const mes = d[2] ? +d[2] : MESES_PT.indexOf(d[4]) + 1;
      if (mes < 1 || mes > 12 || +d[1] < 1 || +d[1] > 31) continue;
      const escrito = d[3] || d[5], ano = escrito ? (escrito.length === 2 ? `20${escrito}` : escrito) : publicada.slice(0, 4), dia = (a) => `${a}-${String(mes).padStart(2, '0')}-${d[1].padStart(2, '0')}`;
      dias.push(!escrito && dia(ano) < publicada ? dia(+ano + 1) : dia(ano));
    }
  }
  return dias.sort().pop() || '';
}
const MESES_PT = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const diasAntes = (hoje, n) => new Date(Date.parse(hoje) - n * 864e5).toISOString().slice(0, 10);
const miolo = (html) => { const h = html.replace(/<(script|style|nav|header|footer|aside)\b[\s\S]*?<\/\1>/g, ' '); return limpar((h.match(/<(article|main)\b[\s\S]*<\/\1>/) || [h])[0]); };
/* Publicadas há até 6 meses, com prazo aberto. Sem prazo no texto, só as dos últimos 45 dias. */
function vagasDoSite(xml, onde, hoje) {
  return xml.split('<item>').slice(1).flatMap((b) => {
    const [n] = itensRss(`<item>${b.split('</item>')[0]}</item>`, onde), link = (n.link || '').replace(/^http:/, 'https:').replace(/[?&]utm_[^#]*/, '');
    return /^https:\/\//.test(link) && n.dia >= diasAntes(hoje, 180) && n.dia <= hoje && vagaNoSite(n.titulo, b) ? [{ titulo: n.titulo, onde, cidade: '', link, dia: n.dia, texto: limpar(b), noTexto: !temaDeCiber(n.titulo) }] : [];
  });
}
async function lerSite([onde, base], hoje) {
  const achadas = new Map();
  for (const termo of ['ciberseguran%C3%A7a', 'seguran%C3%A7a+cibern%C3%A9tica']) {
    const xml = await lerPagina(`https://${base}/?s=${termo}&feed=rss2&orderby=date`, 'sem leitura');
    if (!/<rss/.test(xml)) throw new Error('a busca não devolveu RSS');
    for (const v of vagasDoSite(xml, onde, hoje)) achadas.set(v.link, v);
  }
  const itens = [];
  for (const { dia, texto, noTexto, ...v } of achadas.values()) {
    const pagina = await buscar(v.link), fim = prazoNoTexto(`${texto} ${pagina.codigo === 200 ? miolo(pagina.texto) : ''}`, dia);
    if (pagina.codigo === 404 || (fim ? fim < hoje : dia < diasAntes(hoje, 45))) continue;
    const nota = [noTexto && 'Cibersegurança aparece no texto da vaga.', !fim && 'Não achei a data-limite no texto: confirme antes.'].filter(Boolean).join(' ');
    itens.push({ ...v, publicada: dia, ...(fim && { fim }), ...(nota && { nota }) });
  }
  return { olhadas: achadas.size, itens };
}

const ciberNoTitulo = (b) => temaDeCiber(b.titulo) || /seguranca, criptografia/.test(simples(b.titulo));
const MURAIS = {
  ufmg: { url: `${UFMG}/oportunidades/`, ler: muralUfmg, detalhe: async (b) => Object.assign(b, await publicadaNoRss(b, UFMG, 'oportunidade')) },
  icmc: { url: ICMC, ler: muralIcmc, vazio: /Bolsas/ },
  unb: { url: UNB, ler: muralUnb, vazio: /Chamadas Públicas/, detalhe: async (b) => Object.assign(b, await publicadaNoRss(b, 'https://www.latitude.unb.br', 'chamada')) },
  smartness: { url: SMARTNESS + 'opportunities/', ler: muralSmartness, detalhe: async (b) => Object.assign(b, detalheSmartness((await buscar(b.link)).texto, JSON.parse(await lerPagina(SMARTNESS + 'wp-json/wp/v2/opportunities?per_page=100&_fields=date,link', 'datas do Smartness')), b.link)) },
  ufrn: { url: `${UFRN}/portal/editais`, ler: muralUfrn, abrir: async (b) => { const t = editalUfrn(await lerPagina(b.link, 'edital da UFRN')); Object.assign(b, publicadaEm(t)); return temaDeCiber(t); } },
  cnpq: { url: 'https://www.gov.br/cnpq/pt-br/chamadas/abertas-para-submissao', ler: muralCnpq, detalhe: async (b) => Object.assign(b, publicadaEm(limpar((await buscar(b.link)).texto))) },
  iacr: { url: 'https://iacr.org/jobs/', ler: muralIacr, vazio: /id="position-\d/ },
  rnp: { url: 'https://www.rnp.br/chamadas/chamadas-publicas/', ler: muralRnp, vazio: /EDITAIS ABERTOS/, abrir: async (b) => temaDeCiber(miolo(await lerPagina(b.link, 'chamada da RNP'))) },
};
const FONTES = [...Object.keys(MURAIS), ...Object.keys(SITES)];
/* Cada mural é lido sozinho: se um cair, ficam as vagas da última leitura dele, por até 7 dias. */
async function murais(hoje, antes = {}) {
  const lidos = {}, itens = [], limite = diasAntes(hoje, 7), partes = {};
  let olhadas = 0;
  const falhas = [];
  let ultima = false;
  const ler = async (mural) => {
    try {
      if (SITES[mural]) {
        const s = await lerSite(SITES[mural], hoje);
        olhadas += s.olhadas;
        lidos[mural] = hoje;
        return s.itens.map((b) => ({ mural, ...b }));
      }
      const m = MURAIS[mural];
      const html = await lerPagina(m.url, 'sem leitura'), lista = m.ler(html), ficam = [];
      if (!lista.length && !m.vazio?.test(html)) throw new Error('a página mudou');
      for (const b of lista.filter((b) => !b.fim || b.fim >= hoje)) if (b.ciber || ciberNoTitulo(b) || await m.abrir?.(b)) ficam.push(b);
      for (const b of ficam) { delete b.ciber; await m.detalhe?.(b); }
      olhadas += lista.length;
      lidos[mural] = hoje;
      return ficam.map((b) => ({ mural, ...b }));
    } catch (erro) {
      falhas.push(mural);
      if (!ultima) return [];
      console.log(`mural ${mural}: ${erro.message}; fica a leitura anterior`);
      if (!(antes.fontes?.[mural] >= limite)) return [];
      lidos[mural] = antes.fontes[mural];
      return antes.itens.filter((b) => b.mural === mural);
    }
  };
  await emFila(FONTES, 10, async (n) => { partes[n] = await ler(n); });
  /* Quem falhou ganha uma segunda chance, com menos gente ao mesmo tempo. */
  const deNovo = falhas.splice(0);
  ultima = true;
  await emFila(deNovo, 4, async (n) => { partes[n] = await ler(n); });
  if (falhas.length) console.log(`${FONTES.length - falhas.length} de ${FONTES.length} murais e sites lidos agora`);
  if (falhas.length === FONTES.length) throw new Error('nenhum mural respondeu');
  /* A mesma vaga pode sair em mais de um site. */
  const vistas = new Set();
  for (const b of FONTES.flatMap((n) => partes[n])) { const chave = simples(b.titulo); if (!vistas.has(chave)) { vistas.add(chave); itens.push(b); } }
  return { fontes: Object.fromEntries(FONTES.filter((n) => lidos[n]).map((n) => [n, lidos[n]])), olhadas, itens };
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
    concursos: () => concursos(listaC, hoje, antes.concursos),
    bolsas: () => bolsas(hoje),
    murais: () => murais(hoje, antes.murais),
    paginas: async () => ({ itens: await paginas([...listaC, ...listaP], antes.paginas?.itens || {}) }),
    noticias: () => noticias(listaP, hoje),
  };
  const resultado = Object.fromEntries(await Promise.all(Object.entries(tarefas).map(async ([nome, fazer]) => {
    try { return [nome, { lido: hoje, ...await fazer() }]; } catch (erro) { console.log(`${nome}: ${erro.message}; fica a leitura anterior`); return [nome, antes[nome]]; }
  })));
  for (const nome of Object.keys(tarefas)) if (resultado[nome]) depois[nome] = resultado[nome];
  console.log(`concursos: ${Object.keys(depois.concursos?.prazos || {}).length} prazos conferidos, ${depois.concursos?.novos.length ?? 0} novos; bolsas ${depois.bolsas?.itens.length ?? 0} de ${depois.bolsas?.olhadas ?? 0} na FAPESP, ${depois.murais?.itens.length ?? 0} de ${depois.murais?.olhadas ?? 0} nos murais e sites; notícias ${depois.noticias?.itens.length ?? 0}`);
  fs.writeFileSync(SAIDA, JSON.stringify(depois, null, 1) + '\n');
}

module.exports = { limpar, cargoDeCiber, temaDeCiber, noticiaDeParceria, prazoPci, comoTitulo, abertosPci, cargosPci, diaDaNoticia, separar, listaFapesp, muralUfmg, muralIcmc, muralUnb, muralSmartness, detalheSmartness, muralUfrn, editalUfrn, publicadaEm, muralCnpq, muralRnp, muralIacr, vagaNoSite, vagasDoSite, prazoNoTexto, murais, MURAIS, SITES, FONTES, assuntoFapesp, PRAZOS, itensRss, atualizarPublicos };
if (require.main === module) atualizarPublicos().then(() => process.exit(0));
