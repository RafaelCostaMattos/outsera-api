# Golden Raspberry Awards API

API REST do desafio Golden Raspberry Awards (categoria Pior Filme). As regras da especificação oficial do desafio (o edital) são eliminatórias; o que ela exige do código está em "Regras do edital".

Este arquivo é a fonte única das instruções para agentes de IA. O `CLAUDE.md` contém apenas `@AGENTS.md`: instruções novas entram aqui.

## Comandos

Node 26 (`nvm use`). Não há etapa de build: o Node executa os `.ts` diretamente.

- `npm start` — sobe a API (`PORT`, padrão 3000; dataset em `CSV_FILE_PATH`, padrão `./Movielist.csv`)
- `npm test` — testes de integração
- `npm run typecheck` — gate de tipos

Uma mudança está pronta quando `npm run typecheck` e `npm test` passam.

## Regras do edital

- **Todo teste é de integração.** Sobe a aplicação real com `buildApp({ csvPath })` e verifica o comportamento por HTTP com supertest, em `tests/integration/`. Para cobrir lógica interna (normalizador, repositório, serviço), monte um CSV que a exercite com o helper `apiFromCsv`; os testes importam apenas `buildApp`.
- **Banco sempre SQLite `:memory:`**, carregado do CSV no startup. Cada `buildApp()` cria o seu.
- **Registro de IA.** Ao terminar uma sessão que altere o repositório, registre em `AI_INTERACTIONS.md` o prompt (seção 1), as decisões e as validações realmente executadas.

## Arquitetura

CQRS no mesmo processo: os dois lados se comunicam somente pelo banco.

- `src/modules/ingestion/` — Write: ETL do startup, CSV (Bronze) → tabelas normalizadas (Silver).
- `src/modules/metrics/` — Read: SQL analítico (Gold) e rotas. Lê apenas o banco.
- `src/app.ts` — `buildApp`, a raiz de composição.
- `.claude/agents/architecture-reviewer.md` — checklist de revisão, somente leitura: testes, CQRS, SQL analítico, instalação, documentação e higiene do repositório. Aplique-o antes de entregar uma mudança; no Claude Code ele é o subagente `architecture-reviewer`.

## Convenções que o código não revela

- TypeScript com sintaxe apagável (tipos, `interface`, `import type`) e imports relativos com extensão `.ts`: é o que a execução nativa do Node exige.
- `.npmrc` mantém `ignore-scripts=true`: instalar pelo lockfile dispara um `node-gyp rebuild` implícito no better-sqlite3, e sem essa linha a instalação falha em máquinas sem Python e compilador. Ao mexer em dependências, repita a instalação limpa (`rm -rf node_modules && npm install && npm test`) e mantenha no repositório o `package-lock.json` resultante: só a instalação limpa a partir do lockfile grava `hasInstallScript` na entrada do better-sqlite3, e sem essa linha o `npm install` de quem clona o repositório altera o lockfile. Com npm 10 o `npm install` ainda remove os campos `libc` do lockfile, sem efeito sobre a instalação.
- Para rodar com outro dataset, use `CSV_FILE_PATH`. O padrão em `src/config/env.ts` e o `Movielist.csv` da raiz são o que os testes dos dados da proposta conferem: alterar qualquer um dos dois deixa esses testes vermelhos de propósito.
- Valores esperados nos testes são literais calculados à mão a partir do dataset.
- Regra de negócio alterada → atualize a seção "Regras de negócio" do `README.md` junto.
