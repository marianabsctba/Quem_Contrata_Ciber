'use strict';
const teste = require('node:test'), certo = require('node:assert/strict');
const { ehEntrada, noBrasil, naAmericaLatina, ehCiber, ehBanco, ehTeste, paginaInexistente } = require('../robo/filtros');
const { situacao, escolher, paginaInicial } = require('../robo/atualizar');

teste('reconhece vaga no Brasil pelo lugar', () => {
  for (const local of ['São Paulo, SP, BR', 'Sao Paulo, Brazil', 'Brazil - Remote', 'Brasil']) certo.ok(noBrasil({ local }), local);
  certo.ok(noBrasil({ local: '2 Locations', pista: '/job/Sao-Paulo/Engineer_1' }));
  certo.ok(noBrasil({ titulo: 'Account Executive - Brazil', local: 'Hybrid' }));
});
teste('tira vaga de teste sem tirar quem trabalha com testes', () => {
  for (const t of ['Vaga de teste', 'Vaga - Teste', 'vaga TESTX', 'test', 'dasdsad']) certo.ok(ehTeste(t), t);
  for (const t of ['Analista de Testes', 'Tester', 'Teste de Intrusão', 'Pentester']) certo.ok(!ehTeste(t), t);
});
teste('não confunde idioma ou time com lugar', () => {
  certo.ok(!noBrasil({ titulo: 'Customer Success (Brazilian Portuguese)', local: 'County Cork, Ireland' }));
  certo.ok(!noBrasil({ titulo: 'Customer Engineer - Brazil (US based)', local: 'Distributed' }));
  certo.ok(!naAmericaLatina({ titulo: 'SDR - LATAM', local: 'Chicago, United States' }));
  certo.ok(naAmericaLatina({ titulo: 'BDR, LATAM', local: 'Remote' }));
});
teste('marca ciber, entrada e banco de talentos pelo título', () => {
  for (const t of ['Analista de SOC Pleno', 'Application Security Jr.', 'Analista de Operações de Segurança', 'Consultor em Gestão de Acessos (IAM)']) certo.ok(ehCiber(t), t);
  for (const t of ['Técnico de Segurança do Trabalho', 'Analista Fiscal', 'Vigilante']) certo.ok(!ehCiber(t), t);
  for (const t of ['Estágio em TI', 'Analista Júnior', 'Application Security Jr.', 'Sales Intern']) certo.ok(ehEntrada(t), t);
  for (const t of ['Internal Auditor', 'Analista Sênior']) certo.ok(!ehEntrada(t), t);
  certo.ok(ehBanco('Banco de Talentos TECH'));
});
teste('dá a situação certa ao link', () => {
  const r = (codigo, titulo = 'Vagas', url = 'https://a.com/vagas') => situacao({ codigo, url, texto: `<title>${titulo}</title>` });
  certo.equal(r(200), 'ok'); certo.equal(r(200, 'Página não encontrada'), 'quebrado'); certo.equal(r(404), 'quebrado');
  certo.equal(r(403), 'bloqueia-robo'); certo.equal(r(202), 'bloqueia-robo'); certo.equal(r(0), 'sem-resposta');
  certo.equal(r(200, 'x', 'https://validate.perfdrive.com/'), 'bloqueia-robo');
  certo.ok(paginaInexistente('404')); certo.ok(paginaInicial('https://a.com/pt-br/')); certo.ok(!paginaInicial('https://a.com/vagas'));
});
teste('escolhe só o que serve e tira repetidas', () => {
  const v = (titulo, local, n) => ({ titulo, local, url: `https://x.com/${n}` });
  const lista = [v('Analista de SOC', 'São Paulo, SP', 1), v('Analista de SOC', 'São Paulo, SP', 2), v('Analista Fiscal', 'São Paulo, SP', 3), v('SOC Analyst', 'Bogotá, Colômbia', 4), { titulo: 'SOC', local: 'BR', url: 'javascript:alert(1)' }];
  const geral = escolher(lista, { foco: 'geral', plataforma: { nome: 'gupy' } }), ciber = escolher(lista, { foco: 'ciber', plataforma: { nome: 'gupy' } });
  certo.deepEqual(geral.map((x) => x.url), ['https://x.com/1']);
  certo.equal(ciber.length, 2);
});
teste('dá o selo só para o que mudou em até 7 dias', () => {
  const tela = require('node:fs').readFileSync(require('node:path').join(__dirname, '../js/app.js'), 'utf8');
  const selo = new Function(`${tela.match(/ {2}function selo\(v, dia\) \{[\s\S]*?\n {2}\}/)[0]} return selo;`)(), dia = '2026-12-28';
  certo.equal(selo({ publicada: '2026-12-21' }, dia), 'Nova');
  certo.equal(selo({ publicada: '2026-12-20' }, dia), '');
  certo.equal(selo({ publicada: '2024-01-01', atualizada: '2026-12-28' }, dia), 'Atualizada');
  certo.equal(selo({ antes: '2026-12-27' }, dia), '');
  certo.equal(selo({}, dia), '');
});
