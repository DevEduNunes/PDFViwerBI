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
    botaoExportar: false,
};

/**
 * Última página vista de cada contrato. Fica no nível do módulo (e não na instância do visual),
 * porque o Power BI recria o visual ao trocar de aba e a instância antiga é descartada.
 */
const paginasLembradas = new Map<string, number>();

/** Deixa o texto comparável: sem acento, minúsculo e com espaços simples. */
function normalizarTexto(texto: string): string {
    return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
}

/** Uma letra sem acento e minúscula; mantém 1 caractere por caractere, para as posições baterem. */
function normalizarCaractere(c: string): string {
    return (c.normalize("NFD").charAt(0).toLowerCase().charAt(0)) || c;
}

/** Trecho de texto de uma página, com sua posição (frações da página, de 0 a 1). */
interface Corte {
    inicio: number;
    fim: number;
    left: number;
    top: number;
    width: number;
    height: number;
}

interface PaginaTexto {
    texto: string;
    cortes: Corte[];
}

interface Ocorrencia {
    pagina: number;
    inicio: number;
    fim: number;
}

/** Junta os trechos da página em um texto só (separados por espaço) e guarda a posição de cada um. */
function montarTextoPagina(itens: unknown[], base: { width: number; height: number; transform: number[] }): PaginaTexto {
    let texto = "";
    const cortes: Corte[] = [];
    for (const item of itens) {
        if (!item || typeof item !== "object" || !("str" in item)) {
            continue;
        }
        const it = item as { str: string; transform: number[]; width: number; height: number };
        if (!it.str) {
            continue;
        }
        const m = pdfjsLib.Util.transform(base.transform, it.transform);
        const larguraCanvas = it.width * Math.hypot(m[0], m[1]);
        const alturaCanvas = Math.hypot(m[2], m[3]) || it.height;
        const inicio = texto.length;
        for (const ch of it.str) {
            texto += normalizarCaractere(ch);
        }
        cortes.push({
            inicio,
            fim: texto.length,
            left: m[4] / base.width,
            top: (m[5] - alturaCanvas) / base.height,
            width: larguraCanvas / base.width,
            height: alturaCanvas / base.height,
        });
        texto += " ";
    }
    return { texto, cortes };
}

/** Retângulos (frações da página) que cobrem o trecho [inicio, fim) do texto da página. */
function retangulosDoIntervalo(pagina: PaginaTexto, inicio: number, fim: number): Corte[] {
    const retangulos: Corte[] = [];
    for (const corte of pagina.cortes) {
        const tamanho = corte.fim - corte.inicio;
        if (tamanho <= 0 || corte.fim <= inicio || corte.inicio >= fim) {
            continue;
        }
        const a = Math.max(inicio, corte.inicio) - corte.inicio;
        const b = Math.min(fim, corte.fim) - corte.inicio;
        retangulos.push({
            inicio: 0,
            fim: 0,
            left: corte.left + (corte.width * a) / tamanho,
            top: corte.top,
            width: (corte.width * (b - a)) / tamanho,
            height: corte.height,
        });
    }
    return retangulos;
}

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
    private lastBase64: string = "";
    private chaveContrato: string = "";
    private lastRenderKey: string = "";
    private currentRender: number = 0;
    private settings: VisualSettings = { ...DEFAULT_SETTINGS };
    private currentBytes: Uint8Array | null = null;
    private currentName: string = "contrato.pdf";
    private pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
    private searchBar: HTMLDivElement;
    private searchInput: HTMLInputElement;
    private searchBtn: HTMLButtonElement;
    private searchInfo: HTMLSpanElement;
    private textoPaginas: PaginaTexto[] | null = null;
    private overlays: HTMLDivElement[] = [];
    private paginaPersistida: number = 0;
    private contratoPersistido: string = "";
    private termoBusca: string = "";
    private ocorrencias: Ocorrencia[] = [];
    private indiceOcorrencia: number = -1;
    private buscaId: number = 0;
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
        this.header.appendChild(this.exportBtn);

        // Barra de busca no texto do PDF.
        this.searchBar = document.createElement("div");
        this.searchBar.className = "pdf-search";
        this.searchInput = document.createElement("input");
        this.searchInput.type = "search";
        this.searchInput.className = "pdf-search-input";
        this.searchInput.placeholder = "Buscar no PDF";
        this.searchInput.addEventListener("keydown", (e: KeyboardEvent) => {
            if (e.key === "Enter") {
                e.preventDefault();
                this.buscarOuProxima();
            }
        });
        this.searchInput.addEventListener("input", () => {
            if (!this.searchInput.value.trim()) {
                this.limparBusca();
            }
        });
        this.searchBtn = document.createElement("button");
        this.searchBtn.className = "pdf-nav-btn";
        this.searchBtn.textContent = "Buscar";
        this.searchBtn.addEventListener("click", () => this.buscarOuProxima());
        const anteriorBusca = document.createElement("button");
        anteriorBusca.className = "pdf-nav-btn";
        anteriorBusca.textContent = "◀";
        anteriorBusca.title = "Ocorrência anterior";
        anteriorBusca.addEventListener("click", () => this.navegarOcorrencia(-1));
        const proximaBusca = document.createElement("button");
        proximaBusca.className = "pdf-nav-btn";
        proximaBusca.textContent = "▶";
        proximaBusca.title = "Próxima ocorrência";
        proximaBusca.addEventListener("click", () => this.navegarOcorrencia(1));
        this.searchInfo = document.createElement("span");
        this.searchInfo.className = "pdf-search-info";
        this.searchBar.appendChild(this.searchInput);
        this.searchBar.appendChild(this.searchBtn);
        this.searchBar.appendChild(anteriorBusca);
        this.searchBar.appendChild(proximaBusca);
        this.searchBar.appendChild(this.searchInfo);

        this.status = document.createElement("div");
        this.status.className = "pdf-status";
        this.pages = document.createElement("div");
        this.pages.className = "pdf-pages";

        this.root.appendChild(this.header);
        this.root.appendChild(this.searchBar);
        this.root.appendChild(this.status);
        this.root.appendChild(this.pages);

        // A rolagem fica só na área das páginas; a barra de cima não se move.
        this.pages.addEventListener("scroll", () => this.updateCurrentPage());
    }

    public update(options: VisualUpdateOptions): void {
        const dataView = options.dataViews?.[0];
        this.settings = this.readSettings(dataView?.metadata?.objects);
        // Última página guardada no próprio relatório: sobrevive quando o Power BI recria o visual.
        const estado = dataView?.metadata?.objects?.estado;
        this.paginaPersistida = Number(estado?.pagina ?? 0) || 0;
        this.contratoPersistido = String(estado?.contrato ?? "");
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
        // Com mais de um contrato no filtro não renderiza nenhum PDF: evita decodificar e desenhar
        // um arquivo escolhido por acaso (o primeiro da lista) e libera a memória do anterior.
        if (iNome >= 0 && new Set(rows.map(r => String(valuesOf(r)[iNome] ?? ""))).size > 1) {
            this.currentBytes = null;
            this.lastBase64 = "";
            this.lastRenderKey = "";
            this.titleEl.textContent = "";
            this.limparBusca();
            this.searchInput.value = "";
            this.pdfDoc?.destroy();
            this.pdfDoc = null;
            this.showMessage("Selecione um contrato no filtro para visualizar o PDF.");
            return;
        }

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
        const width = options.viewport.width;
        const chaveRender = `${width}|${this.settings.zoom}|${this.settings.espacamento}`;
        const mesmoPdf = base64 === this.lastBase64;
        if (!mesmoPdf) {
            // Contrato novo: a busca anterior não vale mais.
            this.limparBusca();
            this.searchInput.value = "";
        }

        // Trocar de aba faz o Power BI chamar update() de novo. Se nada do PDF mudou, não renderiza.
        if (mesmoPdf && chaveRender === this.lastRenderKey && this.pages.childElementCount > 0) {
            this.posicionarDestaques();
            return;
        }

        this.lastBase64 = base64;
        this.lastRenderKey = chaveRender;
        this.chaveContrato = `${firstName}|${esperado}`;
        // Mesmo contrato com outro tamanho mantém a página; ao voltar de outra aba usa a última página vista.
        const paginaLembrada = (this.contratoPersistido === this.chaveContrato && this.paginaPersistida > 0)
            ? this.paginaPersistida
            : (paginasLembradas.get(this.chaveContrato) ?? 1);
        this.renderPdf(base64, width, mesmoPdf ? this.currentPage : paginaLembrada);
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
        this.posicionarDestaques();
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
        if (this.chaveContrato) {
            paginasLembradas.set(this.chaveContrato, page);
            this.persistirPagina(page);
        }
        this.updateNav();
    }

    /** Guarda no relatório a página e o contrato atuais (só quando mudam). */
    private persistirPagina(page: number): void {
        if (this.paginaPersistida === page && this.contratoPersistido === this.chaveContrato) {
            return;
        }
        this.paginaPersistida = page;
        this.contratoPersistido = this.chaveContrato;
        this.host.persistProperties({
            merge: [{
                objectName: "estado",
                selector: null as unknown as VisualObjectInstance["selector"],
                properties: { pagina: page, contrato: this.chaveContrato },
            }],
        });
    }

    /** Busca o termo digitado; se já foi buscado, vai para a próxima ocorrência. */
    private buscarOuProxima(): void {
        const termo = this.searchInput.value.trim();
        if (!termo) {
            this.limparBusca();
            return;
        }
        if (termo !== this.termoBusca) {
            void this.buscar(termo);
        } else {
            this.navegarOcorrencia(1);
        }
    }

    private async buscar(termo: string): Promise<void> {
        const doc = this.pdfDoc;
        if (!doc) {
            this.searchInfo.textContent = "Abra um PDF primeiro.";
            return;
        }
        const id = ++this.buscaId;
        this.termoBusca = termo;
        this.searchInfo.textContent = "Buscando...";
        const alvo = normalizarTexto(termo);

        // O texto e a posição de cada trecho são lidos uma única vez por contrato e guardados.
        if (this.textoPaginas === null) {
            const paginas: PaginaTexto[] = [];
            for (let n = 1; n <= doc.numPages; n++) {
                const page = await doc.getPage(n);
                const conteudo = await page.getTextContent();
                const base = page.getViewport({ scale: 1 });
                paginas.push(montarTextoPagina(conteudo.items, base));
                if (id !== this.buscaId) {
                    return; // outra busca começou ou o contrato mudou
                }
            }
            this.textoPaginas = paginas;
        }

        this.ocorrencias = [];
        if (alvo) {
            this.textoPaginas.forEach((pagina, indice) => {
                let posicao = pagina.texto.indexOf(alvo);
                while (posicao >= 0) {
                    this.ocorrencias.push({ pagina: indice + 1, inicio: posicao, fim: posicao + alvo.length });
                    posicao = pagina.texto.indexOf(alvo, posicao + alvo.length);
                }
            });
        }

        if (this.ocorrencias.length === 0) {
            this.indiceOcorrencia = -1;
            this.searchInfo.textContent = "Nenhuma ocorrência.";
            this.desenharDestaques();
            return;
        }
        this.indiceOcorrencia = 0;
        this.goToPage(this.ocorrencias[0].pagina);
        this.atualizarInfoBusca();
        this.desenharDestaques();
    }

    private navegarOcorrencia(delta: number): void {
        const total = this.ocorrencias.length;
        if (total === 0) {
            return;
        }
        this.indiceOcorrencia = (this.indiceOcorrencia + delta + total) % total;
        this.goToPage(this.ocorrencias[this.indiceOcorrencia].pagina);
        this.atualizarInfoBusca();
        this.desenharDestaques();
    }

    private atualizarInfoBusca(): void {
        const total = this.ocorrencias.length;
        this.searchInfo.textContent = `${this.indiceOcorrencia + 1} de ${total} · pág. ${this.ocorrencias[this.indiceOcorrencia].pagina}`;
    }

    /** Pinta os destaques de todas as ocorrências; a atual fica em laranja. */
    private desenharDestaques(): void {
        for (const camada of this.overlays) {
            camada.textContent = "";
        }
        this.ocorrencias.forEach((ocorrencia, indice) => {
            const camada = this.overlays[ocorrencia.pagina - 1];
            const paginaTexto = this.textoPaginas?.[ocorrencia.pagina - 1];
            if (!camada || !paginaTexto) {
                return;
            }
            for (const retangulo of retangulosDoIntervalo(paginaTexto, ocorrencia.inicio, ocorrencia.fim)) {
                const div = document.createElement("div");
                div.className = indice === this.indiceOcorrencia ? "pdf-hl-rect pdf-hl-atual" : "pdf-hl-rect";
                div.style.left = `${retangulo.left * 100}%`;
                div.style.top = `${retangulo.top * 100}%`;
                div.style.width = `${retangulo.width * 100}%`;
                div.style.height = `${retangulo.height * 100}%`;
                camada.appendChild(div);
            }
        });
    }

    /** Alinha as camadas de destaque com a área de cada página na tela. */
    private posicionarDestaques(): void {
        this.canvases.forEach((canvas, i) => {
            const camada = this.overlays[i];
            if (!camada) {
                return;
            }
            camada.style.left = `${canvas.offsetLeft}px`;
            camada.style.top = `${canvas.offsetTop}px`;
            camada.style.width = `${canvas.offsetWidth}px`;
            camada.style.height = `${canvas.offsetHeight}px`;
        });
    }

    private limparBusca(): void {
        this.buscaId++;
        this.termoBusca = "";
        this.ocorrencias = [];
        this.indiceOcorrencia = -1;
        this.textoPaginas = null;
        this.searchInfo.textContent = "";
        this.desenharDestaques();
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

    private async renderPdf(base64: string, width: number, paginaAlvo: number = 1): Promise<void> {
        const renderId = ++this.currentRender;
        this.status.textContent = "Carregando PDF...";
        this.pages.textContent = "";
        this.canvases = [];
        this.overlays = [];
        this.nav.style.display = "none";

        try {
            const bytes = base64ToBytes(base64);
            this.currentBytes = bytes;
            const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
            if (renderId !== this.currentRender) {
                return;
            }
            this.pdfDoc = pdf;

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
                // Camada de destaque da busca, por cima da página.
                const camada = document.createElement("div");
                camada.className = "pdf-hl";
                this.pages.appendChild(camada);
                this.overlays.push(camada);

                const context = canvas.getContext("2d");
                if (context) {
                    await page.render({ canvasContext: context, viewport }).promise;
                }
            }

            // goToPage rola a área de páginas até a página escolhida, não só atualiza o número.
            this.goToPage(Math.min(Math.max(1, paginaAlvo), Math.max(1, this.canvases.length)));
            this.nav.style.display = this.canvases.length > 1 ? "flex" : "none";
            this.posicionarDestaques();
            this.desenharDestaques();
        } catch (err) {
            if (renderId === this.currentRender) {
                const detail = err instanceof Error ? err.message : String(err);
                this.status.textContent = `Não foi possível abrir o PDF deste contrato. Motivo: ${detail}`;
            }
            console.error("Erro ao renderizar PDF:", err);
        }
    }
}
