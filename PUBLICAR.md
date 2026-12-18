# Como publicar o site no eduardonunes.dev

O site fica na pasta `docs/`. Ele é servido por nginx em um contêiner, a partir do `Dockerfile` e do `nginx.conf` da raiz do repositório. Esse é o mesmo modelo usado nos outros sites do eduardonunes.dev.

## Arquivos envolvidos

| Arquivo | Para que serve |
|---|---|
| `docs/index.html` | A página do site |
| `docs/images/` | Ilustrações usadas na página |
| `docs/.nojekyll` | Marcador para não processar a pasta com Jekyll |
| `Dockerfile` | Monta a imagem nginx com a pasta `docs/` |
| `nginx.conf` | Configuração do nginx (porta 8080) |

## Passo a passo no Dokploy

1. Crie uma nova aplicação no Dokploy.
2. Origem: **GitHub**, repositório `DevEduNunes/PDFViwerBI`, branch `main`.
3. Tipo de build: **Dockerfile**, com o caminho `Dockerfile` na raiz.
4. Porta interna: **8080**.
5. Domínio: configure o caminho `/pdf-viewer/` em eduardonunes.dev, do mesmo modo que os outros sites.
6. Clique em **Deploy** e aguarde o build terminar.
7. Abra `https://eduardonunes.dev/pdf-viewer/` e confira a página.

## Atualizar o site depois

1. Altere os arquivos em `docs/`.
2. Faça commit e push para `main`.
3. Se o Dokploy não fizer deploy automático, clique em **Redeploy** na aplicação.

## Checklist rápido

- [ ] Aplicação criada apontando para `main`
- [ ] Build com Dockerfile na raiz
- [ ] Porta 8080
- [ ] Caminho `/pdf-viewer/` configurado
- [ ] Página abre e as ilustrações carregam
- [ ] Botão EN/PT funciona
