<p align="center">
  <picture><source media="(max-width: 600px)" srcset="docs/images/banner.narrow.svg"><img src="docs/images/banner.svg" alt="PDF Viewer para Power BI — visualizador de PDF gratuito e de código aberto" width="100%"></picture>
</p>

<p align="center">
  <a href="README.pt-BR.md"><img src="docs/images/lang/pt-on.svg" alt="Português" height="32"></a>
  <a href="README.md"><img src="docs/images/lang/en.svg" alt="English" height="32"></a>
</p>

<p align="center">
  <a href="https://github.com/DevEduNunes/PDFViwerBI/actions/workflows/build.yml"><img alt="Build" src="https://github.com/DevEduNunes/PDFViwerBI/actions/workflows/build.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Licença: MIT" src="https://img.shields.io/badge/licença-MIT-green.svg"></a>
  <img alt="Visual personalizado do Power BI" src="https://img.shields.io/badge/Power%20BI-visual%20personalizado-F2C811?logo=powerbi&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-pdf.js-3178C6?logo=typescript&logoColor=white">
</p>

# Visualizador de PDF para Power BI

Um visual personalizado e gratuito para o Power BI que **mostra o PDF de cada registro dentro do próprio relatório**. Basta uma tabela com o PDF convertido em base64: o visual monta as páginas, permite navegar, dar zoom e não depende de nenhum serviço externo.

Sem taxa de licença, sem cobrança por usuário e sem enviar os seus arquivos para fora do relatório.

**[Baixar](https://github.com/DevEduNunes/PDFViwerBI/releases)** · [Página do projeto](https://eduardonunes.dev/pdf-viewer/?lang=pt) · [Início rápido](#início-rápido)

## O que é isso?

<p align="center">
  <img src="docs/images/how-it-works.pt-BR.svg" alt="Arquivos PDF viram linhas de base64 no Power Query e o visual junta e desenha as páginas" width="100%">
</p>

O Power BI não mostra PDFs nativamente. Este visual recebe o conteúdo do arquivo em **base64** (um texto que representa o arquivo) e o desenha na tela, página por página, usando o [pdf.js](https://mozilla.github.io/pdf.js/), o leitor de PDF da Mozilla.

Como o Power BI limita cada célula de texto a 32.766 caracteres, cada PDF é dividido em **pedaços de até 30.000 caracteres**. Cada pedaço vira uma linha da tabela, e o visual junta os pedaços do registro selecionado antes de abrir o arquivo.

## Como fica

<p align="center">
  <img src="docs/images/viewer-mockup.svg" alt="Visual com cabeçalho, nome do arquivo, navegação por página, zoom e uma página de exemplo" width="80%">
</p>

A ilustração usa um documento fictício. O visual tem cabeçalho com o nome do arquivo, navegação entre páginas, zoom e a página em si.

## Recursos

| Recurso | O que faz |
|---|---|
| 📖 Leitura contínua | Todas as páginas em sequência, com rolagem suave |
| ◀ ▶ Navegação | Botões Anterior / Próxima, campo para digitar o número da página e contador "de Y" |
| 🔎 Busca | Procura um texto dentro do PDF e pula entre as ocorrências (◀ ▶), com a contagem de resultados |
| 🔍 Zoom | Botões − e +, passos de 25%, de 50% a 300%, e "Ajustar" |
| 📐 Responsivo | As páginas acompanham o tamanho do quadro |
| 🎨 Formatação | Escala inicial, espaçamento entre páginas e cor de fundo |
| 🧭 Cabeçalho | Nome do arquivo, com opção de mostrar ou esconder |
| 💾 Exportar PDF | Pede para salvar o arquivo original (depende de permissão do administrador, veja abaixo) |
| 🔒 Sem rede | Nenhuma chamada externa: o leitor de PDF vem junto com o visual |

## Início rápido

1. Baixe o arquivo **PdfViewerByDevEduNunes.pbiviz** na página de [Releases](https://github.com/DevEduNunes/PDFViwerBI/releases).
2. No Power BI Desktop, abra o painel **Visualizações** → **⋯** → **Importar um visual de um arquivo** e escolha o arquivo.
3. Prepare a tabela com a consulta de modelo em [`powerquery/PDFs_Partes.pq`](powerquery/PDFs_Partes.pq) (veja a seção abaixo).
4. Adicione o visual ao relatório e arraste os campos para as áreas indicadas.
5. Escolha um registro no segmentador: o PDF aparece no visual.

## Campos

| Campo | Obrigatório | O que colocar |
|---|---|---|
| Pedaço do PDF (base64) | ✅ | Coluna `Trecho`: cada linha é um pedaço de até 30.000 caracteres |
| Nome do arquivo | Não | Coluna com o nome do arquivo, exibida no cabeçalho |
| Ordem do pedaço | ✅ | Coluna `Ordem`: posição do pedaço (1, 2, 3…) |
| Total de pedaços | ✅ | Coluna `Total de pedaços`: quantos pedaços o arquivo tem |

O visual confere se recebeu todos os pedaços. Se algum estiver faltando, ele mostra uma mensagem com a quantidade recebida e a esperada, em vez de tentar abrir um PDF incompleto.

## Consulta no Power Query

A consulta é apenas um **modelo**: o repositório não tem nenhum contrato ou dado de exemplo. Ela lê todos os PDFs de uma pasta (incluindo as subpastas), mantém o nome do contrato e a pasta de origem, e divide cada arquivo em pedaços de 30.000 caracteres em base64. O código completo está em [`powerquery/PDFs_Partes.pq`](powerquery/PDFs_Partes.pq).

Para usar:

1. No Power BI Desktop, vá em **Página Inicial** → **Transformar dados** → **Nova Fonte** → **Consulta em Branco**.
2. Clique em **Editor Avançado**, apague o conteúdo e cole o código do arquivo.
3. Troque `C:\CAMINHO\PARA\Contratos\` pela pasta onde estão os seus PDFs.
4. Clique em **Concluído** e depois em **Fechar e Aplicar**.

A tabela tem as colunas `Contrato`, `Nome do arquivo`, `Pasta`, `Ordem`, `Trecho` e `Total de pedaços`. No visual, mapeie `Trecho` para **Pedaço do PDF**, `Nome do arquivo` para **Nome do arquivo**, `Ordem` para **Ordem do pedaço** e `Total de pedaços` para **Total de pedaços**.

> Os PDFs ficam dentro do arquivo `.pbix` em base64, então o relatório fica maior conforme o número e o tamanho dos arquivos. Para poucos documentos, isso é tranquilo.

## Formatação

| Seção | Opções |
|---|---|
| Zoom | Escala inicial (%) |
| Páginas | Espaçamento entre páginas (px) e cor de fundo |
| Cabeçalho | Mostrar ou esconder o cabeçalho e o botão Exportar PDF |

Na barra do visual, os controles − e + mudam o zoom sem alterar a formatação salva.

## Limites e observações

- Cada PDF precisa caber na tabela: o limite prático é o tamanho do arquivo no modelo do Power BI.
- Arquivos protegidos por senha não são abertos.
- Cada página é renderizada na tela, então PDFs muito grandes (centenas de páginas) podem demorar para aparecer.
- Os arquivos exportados são os originais; não há edição.
- **Exportar PDF** só funciona se o administrador do Power BI permitir downloads de visuais personalizados. Quando essa opção está desativada, o botão mostra a mensagem "A exportação está desativada pelo administrador do Power BI". Nesse caso, o visual continua mostrando o PDF normalmente; só o download fica bloqueado.

## Segurança e privacidade

- O visual roda dentro do sandbox do Power BI e não faz chamadas de rede.
- Não há telemetria nem envio de dados para terceiros.
- O único arquivo gerado é o PDF que você pede para exportar, salvo pelo serviço de download do próprio Power BI (um administrador pode desativar downloads de visuais personalizados).
- O conteúdo dos PDFs nunca é executado: é apenas desenhado como imagem de cada página.

## Desenvolvimento

Requer Node.js 20.19 ou superior.

```powershell
npm install
npm start          # visual em modo de desenvolvimento para o Power BI
npm run package    # gera dist/*.pbiviz
```

Sem Node.js instalado, use o GitHub Actions: todo `push` roda o workflow **Build visual** e publica o `.pbiviz` como artefato. Um `push` de tag como `v1.1.12` cria a release com o arquivo pronto para importar.

Estrutura principal:

```text
src/visual.ts          renderização do PDF, zoom, navegação e leitura dos dados
style/visual.less      estilos do visual
capabilities.json      campos e opções de formatação
powerquery/            consulta modelo que gera os pedaços em base64
docs/images/           ilustrações do README (dados fictícios)
.github/workflows/     build e release automáticos
```

A página do projeto em https://eduardonunes.dev/pdf-viewer/?lang=pt é a pasta `docs/` servida por um contêiner nginx (`Dockerfile` + `nginx.conf`) na VPS do autor, via Dokploy. Depois de alterar `docs/`, o deploy é manual no Dokploy.

## Roadmap

Ideias que seriam bem-vindas, em uma issue ou pull request:

- Modo de tela cheia
- Testes automatizados do leitor de pedaços
- Ajuste automático do zoom ao tamanho da página

## Contribuindo

Contribuições são bem-vindas. Antes de enviar dados reais de clientes ou funcionários, lembre-se de que o repositório é público: use apenas exemplos fictícios.

## Licença

[MIT](LICENSE) © DevEduNunes e colaboradores.

Este projeto usa o [pdf.js](https://github.com/mozilla/pdf.js) (licença Apache 2.0) e as ferramentas oficiais de visuais do Power BI.
