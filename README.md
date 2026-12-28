# Quem Contrata Ciber

Empresas de cibersegurança e fabricantes que contratam no Brasil, com o link oficial de vagas de cada uma, as vagas abertas e um mapa por região.

## Como funciona

- `dados/empresas.json` é a lista, feita à mão a partir do site oficial de cada empresa.
- `robo/atualizar.js` roda todo dia no GitHub Actions. Ele confere os links e lê as vagas das empresas que usam plataforma com lista pública: Gupy, InHire, Sólides, Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Oracle, Recruitee, Breezy, Workable, BambooHR e Quickin.
- `robo/datas.js` lê a data de publicação e a de atualização de cada vaga, como a fonte informa. Quem só informa a publicação fica só com ela.
- `robo/mercado.js` procura vagas de ciber em qualquer empresa, nas buscas públicas da Gupy e do Sólides e nas contas do InHire listadas em `dados/inhire.json`.
- `dados/concursos.json` é a lista de concursos, feita à mão a partir do edital, da banca ou do órgão. `pci` é o começo do nome do órgão no PCI Concursos, para o robô achar o mesmo concurso lá. A situação (aberta, em breve, encerrada) sai das datas.
- `dados/pesquisa.json` é a lista de parcerias entre empresas e universidades, feita à mão, com a fonte de cada uma.
- `robo/publicos.js` roda junto e grava `dados/publicos.json`: concurso novo e prazo que mudou (PCI Concursos), vagas de pesquisa e bolsas de ciber abertas (FAPESP e CNPq, RNP, IACR e mais de 40 sites de universidades e centros de pesquisa, listados em `MURAIS` e `SITES`), prazo de programas de bolsa, links que caíram e notícias de parceria. Prazo que mudou aparece na página com aviso para conferir a prova.
- `dados/vagas.json` é o resultado. Se uma leitura falha, fica a última que deu certo, com a data dela.
- A página é estática, sem rastreio e sem servidor.

## Limites

- As marcas de ciber, estágio e júnior saem do título da vaga e podem errar.
- Empresas que não são só de cibersegurança aparecem apenas com as vagas de ciber.
- O mapa conta só vagas que informam cidade ou estado.
- O Workday limita consultas, então essas empresas podem levar alguns dias para serem relidas.
- Estar na lista não é recomendação da empresa.

## Incluir uma empresa

Abra uma issue ou acrescente uma linha em `dados/empresas.json`:

```json
{"id":"exemplo","nome":"Exemplo","tipo":"mssp","origem":"brasileira","foco":"ciber","resumo":"O que ela faz.","site":"https://exemplo.com.br/","vagas":"https://exemplo.gupy.io/","plataforma":{"nome":"gupy","conta":"exemplo"}}
```

`foco` é `ciber` (mostra todas as vagas) ou `geral` (mostra só as de ciber). `vagas` e `plataforma` são opcionais.

## Rodar

```
npm run servir      # http://localhost:8137
npm run teste
npm run atualizar
```

Contorno do mapa: [malha dos estados do IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3). Fonte Inter sob a licença em `fontes/OFL-Inter.txt`.

Be Safe Academy | Powered by Mariana BS
