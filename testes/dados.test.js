'use strict';
const teste = require('node:test'), certo = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ler = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dados', n), 'utf8'));
const { leitores } = require('../robo/plataformas');
const empresas = ler('empresas.json'), vagas = ler('vagas.json').empresas, mapa = ler('mapa.json');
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
