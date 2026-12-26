'use strict';
/* Cada leitor devolve [{ titulo, local, url, remoto }] a partir da página ou consulta pública da plataforma.
   `soBrasil` diz que a consulta já veio filtrada ou que a conta é brasileira. */
const { buscar, buscarJson } = require('./rede');

const junta = (...p) => [...new Set(p.filter(Boolean).map((x) => String(x).trim()))].join(', ');
const apelido = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const post = (corpo) => ({ method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(corpo) });

const leitores = {
  async gupy(conta) {
    const r = await buscar(`https://${conta}.gupy.io/`);
    const m = r.texto.match(/__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    const vagas = m && JSON.parse(m[1]).props?.pageProps?.jobs;
    if (!Array.isArray(vagas)) throw new Error(`Gupy sem lista (${r.codigo || r.erro})`);
    return vagas.map((v) => {
      const e = v.workplace?.address || {};
      return { titulo: v.title, local: junta(e.city, e.stateShortName, e.country), url: `https://${conta}.gupy.io/jobs/${v.id}`, remoto: v.workplace?.workplaceType === 'remote' };
    });
  },
  async inhire(conta) {
    const d = await buscarJson('https://api.inhire.app/job-posts/public/pages', { headers: { 'x-tenant': conta } });
    if (!Array.isArray(d.jobsPage)) throw new Error('InHire sem lista');
    return d.jobsPage.filter((v) => v.status === 'published').map((v) => ({
      titulo: v.displayName, local: v.location || junta(v.locationCity, v.locationState), url: `https://${conta}.inhire.app/vagas/${v.jobId}/${apelido(v.displayName)}`, remoto: v.workplaceType === 'Remote',
    }));
  },
  async solides(conta) {
    const vagas = [];
    for (let p = 1, total = 1; p <= total && p <= 8; p++) {
      const d = await buscarJson(`https://apigw.solides.com.br/jobs/v3/companies/${conta}/vacancies?take=25&page=${p}`);
      total = d.totalPages || 1;
      vagas.push(...d.data);
    }
    return vagas.map((v) => ({
      titulo: v.title, local: junta(v.city?.name || v.city, v.state?.code || v.state?.name || v.state), url: `https://${conta}.vagas.solides.com.br/vaga/${v.id}`, remoto: v.jobType === 'remoto' || v.homeOffice === true,
    }));
  },
  async greenhouse(conta) {
    const d = await buscarJson(`https://boards-api.greenhouse.io/v1/boards/${conta}/jobs`);
    return d.jobs.map((v) => ({ titulo: v.title, local: v.location?.name, url: v.absolute_url, remoto: /remot/i.test(v.location?.name) }));
  },
  async lever(conta) {
    const d = await buscarJson(`https://api.lever.co/v0/postings/${conta}?mode=json`);
    return d.map((v) => ({ titulo: v.text, local: junta(...(v.categories?.allLocations || [v.categories?.location])), url: v.hostedUrl, remoto: v.workplaceType === 'remote' }));
  },
  async ashby(conta) {
    const d = await buscarJson(`https://api.ashbyhq.com/posting-api/job-board/${conta}`);
    return d.jobs.filter((v) => v.isListed !== false).map((v) => ({
      titulo: v.title, local: junta(v.location, ...(v.secondaryLocations || []).map((s) => s.location), v.address?.postalAddress?.addressCountry), url: v.jobUrl, remoto: !!v.isRemote,
    }));
  },
  async smart(conta) {
    const vagas = [];
    for (let i = 0, total = 1; i < total && i < 500; i += 100) {
      const d = await buscarJson(`https://api.smartrecruiters.com/v1/companies/${conta}/postings?country=br&limit=100&offset=${i}`);
      total = d.totalFound;
      vagas.push(...d.content);
    }
    return vagas.map((v) => ({ titulo: v.name, local: junta(v.location?.city, v.location?.region, 'Brasil'), url: `https://jobs.smartrecruiters.com/${conta}/${v.id}`, remoto: !!v.location?.remote }));
  },
  async workday(conta, { foco }) {
    const [servidor, quadro] = conta.split('/'), inquilino = servidor.split('.')[0], base = `https://${servidor}.myworkdayjobs.com`;
    const vagas = [];
    for (let i = 0, total = 1; i < total && i < 100; i += 20) {
      const d = await buscarJson(`${base}/wday/cxs/${inquilino}/${quadro}/jobs`, post({ appliedFacets: {}, limit: 20, offset: i, searchText: foco === 'geral' ? 'Brazil security' : 'Brazil' }));
      if (i === 0) total = d.total;
      vagas.push(...d.jobPostings);
    }
    return vagas.filter((v) => v.externalPath).map((v) => ({
      titulo: v.title, local: v.locationsText, pista: v.externalPath, url: `${base}/${quadro}${v.externalPath}`, remoto: /remot/i.test(`${v.locationsText} ${v.remoteType || ''}`),
    }));
  },
  async oracle(conta) {
    const [servidor, quadro] = conta.split('/'), base = `https://${servidor}.oraclecloud.com`;
    const d = await buscarJson(`${base}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=${quadro},limit=100,keyword=Brazil`);
    return d.items[0].requisitionList.map((v) => ({
      titulo: v.Title, local: junta(v.PrimaryLocation, v.PrimaryLocationCountry), url: `${base}/hcmUI/CandidateExperience/en/sites/${quadro}/job/${v.Id}`, remoto: v.WorkplaceTypeCode === 'ORA_REMOTE',
    }));
  },
  async recruitee(conta) {
    const d = await buscarJson(`https://${conta}.recruitee.com/api/offers/`);
    return d.offers.map((v) => ({ titulo: v.title, local: junta(v.city, v.country), url: v.careers_url, remoto: !!v.remote }));
  },
  async breezy(conta) {
    const d = await buscarJson(`https://${conta}.breezy.hr/json`);
    return d.map((v) => ({ titulo: v.name, local: junta(v.location?.city, v.location?.state?.id, v.location?.country?.name), url: v.url, remoto: !!v.location?.is_remote }));
  },
  async workable(conta) {
    const d = await buscarJson(`https://apply.workable.com/api/v1/widget/accounts/${conta}`);
    return d.jobs.map((v) => ({ titulo: v.title, local: junta(v.city, v.state, v.country), url: v.url, remoto: !!v.telecommuting }));
  },
  async bamboo(conta) {
    const d = await buscarJson(`https://${conta}.bamboohr.com/careers/list`);
    return d.result.map((v) => ({ titulo: v.jobOpeningName, local: junta(v.atsLocation?.city, v.atsLocation?.province || v.atsLocation?.state, v.atsLocation?.country), url: `https://${conta}.bamboohr.com/careers/${v.id}`, remoto: !!v.isRemote }));
  },
};

module.exports = { leitores };
