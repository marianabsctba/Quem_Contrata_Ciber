'use strict';
const teste = require('node:test'), certo = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const r = require('../robo/publicos');
const ler = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dados', n), 'utf8'));

teste('lê todos os formatos de prazo do PCI', () => {
  certo.deepEqual(r.prazoPci('18/02/2027'), { fim: '2027-02-18' });
  certo.deepEqual(r.prazoPci('11/01 a<br>01/02/2027'), { inicio: '2027-01-11', fim: '2027-02-01' });
  certo.deepEqual(r.prazoPci('12 a<br>19/01/2027'), { inicio: '2027-01-12', fim: '2027-01-19' });
  certo.deepEqual(r.prazoPci('20/12 a<br>04/01/2027'), { inicio: '2026-12-20', fim: '2027-01-04' });
  certo.deepEqual(r.prazoPci('28/12/2026 a<br>25/01/2027'), { inicio: '2026-12-28', fim: '2027-01-25' });
  certo.deepEqual(r.prazoPci('<span>Prorrogado até<br>14/01/2027</span> apostila específica'), { fim: '2027-01-14', prorrogado: true });
  certo.deepEqual(r.prazoPci('Reabertura de<br>02/12 a<br>04/01/2027'), { inicio: '2026-12-02', fim: '2027-01-04', prorrogado: true });
  certo.deepEqual(r.prazoPci('9 dias úteis da publicação<br>12 a<br>19/01/2027'), { inicio: '2027-01-12', fim: '2027-01-19' });
  certo.deepEqual(r.prazoPci('Suspenso'), { suspenso: true });
  certo.equal(r.prazoPci(''), null);
});
teste('lê todo bloco da lista do PCI, também os destacados', () => {
  const bloco = (classe, n) => `<div class="${classe}" onclick="x(event)" data-url="https://www.pciconcursos.com.br/noticias/${n}" style=""><div class="ca"><a href="#" rel="bookmark">Órgão ${n}</a></div><div class="cc">AC</div><div class="cd">3 vagas<br><span>Vários</span></div><div class="ce"><span>Prorrogado até<br>14/01/2027</span></div></div>`;
  const lista = r.abertosPci(bloco('na', 'a') + bloco('da', 'b') + bloco('ea', 'c'));
  certo.equal(lista.size, 3);
  certo.deepEqual(lista.get('https://www.pciconcursos.com.br/noticias/b'), { orgao: 'Órgão b', uf: 'AC', vagas: '3 vagas', fim: '2027-01-14', prorrogado: true });
});
teste('separa cargo de ciber dos outros cargos com "segurança"', () => {
  for (const t of ['ANALISTA DE SEGURANÇA DA INFORMAÇÃO', 'PERITO CRIMINAL - INFORMÁTICA FORENSE', 'PERITO OFICIAL DE POLÍCIA CIVIL - CIÊNCIAS DA COMPUTAÇÃO', 'TI - SEGURANÇA DE DADOS', 'ANALISTA DE CIBERSEGURANÇA']) certo.ok(r.cargoDeCiber(t), t);
  for (const t of ['TÉCNICO DE SEGURANÇA DO TRABALHO', 'SEGURANÇA DO TRÁFEGO AQUAVIÁRIO', 'PROFESSOR FORMADOR - PROTEÇÃO DE DADOS (LGPD)', 'PERITO CRIMINAL - QUÍMICA', 'PROFESSOR - QUALIDADE E SEGURANÇA DOS ALIMENTOS']) certo.ok(!r.cargoDeCiber(t), t);
  certo.equal(r.comoTitulo('ANALISTA DE TI - SEGURANÇA DA INFORMAÇÃO'), 'Analista de TI - Segurança da Informação');
});
teste('concurso conhecido só atualiza o prazo; o resto entra como novo', () => {
  const conhecidos = [{ id: 'x', pci: 'PCAC', uf: 'AC' }], a = { orgao: 'PCAC - Polícia Civil', uf: 'AC', fim: '2027-01-14', prorrogado: true }, b = { orgao: 'Prefeitura Y', uf: 'SP', fim: '2027-01-20' };
  certo.deepEqual(r.separar([a, b, { ...b, fim: '2026-12-01' }], conhecidos, '2026-12-27'), { prazos: { x: { fim: '2027-01-14', prorrogado: true } }, novos: [b] });
});
teste('lê a lista de bolsas da FAPESP e olha só o assunto do projeto', () => {
  const html = '<li class="box_col aberta area_1 sao-paulo pt"> <a href="/Control/../um-projeto/123/" class="link_col"><strong class="title">Bolsa de PD em Criptografia</strong><br><strong>Institui&ccedil;&atilde;o:</strong> USP<br><strong>Instituição:</strong> IME-USP<br> <strong>Cidade:</strong> São Paulo <br> <strong>Inscrições até:</strong> 28/12/2026<br></a></li>';
  certo.deepEqual(r.listaFapesp(html), [{ titulo: 'Bolsa de PD em Criptografia', onde: 'IME-USP', cidade: 'São Paulo', fim: '2026-12-28', link: 'https://oportunidades.fapesp.br/um-projeto/123/' }]);
  const pagina = 'Título do projeto: Resíduos urbanos Project title: Waste Área de atuação: Banco de dados Working area: Data. Texto com segurança da informação.';
  certo.ok(!r.temaDeCiber(r.assuntoFapesp(pagina)));
  certo.ok(r.temaDeCiber('Detecção de malware') && r.temaDeCiber('Segurança cibernética'));
});
teste('lê só as chamadas abertas do mural da UFMG', () => {
  const vaga = (n, t, prazo) => `<article class="x"><h3 class="t"> <a href="/oportunidade/${n}/" > ${t} </a></h3><p>${prazo}</p></article>`;
  const html = `<h2>Chamadas abertas</h2>${vaga('a', 'Bolsa &#8211; Ciberseguran&ccedil;a', 'Inscrições abertas até o preenchimento da vaga')}${vaga('b', 'Bolsa de IA', 'Inscrições até o dia 31/10/2026')}<h2>Chamadas fechadas</h2>${vaga('c', 'Bolsa antiga', '')}`;
  const local = { onde: 'UFMG, Ciência da Computação', cidade: 'Belo Horizonte' };
  certo.deepEqual(r.muralUfmg(html), [{ titulo: 'Bolsa – Cibersegurança', ...local, link: 'https://dcc.ufmg.br/oportunidade/a/' }, { titulo: 'Bolsa de IA', ...local, fim: '2026-10-31', link: 'https://dcc.ufmg.br/oportunidade/b/' }]);
});
teste('separa os anúncios do mural do ICMC', () => {
  const html = 'menu <hr><div>CIn/UFPE<br><strong>Público-alvo:</strong> Alunos<br><strong>Título da oportunidade:</strong> PhD in Quantum-Safe Security: QKD<br><strong>Data-limite:</strong> 10/01/2027<br><strong>Remuneração:</strong> integral<br><strong>Local de atuação:</strong> Montreal, Canadá<br><strong>Descrição da oportunidade:</strong> texto</div><hr/> rodapé';
  certo.deepEqual(r.muralIcmc(html), [{ titulo: 'PhD in Quantum-Safe Security: QKD', onde: 'CIn/UFPE', cidade: 'Montreal, Canadá', fim: '2027-01-10', link: 'https://www.icmc.usp.br/oportunidades/bolsas' }]);
  certo.ok(r.temaDeCiber('PhD in Quantum-Safe Security') && r.temaDeCiber('Projeto de Detecção de Golpes Digitais'));
});
teste('acha o prazo na página do programa', () => {
  certo.deepEqual(r.PRAZOS.google('Applications open March 5, 2026 Applications close April 30, 2026 Notification'), { inicio: '2026-03-05', fim: '2026-04-30' });
  certo.deepEqual(r.PRAZOS.bloomberg('with all the necessary documents by Friday, July 17, 2026 (11:59 PM AoE)'), { fim: '2026-07-17' });
  certo.equal(r.PRAZOS.google('Em breve').fim, '');
});
teste('notícia só entra quando fala de ciber e de universidade ou parceria', () => {
  certo.ok(r.noticiaDeParceria('Clavis, UNIFEI e Claroty: parceria pela cibersegurança em infraestruturas'));
  for (const t of ['Bootcamp oferece 10 mil bolsas gratuitas em cibersegurança', 'Universidade abre curso de gastronomia', 'Na corrida da cibersegurança, reagir já não é mais suficiente']) certo.ok(!r.noticiaDeParceria(t), t);
});
teste('toda parceria tem fonte segura, e o que o robô gravou aponta só para as fontes dele', () => {
  const { conferido, itens } = ler('pesquisa.json'), feito = ler('publicos.json'), dia = /^20\d\d-\d\d-\d\d$/;
  certo.match(conferido, dia);
  certo.equal(new Set(itens.map((i) => i.id)).size, itens.length);
  for (const i of itens) certo.ok(i.empresa && i.com && i.resumo && /^https:\/\//.test(i.link) && ['bolsa', 'pesquisa', 'ensino'].includes(i.grupo) && (!i.prazo || r.PRAZOS[i.prazo]), i.id);
  for (const c of ler('concursos.json').concursos) certo.ok(c.pci, c.id);
  for (const p of Object.values(feito.concursos.prazos)) certo.ok(p.suspenso || dia.test(p.fim));
  for (const n of feito.concursos.novos) certo.ok(n.link.startsWith('https://www.pciconcursos.com.br/noticias/') && n.cargos.length && (n.suspenso || dia.test(n.fim)), n.link);
  for (const b of feito.bolsas.itens) certo.ok(b.link.startsWith('https://oportunidades.fapesp.br/') && dia.test(b.fim), b.link);
  for (const b of feito.murais.itens) certo.ok(b.titulo && /^https:\/\/(dcc\.ufmg\.br|www\.icmc\.usp\.br)\//.test(b.link) && (!b.fim || dia.test(b.fim)), b.link);
  for (const n of feito.noticias.itens) certo.ok(/^https:\/\/((www\.)?clavis\.com\.br|www\.poli\.usp\.br|convergenciadigital\.com\.br|dc\.ufc\.br)\//.test(n.link) && dia.test(n.dia), n.link);
});
