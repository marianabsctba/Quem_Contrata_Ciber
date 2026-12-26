'use strict';
/* Regras que decidem o que é vaga no Brasil, vaga de ciber e banco de talentos. */

const BRASIL = /\bbra[sz]il\b|\bBRA?\b|s[aã]o[ -]+paulo|rio[ -]+de[ -]+janeiro|bras[ií]lia|belo[ -]+horizonte|curitiba|porto[ -]+alegre|recife|campinas|florian[oó]polis/i;
/* Lugares que não dizem onde a vaga fica. */
const SEM_LUGAR = /^(remote|remoto|hybrid|distributed|home office|s\.? ?amer|global|anywhere|\W)*$/i;
const AMERICA_LATINA = /\blatam\b|latin[ -]+america|am[eé]rica[ -]+latina|south[ -]+america/i;

const CIBER = new RegExp([
  'ciber', 'cyber', 'seguran[çc]a (da|de|em) (informa|aplica|rede|dado|nuvem|cloud|sistema|ti\\b|produto)', 'seguran[çc]a (ofensiva|digital|cloud)',
  'opera[çc][õo]es de seguran', 'prote[çc][ãa]o de (redes?|dados)', '\\bsecurity\\b', 'sailpoint', 'cyberark', 'fortinet', 'fortigate', 'zscaler', 'palo alto', '\\binfosec\\b', '\\bsecops\\b', 'devsecops', 'appsec', '\\bsoc\\b', '\\bcsirt\\b', '\\bsiem\\b', '\\bsoar\\b', '\\b[emx]dr\\b', '\\biam\\b', '\\bpam\\b', '\\bwaf\\b',
  'pen ?test', 'intrus[ãa]o', '(red|blue|purple) ?team', 'threat', 'amea[çc]a', 'vulnerab', 'malware', 'firewall', 'hacker', 'bug bounty',
  'resposta a incidente', 'incident respon', 'forens', 'fraud', 'criptogra', 'cryptograph', '\\bgrc\\b', '\\blgpd\\b', '\\bdpo\\b', 'privacidade', 'privacy', 'gest[ãa]o de (acesso|identidade)', 'identity',
].join('|'), 'i');
const NAO_CIBER = /seguran[çc]a (do trabalho|patrimonial|alimentar|viária)|security (guard|officer - physical)|vigilante|bombeiro|driller|sondador/i;
const BANCO = /banco de (talento|curr[ií]culo|candidat)|talent (pool|community|network)|cadastro (de )?reserva/i;

/* Vaga que a empresa criou só para experimentar a plataforma e esqueceu no ar. */
const TESTE = /^(vaga[\s-]*(de )?)?test(e|x)?$|^(dasdsad|divulgacaotest|oi|vaga completa)$/i;

const ENTRADA = /est[áa]gi|\bintern(ship)?\b|trainee|aprendiz|apprentice|j[úu]nior|\bjr\b|\bN1\b|n[íi]vel 1/i;

/* O título só decide quando o anúncio não diz o lugar: "Brazil (US based)" não é vaga no Brasil. */
function noBrasil({ titulo = '', local = '', pista = '' }) {
  if (BRASIL.test(local) || BRASIL.test(pista)) return true;
  return SEM_LUGAR.test(local) && BRASIL.test(titulo) && !/\bbased\b/i.test(titulo);
}
const naAmericaLatina = ({ titulo = '', local = '' }) => AMERICA_LATINA.test(local) || (SEM_LUGAR.test(local) && AMERICA_LATINA.test(titulo));
const ehEntrada = (t) => ENTRADA.test(t);
const ehCiber = (t) => CIBER.test(t) && !NAO_CIBER.test(t);
const ehBanco = (t) => BANCO.test(t);
const ehTeste = (t) => TESTE.test(t.trim());

/* Título de página que responde 200, mas é um aviso de página inexistente. */
const paginaInexistente = (t) => /\b404\b|n[ãa]o encontrad|not found|domain is for sale|parked domain/i.test(t);

module.exports = { ehEntrada, noBrasil, naAmericaLatina, ehCiber, ehBanco, ehTeste, paginaInexistente };
