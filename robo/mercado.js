'use strict';
/* Procura vaga de ciber em qualquer empresa, nas buscas públicas da Gupy, do Sólides e do InHire.
   Cada fonte devolve [{ titulo, local, url, remoto, publicada, empresa, pagina }]. */
const fs = require('node:fs'), path = require('node:path');
const { buscar, emFila } = require('./rede');
const { leitores } = require('./plataformas');

const TERMOS = ['segurança da informação', 'cibersegurança', 'cybersecurity', 'cyber', 'security', 'soc', 'pentest', 'segurança ofensiva', 'appsec', 'devsecops', 'red team', 'blue team', 'grc', 'privacidade', 'lgpd', 'fraude', 'vulnerabilidades', 'gestão de acessos', 'iam', 'siem', 'forense', 'resposta a incidentes', 'firewall', 'threat', 'segurança de redes', 'segurança cloud'];
const simples = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const junta = (...p) => p.filter(Boolean).join(', ');

/* Contas cujo nome público é um lema ou um cargo. */
const NOMES = { abcbrasil: 'ABC Brasil', algar: 'Algar', avantia: 'Avantia', confidencialv: 'Empresa confidencial', dexcoaprendiz: 'Dexco', fcamara: 'FCamara', gifinternational: 'GIF International', hospitalcare: 'Hospital Care', iav: 'IAV', internationalexperienceitau: 'Itaú Unibanco', pmenoslab: 'Pague Menos', 'professor-infnet': 'Faculdade Infnet', tfcarreira: 'Track&Field', 'unimed-brasil': 'Unimed do Brasil', vagaslogicalisbrasil: 'Logicalis', vagasstefanini: 'Stefanini', vemprapixeon: 'Pixeon' };
function nomeLimpo(nome, conta) {
  if (NOMES[conta]) return NOMES[conta];
  let n = String(nome || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim();
  if (!n || /^https?:|[?#!]|quem somos|vem ser|venha|sele[çc][ãa]o/i.test(n)) n = conta.charAt(0).toUpperCase() + conta.slice(1);
  n = n.replace(/[\s,-]+(ltda|s\.? ?a|eireli|me|epp)\b\.?$/i, '').trim();
  if (n.length > 5 && n === n.toUpperCase()) n = n.toLowerCase().replace(/(^|[\s-])(\p{L})(\p{L}*)/gu, (_, a, b, c) => a + (/^(d[aeo]s?|em|e|&)$/.test(b + c) ? b + c : b.toUpperCase() + c)).replace(/\b(Ti|It|Sga|Rh)\b/g, (s) => s.toUpperCase());
  return n;
}

/* Contas só para quem já trabalha na empresa. */
const INTERNAS = new Set(['carreirasinternasitau']);

async function gupy() {
  const vagas = new Map();
  await emFila(TERMOS, 4, async (termo) => {
    for (let p = 1, paginas = 1; p <= paginas && p <= 12; p++) {
      const r = await buscar(`https://portal.gupy.io/job-search/term=${encodeURIComponent(simples(termo))}&page=${p}`);
      const m = r.texto.match(/__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/), lista = m && JSON.parse(m[1]).props?.pageProps?.initialJobList;
      if (!Array.isArray(lista?.data)) { if (p === 1) throw new Error(`Gupy sem busca (${r.codigo || r.erro})`); break; }
      paginas = Math.ceil(lista.pagination.total / (lista.pagination.limit || 12));
      for (const v of lista.data) {
        const conta = (String(v.jobUrl).match(/^https:\/\/([a-z0-9-]+)\.gupy\.io\//) || [])[1];
        /* A Gupy não diz o país. Cidade sem estado é vaga de fora. */
        const deFora = v.city && !v.state;
        if (conta && !deFora && !INTERNAS.has(conta)) vagas.set(v.id, { titulo: v.name, local: junta(v.city, v.state, 'Brasil'), url: `https://${conta}.gupy.io/jobs/${v.id}`, remoto: v.workplaceType === 'remote', publicada: v.publishedDate, empresa: nomeLimpo(v.careerPageName, conta), pagina: `https://${conta}.gupy.io/` });
      }
    }
  });
  /* Algumas empresas publicam a vaga, mas deixam a página de carreiras fechada. */
  const fechadas = new Set();
  await emFila([...new Set([...vagas.values()].map((v) => v.pagina))], 8, async (p) => { if ((await buscar(p)).codigo === 404) fechadas.add(p); });
  return [...vagas.values()].map((v) => (fechadas.has(v.pagina) ? { ...v, fechada: true } : v));
}

/* O Sólides manda a lista dentro dos blocos de dados da página. */
function listaSolides(html) {
  const texto = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => JSON.parse(m[1])).join('');
  const i = texto.indexOf('"initialData":{');
  if (i < 0) return null;
  let fundo = 0, aspas = false;
  for (let j = i + 14, k = j; k < texto.length; k++) {
    const c = texto[k];
    if (aspas) { if (c === '\\') k++; else if (c === '"') aspas = false; } else if (c === '"') aspas = true;
    else if (c === '{') fundo++;
    else if (c === '}' && --fundo === 0) return JSON.parse(texto.slice(j, k + 1));
  }
  return null;
}
async function solides() {
  const vagas = new Map();
  await emFila(TERMOS, 4, async (termo) => {
    for (let p = 1, paginas = 1; p <= paginas && p <= 8; p++) {
      const r = await buscar(`https://vagas.solides.com.br/vagas/${encodeURIComponent(simples(termo).replace(/ /g, '-'))}/todas?page=${p}`);
      const d = listaSolides(r.texto);
      if (!d) { if (p === 1) throw new Error(`Sólides sem busca (${r.codigo || r.erro})`); break; }
      paginas = d.totalPages || 1;
      for (const v of d.data || []) {
        const conta = (String(v.redirectLink).match(/^https:\/\/([a-z0-9-]+)\.vagas\.solides\.com\.br\/vaga\/\d+$/) || [])[1];
        if (conta && !v.isHiddenJob) vagas.set(v.id, { titulo: v.title, local: junta(v.city?.name, v.state?.code), url: v.redirectLink, remoto: v.homeOffice === true || v.jobType === 'remoto', publicada: v.createdAt, empresa: nomeLimpo(v.companyName, conta), pagina: `https://${conta}.vagas.solides.com.br/` });
      }
    }
  });
  return [...vagas.values()];
}

/* O InHire não tem busca geral: lê as contas do diretório público dele, guardadas em dados/inhire.json. */
async function inhire() {
  const contas = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dados', 'inhire.json'), 'utf8')), vagas = [];
  let boas = 0;
  await emFila(contas, 12, async (conta) => {
    try {
      const lista = await leitores.inhire(conta);
      boas++;
      for (const v of lista) vagas.push({ ...v, empresa: nomeLimpo(v.conta, conta), pagina: `https://${conta}.inhire.app/vagas` });
    } catch { /* conta fechada ou fora do ar */ }
  });
  if (boas < contas.length / 2) throw new Error('InHire com menos da metade das contas');
  return vagas;
}

module.exports = { fontes: { gupy, solides, inhire }, listaSolides, nomeLimpo };
