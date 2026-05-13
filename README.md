# VOD Streaming API

API de streaming de Vídeo sob Demanda (VOD) de alta performance com transcodificação HLS automática. Faça upload de vídeos e transmita em bitrate adaptativo (360p, 480p, 720p, 1080p) via HLS.

<p align="center">
  <img src="./docs/pipeline.png" width="100%" alt="VOD Streaming Pipeline"/>
  <br/>
  <em>Arquitetura da API de streaming VOD com pipeline HLS adaptativo</em>
</p>

---

## Stack Tecnológica

- **Runtime:** Node.js 20 + TypeScript
- **Framework:** Fastify 5
- **Banco de Dados:** PostgreSQL 16 + Prisma ORM
- **Fila:** BullMQ + Redis 7
- **Transcodificação:** FFmpeg (libx264 + AAC)
- **Autenticação:** JWT (access + refresh tokens)
- **Documentação:** Swagger / OpenAPI 3.0

---

## Pré-requisitos

- Node.js >= 20
- FFmpeg e FFprobe instalados e disponíveis no PATH
- Docker e Docker Compose (para PostgreSQL e Redis)

---

## Primeiros Passos

```bash
# Instalar dependências
npm install

# Iniciar PostgreSQL e Redis
npm run docker:up

# Copiar arquivo de ambiente
cp .env.example .env

# Gerar Prisma Client e executar migrations
npm run db:generate
npm run db:migrate

# Popular banco de dados (cria admin + usuário de teste + categorias padrão)
npm run db:seed

# Iniciar servidor de desenvolvimento
npm run dev

# Em outro terminal, iniciar o worker de transcodificação
npm run dev:worker
```

A API estará disponível em `http://localhost:3000`

Documentação Swagger: `http://localhost:3000/documentation`

---

## Usuários Padrão (Seed)

| Papel   | Email               | Senha    |
| ------- | ------------------- | -------- |
| Admin   | admin@streaming.com | admin123 |
| Usuário | user@test.com       | user1234 |

---

## Estrutura do Projeto

```
src/
├── server.ts              # Ponto de entrada do servidor HTTP
├── worker.ts              # Worker de transcodificação BullMQ
├── app.ts                 # Factory do Fastify (plugins, rotas, middlewares)
├── config/
│   └── env.ts             # Loader tipado de variáveis de ambiente
├── shared/
│   ├── database/
│   │   └── prisma-client.ts   # Instância singleton do Prisma Client
│   ├── errors/                 # Hierarquia AppError + handler global
│   ├── middlewares/
│   │   └── auth.middleware.ts  # JWT auth + controle de acesso por roles
│   ├── redis/
│   │   └── redis-client.ts     # Singleton do ioredis
│   ├── schemas/
│   │   └── common.schema.ts    # Schemas compartilhados TypeBox
│   ├── storage/                # Storage providers (local + S3)
│   └── utils/
│       └── file-utils.ts       # Helpers de arquivos
└── modules/
    ├── auth/                   # Registro, login, refresh token
    ├── videos/                 # Upload, CRUD, pipeline de transcodificação
    ├── streaming/              # HLS playlists e segmentos TS
    └── catalog/                # Categorias, busca e associação de vídeos
```

---

## Rotas da API

Todas as rotas possuem prefixo `/api/v1/`.

### Autenticação

| Método | Rota           | Auth | Descrição               |
| ------ | -------------- | ---- | ----------------------- |
| POST   | /auth/register | Não  | Registrar novo usuário  |
| POST   | /auth/login    | Não  | Login                   |
| POST   | /auth/refresh  | Não  | Renovar token de acesso |

### Vídeos

| Método | Rota        | Auth | Descrição         |
| ------ | ----------- | ---- | ----------------- |
| POST   | /videos     | Sim  | Upload de vídeo   |
| GET    | /videos     | Não  | Listar vídeos     |
| GET    | /videos/:id | Não  | Detalhes do vídeo |
| PUT    | /videos/:id | Sim  | Atualizar vídeo   |
| DELETE | /videos/:id | Sim  | Remover vídeo     |

### Streaming

| Método | Rota                                 | Auth | Descrição              |
| ------ | ------------------------------------ | ---- | ---------------------- |
| GET    | /videos/:id/stream                   | Sim  | Playlist master HLS    |
| GET    | /videos/:id/stream/:quality          | Sim  | Playlist por qualidade |
| GET    | /videos/:id/stream/:quality/:segment | Sim  | Segmento TS            |

### Catálogo

| Método | Rota                   | Auth  | Descrição          |
| ------ | ---------------------- | ----- | ------------------ |
| GET    | /categories            | Não   | Listar categorias  |
| POST   | /categories            | Admin | Criar categoria    |
| POST   | /videos/:id/categories | Admin | Associar categoria |
| GET    | /videos/search         | Não   | Buscar vídeos      |

### Histórico

| Método | Rota                 | Auth | Descrição                 |
| ------ | -------------------- | ---- | ------------------------- |
| POST   | /videos/:id/progress | Sim  | Atualizar progresso       |
| GET    | /history             | Sim  | Histórico de visualização |

### Health Check

| Método | Rota    | Auth | Descrição            |
| ------ | ------- | ---- | -------------------- |
| GET    | /health | Não  | Verificação de saúde |

---

## Pipeline de Processamento de Vídeo

1. **Upload** — Vídeo salvo em disco e job enviado para BullMQ
2. **Probe** — FFprobe extrai duração e metadados
3. **Thumbnail** — Thumbnail gerada aos 5 segundos
4. **Transcodificação** — FFmpeg cria múltiplas qualidades HLS:
   - 360p (800 kbps)
   - 480p (1400 kbps)
   - 720p (2800 kbps)
   - 1080p (5000 kbps)
5. **Master Playlist** — Arquivo `.m3u8` referenciando todas as qualidades
6. **Pronto** — Vídeo disponível para streaming

Os jobs podem tentar novamente até 3 vezes com exponential backoff.

---

## Variáveis de Ambiente

| Variável           | Descrição                |
| ------------------ | ------------------------ |
| NODE_ENV           | Ambiente                 |
| PORT               | Porta do servidor        |
| DATABASE_URL       | Conexão PostgreSQL       |
| REDIS_URL          | Conexão Redis            |
| JWT_SECRET         | Segredo do access token  |
| JWT_REFRESH_SECRET | Segredo do refresh token |
| UPLOAD_DIR         | Diretório de uploads     |
| HLS_OUTPUT_DIR     | Diretório HLS            |
| THUMBNAIL_DIR      | Diretório de thumbnails  |
| MAX_FILE_SIZE      | Tamanho máximo de upload |
| FFMPEG_PATH        | Caminho do FFmpeg        |
| FFPROBE_PATH       | Caminho do FFprobe       |

Veja `.env.example` para a lista completa.

---

## Scripts

| Script               | Descrição                          |
| -------------------- | ---------------------------------- |
| npm run dev          | Inicia servidor de desenvolvimento |
| npm run dev:worker   | Inicia worker                      |
| npm run build        | Compila TypeScript                 |
| npm run start        | Inicia servidor produção           |
| npm run start:worker | Inicia worker produção             |
| npm run docker:up    | Inicia PostgreSQL e Redis          |
| npm run docker:down  | Para containers                    |
| npm run db:generate  | Gera Prisma Client                 |
| npm run db:migrate   | Executa migrations                 |
| npm run db:seed      | Popula banco                       |

---

## Licença

ISC
