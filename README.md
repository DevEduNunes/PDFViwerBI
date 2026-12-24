<p align="center">
  <picture><source media="(max-width: 600px)" srcset="docs/images/banner.en.narrow.svg"><img src="docs/images/banner.svg" alt="PDF Viewer for Power BI — free, open-source PDF viewer" width="100%"></picture>
</p>

<p align="center">
  <a href="README.pt-BR.md"><img src="docs/images/lang/pt.svg" alt="Português" height="32"></a>
  <a href="README.md"><img src="docs/images/lang/en-on.svg" alt="English" height="32"></a>
</p>

<p align="center">
  <a href="https://github.com/DevEduNunes/PDFViwerBI/actions/workflows/build.yml"><img alt="Build" src="https://github.com/DevEduNunes/PDFViwerBI/actions/workflows/build.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-green.svg"></a>
  <img alt="Power BI custom visual" src="https://img.shields.io/badge/Power%20BI-custom%20visual-F2C811?logo=powerbi&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-pdf.js-3178C6?logo=typescript&logoColor=white">
</p>

# PDF Viewer for Power BI

A **free and open-source custom visual** that **shows the PDF of each record inside the report itself**. Give it a table with the PDF converted to base64, and it draws the pages, lets you navigate and zoom, and needs no external service.

No license fees, no per-user pricing, and your files never leave the report.

**[Download](https://github.com/DevEduNunes/PDFViwerBI/releases)** · [Project page](https://eduardonunes.dev/pdf-viewer/?lang=en) · [Quick start](#quick-start)

## What is it?

<p align="center">
  <img src="docs/images/how-it-works.en.svg" alt="PDF files become base64 rows in Power Query, and the visual joins them and draws the pages" width="100%">
</p>

Power BI does not display PDFs natively. This visual receives the file content as **base64** (text that represents the file) and draws it on screen, page by page, using [pdf.js](https://mozilla.github.io/pdf.js/), Mozilla's PDF reader.

Power BI limits each text cell to 32,766 characters, so each PDF is split into **chunks of up to 30,000 characters**. Each chunk becomes one row of the table, and the visual joins the chunks of the selected record before opening the file.

## What it looks like

<p align="center">
  <img src="docs/images/viewer-mockup.svg" alt="Visual with a header, file name, page navigation, zoom and a sample page" width="80%">
</p>

The illustration uses a fictional document. The header shows the file name, page navigation, zoom controls and the page itself.

## Features

| Feature | What it does |
|---|---|
| 📖 Continuous reading | All pages in sequence, with smooth scrolling |
| ◀ ▶ Navigation | Previous / Next buttons, a field to type a page number, and an "of Y" counter |
| 🔎 Search | Finds text inside the PDF and jumps between the matches (◀ ▶), with a count of results |
| 🔍 Zoom | − and + buttons in 25% steps, from 50% to 300%, and "Fit" |
| 📐 Responsive | Pages follow the size of the frame |
| 🎨 Formatting | Initial scale, spacing between pages and background color |
| 🧭 Header | File name, with an option to show or hide it |
| 💾 Export PDF | Asks where to save the original file (depends on an admin permission, see below) |
| 🔒 No network | No external calls: the PDF reader ships with the visual |

## Quick start

1. **Download** `PdfViewerByDevEduNunes.pbiviz` from the [Releases](https://github.com/DevEduNunes/PDFViwerBI/releases) page.
2. In **Power BI Desktop**: *Visualizations* pane → **⋯** → **Import a visual from a file** and choose the file.
3. Prepare the table with the template query in [`powerquery/PDFs_Partes.pq`](powerquery/PDFs_Partes.pq) (see the section below).
4. Add the visual to the report and drag the fields into the wells.
5. Pick a record in a slicer: its PDF appears in the visual.

## Fields

| Field | Required | What to put there |
|---|:---:|---|
| PDF chunk (base64) | ✅ | The `Trecho` column: each row is one chunk of up to 30,000 characters |
| File name | | A column with the file name, shown in the header |
| Chunk order | ✅ | The `Ordem` column: position of the chunk (1, 2, 3…) |
| Total chunks | ✅ | The `Total de pedaços` column: how many chunks the file has |

The visual checks that it received every chunk. If any are missing, it shows a message with the number received and the number expected, instead of opening an incomplete PDF.

## Power Query template

The query is only a **template**: the repository contains no contracts or sample data. It reads every PDF in a folder (including subfolders), keeps the contract name and source folder, and splits each file into 30,000-character base64 chunks. The full code is in [`powerquery/PDFs_Partes.pq`](powerquery/PDFs_Partes.pq).

To use it:

1. In Power BI Desktop, go to **Home** → **Transform data** → **New Source** → **Blank Query**.
2. Click **Advanced Editor**, delete the content and paste the code from the file.
3. Replace `C:\CAMINHO\PARA\Contratos\` with the folder where your PDFs are.
4. Click **Done**, then **Close & Apply**.

The table has the columns `Contrato`, `Nome do arquivo`, `Pasta`, `Ordem`, `Trecho` and `Total de pedaços`. In the visual, map `Trecho` to **PDF chunk**, `Nome do arquivo` to **File name**, `Ordem` to **Chunk order** and `Total de pedaços` to **Total chunks**.

> The PDFs are stored inside the `.pbix` file as base64, so the report grows with the number and size of the files. For a few documents this is fine.

## Formatting

| Section | Options |
|---|---|
| Zoom | Initial scale (%) |
| Pages | Spacing between pages (px) and background color |
| Header | Show or hide the header and the Export PDF button |

On the visual's toolbar, the − and + controls change the zoom without changing the saved formatting.

## Limits and notes

- Each PDF has to fit in the table: the practical limit is the file size inside the Power BI model.
- Password-protected files are not opened.
- Every page is rendered on screen, so very large PDFs (hundreds of pages) can take a while to appear.
- Exported files are the originals; nothing is edited.
- **Export PDF** only works when the Power BI administrator allows downloads from custom visuals. When that setting is off, the button shows a message saying export is disabled by the administrator. The visual still shows the PDF; only the download is blocked.

## Security & privacy

- The visual runs inside the Power BI sandbox and makes **no network calls**.
- There is **no telemetry** and no data is sent to third parties.
- The only file it creates is the PDF you ask to export, saved through Power BI's own download service (an administrator can disable downloads from custom visuals).
- The content of the PDFs is never executed: it is only drawn as an image of each page.

## Development

Requires **Node.js 20.19+**.

```powershell
npm install
npm start          # developer visual served to Power BI
npm run package    # creates dist/*.pbiviz
```

Don't want to install Node? Every push runs the **Build visual** GitHub Action and uploads the `.pbiviz` as an artifact; pushing a tag like `v1.1.12` publishes it as a release.

```
src/visual.ts          PDF rendering, zoom, navigation and reading the data
style/visual.less      visual styles
capabilities.json      fields and format-pane options
powerquery/            template query that builds the base64 chunks
docs/images/           README illustrations (fictional data)
.github/workflows/     automatic build and release
```

The project page at https://eduardonunes.dev/pdf-viewer/?lang=en is the `docs/` folder served by an nginx container (`Dockerfile` + `nginx.conf`) on the author's VPS. After changing `docs/`, the deploy is manual in Dokploy.

## Roadmap

Ideas that would be welcome, as an issue or pull request:

- Full-screen mode
- Automated tests for the chunk reader
- Automatic zoom to fit the page size

## Contributing

Contributions are welcome. Before submitting real customer or employee data, remember that the repository is public: use only fictional examples.

## License

[MIT](LICENSE) © DevEduNunes and contributors.

This project uses [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0 license) and the official Power BI visual tools.
