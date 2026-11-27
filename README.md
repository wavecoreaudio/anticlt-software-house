# ANTI CLT Web System

Portal de diárias e serviços técnicos (eletricista, encanador, pintor, diarista e outros), feito para a matéria de **Software House** — Engenharia da Computação.

- **Front-end:** HTML5, CSS3 e JavaScript puro (sem framework)
- **Back-end:** Node.js + Express (API REST)
- **Banco de dados:** SQLite3 local (arquivo `data/anticlt.db`) no PC, ou PostgreSQL no **Supabase** quando o site está online
- **Testes & CI:** `node:test` (33 testes automatizados da API e do tradutor SQL, executados também via GitHub Actions)
- **Online:** front e API na **Vercel**, banco no **Supabase** (projeto de estudo, plano gratuito). No PC continua rodando 100% local, sem internet.

> Todos os dados de exemplo (nomes, telefones, empresas e imagens) são **fictícios**.

---

## Como rodar

Pré-requisito: [Node.js](https://nodejs.org) 18 ou mais novo (22.5+ para gerar o diagrama do banco).

```bash
cd anti-clt-faculdade
npm install        # instala express e sqlite3
npm start          # sobe o servidor
```

Abra **http://localhost:3001**.

> A porta padrão é 3001 para não conflitar com outros projetos na 3000. Para usar outra: `set PORT=3002 && npm start` (cmd) ou `$env:PORT=3002; npm start` (PowerShell).

Na primeira vez o banco é criado e preenchido sozinho com dados de exemplo. Bancos de versões anteriores são atualizados automaticamente (migração), sem perder dados.

| Comando          | O que faz                                              |
|------------------|--------------------------------------------------------|
| `npm start`      | Sobe o servidor na porta 3001                          |
| `npm test`       | Roda os testes automatizados (usa um banco temporário) |
| `npm run seed`   | Insere os dados de exemplo (se o banco estiver vazio)  |
| `npm run reset`  | Apaga tudo e recria os dados de exemplo                |

### Contas de teste

| Tipo         | Onde entra                    | E-mail                          | Senha     |
|--------------|-------------------------------|---------------------------------|-----------|
| Cliente      | `/login`, aba "Sou cliente"   | contato@mercadinho.exemplo      | 123456    |
| Prestador    | `/login`, aba "Sou prestador" | renato.siqueira@email.exemplo   | 123456    |
| Admin        | `/admin`                      | admin@anticlt.local             | admin123  |

Cada área só aceita o seu tipo de conta. A página `/admin` não aparece no menu (há um link discreto no rodapé). **Troque a senha do admin** (Dashboard → Conta) antes de compartilhar o site por um link público.

---

## Funcionalidades

**Área aberta**
- Landing page com mosaico, números em tempo real, vitrine de profissionais em destaque e últimas vagas abertas; Como funciona; Termos e privacidade.
- Portfólio com abas por categoria, busca tolerante a acentos, filtros por bairro, nota mínima (4★+) e disponibilidade, ordenação, link compartilhável de busca e de perfil direto (`/portfolio?prestador=ID`), skeleton loaders e paginação no banco ("carregar mais").
- Fotos em carrossel estilo Instagram com legendas e visualização em tela cheia (Lightbox); perfil em modal com respostas específicas da categoria, avaliações e contato (chat, WhatsApp, Instagram).
- Vagas de diária com busca sem acento, filtro por categoria/bairro, ordenação, paginação, valor estimado opcional e selos de proximidade da data (*Hoje*, *Amanhã*, etc.).

**Cliente** (no banco: `contratante`)
- Publica, edita (com valor estimado), encerra e exclui vagas; vê os interessados com perfil completo em modal e pode marcar o profissional **Selecionado**.
- Avalia prestadores (1 a 5 estrelas + comentário), salva favoritos, conversa pelo chat (com recibos de leitura `✓` / `✓✓` e separadores de dia).

**Prestador**
- Cadastro que muda conforme a categoria (ex.: eletricista informa NR-10) com máscara automática de telefone.
- Painel com barra de completude do perfil, chave de disponibilidade (*Disponível* / *Agenda sob consulta*), reordenação de fotos (definir capa) e edição de legendas.
- Envia mensagem de apresentação ao demonstrar interesse em vagas, acompanha quando foi selecionado, conversa com clientes e vê avaliações recebidas.

**Administração** (`/admin` → `/dashboard`)
- Indicadores com comparativo vs período anterior e taxa de conversão em contatos, gráficos SVG acessíveis por mouse/toque/teclado, inscrições por dia, serviços mais procurados, prestadores mais vistos e mais bem avaliados.
- CRUD de usuários, CRUD completo de categorias (incluindo seletor de ícone e gestão de perguntas específicas `campos_categoria`) e aba de **Moderação** (vagas e avaliações).
- Exportação em CSV protegida contra *Formula Injection* (inscrições, procura por período ou geral, vagas, avaliações e auditoria).
- Auditoria completa: logins, cadastros, vagas, seleções, moderação e ações do admin.

**Qualidade e segurança**
- Senhas com `scrypt` + salt; sessões de 7 dias com limpeza automática; troca de senha derruba as outras sessões; redirecionamento seguro contra Open Redirect.
- Transações atômicas no cadastro e upload de fotos; validação estrita de IDs numéricos (compatível com PostgreSQL); headers de segurança na API e na CDN da Vercel.
- 5 logins errados seguidos bloqueiam aquele e-mail por 15 minutos; SQL parametrizado; escape contra XSS no front; polling inteligente que pausa em aba oculta.
- LGPD: aceite dos termos no cadastro (com data), "Baixar meus dados" e "Excluir minha conta" no painel.
- Testes automatizados da API + GitHub Actions CI e documentação em `/docs`.

---

## Páginas

| Página | Endereço | Acesso |
|---|---|---|
| Início | `/` | aberto |
| Como funciona | `/como-funciona` | aberto |
| Portfólio | `/portfolio` | aberto |
| Vagas | `/vagas` | aberto (interesse exige login de prestador) |
| Termos e privacidade | `/privacidade` | aberto |
| Documentação da API + diagrama do banco | `/docs` | aberto |
| Login de cliente e de prestador | `/login` | aberto |
| Cadastro | `/cadastro` | aberto |
| Painel do cliente / prestador | `/painel` | logado |
| Login da administração | `/admin` | aberto (só contas admin entram) |
| Dashboard | `/dashboard` | admin |

---

## Estrutura de pastas

```
anti-clt-faculdade/
├── package.json
├── server/
│   ├── server.js          # inicia banco + servidor
│   ├── app.js             # monta o Express (usado também pelos testes)
│   ├── db.js              # banco: SQLite3 (PC) ou Postgres/Supabase (online), migrações
│   ├── schema.sql         # criação das tabelas (SQLite)
│   ├── schema.pg.sql      # criação das tabelas (Postgres/Supabase, com RLS)
│   ├── seed.js            # dados de exemplo
│   ├── auth.js            # hash de senha, sessões, limite de tentativas
│   ├── auditoria.js       # registro de ações
│   ├── docs.js            # documentação das rotas (alimenta /docs)
│   └── rotas/
│       ├── auth.js        # cadastro, login por área, logout
│       ├── categorias.js  # CRUD de categorias + campos específicos
│       ├── prestadores.js # portfólio paginado, perfil, fotos, avaliações
│       ├── vagas.js       # CRUD de vagas + interesse
│       ├── social.js      # favoritos e chat
│       ├── fotos.js       # entrega as fotos guardadas no banco
│       ├── dashboard.js   # métricas, usuários, CSV, auditoria, conta/LGPD
│       └── util.js
├── api/index.js           # entrada da API na Vercel (usa o mesmo server/app.js)
├── vercel.json            # páginas pela CDN + /api para a função
├── .env.example           # modelo do .env (DATABASE_URL e ADMIN_SENHA)
├── public/                # front-end (uma página HTML por tela, um JS por página)
├── tests/api.test.js      # testes automatizados
├── docs/modelo-er.svg     # diagrama do banco
├── scripts/
│   ├── gerar-imagens.js   # imagens ilustrativas do portfólio
│   └── gerar-diagrama.js  # diagrama do banco a partir do schema.sql
└── data/anticlt.db        # criado ao rodar (fica fora do Git)
```

---

## Banco de dados

14 tabelas. Diagrama completo em `docs/modelo-er.svg` (e na página `/docs`).

| Tabela | Para quê |
|---|---|
| `usuarios` | todas as contas (prestador, cliente/contratante, admin) + data do aceite dos termos |
| `sessoes` | tokens de login (valem 7 dias) |
| `categorias` | áreas de serviço (abas do portfólio) |
| `campos_categoria` | perguntas específicas do cadastro de cada área |
| `prestadores` | perfil público; respostas específicas em `dados_especificos` (JSON) |
| `fotos` | fotos do carrossel de cada prestador |
| `vagas` | diárias publicadas por clientes |
| `interesses` | prestador interessado numa vaga |
| `avaliacoes` | nota de 1 a 5 + comentário (uma por cliente/prestador) |
| `favoritos` | prestadores salvos pelo cliente |
| `conversas` / `mensagens` | chat entre cliente e prestador |
| `acessos` | buscas, visualizações e contatos (alimenta "serviços mais procurados") |
| `auditoria` | registro de ações importantes |

Para olhar o banco: [DB Browser for SQLite](https://sqlitebrowser.org) abrindo `data/anticlt.db`.

---

## API

A lista completa, com exemplos de entrada e saída, está em **http://localhost:3001/docs** (fonte: `server/docs.js`). São 58 rotas em 9 grupos: autenticação, categorias e campos específicos, prestadores/fotos, avaliações, favoritos, chat, vagas, conta (LGPD) e administração/moderação.

Rotas protegidas recebem o cabeçalho `Authorization: Bearer <token>`.

---

## Site online (Supabase + Vercel)

O mesmo código roda nos dois lugares. Quem decide o banco é a variável `DATABASE_URL`:

| Onde | Banco | Como roda |
|---|---|---|
| PC | SQLite3 (`data/anticlt.db`) | `npm start` |
| PC usando o banco online | PostgreSQL do Supabase | `npm run start:supabase` (lê o `.env`) |
| Vercel | PostgreSQL do Supabase | automático (variável `DATABASE_URL` no painel da Vercel) |

O SQL é escrito uma vez só. Quando o banco é o Postgres, `server/db.js` traduz as poucas diferenças (marcadores `?`, funções de data e `LIKE`). As tabelas do Postgres estão em `server/schema.pg.sql`, com o RLS ligado em todas: a API pública do Supabase não enxerga nada, e só o nosso servidor, conectado direto no banco, tem acesso.

Na Vercel não dá para gravar arquivos, então as fotos enviadas pelos prestadores ficam guardadas no próprio banco e são entregues pela rota `/api/fotos/:id`.

### Passo a passo

1. **Supabase:** crie um projeto **novo e separado**. Em *Connect*, copie a URI do **Transaction pooler** (porta 6543). O nosso projeto ficou em `us-west-2` (Oregon), por isso o `vercel.json` põe a função da Vercel em `pdx1` (Portland), perto do banco. Se o banco estiver em outra região, ajuste `regions` (São Paulo = `gru1`).
2. **No PC:** copie `.env.example` para `.env`, cole a URI em `DATABASE_URL` (com a senha do banco) e escolha uma `ADMIN_SENHA` forte.
3. Crie as tabelas e os dados de exemplo no Supabase:
   ```bash
   npm install
   npm run db:supabase
   ```
4. **Vercel:** *Add New → Project*, importe o repositório do GitHub, deixe o *Framework Preset* em **Other** e, em *Environment Variables*, crie `DATABASE_URL` com a mesma URI. Clique em *Deploy*.
5. Para voltar o banco online ao estado inicial: `npm run reset:supabase`.

O arquivo `vercel.json` faz a Vercel servir as páginas de `public/` pela CDN (com endereços limpos, como `/portfolio`) e mandar tudo o que começa com `/api` para a função `api/index.js`, que é o mesmo Express do PC.

**Limitações do plano gratuito:** o Supabase pausa o projeto depois de uma semana sem uso (basta reativar no painel), e o limite de tentativas de login fica na memória de cada função da Vercel, então vale por instância.

## Testes

```bash
npm test
```

Os testes sobem o app numa porta livre com um banco temporário (SQLite descartável). Eles **nunca** usam o banco do Supabase. Para rodá-los num Postgres, passe um banco só de teste em `TEST_DATABASE_URL`, que é apagado a cada execução. Eles cobrem: login por área, bloqueio por tentativas, aceite dos termos, validação do cadastro por categoria, paginação e filtros do portfólio, permissões nas vagas, avaliações, favoritos, chat, dashboard, CSV, auditoria e regras de exclusão.
