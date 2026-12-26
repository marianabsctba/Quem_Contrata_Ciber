'use strict';
const teste = require('node:test'), certo = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ler = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dados', n), 'utf8'));
const { leitores } = require('../robo/plataformas');
const empresas = ler('empresas.json'), tudo = ler('vagas.json'), vagas = tudo.empresas, mapa = ler('mapa.json');
const TIPOS = ['fabricante', 'produto', 'identidade', 'mssp', 'integrador', 'consultoria', 'distribuidor', 'pesquisa'];

teste('toda empresa está completa e sem repetição', () => {
  certo.equal(new Set(empresas.map((e) => e.id)).size, empresas.length);
  for (const e of empresas) {
    certo.ok(e.nome && e.resumo && TIPOS.includes(e.tipo) && ['ciber', 'geral'].includes(e.foco) && ['brasileira', 'global'].includes(e.origem), e.id);
    certo.match(e.site, /^https?:\/\//, e.id);
    if (e.vagas) certo.match(e.vagas, /^https:\/\//, e.id);
    if (e.plataforma) certo.ok(leitores[e.plataforma.nome] && e.plataforma.conta, e.id);
  }
});
teste('toda vaga tem título e link seguro, e é de empresa conhecida', () => {
  const ids = new Set(empresas.map((e) => e.id));
  for (const [id, s] of Object.entries(vagas)) {
    certo.ok(ids.has(id), id);
    for (const v of s.vagas || []) { certo.ok(v.titulo); certo.match(v.url, /^https:\/\//); }
  }
});
teste('o mapa tem as 5 regiões e os 27 estados', () => {
  certo.equal(mapa.regioes.length, 5);
  const estados = mapa.regioes.flatMap((r) => Object.entries(r.estados));
  certo.equal(estados.length, 27);
  const de = (nome) => Object.keys(mapa.regioes.find((r) => r.nome === nome).estados).sort().join(' ');
  certo.equal(de('Norte'), 'AC AM AP PA RO RR TO');
  certo.equal(de('Nordeste'), 'AL BA CE MA PB PE PI RN SE');
  certo.equal(de('Centro-Oeste'), 'DF GO MS MT');
  certo.equal(de('Sudeste'), 'ES MG RJ SP');
  certo.equal(de('Sul'), 'PR RS SC');
  for (const [uf, d] of estados) certo.match(d, /^(M[\d.-]+ [\d.-]+(L[\d.-]+ [\d.-]+)+Z)+$/, uf);
});
teste('a busca geral só traz vaga de ciber, com empresa e link da plataforma', () => {
  for (const [fonte, m] of Object.entries(tudo.mercado)) {
    certo.ok(m.vagas.length, fonte);
    for (const v of m.vagas) {
      certo.ok(v.ciber && v.titulo && v.empresa, v.url);
      for (const u of [v.url, v.pagina]) certo.match(u, /^https:\/\/[a-z0-9-]+\.(gupy\.io|vagas\.solides\.com\.br|inhire\.app)\//);
    }
  }
});
teste('o nome da empresa não é lema nem razão social em caixa alta', () => {
  const { nomeLimpo } = require('../robo/mercado');
  certo.equal(nomeLimpo('Quem somos', 'abcbrasil'), 'ABC Brasil');
  certo.equal(nomeLimpo('🚀 Vem com a gente?', 'exemplo'), 'Exemplo');
  certo.equal(nomeLimpo('SECURITY FIRST LTDA', 'securityfirst'), 'Security First');
  certo.equal(nomeLimpo('Itaú Unibanco', 'vemproitau'), 'Itaú Unibanco');
});
teste('todo concurso tem página oficial e datas em ordem', () => {
  const { conferido, concursos } = ler('concursos.json'), dia = /^20\d\d-\d\d-\d\d$/;
  certo.match(conferido, dia);
  certo.equal(new Set(concursos.map((c) => c.id)).size, concursos.length);
  for (const c of concursos) {
    certo.ok(c.orgao && c.cargo && /^[A-Z]{2}$/.test(c.uf), c.id);
    certo.match(c.link, /^https:\/\/[a-z0-9.-]+\.(gov|jus|def|org|com)\.br\//, c.id);
    if (!c.inicio) continue;
    for (const k of ['inicio', 'fim', 'prova']) certo.match(c[k], dia, c.id);
    certo.ok(c.inicio <= c.fim && c.fim < c.prova && c.vagas && c.salario && c.banca, c.id);
  }
});
