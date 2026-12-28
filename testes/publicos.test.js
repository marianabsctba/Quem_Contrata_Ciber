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
teste('guarda o dia da notícia do concurso', () => {
  certo.equal(r.diaDaNoticia('{"datePublished":"2026-12-21T09:54:32-03:00","dateModified":"2026-12-22"}'), '2026-12-21');
  certo.equal(r.diaDaNoticia('sem data'), '');
  const a = { orgao: 'PCAC', uf: 'AC', fim: '2027-01-14', noticia: '2026-12-15' };
  certo.equal(r.separar([a], [{ id: 'x', pci: 'PCAC', uf: 'AC' }], '2026-12-27').prazos.x.noticia, '2026-12-15');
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
teste('lê só as chamadas vigentes da UnB', () => {
  const c = (situacao, n, tema) => `<div class="elementor e-loop-item e-loop-item-1 chamada situacao_chamada-${situacao}" data-x="1"><span>Vigente</span><h3 class="t">Chamada ${n}</h3><div>Pesquisadores para o projeto ${n}. Fluxo contínuo: inscrições por e-mail.</div>Início das inscrições 02/11/2026 Prazo das inscrições 30/06/2028 Objeto ${tema}<a href="https://www.latitude.unb.br/wp-content/uploads/2026/12/${n}.pdf">Baixar</a></div>`;
  const lidas = r.muralUnb(c('vigentes', 'A', 'segurança cibernética') + c('vigentes', 'B', 'saúde') + c('concluidas', 'C', 'segurança cibernética'));
  certo.deepEqual(lidas.map((b) => [b.titulo, b.resumo, b.fim, b.ciber, b.link.slice(-5)]), [['Chamada A', 'Pesquisadores para o projeto A.', '2028-06-30', true, 'A.pdf'], ['Chamada B', 'Pesquisadores para o projeto B.', '2028-06-30', false, 'B.pdf']]);
});
teste('lê as vagas abertas do Smartness', () => {
  const v = (n, tipo, t) => `<article class="x"><a class="elementor-post-info__terms-list-item">${tipo}</a><p class="elementor-heading-title elementor-size-default"><a href="https://smartness2030.tech/opportunities/${n}/">${t}</a></p></article>`;
  const lidas = r.muralSmartness(`Open Opportunities${v('a', 'MSc', 'Using fuzzing to detect 5G vulnerabilities')}${v('b', 'PhD', 'Vehicular networks')}Closed Opportunities${v('c', 'PhD', 'Old')}`);
  certo.deepEqual(lidas.map((b) => [b.titulo, r.temaDeCiber(b.titulo)]), [['Mestrado: Using fuzzing to detect 5G vulnerabilities', true], ['Doutorado: Vehicular networks', false]]);
  certo.deepEqual(r.detalheSmartness('Location: São Paulo Funding: FAPESP', [{ link: 'x', date: '2023-10-27T19:13:51' }], 'x'), { cidade: 'São Paulo', publicada: '2023-10-27' });
});
teste('lê os editais da UFRN e ignora o menu de outros editais', () => {
  const html = '<a class="x" href="/portal/visualizar/887"> <span class="badge y">001/2026 - PROJETO AI4 CYBER GRTID</span><h5>PROCESSO</h5><span>Inscrições até 26/09/2026</span></a>';
  certo.deepEqual(r.muralUfrn(html), [{ titulo: 'Edital 001/2026 - PROJETO AI4 CYBER GRTID', onde: 'UFRN, Instituto Metrópole Digital', cidade: 'Natal', fim: '2026-09-26', link: 'https://www.metropoledigital.ufrn.br/portal/visualizar/887' }]);
  certo.ok(!r.temaDeCiber(r.editalUfrn('<p>Projeto de IA</p> Outros Editais <p>Cibersegurança</p>')));
});
teste('mural fora do ar guarda a leitura anterior por até 7 dias', async () => {
  const guardado = globalThis.fetch;
  globalThis.fetch = async (u) => new Response(String(u).includes('icmc') ? 'Bolsas' : 'erro', { status: String(u).includes('icmc') ? 200 : 404 });
  try {
    const antes = { fontes: { ufmg: '2026-12-25', unb: '2026-12-01' }, itens: [{ mural: 'ufmg', titulo: 'a' }, { mural: 'unb', titulo: 'b' }] };
    const d = await r.murais('2026-12-28', antes);
    certo.deepEqual([d.fontes, d.itens], [{ ufmg: '2026-12-25', icmc: '2026-12-28' }, [{ mural: 'ufmg', titulo: 'a' }]]);
  } finally { globalThis.fetch = guardado; }
});
teste('lê CNPq, RNP e IACR', () => {
  certo.deepEqual(r.muralCnpq('<h2 class="headline"> <a class="url" href="https://www.gov.br/cnpq/pt-br/x">Chamada A</a></h2><li><strong>Inscrições:</strong> 26/10/2026 a 15/01/2027</li>'), [{ titulo: 'Chamada A', onde: 'CNPq', cidade: '', fim: '2027-01-15', link: 'https://www.gov.br/cnpq/pt-br/x' }]);
  const c = (n) => `<h2 class="entry-title"> <a href="https://www.rnp.br/chamadas-publicas/${n}/">${n}</a></h2>`;
  certo.deepEqual(r.muralRnp(`EDITAIS ABERTOS${c('nova')}EDITAIS ANTERIORES${c('velha')}`).map((b) => b.titulo), ['nova']);
  const v = (n, onde) => `<h5><a href="#"><span id="position-${n}">PhD in Cryptography </span></a></h5> <h6 id="place-${n}" class="i">${onde}</h6>`;
  certo.deepEqual(r.muralIacr(v(1, 'VIT Vellore') + v(2, 'Unicamp, Campinas, Brazil')).map((b) => [b.onde, b.link]), [['Unicamp, Campinas, Brazil', 'https://iacr.org/jobs/item/2']]);
});
teste('separa vaga de notícia nos sites das universidades', () => {
  const texto = 'na área de Segurança Cibernética';
  for (const t of ['Seleção – Residência em Segurança Cibernética (Turma 2026)', 'Edital de cibersegurança', 'PPEE/UnB abre inscrições para o Mestrado Profissional']) certo.ok(r.vagaNoSite(t, texto), t);
  for (const t of ['Resultado da Residência em Segurança Cibernética', 'Pesquisador em cibersegurança apresenta seminário de pesquisa', 'Feira de Oportunidades aproxima participantes', 'Edital PQUFF', 'Mestrado exclusivo para servidores do STF', 'Doutoranda recebe bolsa do Google']) certo.ok(!r.vagaNoSite(t, texto), t);
  certo.ok(!r.vagaNoSite('Bolsa de mestrado em botânica', 'plantas'));
});
teste('acha a data-limite escrita no texto', () => {
  const p = (t, dia = '2026-10-16') => r.prazoNoTexto(t, dia);
  certo.equal(p('Inscrições: 19 a 30 de outubro de 2026. Divulgação da homologação das inscrições: 4 de novembro de 2026'), '2026-10-30');
  certo.equal(p('O prazo de inscrição é dia 18/01/2027.'), '2027-01-18');
  certo.equal(p('Inscrições até 5 de janeiro', '2026-12-20'), '2027-01-05');
  certo.equal(p('Inscrições até 02/12. Entrevistas em 20/12/2026'), '2026-12-02');
  certo.equal(p('As aulas começam em 10/03/2027'), '');
});
teste('usa a data de publicação escrita pela fonte', () => {
  certo.deepEqual(r.publicadaEm('Instituição: USP Publicado em: 21/12/2026 Inscrições até: 05/01/2027'), { publicada: '2026-12-21' });
  certo.deepEqual(r.publicadaEm('Período do Processo: 18/12/2026 - 07/01/2027'), { publicada: '2026-12-18' });
  certo.deepEqual(r.publicadaEm('Inscrições até 07/01/2027'), {});
  certo.equal(r.muralIacr('<span id="position-9">PhD</span><h6 id="place-9">USP, Brazil</h6> posted on 2026-12-20 <hr/> posted on 2020-01-01')[0].publicada, '2026-12-20');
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
  const sites = new Set([...Object.values(r.MURAIS).map((m) => new URL(m.url).host), ...Object.values(r.SITES).map(([, base]) => base.split('/')[0])]);
  certo.equal(new Set(r.FONTES).size, r.FONTES.length);
  for (const b of feito.murais.itens) certo.ok(b.titulo && b.link.startsWith('https://') && sites.has(new URL(b.link).host) && (!b.fim || dia.test(b.fim)) && (!b.publicada || dia.test(b.publicada)), b.link);
  for (const n of feito.noticias.itens) certo.ok(/^https:\/\/((www\.)?clavis\.com\.br|www\.poli\.usp\.br|convergenciadigital\.com\.br|dc\.ufc\.br)\//.test(n.link) && dia.test(n.dia), n.link);
});
