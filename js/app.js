'use strict';
(() => {
  const TIPOS = {
    fabricante: 'Fabricante', produto: 'Produto nacional', identidade: 'Identidade e antifraude', mssp: 'SOC e serviços gerenciados',
    integrador: 'Integrador e telecom', consultoria: 'Consultoria e pentest', distribuidor: 'Distribuidor', pesquisa: 'Pesquisa e inovação', outras: 'Outra empresa com vaga de ciber',
  };
  const NOMES = {
    AC: 'no Acre', AL: 'em Alagoas', AP: 'no Amapá', AM: 'no Amazonas', BA: 'na Bahia', CE: 'no Ceará', DF: 'no Distrito Federal', ES: 'no Espírito Santo', GO: 'em Goiás', MA: 'no Maranhão', MT: 'em Mato Grosso', MS: 'em Mato Grosso do Sul', MG: 'em Minas Gerais', PA: 'no Pará',
    PB: 'na Paraíba', PR: 'no Paraná', PE: 'em Pernambuco', PI: 'no Piauí', RJ: 'no Rio de Janeiro', RN: 'no Rio Grande do Norte', RS: 'no Rio Grande do Sul', RO: 'em Rondônia', RR: 'em Roraima', SC: 'em Santa Catarina', SP: 'em São Paulo', SE: 'em Sergipe', TO: 'no Tocantins',
  };
  const ESTADOS = Object.keys(NOMES);
  const REGIAO = {};
  for (const [r, s] of [['Norte', 'AC AM AP PA RO RR TO'], ['Nordeste', 'AL BA CE MA PB PE PI RN SE'], ['Centro-Oeste', 'DF GO MS MT'], ['Sudeste', 'ES MG RJ SP'], ['Sul', 'PR RS SC']]) for (const uf of s.split(' ')) REGIAO[uf] = r;
  const SEM = 'sem cidade';
  const CIDADES = [[/rio branco/, 'AC'], [/s[aã]o[ -]paulo|barueri|campinas/, 'SP'], [/rio de janeiro/, 'RJ'], [/bras[ií]lia/, 'DF'], [/belo horizonte|santa rita do sapuca[ií]/, 'MG'], [/curitiba/, 'PR'], [/porto alegre/, 'RS'], [/recife/, 'PE'], [/florian[oó]polis/, 'SC']];
  const el = (id) => document.getElementById(id);
  const limpo = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  /* Só letras e números, com um espaço antes de cada palavra: "e-Safer" vira " e safer". */
  const palavras = (t) => limpo(t).replace(/[^a-z0-9]+/g, ' ').replace(/^ ?/, ' ').trimEnd();
  const data = (iso) => iso.slice(0, 10).split('-').reverse().join('/');
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  const ABAS = ['vagas', 'empresas', 'concursos', 'pesquisa'];
  const DICAS = { vagas: 'Cargo, empresa ou cidade', empresas: 'Nome ou área, como firewall', concursos: 'Órgão, cargo ou estado', pesquisa: 'Empresa, universidade ou estado' };

  let empresas = [], vagas = [], concursos = [], pesquisa = [], publicos = {}, aba = 'vagas', leitura = '', regiao = '';
  const filtros = { ciber: true, recente: false, entrada: false, remoto: false, novidade: false, novo: false, abertas: false, brasileira: false };

  function criar(tag, classe, texto) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }
  function link(url, texto, nome, calmo) {
    const a = criar('a', calmo ? 'abrir calmo' : 'abrir', texto);
    if (/^https?:\/\//.test(url)) a.href = url;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', `${texto}: ${nome} (abre em outra aba)`);
    return a;
  }
  function estadoDe(local) {
    const sigla = local.split(/[,\s/()-]+/).find((p) => ESTADOS.includes(p));
    return sigla || (CIDADES.find(([r]) => r.test(local.toLowerCase())) || [])[1] || '';
  }
  function lugar(v) {
    const l = v.local.replace(/,?\s*\b(BR|Brasil|Brazil)\b/g, '').replace(/^[\s,–-]+|[\s,–-]+$/g, '').trim();
    if (v.latam) return 'América Latina, confira se aceita Brasil';
    const partes = [/^(remote|hybrid|distributed|home office.*)?$/i.test(l) ? '' : l, v.remoto ? 'Remoto' : ''].filter(Boolean);
    return partes.join(' · ') || 'Brasil';
  }

  /* Nem toda fonte diz quando a vaga foi atualizada. Sem isso, vale só a data de publicação. */
  function quando(v) {
    if (v.publicada) return `Publicada em ${data(v.publicada)}${v.atualizada ? ` · atualizada em ${data(v.atualizada)}` : ''}`;
    return v.antes ? `Publicada antes de ${data(v.antes)}` : 'Data não informada';
  }

  const recente = (v) => v.atualizada || v.publicada || v.antes || '';

  /* Recente é até 7 dias. "Publicada antes de" não conta, porque não diz o dia. */
  function selo(v, dia) {
    const corte = new Date(Date.parse(dia) - 7 * 864e5).toISOString().slice(0, 10);
    return v.publicada >= corte ? 'Nova' : v.atualizada >= corte ? 'Atualizada' : '';
  }

  function itemVaga(v) {
    const li = criar('li'), texto = criar('div');
    const titulo = criar('strong', '', v.titulo);
    if (v.selo) titulo.append(' ', criar('span', 'selo', v.selo));
    texto.append(titulo);
    const linha = criar('span', 'linha');
    linha.append(criar('span', 'quem', v.empresa.nome), ` · ${lugar(v)}`);
    if (v.banco) linha.append(' · Banco de talentos');
    texto.append(linha, criar('span', 'linha data', quando(v)));
    li.append(texto, link(v.url, 'Ver vaga', v.titulo));
    return li;
  }

  function itemEmpresa(e) {
    const li = criar('li'), texto = criar('div'), quebrada = e.link === 'quebrado' || e.link === 'sem-resposta';
    texto.append(criar('strong', '', e.nome), criar('span', 'linha', e.resumo), criar('br'));
    if (e.abertas.length) {
      const b = criar('button', 'quantas', plural(e.abertas.length, 'vaga aberta', 'vagas abertas'));
      b.type = 'button';
      b.addEventListener('click', () => { filtros.ciber = filtros.recente = filtros.entrada = filtros.remoto = false; el('estado').value = regiao = ''; el('busca').value = e.nome; trocar('vagas'); el('aba-vagas').focus(); });
      texto.append(b);
    } else {
      let nota = TIPOS[e.tipo];
      if (e.lido) nota += e.foco === 'geral' ? ' · nenhuma vaga de ciber na última leitura' : ' · nenhuma vaga no Brasil na última leitura';
      texto.append(criar('span', 'linha', nota));
    }
    const soVaga = e.tipo === 'outras' && !e.vagas;
    if (soVaga) { li.append(texto, link(e.site, 'Ver vaga', e.nome)); return li; }
    if (!e.vagas) texto.append(criar('br'), criar('span', 'nota', e.linkedin ? 'Não encontrei página de vagas no site. Vale olhar o LinkedIn oficial.' : 'Não encontrei página de vagas. Vale escrever pelo site.'));
    else if (quebrada) texto.append(criar('br'), criar('span', 'nota', 'A página de vagas não abriu na última conferência.'));
    else if (e.link === 'bloqueia-robo') texto.append(criar('br'), criar('span', 'linha', 'O site não deixa o robô conferir o link.'));
    li.append(texto, e.vagas ? link(e.vagas, 'Página de vagas', e.nome) : e.linkedin ? link(e.linkedin, 'Ver no LinkedIn', e.nome, true) : link(e.site, 'Abrir o site', e.nome, true));
    return li;
  }

  /* A situação sai das datas do edital e do dia de hoje em Brasília. */
  const SITUACOES = { abertas: 'Inscrições abertas', breve: 'Abrem em breve', previsto: 'Previstos, sem edital', encerradas: 'Inscrições encerradas', suspenso: 'Suspensos' };
  const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const situacao = (c, dia) => (c.suspenso ? 'suspenso' : !c.fim ? 'previsto' : c.inicio && dia < c.inicio ? 'breve' : dia <= c.fim ? 'abertas' : 'encerradas');
  function itemConcurso(c) {
    const li = criar('li'), texto = criar('div'), linha = criar('span', 'linha');
    linha.append(criar('span', 'quem', c.orgao), `${c.uf ? ` · ${c.uf}` : ''}${c.banca ? ` · ${c.banca}` : ''}`);
    const titulo = criar('strong', '', c.cargo);
    if (c.selo) titulo.append(' ', criar('span', 'selo', c.selo));
    texto.append(titulo, linha);
    if (c.vagas) texto.append(criar('span', 'linha data', c.salario ? `${c.vagas} · ${c.salario}` : `${c.vagas} no concurso todo`));
    if (c.fim) texto.append(criar('span', 'linha data', `Inscrições ${c.inicio ? `de ${data(c.inicio)} a` : 'até'} ${data(c.fim)}${c.hora ? `, até ${c.hora}` : ''}${c.prova ? ` · prova prevista para ${data(c.prova)}` : ''}`));
    if (c.noticia) texto.append(criar('span', 'linha data', `Notícia do concurso em ${data(c.noticia)}`));
    if (c.nota) texto.append(criar('span', 'linha data', c.nota));
    if (c.doRobo) texto.append(criar('span', 'linha data', 'Achado pelo robô. Confirme no edital antes de se inscrever.'));
    li.append(texto, link(c.link, c.doRobo ? 'Ver no PCI' : 'Página oficial', `${c.orgao}, ${c.cargo}`, c.doRobo));
    return li;
  }
  function grupos(itens) {
    const dia = hoje();
    return Object.entries(SITUACOES).flatMap(([s, nome]) => {
      const deste = itens.filter((c) => situacao(c, dia) === s).sort((a, b) => (s === 'breve' ? a.inicio.localeCompare(b.inicio) : (a.fim || '').localeCompare(b.fim || '')));
      if (!deste.length) return [];
      const titulo = criar('li', 'divisa');
      titulo.append(criar('h2', '', nome));
      return [titulo, ...deste.map(itemConcurso)];
    });
  }

  /* Junta a lista feita à mão com o que o robô leu hoje: prazo que mudou e concurso novo. */
  function juntarConcursos(lista, { prazos = {}, novos = [] } = {}) {
    const dia = hoje();
    return [...lista.map((c) => {
      const p = prazos[c.id] || {}, s = { ...c, suspenso: p.suspenso, prorrogado: p.prorrogado, noticia: p.noticia };
      if (!c.fim || !p.fim || p.fim === c.fim) return s;
      /* Prazo novo costuma mudar a prova também. A data antiga sai, para ninguém se guiar por ela. */
      return { ...s, fim: p.fim, hora: '', prova: '', nota: 'O prazo mudou, segundo o PCI Concursos. Confira o prazo e a prova na página oficial.' };
    }), ...novos.map((n) => ({ ...n, cargo: n.cargos.join(' · '), doRobo: true }))].filter((c) => !c.fim || dia <= (c.prova || c.fim))
      .map((c) => ({ ...c, selo: selo({ publicada: c.noticia }, dia) && (c.prorrogado || c.suspenso ? 'Atualizado' : 'Novo') }));
  }

  const GRUPOS = { aberta: 'Vagas de pesquisa e bolsas abertas', bolsa: 'Com bolsa para aluno', pesquisa: 'Parcerias de pesquisa', ensino: 'Parcerias de ensino', noticia: 'Notícias recentes' };
  function itemPesquisa(p) {
    const li = criar('li'), texto = criar('div'), linha = criar('span', 'linha'), dia = hoje();
    const titulo = criar('strong', '', p.empresa);
    if (p.selo) titulo.append(' ', criar('span', 'selo', p.selo));
    texto.append(titulo);
    if (p.com) { linha.append(criar('span', 'quem', p.com), p.uf ? ` · ${p.uf}` : ''); texto.append(linha); }
    if (p.resumo) texto.append(criar('span', 'linha data', p.resumo));
    if (p.publicada && p.grupo === 'aberta') texto.append(criar('span', 'linha data', `Publicada em ${data(p.publicada)}`));
    if (p.fim) texto.append(criar('span', 'linha data', dia > p.fim ? `O último prazo foi ${data(p.fim)}. Ainda não achei o próximo.` : p.inicio && dia < p.inicio ? `Inscrições de ${data(p.inicio)} a ${data(p.fim)}` : `Inscrições abertas até ${data(p.fim)}`));
    if (p.nota) texto.append(criar('span', 'linha data', p.nota));
    if (p.link404) texto.append(criar('span', 'nota', 'A página não abriu na última conferência.'));
    li.append(texto, link(p.link, p.botao || 'Ver a fonte', p.empresa, p.grupo === 'noticia'));
    return li;
  }
  function gruposPesquisa(itens) {
    const { bolsas, murais } = publicos, lido = [bolsas, murais].map((x) => x?.lido).filter(Boolean).sort()[0];
    return Object.entries(GRUPOS).flatMap(([g, nome]) => {
      const deste = itens.filter((p) => p.grupo === g), vazia = g === 'aberta' && !deste.length && lido && !termosDa() && !filtros.novidade;
      if (!deste.length && !vazia) return [];
      const titulo = criar('li', 'divisa');
      titulo.append(criar('h2', '', nome));
      if (vazia) titulo.append(criar('span', 'linha', `Nenhuma aberta em ${data(lido)}. O robô olha todo dia.`));
      return [titulo, ...deste.map(itemPesquisa)];
    });
  }
  function juntarPesquisa(lista, { bolsas, murais, paginas, noticias }) {
    const lidas = paginas?.itens || {}, dia = hoje(), umAno = `${dia.slice(0, 4) - 1}${dia.slice(4)}`;
    return [
      ...[...(bolsas?.itens || []), ...(murais?.itens || [])].filter((b) => !b.fim || b.fim >= dia).map((b) => ({ grupo: 'aberta', empresa: b.titulo, com: b.onde, resumo: [b.cidade, b.resumo].filter(Boolean).join('. '), fim: b.fim, publicada: b.publicada, nota: [b.nota, b.publicada && b.publicada < umAno && !b.fim ? 'O anúncio tem mais de um ano, mas continua na lista de abertas. Confirme antes de se candidatar.' : !b.nota && !b.fim ? 'Sem data-limite no mural. Confirme se a vaga continua aberta.' : ''].filter(Boolean).join(' '), link: b.link, botao: 'Ver a vaga' })).sort((a, b) => (b.publicada || '').localeCompare(a.publicada || '')),
      ...lista.map((p) => { const l = lidas[p.id] || {}; return { ...p, ...(l.fim && { fim: l.fim, inicio: l.inicio }), link404: l.link === 'quebrado' }; }),
      ...(noticias?.itens || []).map((n) => ({ grupo: 'noticia', empresa: n.titulo, com: n.fonte, resumo: data(n.dia), publicada: n.dia, link: n.link, botao: 'Ler notícia' })),
    ].map((p) => ({ ...p, selo: selo(p, dia), apelido: palavras(p.empresa), texto: palavras(`${p.empresa} ${p.com || ''} ${p.resumo || ''} ${p.uf || ''} ${NOMES[p.uf] || ''} ${GRUPOS[p.grupo]}`) }));
  }

  /* Termo curto só vale no começo da palavra: "ish" acha ISH, e não phishing.
     A busca inteira também vale sem espaços: "esafer" acha e-Safer. */
  const comeca = (texto, t) => texto.includes(` ${t}`);
  const colado = (nome, t) => t.length > 2 && nome.replace(/ /g, '').startsWith(t.replace(/ /g, ''));
  const termosDa = () => palavras(el('busca').value).trim();
  function combina(x) {
    const busca = termosDa();
    return colado(x.apelido, busca) || busca.split(' ').every((t) => (t.length < 4 ? comeca(x.texto, t) : x.texto.includes(t)));
  }
  const porNome = (e, busca) => busca.length > 1 && (colado(e.apelido, busca) || busca.split(' ').every((t) => comeca(e.apelido, t)));

  /* As regiões contam o que os outros filtros deixam passar, para o número bater com a lista ao clicar. */
  function pintarMapa(base) {
    const contas = {};
    for (const v of base) contas[v.regiao] = (contas[v.regiao] || 0) + 1;
    const maior = Math.max(1, ...Object.entries(contas).filter(([r]) => r !== SEM).map(([, n]) => n));
    document.querySelectorAll('.regiao').forEach((g) => {
      const nome = g.dataset.regiao, n = contas[nome] || 0;
      g.dataset.tom = n ? Math.max(1, Math.ceil(4 * Math.sqrt(n / maior))) : 0;
      g.querySelector('.numero').textContent = n;
      g.setAttribute('aria-label', `${nome}: ${plural(n, 'vaga', 'vagas')}`);
      g.setAttribute('aria-pressed', regiao === nome);
    });
    el('mapa').classList.toggle('escolhida', !!regiao && regiao !== SEM);
    el('sem-regiao').textContent = `${plural(contas[SEM] || 0, 'vaga', 'vagas')} sem cidade informada`;
    el('sem-regiao').setAttribute('aria-pressed', regiao === SEM);
  }
  function escolherRegiao(nome) {
    regiao = regiao === nome ? '' : nome;
    el('estado').value = '';
    if (aba !== 'vagas') { el('busca').value = ''; trocar('vagas'); } else desenhar();
    if (regiao) el('contagem').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function montarMapa({ quadro, regioes }) {
    const svg = (tag, atributos) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(atributos)) n.setAttribute(k, v); return n; };
    el('desenho').setAttribute('viewBox', `-2 -2 ${quadro[0] + 4} ${quadro[1] + 4}`);
    for (const r of regioes) {
      const g = svg('g', { class: 'regiao', role: 'button', tabindex: 0, 'data-regiao': r.nome });
      for (const d of Object.values(r.estados)) g.append(svg('path', { d }));
      const numero = svg('text', { class: 'numero', x: r.centro[0], y: r.centro[1] }), nome = svg('text', { class: 'nome', x: r.centro[0], y: r.centro[1] + 20 });
      nome.textContent = r.nome;
      g.append(numero, nome);
      g.addEventListener('click', () => escolherRegiao(r.nome));
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); escolherRegiao(r.nome); } });
      el('desenho').append(g);
    }
    el('sem-regiao').addEventListener('click', () => escolherRegiao(SEM));
    el('limpar').addEventListener('click', () => escolherRegiao(regiao));
    el('mapa').hidden = false;
  }

  /* Quem digita o nome de um estado sem vaga cai nesse estado, e não em uma lista vazia. */
  const estadoDigitado = (busca) => ESTADOS.find((uf) => limpo(NOMES[uf]).replace(/^\S+ /, '') === busca) || (busca === 'rio branco' ? 'AC' : '');

  function desenhar() {
    const lista = el('lista');
    let itens, achadas = [], remotas = [], onde = '';
    const busca = termosDa();
    const digitado = aba === 'vagas' && !vagas.some(combina) ? estadoDigitado(busca) : '';
    const buscaVagas = aba === 'vagas' && !digitado ? combina : () => true;
    const base = vagas.filter((v) => (!filtros.ciber || v.ciber) && (!filtros.recente || v.selo) && (!filtros.entrada || v.entrada) && (!filtros.remoto || v.remoto) && buscaVagas(v));
    pintarMapa(base);
    if (aba === 'vagas') {
      const uf = el('estado').value || digitado;
      itens = base.filter((v) => (!uf || v.uf === uf) && (!regiao || v.regiao === regiao));
      onde = uf ? NOMES[uf] : regiao && regiao !== SEM ? `no ${regiao}` : '';
      if (onde) remotas = base.filter((v) => v.remoto && !itens.includes(v));
      achadas = empresas.filter((e) => porNome(e, busca));
      el('contagem').textContent = `${plural(itens.length, 'vaga', 'vagas')}${regiao ? (regiao === SEM ? ' sem cidade informada' : ` · ${regiao}`) : ''} · lista conferida em ${leitura}`;
    } else if (aba === 'concursos') {
      itens = concursos.filter((c) => (!filtros.novo || c.selo) && combina(c));
      el('contagem').textContent = `${plural(itens.length, 'concurso', 'concursos')} · lista conferida em ${data(publicos.concursos?.lido || publicos.conferido)}`;
    } else if (aba === 'pesquisa') {
      itens = pesquisa.filter((p) => (!filtros.novidade || p.selo) && combina(p));
      el('contagem').textContent = `${plural(itens.length, 'item', 'itens')} · lista conferida em ${data(publicos.paginas?.lido || publicos.conferido)}`;
    } else {
      const tipo = el('tipo').value;
      itens = empresas.filter((e) => (!filtros.abertas || e.abertas.length) && (!filtros.brasileira || e.origem === 'brasileira') && (!tipo || e.tipo === tipo) && combina(e));
      if (busca) itens = [...itens.filter((e) => porNome(e, busca)), ...itens.filter((e) => !porNome(e, busca))];
      el('contagem').textContent = `${plural(itens.length, 'empresa', 'empresas')} · lista conferida em ${leitura}`;
    }
    el('limpar').hidden = aba !== 'vagas' || !regiao;
    el('limpar').textContent = 'Ver todas as regiões';
    /* Quem busca o nome de uma empresa na aba de vagas também precisa achar a empresa. */
    el('achadas').replaceChildren(...achadas.slice(0, 4).map(itemEmpresa));
    el('achadas').hidden = !achadas.length;
    el('mais-achadas').hidden = achadas.length <= 4;
    el('mais-achadas').textContent = `Ver as ${achadas.length} empresas com esse nome`;
    lista.replaceChildren(...(aba === 'concursos' ? grupos(itens) : aba === 'pesquisa' ? gruposPesquisa(itens) : itens.map(aba === 'vagas' ? itemVaga : itemEmpresa)));
    if (!itens.length) lista.append(criar('li', 'fraco', aba === 'vagas' ? (remotas.length ? `Nenhuma vaga com endereço ${onde} agora, com os filtros ligados. Veja as remotas.` : achadas.length ? 'Nenhuma vaga dessa busca com os filtros ligados.' : 'Nada com esses filtros. Tire um deles ou veja a aba Empresas.') : aba === 'concursos' ? (filtros.novo ? 'Nenhum concurso com notícia nos últimos 7 dias. Tire o filtro para ver todos.' : 'Nenhum concurso com essa busca.') : aba === 'pesquisa' ? (filtros.novidade ? 'Nada publicado nos últimos 7 dias. Tire o filtro para ver tudo.' : 'Nada com essa busca.') : 'Nada com esses filtros.'));
    if (remotas.length) {
      const titulo = criar('li', 'divisa');
      titulo.append(criar('h2', '', plural(remotas.length, 'vaga remota', 'vagas remotas')), criar('span', 'linha', `Confira no anúncio se aceitam quem mora ${onde}.`));
      lista.append(titulo, ...remotas.map(itemVaga));
    }
    document.querySelectorAll('[data-filtro]').forEach((b) => b.setAttribute('aria-pressed', filtros[b.dataset.filtro]));
  }

  function trocar(nova) {
    aba = nova;
    for (const n of ABAS) {
      el(`aba-${n}`).setAttribute('aria-selected', n === aba);
      el(`aba-${n}`).tabIndex = n === aba ? 0 : -1;
      const f = el(`filtros-${n}`);
      if (f) f.hidden = n !== aba;
    }
    el('lista').setAttribute('aria-labelledby', `aba-${aba}`);
    el('busca').placeholder = DICAS[aba];
    history.replaceState(null, '', aba === 'vagas' ? location.pathname : `#${aba}`);
    desenhar();
  }

  function ligar() {
    for (const n of ABAS) {
      el(`aba-${n}`).addEventListener('click', () => { if (aba !== n) trocar(n); });
      el(`aba-${n}`).addEventListener('keydown', (ev) => { if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { const outra = ABAS[(ABAS.indexOf(n) + (ev.key === 'ArrowRight' ? 1 : ABAS.length - 1)) % ABAS.length]; el(`aba-${outra}`).click(); el(`aba-${outra}`).focus(); } });
    }
    document.querySelectorAll('[data-filtro]').forEach((b) => b.addEventListener('click', () => { filtros[b.dataset.filtro] = !filtros[b.dataset.filtro]; desenhar(); }));
    el('busca').addEventListener('input', desenhar);
    el('mais-achadas').addEventListener('click', () => { trocar('empresas'); el('aba-empresas').focus(); });
    el('estado').addEventListener('change', () => { regiao = ''; desenhar(); });
    el('tipo').addEventListener('change', desenhar);
  }

  /* Junta as vagas da busca geral: na empresa da lista, quando é ela, ou em uma empresa nova. */
  function juntarMercado(lista, mercado) {
    const casa = (url) => { try { return new URL(url).host; } catch { return ''; } };
    const contas = new Map(), nomes = new Map();
    for (const e of lista) {
      if (e.vagas) contas.set(casa(e.vagas), e);
      if (e.plataforma) contas.set(casa({ gupy: `https://${e.plataforma.conta}.gupy.io`, inhire: `https://${e.plataforma.conta}.inhire.app`, solides: `https://${e.plataforma.conta}.vagas.solides.com.br` }[e.plataforma.nome]), e);
      nomes.set(palavras(e.nome), e);
    }
    for (const v of Object.values(mercado || {}).flatMap((m) => m.vagas)) {
      const { empresa: nome, pagina, fechada, ...vaga } = v;
      let e = contas.get(casa(pagina)) || nomes.get(palavras(nome));
      if (!e) {
        e = { nome, resumo: 'Tem vaga de cibersegurança aberta.', tipo: 'outras', site: vaga.url, vagas: fechada ? '' : pagina, link: 'ok', abertas: [] };
        nomes.set(palavras(nome), e);
        lista.push(e);
      }
      const igual = (o) => o.url === vaga.url || (o.titulo === vaga.titulo && o.local === vaga.local);
      if (!e.abertas.some(igual)) e.abertas.push(vaga);
    }
    return lista;
  }

  async function iniciar() {
    const [base, estado, mapa, manual, parcerias, doRobo] = await Promise.all(['dados/empresas.json', 'dados/vagas.json', 'dados/mapa.json', 'dados/concursos.json', 'dados/pesquisa.json', 'dados/publicos.json'].map((u) => fetch(u, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(u); return r.json(); })));
    leitura = data(estado.atualizado);
    empresas = juntarMercado(base.map((e) => {
      const s = estado.empresas[e.id] || {};
      return { ...e, link: s.link, lido: s.lido, abertas: [...(s.vagas || [])] };
    }), estado.mercado).map((e) => Object.assign(e, { apelido: palavras(e.nome), texto: palavras(`${e.nome} ${e.resumo} ${TIPOS[e.tipo]}`) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    vagas = empresas.flatMap((e) => e.abertas.map((v) => { const uf = estadoDe(v.local); return { ...v, selo: selo(v, hoje()), empresa: e, uf, regiao: REGIAO[uf] || SEM, apelido: e.apelido, texto: palavras(`${v.titulo} ${e.nome} ${v.local}`) }; }))
      .sort((a, b) => !!a.banco - !!b.banco || recente(b).localeCompare(recente(a)) || a.titulo.localeCompare(b.titulo, 'pt-BR'));
    for (const uf of [...ESTADOS].sort()) el('estado').append(new Option(uf, uf));
    for (const [id, nome] of Object.entries(TIPOS)) el('tipo').append(new Option(nome, id));
    el('resumo').textContent = `${empresas.length} empresas e ${vagas.length} vagas abertas, ${vagas.filter((v) => v.ciber).length} delas de ciber, lidas direto da fonte.`;
    publicos = { ...doRobo, conferido: manual.conferido };
    pesquisa = juntarPesquisa(parcerias.itens, doRobo);
    concursos = juntarConcursos(manual.concursos, doRobo.concursos).map((c) => ({ ...c, apelido: palavras(c.orgao), texto: palavras(`${c.orgao} ${c.cargo} ${c.banca || ''} ${c.uf} ${NOMES[c.uf] || ''} concurso ${/perito/i.test(c.cargo) ? 'perícia polícia forense' : ''}`) }));
    montarMapa(mapa);
    ligar();
    trocar(ABAS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'vagas');
  }

  iniciar().catch(() => { el('contagem').textContent = 'Não consegui carregar a lista. Recarregue a página.'; });
})();
