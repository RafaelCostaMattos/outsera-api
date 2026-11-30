# Golden Raspberry Awards API

API RESTful que lê a lista de indicados e vencedores da categoria **Pior Filme** do Golden Raspberry Awards e responde qual produtor teve o **maior intervalo entre dois prêmios consecutivos** e qual obteve **dois prêmios mais rápido**.

Ao iniciar, a aplicação lê o CSV e carrega os dados em um SQLite **100% em memória**. Nenhuma instalação externa é necessária: o banco é embarcado e seu binário já vem dentro do pacote npm.

## Pré-requisitos

- **Node.js 26 LTS** — versão em que o projeto foi desenvolvido e validado (há um `.nvmrc` para quem usa nvm).
- Compatível com **Node.js ≥ 22.18**. A suíte completa e o `npm start` foram executados com sucesso em 22.18.0, 24.15.0, 25.9.0 e 26.13.1. Nas linhas ímpares (23 e 25) a instalação exibe um aviso `EBADENGINE` do vitest, sem efeito sobre os testes nem sobre a aplicação.
- **Nada além do Node e do npm.** O `better-sqlite3` traz o binário nativo do SQLite pré-compilado dentro do próprio pacote, e o `.npmrc` do projeto mantém os scripts de instalação desligados para que o npm não tente recompilá-lo. Não é preciso compilador, Python nem download adicional.
- **Sistemas atendidos, em x64 e arm64:** macOS, Windows e Linux com glibc ≥ 2.34 (Ubuntu 22.04+, Debian 12+, RHEL 9+) ou musl (Alpine). A instalação limpa, os testes e o servidor foram executados em macOS arm64 e em contêineres Linux sem compilador (glibc e musl, x64 e arm64). No Windows a verificação foi estática: a instalação a partir do lockfile traz os binários de x64, mas a aplicação não foi executada nesse sistema.

Não há etapa de build: o Node executa os arquivos TypeScript diretamente (type stripping nativo).

## Como rodar

```bash
npm install
npm start
```

A API sobe em `http://localhost:3000` já com o `Movielist.csv` da raiz carregado.

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3000` | Porta HTTP. |
| `CSV_FILE_PATH` | `./Movielist.csv` | Arquivo carregado no startup. Caminho relativo ao diretório de execução. |

Para avaliar com outro conjunto de dados, aponte a variável para ele:

```bash
CSV_FILE_PATH=tests/integration/fixtures/alternative-dataset.csv npm start
```

No Windows (PowerShell):

```powershell
$env:CSV_FILE_PATH = "tests/integration/fixtures/alternative-dataset.csv"; npm start
```

Também é possível substituir o `Movielist.csv` da raiz. Nesse caso, os dois testes que conferem os dados da proposta passam a falhar, e é para isso que existem: eles garantem o resultado do arquivo original.

O arquivo deve ser separado por `;` e ter cabeçalho com as colunas `year;title;studios;producers;winner`; um valor que contenha `;` precisa estar entre aspas. Se o arquivo não existir, se faltar uma coluna obrigatória no cabeçalho ou se uma aspa de abertura nunca for fechada, a aplicação não sobe e informa o motivo em uma linha. Um arquivo vazio, ou só com linhas vazias, sobe sem dados.

## Endpoint principal

### `GET /producers/awards-intervals`

```bash
curl http://localhost:3000/producers/awards-intervals
```

Resposta `200 OK` para o dataset fornecido na proposta:

```json
{
  "min": [
    { "producer": "Joel Silver", "interval": 1, "previousWin": 1990, "followingWin": 1991 }
  ],
  "max": [
    { "producer": "Matthew Vaughn", "interval": 13, "previousWin": 2002, "followingWin": 2015 }
  ]
}
```

Quando nenhum produtor tem dois prêmios, a resposta é `200 OK` com `{ "min": [], "max": [] }`.

### `GET /health`

Observabilidade da carga executada no startup:

```json
{
  "status": "ok",
  "rowsRead": 206,
  "validMoviesInserted": 206,
  "distinctProducers": 359,
  "ingestionDurationMs": 15.44
}
```

`rowsRead - validMoviesInserted` é o número de registros que não viraram um filme novo: os inválidos, que são descartados, e os repetidos, que são fundidos ao filme já carregado. Cada caso é registrado no log com a posição do registro e o motivo.

### Contrato HTTP (nível 2 de Richardson)

Recursos nomeados por substantivos no plural, verbos HTTP com sua semântica e status codes significativos. Toda resposta com corpo é `application/json`.

| Situação | Status | Corpo |
|---|---|---|
| `GET` ou `HEAD` em um recurso existente | `200 OK` | recurso |
| Outro verbo em um recurso existente | `405 Method Not Allowed` + header `Allow: GET, HEAD` | `{ "error", "message" }` |
| Rota inexistente | `404 Not Found` | `{ "error", "message" }` |
| Falha inesperada | `500 Internal Server Error` | `{ "error", "message" }` genérico; a causa fica apenas no log |

## Testes de integração

```bash
npm test
```

O projeto tem **somente testes de integração**, como pede a especificação. Cada teste sobe uma instância real da aplicação, com seu próprio SQLite em memória carregado a partir de um CSV, e faz requisições HTTP reais com `supertest`. Os testes importam apenas a factory `buildApp`; nenhum módulo interno é testado isoladamente.

O que eles garantem:

- **Dados da proposta**: o resultado do `Movielist.csv` da raiz é exatamente o mostrado acima. Esses testes leem o arquivo real e ignoram um `CSV_FILE_PATH` que tenha ficado no terminal; se o arquivo for alterado, eles acusam.
- **Outros datasets**: empates em `min` e em `max`, produtor com três ou mais prêmios, mesmo produtor repetido em um empate, um único intervalo, nenhum intervalo, dois prêmios no mesmo ano, desempate por nome, grafias de nomes (espaçamento e caixa), separadores de produtores e variações do campo `winner`.
- **Dados sujos**: ano inválido, título ausente, campos a mais, aspa desbalanceada que engole linhas, filme repetido em qualquer ordem, BOM, finais de linha misturados (CRLF, LF e CR), linhas em branco, cabeçalho com outra caixa, aspas no meio de um campo e linhas sem os últimos campos.
- **Contrato HTTP**: `/health`, `HEAD`, `404`, `405` com `Allow` e `500`, além da troca de dataset por `CSV_FILE_PATH`.

Checagem de tipos: `npm run typecheck`.

## Regras de negócio

A especificação avisa que outros conjuntos de dados serão usados na avaliação. Estas são as regras que definem o resultado para qualquer entrada:

1. **Prêmio = filme vencedor × produtor.** Cada coprodutor de um filme vencedor recebe o prêmio. Produtores são separados por `,`, ` and ` ou `, and `.
2. **Somente prêmios consecutivos.** Para um produtor que venceu em 2000, 2003 e 2010, os intervalos são 3 e 7; nunca 10.
3. **Empates retornam todos os registros.** Todo intervalo igual ao mínimo entra em `min` e todo intervalo igual ao máximo entra em `max`. O mesmo produtor pode aparecer mais de uma vez.
4. **Um único intervalo** no dataset aparece em `min` e em `max`.
5. **Ordem determinística:** `previousWin`, depois `followingWin`, depois nome do produtor.
6. **Dois filmes vencedores do mesmo produtor no mesmo ano contam como dois prêmios**, com intervalo `0`. É a leitura literal de "obteve dois prêmios mais rápido".
7. **Nomes são comparados de forma exata**, depois de normalizados os espaços repetidos. `Michael DeLuca` e `Michael De Luca` são tratados como produtores diferentes, assim como nomes que diferem só em maiúsculas e minúsculas; aproximar grafias poderia fundir pessoas distintas.
8. **Filme repetido é fundido, nunca duplicado.** `UNIQUE (year, title)` identifica o filme: uma linha que repete o ano e o título de outra (comparados depois de normalizados os espaços) é o mesmo filme listado de novo. Os produtores das duas linhas são unidos e o filme é vencedor se alguma delas disser `yes`, de modo que o resultado não depende da ordem das linhas. Premissa: um mesmo filme não vence duas vezes a mesma categoria no mesmo ano, então a repetição nunca vira um segundo prêmio.
9. **Linha válida** tem ano numérico (até 4 dígitos) e título. Não tem mais campos que o cabeçalho, porque um `;` sem aspas dentro de um valor desloca as colunas seguintes, nem quebra de linha dentro de um campo, sinal de aspa desbalanceada. O campo `winner` é vencedor quando vale `yes`, ignorando caixa e espaços. Linhas inválidas são descartadas sem derrubar a carga.

## Arquitetura

Monólito modular com CQRS interno: escrita (ETL) e leitura (serving) são módulos separados que só se comunicam pelo banco.

```text
src/
├── config/env.ts                 # PORT e CSV_FILE_PATH
├── database/database.ts          # conexão :memory: e DDL (tabelas normalizadas e índice)
├── modules/
│   ├── ingestion/                # Write — micro-ETL do startup (Bronze → Silver)
│   │   ├── csvStreamReader.ts    #   leitura do CSV em stream
│   │   ├── producerNormalizer.ts #   "A, B and C" → ["A", "B", "C"]
│   │   └── ingestionService.ts   #   validação, fusão de repetidos e carga em uma transação
│   └── metrics/                  # Read — camada Gold, sem contato com o CSV
│       ├── metricsRepository.ts  #   SQL analítico com window functions
│       ├── metricsService.ts     #   formato da resposta
│       └── metricsRoutes.ts      #   rotas HTTP
├── app.ts                        # buildApp({ csvPath }): cada instância cria seu próprio banco
└── server.ts                     # entrypoint HTTP
tests/integration/                # somente testes de integração
```

| Camada | Onde | Conteúdo |
|---|---|---|
| Bronze | arquivo CSV | dado bruto, lido em stream |
| Silver | `movies`, `producers`, `movie_producers` | dado validado, tipado (tabelas `STRICT`) e normalizado |
| Gold | consulta em `metricsRepository.ts` | intervalos entre prêmios consecutivos, calculados com `LAG` |

O cálculo é feito no banco, em uma única consulta: `LAG(year) OVER (PARTITION BY producer ORDER BY year, id)` gera os intervalos consecutivos e `MIN`/`MAX OVER ()` marcam os extremos, o que resolve empates sem lógica adicional na aplicação. Um índice parcial em `movies (year) WHERE winner = 1` cobre a leitura dos vencedores.

A tabela `ingestion_runs` registra cada carga. É por ela que o `/health` enxerga o ETL, e por isso uma resposta saudável também comprova que o banco está respondendo.

## Uso de IA

O registro detalhado de prompts, decisões técnicas, validações executadas e skills utilizadas encontra-se em [AI_INTERACTIONS.md](AI_INTERACTIONS.md). As diretrizes para agentes e revisão arquitetural ficam em [AGENTS.md](AGENTS.md) e [.claude/agents/architecture-reviewer.md](.claude/agents/architecture-reviewer.md).
