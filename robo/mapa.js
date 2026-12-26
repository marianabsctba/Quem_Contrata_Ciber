'use strict';
/* Transforma a malha dos estados do IBGE em desenho. Só roda quando a malha mudar:
   node robo/mapa.js malha.json
   Malha: https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo%2Bjson&intrarregiao=UF&qualidade=intermediaria */
const fs = require('node:fs'), path = require('node:path');
const UF = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
const REGIOES = { 1: ['Norte', -60.2, -5], 2: ['Nordeste', -41.6, -8.2], 3: ['Sudeste', -45.2, -19.9], 4: ['Sul', -52.2, -27], 5: ['Centro-Oeste', -54.2, -14.6] };
const OESTE = -74.1, LESTE = -34.7, NORTE = 5.4, SUL = -33.9, ESCALA = 14, ACHATA = Math.cos(14 * Math.PI / 180);
const ponto = ([lon, lat]) => [((lon - OESTE) * ACHATA * ESCALA).toFixed(1), ((NORTE - lat) * ESCALA).toFixed(1)];

function traco(anel) {
  const pontos = anel.map((p) => ponto(p).join(' ')).filter((p, i, t) => p !== t[i - 1]);
  return pontos.length > 3 ? `M${pontos.slice(0, -1).join('L')}Z` : ''; // ilhota menor que um ponto
}
const malha = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const regioes = Object.entries(REGIOES).map(([n, [nome, lon, lat]]) => ({
  nome, centro: ponto([lon, lat]).map(Number),
  estados: Object.fromEntries(malha.features.filter((f) => f.properties.codarea[0] === n).map((f) => {
    const partes = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    /* Fica de fora ilha oceânica, que esticaria o desenho. */
    return [UF[f.properties.codarea], partes.filter((p) => p[0].every(([lon]) => lon < LESTE)).flatMap((p) => p.map(traco)).join('')];
  })),
}));
const quadro = ponto([LESTE, SUL]).map((n) => Math.ceil(n));
fs.writeFileSync(path.join(__dirname, '..', 'dados', 'mapa.json'), JSON.stringify({ quadro, regioes }) + '\n');
console.log(quadro, regioes.map((r) => `${r.nome} ${Object.keys(r.estados)}`).join(' | '));
