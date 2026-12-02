# VECTA Pulse

Produtividade da equipe e fluxo do quadro **direto do Trello**, para várias empresas ao mesmo tempo.
Cada empresa cria a conta, conecta o próprio Trello (só leitura), diz o que cada coluna significa e passa a ver:

- **Produção por pessoa**: criados, publicados (por quem criou e por outra pessoa), revisões aprovadas e devolvidas, revalidações; produção ponderada por peso de entrega, meta por dia útil (hoje conta só a parte do expediente que já passou), comparação com o período anterior, tempo de criação e aprovação de primeira.
- **Saúde da equipe**: nota de 0 a 100 (produção contra a meta, cards dentro do prazo e aprovação na revisão) e quantas pessoas estão na meta, perto ou abaixo.
- **Produção de hoje, ao vivo**: acumulado de hoje contra ontem no mesmo horário, projeção do dia e as últimas entregas, atualizando a cada minuto.
- **Mapa da equipe**: colmeia em que cada hexágono é uma pessoa, colorida pela meta.
- **Fluxo do quadro**: cards em andamento por coluna, prazo (SLA), tempo mediano e p85, gargalo, lead time, vazão semanal, cards parados e uma colmeia com todos os cards em andamento coloridos pelo prazo.
- **Rastro do card**: clicando em qualquer card (fluxo, entregas, vendas, ficha da pessoa), uma cascata mostra o tempo em cada coluna contra o prazo, quem fez o quê e o que o card gerou.
- **Vendas pós-publicação** (opcional, Mercado Livre): cada card publicado é ligado ao anúncio novo da conta e o sistema mostra quantos venderam nos primeiros N dias, por pessoa que criou.
- **Painel de TV**: link público por empresa (sem login, trocável).
- **Demonstração**: "Ver demonstração" na página inicial abre uma loja fictícia com 92 dias de histórico gerado, atualizando ao vivo, sem gravar nada no banco.

![Visão geral](docs/telas/visao-geral.png)

| | |
|---|---|
| ![Fluxo](docs/telas/fluxo.png) | ![Rastro do card](docs/telas/rastro-card.png) |

## Como funciona

- **Cloudflare Worker + D1 + arquivos estáticos.** HTML/CSS/JS puros em `public/`; a API fica em `src/`.
- **Multiempresa**: toda tabela tem `empresa_id`; toda rota com sessão só enxerga a empresa da sessão (testado).
- **Sessão**: cookie `pulse_sessao` HttpOnly, SameSite=Lax, Secure, 30 dias; no banco fica só o SHA-256 do token. Senhas com PBKDF2-SHA256. Login limitado a 8 tentativas por 15 minutos (por e-mail e por IP).
- **Papéis**: administrador (configura tudo), leitura (só vê e troca a própria senha), demonstração.
- **Tokens do Trello e do Mercado Livre** ficam cifrados no banco (AES-GCM com o segredo `CHAVE_CRIPTO`).
- **Sincronização**: ao escolher o quadro, carrega 90 dias de histórico; depois o cron (a cada 5 min) busca só o que é novo. Guarda 400 dias.
- **Regras configuráveis** (Configurações → Colunas e regras): coluna em que o card conta como *criado*, como *publicado*, coluna de *revisão* (sair para a direita = aprovado, para a esquerda = devolvido), prazo de cada coluna e se conta *revalidação* (comentário + prazo futuro no mesmo dia, pela mesma pessoa). O sistema sugere tudo pelo nome das colunas.

## Publicar (Cloudflare)

Pré-requisitos: Node 22.5+ e conta Cloudflare (plano Workers pago, por causa do volume de leituras no D1 e do cron).

```bash
npm install
npx wrangler login

# 1. Banco
npx wrangler d1 create vecta-pulse          # copie o database_id para o wrangler.toml
npm run migrar                              # cria as tabelas

# 2. Segredos
npx wrangler secret put CHAVE_CRIPTO        # 32+ caracteres aleatórios (ex.: openssl rand -base64 48). Não troque depois: os tokens salvos deixam de abrir.
npx wrangler secret put TRELLO_APP_KEY      # veja abaixo
npx wrangler secret put ML_CLIENT_ID        # opcional, veja abaixo
npx wrangler secret put ML_CLIENT_SECRET    # opcional

# 3. Subir
npm run deploy
```

### Chave do Trello (uma para a VECTA, serve para todas as empresas)

1. Em <https://trello.com/power-ups/admin> crie um Power-Up "VECTA Pulse" no workspace da VECTA.
2. Em **API key**, gere a chave e use em `TRELLO_APP_KEY`.
3. Em **Allowed origins**, adicione o endereço onde o Pulse vai rodar (ex.: `https://pulse.vectaconsultoria.com.br`). Sem isso o Trello não devolve o token.

O cliente clica em "Conectar com o Trello", autoriza (só leitura, sem expiração) e volta para Configurações já conectado. Quem preferir pode colar um token manualmente.

### App do Mercado Livre (opcional)

1. Em <https://developers.mercadolivre.com.br/devcenter> crie um app com os escopos de leitura (`read`, `offline_access`) e acesso a pedidos e anúncios.
2. **Redirect URI**: `https://SEU-ENDERECO/api/ml/retorno`.
3. Use o *App ID* em `ML_CLIENT_ID` e a *Secret Key* em `ML_CLIENT_SECRET`.

Sem esses segredos o sistema funciona normalmente; a tela de vendas só pede para conectar.

### Domínio próprio

No painel da Cloudflare: Workers → vecta-pulse → Settings → Domains & Routes → adicionar, por exemplo, `pulse.vectaconsultoria.com.br`. Depois atualize o *Allowed origin* do Trello e o *Redirect URI* do ML.

## Rodar e testar no computador

```bash
npm test                          # 15 testes de ponta a ponta (cadastro, login, isolamento entre empresas, Trello, métricas, ML, TV, permissões)
node test/servidor-local.mjs      # http://localhost:8787 — banco em memória + Trello/ML falsos, ótimo para ver as telas
```

O servidor local não precisa de Cloudflare nem de internet (fora as fontes). Para testar com o Trello de verdade, use `npm run dev` (wrangler) com um arquivo `.dev.vars` contendo os segredos.

## Onde mexer

| O quê | Onde |
|---|---|
| Nome do produto | `src/util.js` (`PRODUTO`) e os títulos/marca em `public/*.html` e `public/app.html` |
| Tipos de coluna, tipos de entrega, pesos e meta padrão | `src/config.js` |
| Regras de contagem | `src/metricas.js` (`extrairEntregas`) |
| Nota de saúde (e detecção de problemas, já pronta no backend) | `src/problemas.js` |
| Telas | `public/js/app.js` (telas), `public/js/ui.js` (gráficos, colmeia, cascata), `public/js/tv.js` (TV), `public/css/pulse.css` |
| Loja da demonstração | `src/demo.js` |
| Tabelas | `migrations/` (nova mudança = novo arquivo `0002_...sql`) |

## Ainda não tem (próximos passos naturais)

- Cobrança/planos (a coluna `plano` já existe, hoje todas as contas nascem em `teste`).
- "Esqueci minha senha" por e-mail (hoje o administrador remove e convida de novo).
- Mais de um quadro por empresa.
