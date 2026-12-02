-- VECTA Pulse: esquema multiempresa. Toda tabela de dados tem empresa_id; toda consulta filtra por ele.

CREATE TABLE empresas (
  id         TEXT PRIMARY KEY,
  nome       TEXT NOT NULL,
  criado_em  TEXT NOT NULL,
  plano      TEXT NOT NULL DEFAULT 'teste',
  demo       INTEGER NOT NULL DEFAULT 0,
  config     TEXT NOT NULL DEFAULT '{}',   -- quadro, colunas, regras, pesos, metas (JSON)
  tv_token   TEXT UNIQUE                     -- link do painel de TV (somente leitura)
);

CREATE TABLE usuarios (
  id            TEXT PRIMARY KEY,
  empresa_id    TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nome          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  senha_hash    TEXT NOT NULL,              -- pbkdf2$iteracoes$sal$hash
  papel         TEXT NOT NULL DEFAULT 'admin',  -- admin | leitura | demo
  criado_em     TEXT NOT NULL,
  ultimo_acesso TEXT
);
CREATE INDEX usuarios_empresa ON usuarios(empresa_id);

CREATE TABLE sessoes (
  token_hash  TEXT PRIMARY KEY,             -- SHA-256 do token do cookie (o token em si não fica no banco)
  usuario_id  TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  empresa_id  TEXT NOT NULL,
  criado_em   TEXT NOT NULL,
  expira_em   TEXT NOT NULL
);
CREATE INDEX sessoes_usuario ON sessoes(usuario_id);

CREATE TABLE tentativas (                   -- limite de tentativas de login por e-mail/IP
  chave   TEXT PRIMARY KEY,
  n       INTEGER NOT NULL,
  janela  TEXT NOT NULL
);

CREATE TABLE integracoes (
  empresa_id    TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL,              -- trello | ml
  segredo       TEXT NOT NULL,              -- JSON criptografado (AES-GCM) com os tokens
  conta         TEXT,                       -- nome da conta conectada (para mostrar na tela)
  atualizado_em TEXT NOT NULL,
  PRIMARY KEY (empresa_id, tipo)
);

CREATE TABLE pessoas (
  id          TEXT PRIMARY KEY,
  empresa_id  TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  trello_id   TEXT,
  nome        TEXT NOT NULL,
  funcao      TEXT NOT NULL DEFAULT '',
  meta_dia    REAL,                         -- produção ponderada por dia útil (vazio = padrão da empresa)
  ativo       INTEGER NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, trello_id)
);

-- Histórico do quadro (ações do Trello compactadas).
CREATE TABLE acoes (
  empresa_id  TEXT NOT NULL,
  id          TEXT NOT NULL,
  at          TEXT NOT NULL,
  cid         TEXT,
  dados       TEXT NOT NULL,
  PRIMARY KEY (empresa_id, id)
);
CREATE INDEX acoes_empresa_at ON acoes(empresa_id, at);
CREATE INDEX acoes_empresa_card ON acoes(empresa_id, cid);

-- Retrato atual dos cards abertos (para WIP, idade e SLA).
CREATE TABLE cards (
  empresa_id        TEXT NOT NULL,
  id                TEXT NOT NULL,
  nome              TEXT,
  short             TEXT,
  lista             TEXT,
  membros           TEXT,
  ultima_atividade  TEXT,
  prazo             TEXT,
  PRIMARY KEY (empresa_id, id)
);

CREATE TABLE sync (
  empresa_id   TEXT PRIMARY KEY,
  cursor       TEXT,                        -- data da ação mais nova já gravada
  ultimo_sync  TEXT,
  ultimo_ok    TEXT,
  erro         TEXT,
  ml_ultimo    TEXT,
  ml_pedidos_ate TEXT
);

-- Mercado Livre: anúncio do card e 1ª venda.
CREATE TABLE ml_anuncios (
  empresa_id    TEXT NOT NULL,
  card_id       TEXT NOT NULL,
  card_nome     TEXT,
  criador_id    TEXT,
  criado_em     TEXT,                       -- quando o card foi entregue pela criação
  publicado_em  TEXT,
  item_id       TEXT,
  item_titulo   TEXT,
  item_criado   TEXT,
  score         REAL,
  tentativas    INTEGER NOT NULL DEFAULT 0,
  primeira_venda TEXT,
  pedido_id     TEXT,
  PRIMARY KEY (empresa_id, card_id)
);
CREATE TABLE ml_itens (
  empresa_id TEXT NOT NULL, item_id TEXT NOT NULL, titulo TEXT, criado TEXT,
  PRIMARY KEY (empresa_id, item_id)
);
CREATE TABLE ml_vendas (
  empresa_id TEXT NOT NULL, pedido_id TEXT NOT NULL, item_id TEXT NOT NULL, at TEXT NOT NULL,
  PRIMARY KEY (empresa_id, pedido_id, item_id)
);
CREATE INDEX ml_vendas_item ON ml_vendas(empresa_id, item_id, at);
