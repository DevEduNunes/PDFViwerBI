"use strict";

import powerbi from "powerbi-visuals-api";
import * as pdfjsLib from "pdfjs-dist";
// Importa o worker junto com o pacote: o pdf.js usa este módulo quando não há workerSrc (o pbiviz não carrega arquivos externos).
import "pdfjs-dist/build/pdf.worker.mjs";
import "../style/visual.less";

import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import VisualObjectInstance = powerbi.VisualObjectInstance;
import VisualObjectInstanceEnumeration = powerbi.VisualObjectInstanceEnumeration;
import EnumerateVisualObjectInstancesOptions = powerbi.EnumerateVisualObjectInstancesOptions;

interface VisualSettings {
    zoom: number;
    espacamento: number;
    corFundo: string;
    mostrarCabecalho: boolean;
    botaoExportar: boolean;
}

const DEFAULT_SETTINGS: VisualSettings = {
    zoom: 100,
    espacamento: 8,
    corFundo: "#525659",
    mostrarCabecalho: true,
    botaoExportar: true,
};

/** Converte base64 (com ou sem prefixo data:) em bytes. */
function base64ToBytes(input: string): Uint8Array {
    const clean = input.indexOf(",") >= 0 ? input.substring(input.indexOf(",") + 1) : input;
    const binary = atob(clean.trim());
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

export class Visual implements IVisual {
    private root: HTMLElement;
    private header: HTMLDivElement;
    private titleEl: HTMLSpanElement;
    private exportBtn: HTMLButtonElement;
    private testBtn: HTMLButtonElement;
    private nav: HTMLDivElement;
    private prevBtn: HTMLButtonElement;
    private nextBtn: HTMLButtonElement;
    private navLabel: HTMLSpanElement;
    private pageInput: HTMLInputElement;
    private totalLabel: HTMLSpanElement;
    private status: HTMLDivElement;
    private pages: HTMLDivElement;
    private canvases: HTMLCanvasElement[] = [];
    private currentPage: number = 1;
    private currentRender: number = 0;
    private settings: VisualSettings = { ...DEFAULT_SETTINGS };
    private currentBytes: Uint8Array | null = null;
    private currentName: string = "contrato.pdf";
    private host: powerbi.extensibility.visual.IVisualHost;
    private zoomGroup: HTMLDivElement;
    private zoomLabel: HTMLSpanElement;
    private zoomAtual: number = 100; // zoom ajustado pelo usuário na barra
    private zoomDoFormato: number = 100; // último valor vindo da formatação

    constructor(options?: VisualConstructorOptions) {
        // O plugin gerado pode chamar o construtor sem opções (apenas tipagem); o Power BI sempre as envia.
        if (!options) {
            throw new Error("Visualizador de PDF: opções do construtor ausentes");
        }
        this.root = options.element;
        this.host = options.host;
        this.root.classList.add("pdf-root");

        this.header = document.createElement("div");
        this.header.className = "pdf-header";
        this.titleEl = document.createElement("span");
        this.titleEl.className = "pdf-title";
        this.zoomGroup = document.createElement("div");
        this.zoomGroup.className = "pdf-zoom";
        const zoomOut = document.createElement("button");
        zoomOut.className = "pdf-zoom-btn";
        zoomOut.textContent = "−";
        zoomOut.title = "Diminuir zoom";
        zoomOut.addEventListener("click", () => this.changeZoom(-25));
        this.zoomLabel = document.createElement("span");
        this.zoomLabel.className = "pdf-zoom-label";
        const zoomIn = document.createElement("button");
        zoomIn.className = "pdf-zoom-btn";
        zoomIn.textContent = "+";
        zoomIn.title = "Aumentar zoom";
        zoomIn.addEventListener("click", () => this.changeZoom(25));
        const zoomFit = document.createElement("button");
        zoomFit.className = "pdf-zoom-btn";
        zoomFit.textContent = "Ajustar";
        zoomFit.title = "Ajustar à largura";
        zoomFit.addEventListener("click", () => this.setZoom(100));
        this.zoomGroup.appendChild(zoomOut);
        this.zoomGroup.appendChild(this.zoomLabel);
        this.zoomGroup.appendChild(zoomIn);
        this.zoomGroup.appendChild(zoomFit);

        this.exportBtn = document.createElement("button");
        this.exportBtn.className = "pdf-export";
        this.exportBtn.textContent = "Exportar PDF";
        this.exportBtn.addEventListener("click", () => this.exportPdf());
        this.nav = document.createElement("div");
        this.nav.className = "pdf-nav";
        this.prevBtn = document.createElement("button");
        this.prevBtn.className = "pdf-nav-btn";
        this.prevBtn.textContent = "◀ Anterior";
        this.prevBtn.addEventListener("click", () => this.goToPage(this.currentPage - 1));
        this.navLabel = document.createElement("span");
        this.navLabel.className = "pdf-nav-label";
        this.pageInput = document.createElement("input");
        this.pageInput.type = "number";
        this.pageInput.min = "1";
        this.pageInput.className = "pdf-nav-input";
        this.pageInput.title = "Digite o número da página e pressione Enter";
        this.pageInput.addEventListener("keydown", (e: KeyboardEvent) => {
            if (e.key === "Enter") {
                this.goToPage(Math.floor(Number(this.pageInput.value)));
                this.pageInput.blur();
            }
        });
        this.pageInput.addEventListener("change", () => {
            this.goToPage(Math.floor(Number(this.pageInput.value)));
        });
        this.totalLabel = document.createElement("span");
        this.totalLabel.className = "pdf-nav-label";
        this.nextBtn = document.createElement("button");
        this.nextBtn.className = "pdf-nav-btn";
        this.nextBtn.textContent = "Próxima ▶";
        this.nextBtn.addEventListener("click", () => this.goToPage(this.currentPage + 1));
        this.nav.appendChild(this.prevBtn);
        this.nav.appendChild(this.navLabel);
        this.nav.appendChild(this.pageInput);
        this.nav.appendChild(this.totalLabel);
        this.nav.appendChild(this.nextBtn);
        this.nav.style.display = "none";

        // Barra de cima: título, navegação entre páginas, zoom e exportar.
        this.header.appendChild(this.titleEl);
        this.header.appendChild(this.nav);
        this.header.appendChild(this.zoomGroup);
        this.testBtn = document.createElement("button");
        this.testBtn.className = "pdf-export";
        this.testBtn.textContent = "Testar exportação";
        this.testBtn.title = "Teste: salva um arquivo de texto simples";
        this.testBtn.addEventListener("click", () => this.testExport());
        this.header.appendChild(this.testBtn);
        this.header.appendChild(this.exportBtn);

        this.status = document.createElement("div");
        this.status.className = "pdf-status";
        this.pages = document.createElement("div");
        this.pages.className = "pdf-pages";

        this.root.appendChild(this.header);
        this.root.appendChild(this.status);
        this.root.appendChild(this.pages);

        // A rolagem fica só na área das páginas; a barra de cima não se move.
        this.pages.addEventListener("scroll", () => this.updateCurrentPage());
    }

    public update(options: VisualUpdateOptions): void {
        const dataView = options.dataViews?.[0];
        this.settings = this.readSettings(dataView?.metadata?.objects);
        // Só troca o zoom da barra quando o valor da formatação for alterado.
        if (this.settings.zoom !== this.zoomDoFormato) {
            this.zoomDoFormato = this.settings.zoom;
            this.zoomAtual = this.settings.zoom;
        }
        this.zoomLabel.textContent = `${this.zoomAtual}%`;
        this.root.style.backgroundColor = this.settings.corFundo;
        this.header.style.display = this.settings.mostrarCabecalho ? "flex" : "none";
        this.exportBtn.style.display = this.settings.botaoExportar ? "inline-block" : "none";

        // Modo tabela: entrega todas as linhas (uma por pedaço), sem agrupar nem remover duplicadas.
        const table = dataView?.table;
        const indexOfRole = (role: string): number =>
            table ? table.columns.findIndex(c => !!c.roles && !!c.roles[role]) : -1;
        const iPdf = indexOfRole("pdf");
        const iNome = indexOfRole("nome");
        const iOrdem = indexOfRole("ordem");
        const iTotal = indexOfRole("total");
        const rows = table?.rows ?? [];

        if (!table || iPdf < 0 || rows.length === 0) {
            this.currentBytes = null;
            this.titleEl.textContent = "";
            this.showMessage("Selecione um contrato para visualizar o PDF.");
            return;
        }

        // Usa o contrato da primeira linha e junta somente os pedaços dele, na ordem.
        // Dependendo da versão da API, `values` vem como lista ou como função que devolve a lista.
        const valuesOf = (r: powerbi.DataViewTableRow): powerbi.PrimitiveValue[] => {
            const v: unknown = r.values;
            return typeof v === "function"
                ? Array.from((v as () => Iterable<powerbi.PrimitiveValue>).call(r))
                : (v as powerbi.PrimitiveValue[]);
        };
        const firstName = iNome >= 0 ? String(valuesOf(rows[0])[iNome] ?? "") : "";
        const contratoRows = rows.filter(r => iNome < 0 || String(valuesOf(r)[iNome] ?? "") === firstName);
        const pieces = contratoRows
            .map((r, i) => ({
                ordem: iOrdem >= 0 ? Number(valuesOf(r)[iOrdem]) : i + 1,
                trecho: String(valuesOf(r)[iPdf] ?? ""),
            }))
            .sort((a, b) => a.ordem - b.ordem);
        const esperado = iTotal >= 0 ? Number(valuesOf(contratoRows[0])[iTotal]) : pieces.length;

        this.titleEl.textContent = firstName;
        this.currentName = firstName || "contrato.pdf";

        if (pieces.length !== esperado) {
            this.currentBytes = null;
            this.showMessage(`Faltam pedaços deste PDF: recebidos ${pieces.length} de ${esperado}. Verifique a consulta.`);
            return;
        }

        const base64 = pieces.map(p => p.trecho).join("");
        this.renderPdf(base64, options.viewport.width);
    }

    public enumerateObjectInstances(options: EnumerateVisualObjectInstancesOptions): VisualObjectInstanceEnumeration {
        const instances: VisualObjectInstance[] = [];

        if (options.objectName === "zoom") {
            instances.push({
                objectName: "zoom",
                selector: null as unknown as VisualObjectInstance["selector"],
                properties: { escala: this.settings.zoom },
            });
        } else if (options.objectName === "paginas") {
            instances.push({
                objectName: "paginas",
                selector: null as unknown as VisualObjectInstance["selector"],
                properties: {
                    espacamento: this.settings.espacamento,
                    corFundo: { solid: { color: this.settings.corFundo } },
                },
            });
        } else if (options.objectName === "cabecalho") {
            instances.push({
                objectName: "cabecalho",
                selector: null as unknown as VisualObjectInstance["selector"],
                properties: {
                    mostrar: this.settings.mostrarCabecalho,
                    botaoExportar: this.settings.botaoExportar,
                },
            });
        }

        return instances;
    }

    private readSettings(objects: powerbi.DataViewObjects | undefined): VisualSettings {
        const zoom = Number(objects?.zoom?.escala ?? DEFAULT_SETTINGS.zoom);
        const espacamento = Number(objects?.paginas?.espacamento ?? DEFAULT_SETTINGS.espacamento);
        const fill = objects?.paginas?.corFundo as { solid?: { color?: string } } | undefined;

        return {
            zoom: zoom > 0 ? zoom : DEFAULT_SETTINGS.zoom,
            espacamento: espacamento >= 0 ? espacamento : DEFAULT_SETTINGS.espacamento,
            corFundo: fill?.solid?.color ?? DEFAULT_SETTINGS.corFundo,
            mostrarCabecalho: objects?.cabecalho?.mostrar !== undefined ? Boolean(objects.cabecalho.mostrar) : DEFAULT_SETTINGS.mostrarCabecalho,
            botaoExportar: objects?.cabecalho?.botaoExportar !== undefined ? Boolean(objects.cabecalho.botaoExportar) : DEFAULT_SETTINGS.botaoExportar,
        };
    }

    private showMessage(text: string): void {
        this.currentRender++; // cancela renderizações anteriores
        this.status.textContent = text;
        this.pages.textContent = "";
        this.canvases = [];
        this.nav.style.display = "none";
    }

    /** Teste de diagnóstico: salva um arquivo de texto simples, sem conteúdo binário. */
    private testExport(): void {
        const service = this.host?.downloadService;
        if (!service) {
            this.status.textContent = "Teste: este Power BI não tem serviço de download.";
            return;
        }
        const asPromise = <T>(p: unknown): Promise<T> => Promise.resolve(p as PromiseLike<T>);
        asPromise<powerbi.PrivilegeStatus>(service.exportStatus())
            .then(status => {
                const nome = status === powerbi.PrivilegeStatus.Allowed ? "Allowed"
                    : status === powerbi.PrivilegeStatus.DisabledByAdmin ? "DisabledByAdmin"
                    : status === powerbi.PrivilegeStatus.NotDeclared ? "NotDeclared"
                    : `valor ${String(status)}`;
                this.status.textContent = `Teste: permissão = ${nome}. `;
                return asPromise<boolean>(service.exportVisualsContent("Teste de exportação do visual de PDF.", "teste-exportacao", "txt", "Teste"))
                    .then(saved => {
                        this.status.textContent += saved ? "Arquivo salvo." : "Salvamento retornou cancelado (false).";
                    });
            })
            .catch((err: unknown) => {
                const detalhe = err instanceof Error ? err.message : String(err);
                this.status.textContent = `Teste falhou. Motivo: ${detalhe}`;
            });
    }

    /**
     * Salva o PDF pelo serviço de download do próprio Power BI. O link de download do navegador
     * não funciona dentro do visual, então ele não é usado.
     */
    private exportPdf(): void {
        if (!this.currentBytes) {
            return;
        }
        const service = this.host?.downloadService;
        if (!service) {
            this.status.textContent = "Este Power BI não permite salvar arquivos pelo visual.";
            return;
        }

        // O serviço recebe texto: os bytes do PDF são passados caractere a caractere (um byte por caractere).
        let content = "";
        const bytes = this.currentBytes;
        for (let i = 0; i < bytes.length; i += 8192) {
            content += String.fromCharCode(...Array.from(bytes.subarray(i, i + 8192)));
        }
        const fileName = this.currentName.replace(/\.pdf$/i, "");
        const asPromise = <T>(p: unknown): Promise<T> => Promise.resolve(p as PromiseLike<T>);

        asPromise<powerbi.PrivilegeStatus>(service.exportStatus())
            .then(status => {
                if (status !== powerbi.PrivilegeStatus.Allowed) {
                    this.status.textContent = status === powerbi.PrivilegeStatus.DisabledByAdmin
                        ? "A exportação está desativada pelo administrador do Power BI."
                        : `Este Power BI não permite salvar arquivos pelo visual. Status: ${String(status)}`;
                    return undefined;
                }
                return asPromise<boolean>(service.exportVisualsContent(content, fileName, "pdf", "PDF")).then(saved => {
                    this.status.textContent = saved ? "Arquivo salvo." : "Exportação cancelada.";
                });
            })
            .catch((err: unknown) => {
                const detalhe = err instanceof Error ? err.message : String(err);
                this.status.textContent = `Não foi possível exportar o PDF. Motivo: ${detalhe}`;
                console.error("Erro ao exportar PDF:", err);
            });
    }

    private changeZoom(delta: number): void {
        this.setZoom(this.zoomAtual + delta);
    }

    private setZoom(valor: number): void {
        this.zoomAtual = Math.min(300, Math.max(50, valor));
        this.zoomLabel.textContent = `${this.zoomAtual}%`;
        for (const canvas of this.canvases) {
            canvas.style.width = `${this.zoomAtual}%`;
        }
        this.updateNav();
    }

    private goToPage(page: number): void {
        if (!Number.isFinite(page) || page < 1 || page > this.canvases.length) {
            this.updateNav(); // devolve o campo ao número da página atual
            return;
        }
        const target = this.canvases[page - 1];
        this.pages.scrollTo({ top: target.offsetTop, behavior: "smooth" });
        this.currentPage = page;
        this.updateNav();
    }

    private updateCurrentPage(): void {
        if (this.canvases.length === 0) {
            return;
        }
        const top = this.pages.scrollTop;
        let page = 1;
        for (let i = 0; i < this.canvases.length; i++) {
            if (this.canvases[i].offsetTop <= top + 1) {
                page = i + 1;
            }
        }
        if (page !== this.currentPage) {
            this.currentPage = page;
            this.updateNav();
        }
    }

    private updateNav(): void {
        const total = this.canvases.length;
        this.navLabel.textContent = "Página";
        this.pageInput.max = String(total);
        if (document.activeElement !== this.pageInput) {
            this.pageInput.value = String(this.currentPage);
        }
        this.totalLabel.textContent = `de ${total}`;
        this.prevBtn.disabled = this.currentPage <= 1;
        this.nextBtn.disabled = this.currentPage >= total;
    }

    private async renderPdf(base64: string, width: number): Promise<void> {
        const renderId = ++this.currentRender;
        this.status.textContent = "Carregando PDF...";
        this.pages.textContent = "";
        this.canvases = [];
        this.nav.style.display = "none";

        try {
            const bytes = base64ToBytes(base64);
            this.currentBytes = bytes;
            const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
            if (renderId !== this.currentRender) {
                return;
            }

            this.status.textContent = "";
            // Resolução de renderização acompanha a largura do quadro (e a tela); a exibição usa porcentagem.
            const dpr = window.devicePixelRatio || 1;
            const baseWidth = Math.max(200, width - 16);
            const targetWidth = baseWidth * (this.settings.zoom / 100) * dpr;
            this.pages.style.padding = `${this.settings.espacamento}px 0`;

            for (let n = 1; n <= pdf.numPages; n++) {
                const page = await pdf.getPage(n);
                if (renderId !== this.currentRender) {
                    return;
                }

                const baseViewport = page.getViewport({ scale: 1 });
                const scale = targetWidth / baseViewport.width;
                const viewport = page.getViewport({ scale });

                const canvas = document.createElement("canvas");
                canvas.width = Math.floor(viewport.width);
                canvas.height = Math.floor(viewport.height);
                canvas.style.width = `${this.zoomAtual}%`;
                canvas.style.height = "auto";
                canvas.style.margin = `${this.settings.espacamento}px auto`;
                this.pages.appendChild(canvas);
                this.canvases.push(canvas);

                const context = canvas.getContext("2d");
                if (context) {
                    await page.render({ canvasContext: context, viewport }).promise;
                }
            }

            this.currentPage = 1;
            this.updateNav();
            this.nav.style.display = this.canvases.length > 1 ? "flex" : "none";
        } catch (err) {
            if (renderId === this.currentRender) {
                const detail = err instanceof Error ? err.message : String(err);
                this.status.textContent = `Não foi possível abrir o PDF deste contrato. Motivo: ${detail}`;
            }
            console.error("Erro ao renderizar PDF:", err);
        }
    }
}
