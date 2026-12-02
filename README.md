# VECTA Gerência · Demonstração

Demonstração pública do **VECTA Gerência**, o painel de gestão para lojas no Mercado Livre da
[VECTA Consultoria](https://vectaconsultoria.com.br/). Loja e números fictícios: nenhum dado é real
e nada sai do navegador.

| Página | Arquivo | O que é |
|---|---|---|
| **Vitrine** | `docs/index.html` | Página única no estilo painel de observabilidade: saúde da loja, colmeia de anúncios com tela de entidade, problemas com causa e linha do tempo, vendas ao vivo |
| **Sistema completo** | `docs/sistema/index.html` | As 23 telas do Gerência em modo demonstração |

Cada página é **um único arquivo HTML**, sem backend: as rotas da API são respondidas no próprio
navegador pelo mesmo mock do sistema. Funciona em qualquer hospedagem de arquivos estáticos.

## Ver no GitHub Pages

*Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, pasta `/docs`.*
A demo fica em `https://<usuario>.github.io/vecta-gerencia-demo/`.
(No plano gratuito do GitHub, o Pages só funciona em repositório público.)

## Levar para o site institucional (React/Vite no Cloudflare Pages)

1. Copie o conteúdo de `docs/` (o `index.html` e a pasta `sistema/`) para `public/demo/gerencia/` do site.
   O Vite copia a pasta `public/` como está para o `dist/`.
2. Botão na seção do case: use um `<a>` comum, **não** o `<Link>` do React Router
   (senão o roteador do site tenta abrir a rota e mostra a página 404):

   ```jsx
   <a href="/demo/gerencia/" target="_blank" rel="noopener" className="...">Ver demonstração ao vivo</a>
   ```

3. `npm run build` e `npx wrangler pages deploy dist --branch production`.
4. Se `https://vectaconsultoria.com.br/demo/gerencia/` abrir a home do site em vez da demo, a regra de
   SPA do `_redirects` capturou o caminho. Acrescente estas linhas **acima** de `/* /index.html 200`:

   ```
   /demo/gerencia/sistema/*  /demo/gerencia/sistema/index.html  200
   /demo/gerencia/*          /demo/gerencia/index.html          200
   ```

## Gerar de novo (quando o Gerência mudar)

O build lê o `src/` do projeto do Gerência (que fica fora deste repositório) e grava em `docs/`.

```powershell
copy limpeza.exemplo.mjs limpeza.local.mjs   # uma vez; preencha com os textos reais (fica fora do Git)
npm install
npm run build        # ou: node build.mjs --projeto C:\caminho\do\gerencia
npm test             # abre as duas páginas sem rede e confere cada parte
git add docs && git commit -m "Atualiza a demo" && git push
```

O projeto do Gerência precisa ter `npm install` feito (o build importa o `src/` dele).

**`limpeza.local.mjs`** guarda os textos reais que o build troca (cabeçalho do sistema, nome do banco,
dados do mock que parecem reais) e a lista de termos que **nunca** podem aparecer nas páginas: se
aparecer algum, o build e os testes param. Ele está no `.gitignore` e não deve ser publicado.

Opções: `--tema vecta` gera o sistema completo com o tema escuro (`tema-vecta.mjs`). Nome e sigla do
sistema ficam no objeto `MARCA`, no topo de `build.mjs`.

## Como a vitrine decide o que é problema (`vitrine/vitrine.js`, função `avaliar`)

| Estado | Regra |
|---|---|
| Crítico | vendendo com margem negativa; vendas caíram 40%+ (com 5+ vendas antes); ativo sem estoque ou com estoque crítico |
| Atenção | vendas caíram 20–40%; estoque baixo; ADS gastando sem retorno; pausado com estoque; muita visita e pouca venda; margem entre 0 e 5% |
| Saudável | nenhuma das anteriores e com venda no período |
| Sem venda | nenhuma venda no período e nenhum problema |

Clicar num anúncio (hexágono, card de problema ou pedido ao vivo) abre a **ficha do anúncio**, com o mesmo
conteúdo da gaveta do Gerência: 8 indicadores, o que fazer, vendas de hoje, hoje × período, composição do preço,
alerta de venda, estoque no ERP, números do período e vendas × visitas por dia. A ficha traz ainda o **mapa do Brasil**
com as vendas por estado (distribuição fictícia, estável por anúncio), o **calendário de vendas em hexágonos** (90 dias)
e a **linha do tempo** de preço, custo, frete e margem (30, 90, 180 dias ou tudo) com a tabela "O que mudou".

O contorno dos estados vem do pacote `@svg-maps/brazil` (Victor Cazanave, licença CC BY 4.0); o crédito aparece
embaixo do mapa, como a licença pede.

Cada anúncio vira um card de problema (o mais grave; os outros aparecem como etiquetas) e o impacto em
R$ é o desse problema, para não somar o mesmo dinheiro duas vezes. A causa provável sai da projeção de
reajustes, dos eventos de preço e custo e das visitas e da conversão. A nota de saúde pesa cada anúncio
pelo faturamento. O "ao vivo" acrescenta um pedido fictício a cada 10–20 s.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `build.mjs` | Gera as duas páginas: empacota o mock (com a limpeza), embute CSS/JS/logo e confere o resultado |
| `vitrine/` | Vitrine: `vitrine.html` (estrutura e textos), `vitrine.css` (visual), `vitrine.js` (regras e gráficos) |
| `demo-entry.js` | Camada de demo do sistema completo: intercepta `fetch('/api/...')`, `window.open` e links do ML |
| `tema-vecta.mjs` | Tema escuro opcional do sistema completo |
| `limpeza.exemplo.mjs` | Modelo do `limpeza.local.mjs` |
| `test-vitrine.mjs`, `test.mjs` | Testes das duas páginas (jsdom, rede bloqueada) |
| `docs/` | Páginas prontas (GitHub Pages e site) |
