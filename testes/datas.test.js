'use strict';
const teste = require('node:test'), certo = require('node:assert/strict');
const { dia, diaWorkday, datasDe } = require('../robo/datas');

teste('a data vira o dia no horário de Brasília', () => {
  certo.equal(dia('2026-12-15'), '2026-12-15');
  certo.equal(dia('2026-12-21T01:30:00.000Z'), '2026-12-20');
  certo.equal(dia('2026-07-14 13:50:56 UTC'), '2026-07-14');
  certo.equal(dia(1771330352365), '2026-02-17');
  for (const vazio of [undefined, null, '', 'ontem']) certo.equal(dia(vazio), '');
});
teste('entende o prazo relativo do Workday', () => {
  const agora = Date.parse('2026-12-26T15:00:00Z');
  certo.deepEqual(diaWorkday('Publicado há 24 dias', agora), { publicada: '2026-12-02' });
  certo.deepEqual(diaWorkday('Posted Today', agora), { publicada: '2026-12-26' });
  certo.deepEqual(diaWorkday('Posted Yesterday', agora), { publicada: '2026-12-25' });
  certo.deepEqual(diaWorkday('Posted 30+ Days Ago', agora), { antes: '2026-11-26' });
  certo.deepEqual(diaWorkday('Publicado há mais de 30 dias', agora), { antes: '2026-11-26' });
  certo.deepEqual(diaWorkday(undefined, agora), {});
});
teste('atualização só aparece quando é depois da publicação, e nunca no futuro', () => {
  const hoje = '2026-12-26';
  certo.deepEqual(datasDe({ publicada: '2026-12-01', atualizada: '2026-12-20' }, hoje), { publicada: '2026-12-01', atualizada: '2026-12-20' });
  certo.deepEqual(datasDe({ publicada: '2026-12-01', atualizada: '2026-12-01' }, hoje), { publicada: '2026-12-01' });
  certo.deepEqual(datasDe({ publicada: '2027-01-05' }, hoje), {});
});
teste('as datas gravadas são válidas e cobrem quase todas as vagas', () => {
  const tudo = require('../dados/vagas.json'), vagas = [...Object.values(tudo.empresas), ...Object.values(tudo.mercado)].flatMap((x) => x.vagas || []);
  for (const v of vagas) for (const k of ['publicada', 'atualizada', 'antes']) if (v[k]) certo.match(v[k], /^20\d\d-\d\d-\d\d$/, v.url);
  certo.ok(vagas.filter((v) => v.publicada || v.antes).length > vagas.length * 0.8);
});
require('node:test')('no InHire, usa o dia em que a empresa publicou de novo', () => {
  const { datasInhire, datasDe } = require('../robo/datas');
  const d = { publishedAt: '2026-12-14T12:14:22.478Z', lastPublishedAt: '2026-12-14T13:25:16.505Z', updatedAt: '2026-12-28T03:16:42.890Z' };
  require('node:assert/strict').deepEqual(datasDe(datasInhire(d), '2026-12-28'), { publicada: '2026-12-14' });
  require('node:assert/strict').deepEqual(datasDe(datasInhire({ ...d, lastPublishedAt: '2026-12-22T13:00:00Z' }), '2026-12-28'), { publicada: '2026-12-14', atualizada: '2026-12-22' });
});
