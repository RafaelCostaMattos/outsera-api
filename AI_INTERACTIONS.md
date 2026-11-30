# Registro de interações com IA

Este arquivo atende ao item 5 da especificação: registro de uso de agentes de IA no desenvolvimento.

| | |
|---|---|
| Ferramenta | Claude Code (extensão VS Code) |
| Data | 29/11/2026 |
| Fluxo | uma sessão em duas etapas: planejamento (plan mode) → revisão humana do plano → implementação test-first → verificação; depois, auditoria final (seção 8) |

**Papel humano:** definiu a arquitetura e as restrições no prompt, corrigiu o alvo de Node durante o planejamento, revisou o plano e exigiu ajustes antes de aprová-lo; exigiu uma auditoria independente e instruções de IA interoperáveis entre ferramentas.

**Papel do agente:** leu o edital e o dataset, prototipou e validou o SQL antes de planejar, implementou em ciclos red → green, executou as validações abaixo e registrou o que errou pelo caminho (seção 6); na auditoria final, verificou a instalação em outros sistemas, submeteu o projeto a subagentes independentes de auditoria e de revisão arquitetural e corrigiu o que encontraram (seção 8).

## 1. Prompts

### 1.1 Prompt inicial

O texto chegou ao agente truncado logo após a árvore de pastas (o bloco de código ficou aberto), e o agente apontou isso no plano. `[…]` marca um trecho omitido.

````markdown
Atue como um Staff Backend & Data Engineer especialista em Node.js, TypeScript e SQL Analítico. Preciso desenvolver uma API RESTful […] (Golden Raspberry Awards - Pior Filme), seguindo rigorosamente os requisitos funcionais e não funcionais abaixo.

### 1. Regras Estritas do Edital (CRITÉRIOS ELIMINATÓRIOS — ATENÇÃO MÁXIMA)
1. **Inicialização Automática + SGBD Embarcado em Memória:** Ao iniciar a aplicação, ela DEVE ler automaticamente o arquivo CSV (`Movielist.csv`, separado por `;` com colunas `year;title;studios;producers;winner`) e inserir os dados em um banco SQLite **100% em memória (`:memory:`)** usando `better-sqlite3`. Nenhuma instalação externa deve ser necessária. O caminho do CSV deve ser configurável via parâmetro na factory do app e variável de ambiente `CSV_FILE_PATH` (com fallback para `./Movielist.csv`), permitindo que o avaliador ou os testes de integração injetem outros datasets facilmente.
2. **Maturidade de Richardson Nível 2:** Use recursos REST no plural, verbos HTTP corretos, headers `Content-Type: application/json` e status codes semânticos (`200 OK`, `404 Not Found` padronizado para rotas inexistentes, `405 Method Not Allowed` quando aplicável e `500` via error handler global).
   - Endpoint principal obrigatório: `GET /producers/awards-intervals` (exponha também um alias ou prefixo limpo se desejar, mas garanta que `GET /producers/awards-intervals` funcione perfeitamente e esteja documentado em destaque no README).
   - Endpoint auxiliar de observabilidade REST: `GET /health` retornando status `200 OK` com as métricas da última carga do ETL em memória (`status`, `rowsRead`, `validMoviesInserted`, `distinctProducers`, `ingestionDurationMs`), demonstrando cultura de Data Observability sem quebrar nenhum requisito.
3. **REGRA CRÍTICA DE TESTES (PROIBIDO TESTES UNITÁRIOS):** O edital exige literalmente: *"Devem ser implementados SOMENTE testes de integração. Eles devem garantir que os dados obtidos estão de acordo com os dados fornecidos na proposta"*. **NÃO crie nenhum arquivo de teste unitário** (não teste funções de split, regex ou repositórios isoladamente). 100% dos testes devem subir uma instância real da aplicação com SQLite `:memory:` e realizar requisições HTTP reais via `supertest` + `vitest`.
4. **Registro Obrigatório de Interações com IA:** O edital exige no repositório o histórico/registro de uso de agentes de IA. Crie e mantenha atualizado o arquivo `AI_INTERACTIONS.md` na raiz registrando este prompt estruturado, as decisões técnicas tomadas em conjunto, validações executadas e skills/ferramentas utilizadas pelo Claude Code, além de um `CLAUDE.md` conciso com comandos de build/test.

### 2. Arquitetura: Monólito Modular com CQRS Interno (Ingestão vs. Métricas)
Para demonstrar maturidade de Engenharia de Dados mantendo um único processo em memória conforme exigido pelo edital, estruture o código desacoplando **Write/ETL** de **Read/Serving**:

```text
src/
├── config/               # Variáveis de ambiente e constantes
├── database/             # Conexão SQLite :memory:, DDL das tabelas normalizadas e índices
├── modules/
│   ├── ingestion/        # Contexto de Write (Micro-ETL no Startup: Bronze -> Silver)
│   │   ├── csvStreamReader.ts
│   │   ├── producerNormalizer.ts
│   │   └── ingestionService.ts
│   └── metrics/          # Contexto de Read/Serving (Camada Gold Analítica - Zero contato com CSV)
│       ├── metricsRepository.ts
│       ├── metricsService.ts
│       └── metricsRoutes.ts
├── app.ts                # Factory buildApp({ csvPath }) isolada (cada instância cria seu próprio DB :memory:)
└── server.ts             # Entrypoint HTTP
tests/
└── integration/          # SOMENTE testes de integração HTTP ponta a ponta
````

### 1.2 Revisão do plano: aprovação com ajustes

Trechos da mensagem de revisão:

> O plano está excelente e muito bem fundamentado.
>
> 1. Compatibilidade segura de Node para o avaliador: use o Node 26 LTS como padrão (.nvmrc = 26), mas no package.json defina "engines": { "node": ">=22.18.0" } (já que o type stripping nativo de .ts também roda nativamente no Node 22.18+ e 24 LTS caso a máquina do avaliador não esteja no 26 ainda). Destaque no README que foi desenvolvido/validado em Node 26 LTS e é compatível com Node >= 22.18.
>
> 2. Determinismo estrito no SQL Analítico: na CTE `gaps`, use `ORDER BY m.year ASC, m.id ASC` dentro do `LAG(...)`, e no ` SELECT` final use `ORDER BY i.previousWin ASC, i.followingWin ASC, p.name ASC`.
>
> 3. Documentação da deduplicação no README: inclua nas Regras de Negócio a premissa da constraint `UNIQUE (year, title)` (proteção de idempotência contra linhas duplicadas acidentais no CSV, dado que um mesmo filme não vence duas vezes a mesma categoria no mesmo ano).
>
> Aprovado! Pode executar todo o plano até a verificação final.

### 1.3 Auditoria de segurança e governança

Trechos do prompt:

> […] faça esta verificação final de segurança e governança:
>
> 1. Verificação crítica multi-plataforma do `.npmrc` (`ignore-scripts=true`): Confirme dentro de `node_modules/better-sqlite3` se os binários nativos `.node` de TODAS as plataformas (Linux x64/arm64, macOS x64/arm64 e Windows x64) já vêm pré-empacotados dentro do pacote npm sem depender de `install` script. Se `ignore-scripts=true` quebrar a instalação em um sistema operacional diferente do meu (ex: avaliador rodando Linux ou Windows), corrija a estratégia imediatamente para garantir que `npm install` […] funcionem em qualquer SO sem exigir compilador C++.
>
> 2. Crie e execute o subagente […] (tools: Read, Grep, Glob, Bash) para fazer um code review independente validando:
> - Zero testes unitários no projeto (100% integração HTTP).
> - Isolamento estrito CQRS (`metrics` nunca importa `ingestion` nem lê CSV).
> - `EXPLAIN QUERY PLAN` da query analítica e determinismo dos resultados.
> - Qualidade do `README.md` […] e atualização final do `AI_INTERACTIONS.md` documentando esta auditoria.

### 1.4 Instruções de IA interoperáveis e revisão arquitetural

Trechos do prompt:

> Quero tornar as instruções de IA deste repositório interoperáveis entre diferentes ferramentas (Cursor, Codex, Copilot, Gemini, etc.) sem perder os recursos nativos do Claude Code, além de realizar uma revisão arquitetural final […]:
>
> 1. **Padrão Aberto `AGENTS.md` + Ponte `@AGENTS.md`:**
>    - Mova todo o conteúdo atual do `CLAUDE.md` para um novo arquivo `AGENTS.md` na raiz […].
>    - Substitua o conteúdo de `CLAUDE.md` por apenas `@AGENTS.md` (usando o recurso nativo de importação do Claude Code para evitar duplicação de texto e problemas de symlink no Windows).
>
> 2. **Subagente Especialista de Code Review (`.claude/agents/architecture-reviewer.md`):**
>    - Crie o subagente somente-leitura `.claude/agents/architecture-reviewer.md` com frontmatter YAML (`name: architecture-reviewer`, `description`, `tools: Read, Grep, Glob, Bash` — proibido criar, editar arquivos ou gerar scripts de teste).
>    - O prompt do subagente deve auditar friamente: (a) conformidade estrita de zero testes unitários (100% integração via HTTP em `tests/integration/`), (b) isolamento CQRS in-process (`metrics` nunca importa `ingestion` nem acessa CSV), (c) determinismo do SQL analítico e uso do índice parcial no `EXPLAIN QUERY PLAN`, e (d) segurança multi-plataforma da instalação ([…] `better-sqlite3` em Linux, macOS e Windows).
>    - Adicione uma linha concisa na seção de Arquitetura do `AGENTS.md` apontando para `.claude/agents/architecture-reviewer.md`, permitindo que outras IAs também localizem e reutilizem esse checklist de revisão.
>
> 3. **Execução e Registro Obrigatório:**
>    - Invoque o subagente `architecture-reviewer` agora para auditar o projeto completo e valide `npm run typecheck` e `npm test`.
>    - Atualize o `AI_INTERACTIONS.md` e a seção de IA do `README.md` documentando brevemente essa decisão de interoperabilidade (`AGENTS.md` + subagente isolado de revisão).

## 2. Skills, plugins e ferramentas

| Recurso | Uso nesta sessão |
|---|---|
| Plan mode (Claude Code) | Somente leitura até a aprovação: leitura do edital e do CSV, protótipos em memória, consulta de versões. O plano foi reenviado para aprovação após os ajustes de 1.2. |
| Skill `mattpocock-skills:tdd` | Guiou a implementação: seam único na interface HTTP, fatias verticais red → green, valores esperados vindos de fonte independente (literais calculados à mão). |
| Skill `mattpocock-skills:writing-for-agents` | Usada para escrever as instruções de agente (`AGENTS.md`) e as definições dos subagentes: só o que o agente não descobre olhando o repositório, regras em forma positiva. |
| Skill `postman:api-engineer` | Consultada no planejamento. Coleção Postman e OpenAPI foram recusadas como fora de escopo: o contrato já é fixado pelo edital, que pede somente testes de integração. |
| Plugin `ponytail` | Modo "menor mudança que resolve": sem abstrações, dependências ou opções que ninguém pediu (lista em 4.2). |
| Plugin `claude-mem` | Lista de tarefas da sessão. |
| Subagente `architecture-reviewer` | Revisão independente e somente leitura: testes só de integração, isolamento CQRS, SQL analítico, instalação multiplataforma, documentação e higiene do repositório. Definido em `.claude/agents/architecture-reviewer.md` (seção 8). |
| Ferramentas | `Read` (edital e CSV), `Bash` (`node`, `npm`, `nvm`, `curl`, `perl`, `docker`), `Write`/`Edit`. |

## 3. Como a sessão transcorreu

1. **Leitura** do edital e do `Movielist.csv` (206 registros).
2. **Protótipo antes do plano**: schema, separação de produtores e SQL com `LAG` executados em um SQLite em memória (`node:sqlite`) sobre o CSV real e sobre oito datasets de borda, para que o plano já chegasse com resultados comprovados.
3. **Pesquisa de versões** no registro npm e no `nodejs.org`. Como várias versões principais são posteriores ao conhecimento do modelo (better-sqlite3 13, vitest 5, TypeScript 7), o agente leu changelogs, o conteúdo do tarball e os tipos instalados em vez de confiar na memória.
4. **Plano** escrito e submetido; revisão humana com ajustes (1.2); SQL revalidado com a nova ordenação; plano aprovado.
5. **Implementação test-first**, uma fatia por vez (seção 5.2).
6. **Verificação** em servidor real, em quatro versões de Node e em cópia limpa, inclusive simulando uma máquina sem toolchain (seção 5).

## 4. Decisões técnicas

### 4.1 Tomadas

| Decisão | Motivo | Origem |
|---|---|---|
| Monólito modular com CQRS interno (`ingestion` × `metrics`) e camadas Bronze → Silver → Gold | Demonstrar a fronteira Write/Read mantendo um único processo em memória | humano (prompt) |
| SQLite `:memory:` com `better-sqlite3`; `supertest` + `vitest`; somente testes de integração | Requisitos do edital | humano (prompt) |
| Node 26 LTS como padrão, `engines >= 22.18.0` | Estável mais recente, sem excluir o avaliador em 22 ou 24 LTS | humano (planejamento e 1.2) |
| TypeScript executado nativamente pelo Node, sem build, sem `tsx` | Type stripping é estável no Node 26 e ativo sem flag desde 22.18; elimina `dist/` e configuração de build | agente |
| Express 5 | Framework que todo avaliador reconhece; par natural do supertest | agente |
| `csv-parse` em stream, com `pipeline` em vez de `.pipe()` | Parser maduro para aspas, BOM e CRLF; com `.pipe()` um arquivo inexistente deixaria a leitura pendurada para sempre | agente |
| Cálculo dos intervalos em uma única consulta SQL (`LAG` + `MIN`/`MAX OVER ()`) | Empates e múltiplos intervalos resolvidos no banco, sem lógica imperativa | agente |
| `ORDER BY m.year, m.id` no `LAG` e `previousWin, followingWin, name` no resultado | Determinismo estrito | humano (1.2) |
| Índice parcial `movies (year) WHERE winner = 1` e nenhum outro | É o único que o plano de execução usa | agente |
| Tabela `ingestion_runs` como canal entre ETL e `/health` | Os dois contextos só se falam pelo banco, e o health passa a provar que o banco responde | agente |
| `UNIQUE (year, title)`: filme repetido é fundido ao já carregado | Carga idempotente contra linhas repetidas, sem depender da ordem do arquivo. A fusão substituiu o descarte na auditoria (seção 8) | agente; premissa documentada a pedido do humano (1.2) |
| Linha inválida é descartada e registrada em log; arquivo inexistente ou cabeçalho inválido impede o startup | Um registro ruim não derruba a carga; um arquivo errado não deve subir uma API vazia sem aviso | agente |
| Dois prêmios no mesmo ano → intervalo `0`; nomes comparados de forma exata | Leitura literal do enunciado; evitar fundir pessoas distintas. Ambas sinalizadas como discutíveis no plano | agente, aceitas na revisão |
| `.npmrc` com `ignore-scripts=true` | Ver correção 3 da seção 6 | agente (achado na verificação) |
| Instruções de IA em `AGENTS.md`, com o `CLAUDE.md` reduzido a `@AGENTS.md` | Padrão aberto lido por Cursor, Codex, Copilot e Gemini. A importação nativa do Claude Code mantém uma única fonte, sem duplicar texto e sem symlink, que falha no Windows | humano (1.4) |
| Um único subagente de revisão, isolado e somente leitura (`architecture-reviewer`) | Leitura sem o contexto de quem escreveu o código. A auditoria de QA e dados (1.3) e a revisão arquitetural (1.4) ficam em um só checklist, apontado pelo `AGENTS.md` para que outras ferramentas o reutilizem | humano (1.3 e 1.4) |

### 4.2 Deixadas de fora de propósito

`GET /movies`, alias `/api/v1`, Dockerfile, CI, ESLint/Prettier, OpenAPI e coleção Postman, normalização de estúdios, script `dev`, cache do resultado, graceful shutdown e `&` como separador de produtores. Nenhum é pedido pelo edital.

## 5. Validações executadas

Estas são as validações da implementação. A auditoria final alterou a suíte (25 testes) e as mensagens de falha no startup; as validações dela estão na seção 8.

### 5.1 Protótipo anterior ao plano

SQLite em memória carregado com o CSV real: `min` = Joel Silver (1, 1990→1991), `max` = Matthew Vaughn (13, 2002→2015); 206 linhas lidas, 206 filmes, 359 produtores distintos, 42 vencedores. Produtores com mais de um prêmio: Bo Derek (1984, 1990), Buzz Feitshans (1985, 1994), Joel Silver (1990, 1991) e Matthew Vaughn (2002, 2015).

Peculiaridades encontradas no dataset, nenhuma com efeito no resultado: `Brian Robbinsand Sharla Sumpter Bridgett` (falta um espaço; fica como um nome), `Sid and Marty Krofft` (é separado em dois) e `Michael DeLuca` × `Michael De Luca`.

### 5.2 Ciclos red → green

| Fatia | Vermelho observado | Verde após |
|---|---|---|
| Dataset da proposta | `src/app.ts` inexistente | banco, ingestão, SQL e rota |
| Empates, três prêmios, produtor repetido, intervalo único, nenhum intervalo, mesmo ano | nasceram verdes | validados por mutação (5.3) |
| Separadores e variações de `winner` | `YES` e ` yes ` não contavam como vitória | normalização do campo |
| Dados sujos | `NOT NULL constraint failed: movies.year` | validação, `UNIQUE`, `ingestion_runs`, `/health` |
| Formato do arquivo | `Invalid Closing Quote` em um título com aspas | opções do parser e normalização do cabeçalho |
| Contrato HTTP | 8 testes vermelhos (404 e 405 em HTML, sem 500 padronizado, env ignorada) | 404, 405, error handler e `loadConfig` |

### 5.3 Testes que nasceram verdes: prova por mutação

Cada regra foi quebrada temporariamente no código para confirmar que algum teste falha.

| Mutação | Testes que falharam |
|---|---|
| Intervalo medido a partir do primeiro prêmio, e não do anterior | três prêmios; produtor repetido |
| Só o primeiro registro de um empate | empates; produtor repetido |
| Prêmios no mesmo ano ignorados | mesmo ano |
| `max` nunca repete o `min` | intervalo único |
| Produtores não separados por `and` | dataset da proposta |
| Indicados contados como vencedores | nenhum intervalo; dataset da proposta |

### 5.4 Suíte ao fim da implementação

```text
$ npm test
 Test Files  2 passed (2)
      Tests  20 passed (20)

$ npm run typecheck
(sem erros)
```

### 5.5 Servidor real (`npm start`, Node 26.13.1)

```text
GET /producers/awards-intervals  → 200 application/json
  {"min":[{"producer":"Joel Silver","interval":1,"previousWin":1990,"followingWin":1991}],
   "max":[{"producer":"Matthew Vaughn","interval":13,"previousWin":2002,"followingWin":2015}]}
GET /health                      → 200 {"status":"ok","rowsRead":206,"validMoviesInserted":206,"distinctProducers":359,"ingestionDurationMs":14.06}
GET /nope                        → 404 {"error":"Not Found","message":"Route GET /nope not found"}
POST /producers/awards-intervals → 405, Allow: GET, HEAD
DELETE /health                   → 405, Allow: GET, HEAD
HEAD /producers/awards-intervals → 200, sem corpo
GET /%E0%A4%A (URL malformada)   → 404
```

Startup com dados inválidos (mensagens no formato final, ajustado na auditoria da seção 8):

```text
CSV_FILE_PATH=nao-existe.csv npm start
  Startup failed: ENOENT: no such file or directory, open 'nao-existe.csv' (dataset: nao-existe.csv)
  exit=1
CSV com cabeçalho "ano;titulo;estudios"
  Startup failed: invalid CSV header, missing column(s): year, title, producers, winner (dataset: ...)
  exit=1
CSV vazio (0 bytes)
  sobe normalmente; {"min":[],"max":[]} e rowsRead 0
CSV_FILE_PATH=tests/integration/fixtures/alternative-dataset.csv
  min Producer 2 (1, 2008→2009); max Producer 1 (99, 1900→1999)
```

### 5.6 Plano de execução no better-sqlite3 real (SQLite 3.54.1)

Plano literal, com o dataset da proposta:

```text
CO-ROUTINE intervals
  CO-ROUTINE (subquery-4)
    CO-ROUTINE gaps
      CO-ROUTINE (subquery-5)
        SCAN m USING COVERING INDEX idx_movies_winner_year
        SEARCH mp USING PRIMARY KEY (movie_id=?)
        USE TEMP B-TREE FOR ORDER BY
      SCAN (subquery-5)
    SCAN gaps
  SCAN (subquery-4)
SCAN i
SEARCH p USING INTEGER PRIMARY KEY (rowid=?)
USE TEMP B-TREE FOR ORDER BY
```

Nenhuma tabela é varrida inteira: `movies` é lida pelo índice parcial (42 vencedores), `movie_producers` e `producers` por chave. As duas ordenações em B-tree temporária são a da janela do `LAG` (98 linhas de vencedor × produtor) e a do `ORDER BY` final (as linhas de `min` e `max`). A primeira versão deste registro mostrava só as três linhas de acesso a tabelas; a auditoria da seção 8 apontou a omissão.

### 5.7 Compatibilidade de Node

`npm test` (20 testes) e `npm start` com requisição real, sem warnings:

| Node | Resultado |
|---|---|
| 26.13.1 (padrão) | passou |
| 24.15.0 | passou |
| 22.18.0 (piso declarado) | passou |
| 25.9.0 | passou |

### 5.8 Simulação do avaliador

Cópia limpa do projeto, sem `node_modules`: instalação limpa pelo lockfile → `npm run typecheck` → `npm test` → `npm start`:

| Ambiente | Resultado |
|---|---|
| Node 26.13.1 e 22.18.0, máquina com toolchain | passou |
| Node 26.13.1, `PATH` sem Python, `make` e compilador, **sem** `.npmrc` | a instalação **falhou** (ver correção 3 abaixo) |
| Node 26.13.1 e 22.18.0, `PATH` sem Python, `make` e compilador, **com** `.npmrc` | passou |

## 6. Correções de rota

O que o agente errou ou descobriu durante a execução, e como foi resolvido.

1. **Default do nvm.** O plano dizia que instalar o Node 26 não mudaria o default global. O alias default da máquina é `node` (a versão instalada mais recente), então novos terminais passaram a abrir no 26.13.1. Informado ao autor.
2. **Primeira instalação no Node errado.** O shell da ferramenta continuou no Node 25.9, e o npm escolheu o vitest 4 por causa do `engines` do vitest 5. A instalação foi refeita explicitamente no Node 26.
3. **"Nenhum compilador necessário" não era verdade com lockfile.** O plano afirmava que o better-sqlite3 13 não tinha script de instalação. Na instalação a partir do lockfile, porém, o npm executa um `node-gyp rebuild` implícito (o pacote contém `binding.gyp`). Ele não compila nada quando há binário embutido, mas exige Python e toolchain para rodar, e a instalação falhou no ambiente simulado sem essas ferramentas. Isso violaria o requisito "nenhuma instalação externa". Corrigido com `ignore-scripts=true` no `.npmrc` do projeto e revalidado em cópia limpa.
4. **Código morto removido.** O plano previa repassar erros 4xx do Express no error handler. Sem body parser e sem parâmetros de rota não há como produzi-los (URL malformada resulta em 404), então o handler ficou só com o 500.
5. **Mensagem de falha no startup.** A primeira versão derrubava o processo com o dump de exceção não capturada do Node. Passou a imprimir uma linha legível e sair com código 1.
6. **Testes além do plano.** O plano listava 12 cenários; a implementação terminou com 20 testes, com dois acréscimos: tolerância de formato do arquivo (BOM, CRLF, aspas, linha curta) e `HEAD`. A auditoria final levou a suíte a 25 (seção 8).

## 7. Limites conhecidos

- Executado em macOS arm64 e, em contêineres sem compilador, em Linux x64 e arm64 com glibc e com musl (8.1). **Windows não foi executado**: a instalação foi simulada a partir do lockfile e os binários foram conferidos.
- Em Linux com glibc anterior à 2.34 (Debian 11, Ubuntu 20.04, RHEL 8) a instalação passa, mas o binário embutido não carrega e a aplicação não sobe. Nesses sistemas, e nas plataformas sem binário embutido, o módulo nativo precisaria ser compilado; esse caminho não foi validado.
- Um campo que começa com aspas segue a regra de CSV e vai até a aspa de fechamento. Se ela só aparecer linhas depois, o registro inteiro, com as linhas que engoliu, é descartado com aviso; se nunca aparecer, a aplicação não sobe.
- Com npm 10 (Node 22), `npm install` reescreve o `package-lock.json`: remove os campos `libc`, sem efeito sobre a instalação nem sobre os testes.
- O `engines` (`>=22.18.0`) também aceita Node 23.0 a 23.5, que não executam TypeScript sem flag. A linha 23 já não tem suporte.
- As duas decisões marcadas como discutíveis (intervalo `0` no mesmo ano e comparação exata de nomes) são interpretações do enunciado, documentadas no README.

## 8. Auditoria final

Execução dos pedidos 1.3 e 1.4.

### 8.1 Instalação em outros sistemas (`.npmrc` com `ignore-scripts=true`)

O que há no pacote instalado (`better-sqlite3` 13.2.0):

- nenhum script `install`, `preinstall` ou `postinstall`, e `"gypfile": false`;
- oito binários em `prebuilds/`: `darwin`, `linux`, `linuxmusl` e `win32`, cada um em `x64` e `arm64` (formatos conferidos com `file`: Mach-O, ELF e PE32+);
- o binário é escolhido em tempo de execução por plataforma, arquitetura e libc (`lib/binding.js`) e usa só a Node-API, então o mesmo arquivo serve a todas as versões do Node;
- no lockfile, além do próprio better-sqlite3 (o script implícito que o `.npmrc` desliga), só o `fsevents` (opcional, só macOS) tem script de instalação, e os pacotes por plataforma de `rolldown`, `lightningcss` e do TypeScript nativo estão registrados para Linux, macOS e Windows.

Execução em contêineres Linux sem Python, `make` nem compilador, a partir de uma cópia limpa (instalação limpa pelo lockfile → `npm run typecheck` → `npm test` → `npm start` com requisições reais):

| Imagem | Plataforma | libc | Resultado |
|---|---|---|---|
| `node:26-slim` | linux/arm64 | glibc 2.41 | passou |
| `node:26-slim` | linux/amd64 (emulado) | glibc 2.41 | passou |
| `node:26-alpine` | linux/arm64 | musl | passou |
| `node:26-alpine` | linux/amd64 (emulado) | musl | passou |
| `node:22.18.0-slim` | linux/amd64 (emulado) | glibc 2.36 | passou |
| `node:22.18.0-bullseye-slim` | linux/arm64 | glibc 2.31 | instalação e typecheck passam; testes e servidor falham: ``version `GLIBC_2.33' not found`` |

Depois das correções de 8.3, a árvore foi reexecutada em `node:26-slim` (amd64), `node:26-alpine` (arm64) e `node:22.18.0-slim` (amd64, npm 10.9.3): passou nas três.

Com os scripts de instalação ligados (`--ignore-scripts=false`) no mesmo contêiner sem compilador:

```text
npm install  exit=1   npm error command sh -c node-gyp rebuild
```

É o `.npmrc`, portanto, que permite instalar sem compilador. Ele foi mantido.

O `npm install`, comando indicado no README, também foi executado nesses contêineres, seguido dos testes: em `node:26-slim` (npm 11.20.0) o lockfile ficou intacto; em `node:22.18.0-slim` (npm 10.9.3) ele foi regravado sem os campos `libc`. Os testes passaram nos dois.

Windows não foi executado. A instalação foi simulada a partir do lockfile (opções `--os=win32 --cpu=x64`, `exit=0`): chegam o `prebuilds/win32-x64.node` do better-sqlite3, o `tsc.exe` e os binários de `rolldown`, `lightningcss` e `napi-windows-process-start-time`, todos PE32+ x86-64 e sem dependência das DLLs do Visual C++.

Achados desta etapa:

1. **Piso de glibc.** Os binários Linux do better-sqlite3 exigem glibc ≥ 2.34 (`GLIBC_2.34` e `GLIBCXX_3.4.29` nos símbolos). Em Debian 11, Ubuntu 20.04 e RHEL 8 a instalação passa e a aplicação não sobe, com ou sem o `.npmrc`. O piso foi documentado no README. Cobrir esses sistemas sem compilador exigiria trocar o better-sqlite3, pedido no prompt, pelo `node:sqlite`; a decisão ficou com o autor.
2. **Lockfile instável.** A primeira instalação limpa a partir do lockfile acrescentava `"hasInstallScript": true` à entrada do better-sqlite3, e quem clonasse o repositório ficaria com o arquivo modificado logo após `npm install`. O lockfile foi regravado nesse estado estável (uma linha) e revalidado nos contêineres. Com npm 10 o `npm install` ainda remove os campos `libc`, sem efeito sobre a instalação (seção 7).
3. **Mensagem de falha no startup.** O prefixo culpava o dataset por qualquer erro, inclusive o de glibc. O formato passou a ser `Startup failed: <motivo> (dataset: <arquivo>)`.

### 8.2 Subagente de revisão (`architecture-reviewer`)

Definido em `.claude/agents/architecture-reviewer.md`, com as ferramentas Read, Grep, Glob e Bash, e somente leitura. O checklist tem seis itens: somente testes de integração, isolamento CQRS, plano e determinismo do SQL analítico, instalação multiplataforma, documentação e higiene do repositório público. Ele reúne a auditoria de QA e dados pedida em 1.3 e a revisão arquitetural pedida em 1.4, que nasceram como duas definições e foram unificadas em um único arquivo, para não manter dois subagentes com a mesma responsabilidade. A definição de auditoria podia gravar scripts e datasets temporários fora do repositório; a unificada não cria arquivo algum.

O Claude Code só registra um subagente novo depois de recarregar as definições. Por isso a primeira execução, a auditoria de QA e dados, foi feita por um subagente genérico instruído a ler a definição e segui-la, com as mesmas ferramentas e sem receber nenhuma conclusão prévia. Durou 26 minutos e 76 chamadas de ferramenta.

Veredito: **aprovado com ressalvas**, sem achado bloqueante.

O que o auditor confirmou por execução:

- **Somente testes de integração.** Os únicos arquivos de teste estão em `tests/integration/`, importam da aplicação apenas `buildApp` e não usam `vi.mock`. Em 25 execuções seguidas e 10 com ordem embaralhada não houve falha.
- **Isolamento CQRS.** No grafo de módulos carregados em tempo de execução, `metrics` importa só `express`, e `ingestion` só `csv-parse`, `node:fs` e `node:stream`.
- **Determinismo.** 200 requisições seguidas devolveram um único corpo. Seis datasets de empate, com as linhas permutadas em até 720 ordens, devolveram um corpo cada.
- **Resultado.** A resposta do dataset da proposta é idêntica, byte a byte, a um recálculo em Python feito sem SQL e sem código do projeto.
- **Higiene.** Nenhum segredo, caminho local ou e-mail entre os arquivos do repositório.

Achados e destino:

| # | Severidade | Achado | Destino |
|---|---|---|---|
| A1 | importante | Os dois testes do dataset da proposta falhavam se `CSV_FILE_PATH` ficasse definido no terminal | Corrigido: os testes neutralizam a variável. O README avisa que trocar o `Movielist.csv` da raiz faz esses testes falharem de propósito |
| A2 | importante | Duas linhas com mesmo ano e título, mas produtores ou `winner` diferentes: a segunda era descartada e a resposta dependia da ordem do CSV | Corrigido: a linha repetida é fundida ao filme (união dos produtores; vencedor se alguma disser `yes`). Regra 8 do README reescrita |
| A3 | importante | Este registro contradizia o código: Linux "não testado", mensagem antiga de startup, plano de execução resumido em três linhas | Corrigido em 5.5, 5.6 e 7 |
| A4 | menor | Linha com um `;` a mais era aceita com as colunas deslocadas; arquivo com finais de linha misturados perdia linhas em silêncio | Corrigido: linha com mais campos que o cabeçalho é descartada e registrada; CRLF, LF e CR valem no mesmo arquivo. Os resíduos apontados na reauditoria foram corrigidos em 8.4 |
| A5 | menor | Três testes observam também `console.warn` ou `console.error`, e o teste do 500 fecha o banco por `app.locals.db` | Mantido: continuam sendo testes de integração por HTTP, e sem esse acesso não há como provocar o 500 |
| A6 | menor | Quatro regras documentadas não tinham teste (quatro mutações sobreviviam) | Corrigido: três testes novos (8.3) |
| A7 | menor | `npm install` reescreve o lockfile com npm 10 | Mantido e documentado (seção 7): a reescrita só remove os campos `libc` |
| A8 | menor | Aviso `EBADENGINE` do vitest em Node 23 e 25 | Documentado no README |
| A9 | menor | Promessas do README mais fortes que o comportamento: arquivo vazio, porta ocupada, "todas as respostas são `application/json`" | README ajustado; porta ocupada passou a sair em uma linha legível |

Do mesmo relatório vieram `.env` e `.claude/settings.local.json` no `.gitignore` e a nova tentativa (`maxRetries`) na limpeza do diretório temporário dos testes, pensando no Windows.

### 8.3 Correções

| Fatia | Vermelho observado | Verde após |
|---|---|---|
| `CSV_FILE_PATH` no terminal | `npm test` com a variável definida: 2 testes falham | `vi.stubEnv('CSV_FILE_PATH', '')` antes de cada teste |
| Filme repetido | teste novo falha: só um dos dois intervalos aparece, conforme a ordem das linhas | no conflito de `(year, title)`, `winner = MAX(winner, ?)` e vínculo dos produtores |
| Finais de linha misturados | `{ "min": [], "max": [] }` | `record_delimiter` explícito no leitor |
| Campos a mais | `validMoviesInserted` 3 em vez de 2 | coluna sentinela no leitor e descarte no serviço |

Os testes que nasceram verdes foram provados por mutação, aplicada em cópia de rascunho:

| Mutação | Teste que falhou |
|---|---|
| Desempate final por nome invertido | `orders producers tied on both years by name` |
| Nomes sem distinção de maiúsculas e minúsculas | `treats names that differ only in spacing as one producer, and in letter case as two` |
| Nomes sem colapso de espaços | o mesmo |
| Ano com qualquer número de dígitos | `discards invalid rows and absorbs a repeated one, logging each, without distorting the result` |

### 8.4 Reauditoria das correções

Executada pelo subagente já registrado, com escopo reduzido: o estado de cada achado na árvore corrigida e as regressões que as correções pudessem ter introduzido. Durou 26 minutos e 59 chamadas de ferramenta. Veredito: **aprovado com ressalvas**, sem achado bloqueante.

- **Resolvidos:** A1, A2, A6, A8 e A9. Para A2, as linhas foram permutadas em até 720 ordens e cada dataset devolveu um único corpo.
- **Aceito:** A5.
- **Resolvidos em parte:** A4 e A7, que deram origem aos achados 1 a 3 abaixo.

| # | Achado (todos menores) | Destino |
|---|---|---|
| 1 | Uma aspa de abertura fechada por outra aspa linhas adiante engolia as linhas intermediárias em silêncio, e a resposta saía errada | Corrigido: registro com quebra de linha dentro de um campo é descartado e registrado |
| 2 | Um `;` a mais em linha não vencedora passava, porque o campo excedente fica vazio | Corrigido: qualquer campo além do cabeçalho descarta a linha |
| 3 | Com npm 10, `npm install` ainda reescreve o lockfile (campos `libc`) | Mantido e documentado (seção 7) |
| 4 | `PORT` fora do intervalo válido gerava dump de exceção | Corrigido: sai em uma linha |
| 5 | Títulos eram comparados byte a byte: um espaço duplo criava um segundo filme | Corrigido: os espaços do título são normalizados antes da comparação |
| 6 | Três mutações sobreviviam: ano com exatamente quatro dígitos, título sem `trim` e campo excedente vazio tolerado | Corrigido: testes novos |

A segunda rodada de correções também foi red → green. Três testes ficaram vermelhos antes do código: `validMoviesInserted` 3 em vez de 2, um intervalo indevido (`Bob`, 1) e a fusão que não acontecia com o título espaçado. Depois, cinco mutações aplicadas em cópia de rascunho falharam, cada uma no teste esperado.

Estado final:

```text
$ npm run typecheck
(sem erros)

$ npm test
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

Os 25 testes e o `npm start` com requisição real passam em Node 22.18.0, 23.7.0, 24.15.0, 25.9.0 e 26.13.1 (na 23.7.0 o Node exibe o aviso de type stripping experimental).

Simulação do avaliador na árvore final, em macOS arm64: cópia limpa, `PATH` sem Python, `make` nem compilador, `npm install` → `npm run typecheck` → `npm test` → `npm start` com requisição real. Passou em Node 26.13.1 (npm 11.20.0, lockfile intacto) e em Node 22.18.0 (npm 10.9.3, lockfile regravado sem os campos `libc`).

Falhas de startup, todas em uma linha e com `exit=1`:

```text
Startup failed: ENOENT: no such file or directory, open 'nao-existe.csv' (dataset: nao-existe.csv)
Startup failed: invalid CSV header, missing column(s): year, title, producers, winner (dataset: ...)
Startup failed: Quote Not Closed: the parsing is finished with an opening quote at line 4 (dataset: ...)
Startup failed: listen EADDRINUSE: address already in use :::3291
Startup failed: options.port should be >= 0 and < 65536. Received type number (99999).
```
