# Pitter Pan Festas — Dashboard Shopify V1

Dashboard em Node.js/Next.js conectado ao Google Sheets, Shopify Admin API e às automações mantidas no n8n.

## Recursos

- Dashboard com total processado, sucesso, erros, taxa de sucesso e tempo economizado.
- Cards de títulos, tags, coleções e descrições alteradas.
- Gráfico diário.
- Distribuição por marca.
- Página de Produtos.
- Página de Erros.
- Catálogo Shopify sincronizado diariamente e atualizado em tempo real por webhooks.
- Edição de produtos, imagens e ações em massa diretamente pela Shopify Admin API.
- Filtros por busca, marca e período.
- Botão de atualização manual.
- Endpoint pronto para reprocessamento via n8n.

## Colunas esperadas na planilha

Data/Hora, SKU, Marca, Título Antes, Título Depois, Tags Antes, Tags Depois, Coleções Antes, Coleções Depois, Título Alterado?, Tags Alteradas?, Coleções Alteradas?, Descrição Gerada?, Status

## Como rodar

1. `npm install`
2. Copie `.env.example` para `.env.local`
3. Configure as credenciais da Google Service Account.
4. Compartilhe a planilha com o e-mail da Service Account como leitor.
5. Execute `npm run dev`
6. Abra `http://localhost:3000`

## n8n

Configure:

- `N8N_REPROCESS_WEBHOOK_URL`
- `N8N_PRODUCT_AUTOMATION_WEBHOOK_URL`
- `N8N_REPROCESS_TOKEN` (opcional)

No desenvolvimento local, use:

```env
N8N_REPROCESS_WEBHOOK_URL=http://localhost:5678/webhook/dashboard-reprocessar-produto
N8N_PRODUCT_AUTOMATION_WEBHOOK_URL=http://localhost:5678/webhook/fila-processamento-produtos
```

Na Vercel, configure as mesmas rotas com o endereço HTTPS público e estável do
servidor n8n. `localhost` não funciona na Vercel porque aponta para o próprio
ambiente da hospedagem.

O dashboard enviará:

```json
{
  "sku": "12345",
  "titulo": "Produto",
  "origem": "dashboard-pitter-pan"
}
```

O n8n continua responsável somente pelas automações de processamento e
reprocessamento. Edição, arquivamento, despublicação e exclusão de produtos não
dependem mais dele.

## Shopify Admin API

Configure no aplicativo e na Vercel:

```env
SHOPIFY_STORE_DOMAIN=sua-loja.myshopify.com
SHOPIFY_API_VERSION=2026-07
SHOPIFY_CLIENT_ID=
SHOPIFY_CLIENT_SECRET=
SHOPIFY_CATALOG_API_URL=https://seu-dashboard.vercel.app/api/shopify-products
SHOPIFY_CATALOG_SYNC_TOKEN=
SHOPIFY_WEBHOOK_BASE_URL=https://seu-dashboard.vercel.app
```

Escopos usados pelas operações diretas:

```text
read_products,write_products,read_inventory,write_inventory,
read_files,write_files,read_publications,write_publications
```

Depois do deploy, registre os eventos de criação, atualização e exclusão:

```bash
npm run shopify:webhooks
```

A sincronização completa diária continua disponível como reconciliação:

```bash
npm run shopify:sync
```

## Próximas etapas

- login;
- detalhes do produto;
- reprocessamento real via n8n;
- relatórios exportáveis;
- logs;
- painel de exclusão;
- visão de filas/workers.

## Status de produtos no WinThor

O dashboard mantém o status do WinThor separado do status do Shopify:

- códigos presentes na exportação são marcados como **Fora de linha**;
- após uma sincronização válida, os demais códigos são exibidos como **Ativo**;
- antes da primeira sincronização, o status aparece como **Aguardando sincronização**.
- com o painel aberto, os status são atualizados automaticamente a cada minuto;
  também é possível atualizar manualmente pelo botão de recarregar na lista de produtos.

Configure `WINTHOR_SYNC_TOKEN` no ambiente Production da Vercel e no
computador que gera o arquivo, usando o mesmo valor nos dois locais. Também é
possível reutilizar `N8N_REPROCESS_TOKEN`, desde que o valor seja igual nos
dois ambientes. Após alterar uma variável na Vercel, faça um novo deploy:

```powershell
$env:WINTHOR_DASHBOARD_URL = "https://seu-dashboard.vercel.app"
$env:WINTHOR_SYNC_TOKEN = "o-mesmo-token-do-dashboard"
```

Depois da exportação do WinThor, execute:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\sync-winthor-status.ps1
```

O script valida o arquivo e o cabeçalho `Código | Descrição` antes de enviar.
Uma exportação vazia ou inválida não altera os status existentes.

### Estoque por filial sem gravação no banco

O painel mostra o estoque atual da filial 3 a partir da Shopify. Para as filiais
1 e 4, e para o bloqueado das três filiais, consulta uma API local que lê
`PCEST` no Oracle. A API mantém cada filial em memória por 5 minutos; o painel
também reutiliza a resposta por até 5 minutos. Nenhuma tabela de estoque é
criada no Prisma. Os filtros de quantidade são aplicados antes da paginação.

No computador que alcança o Oracle, configure `WINTHOR_STOCK_API_TOKEN` no
`.env.local` e execute `scripts/run-winthor-stock-api.ps1`. O serviço escuta
somente `127.0.0.1:3877` por padrão. Exponha-o ao painel por uma conexão HTTPS
protegida, sem abrir o Oracle diretamente à internet. Na Vercel, configure:

- `WINTHOR_STOCK_API_URL`: endereço HTTPS da API local, sem `/snapshot`;
- `WINTHOR_STOCK_API_TOKEN`: o mesmo segredo configurado no computador local.

O endpoint é `GET /snapshot?branch=1|3|4`, autenticado com
`Authorization: Bearer <segredo>`. Se a API estiver indisponível, a filial 3
continua mostrando o estoque atual da Shopify; as consultas que precisam do
WinThor mostram um erro claro.

---

## Correção de autenticação Google Sheets (JSON direto)

Esta versão NÃO usa `GOOGLE_PRIVATE_KEY`, Base64 ou conversão de `\n`.

1. Baixe um JSON NOVO da Service Account no Google Cloud.
2. Renomeie para `google-service-account.json`.
3. Coloque em:

```text
credentials/google-service-account.json
```

4. Crie `.env.local` a partir de `.env.example`:

```env
GOOGLE_SHEET_ID=1yP52hwQnM4D0EykI03gY_Rq4azBGI4nQeIp1ZfTTu9s
GOOGLE_SHEET_NAME=Histórico A-Z
GOOGLE_SERVICE_ACCOUNT_FILE=credentials/google-service-account.json
```

5. Compartilhe a planilha com o `client_email` que existe dentro do JSON.
6. Rode:

```bash
npm run dev
```

7. Teste:

```text
http://localhost:3000/api/test-sheet
```

Se retornar `ok: true`, o Dashboard já pode usar a mesma autenticação.

O arquivo JSON está ignorado pelo `.gitignore` e NÃO deve ser enviado para o GitHub.

## Autenticação

O dashboard exige login e não possui cadastro público. Os usuários ficam no SQLite local em `data/auth.db`, que é ignorado pelo Git.

Para criar o primeiro administrador automaticamente, adicione ao `.env.local` antes de iniciar o servidor:

```env
AUTH_ADMIN_NAME=Administrador
AUTH_ADMIN_EMAIL=admin@exemplo.com
AUTH_ADMIN_PASSWORD=troque-por-uma-senha-forte-de-12
```

Ou crie usuários diretamente pelo comando administrativo:

```bash
npm run auth:create -- "Nome do usuário" email@empresa.com "senha-forte" user
```

O logout está disponível no rodapé da sidebar. Não existe rota de registro; novos acessos devem ser provisionados pelo banco ou pelo comando administrativo. As senhas precisam ter entre 12 e 256 caracteres.

---

## Integração n8n — Reprocessar

A versão atual possui integração de backend preparada para o botão **Reprocessar**.

Leia:

```text
N8N_REPROCESSAR.md
```

Variáveis necessárias:

```env
N8N_REPROCESS_WEBHOOK_URL=https://n8n.pitterpan.com.br/webhook/dashboard-reprocessar-produto
N8N_REPROCESS_TOKEN=TOKEN_FORTE
```

O token nunca é enviado ao navegador; a chamada ao n8n é feita pela API interna do Next.js.

### Painel de execuções do n8n

A página administrativa `/n8n` consulta a API pública do n8n sem expor a chave ao navegador. Configure na Vercel:

```env
N8N_API_BASE_URL=https://seu-n8n.example.com
N8N_API_KEY=sua-chave-da-api
```

Crie a chave em **Settings > API** no n8n e mantenha o valor apenas nas variáveis protegidas do servidor.
