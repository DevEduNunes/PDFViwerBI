"use strict";

import powerbi from "powerbi-visuals-api";
import * as pdfjsLib from "pdfjs-dist";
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
    private status: HTMLDivElement;
    private pages: HTMLDivElement;
    private currentRender: number = 0;
    private settings: VisualSettings = { ...DEFAULT_SETTINGS };
    private currentBytes: Uint8Array | null = null;
    private currentName: string = "contrato.pdf";

    constructor(options?: VisualConstructorOptions) {
        // O plugin gerado pode chamar o construtor sem opções (apenas tipagem); o Power BI sempre as envia.
        if (!options) {
            throw new Error("Visualizador de PDF: opções do construtor ausentes");
        }
        this.root = options.element;
        this.root.classList.add("pdf-root");

        this.header = document.createElement("div");
        this.header.className = "pdf-header";
        this.titleEl = document.createElement("span");
        this.titleEl.className = "pdf-title";
        this.exportBtn = document.createElement("button");
        this.exportBtn.className = "pdf-export";
        this.exportBtn.textContent = "Exportar PDF";
        this.exportBtn.addEventListener("click", () => this.exportPdf());
        this.header.appendChild(this.titleEl);
        this.header.appendChild(this.exportBtn);

        this.status = document.createElement("div");
        this.status.className = "pdf-status";
        this.pages = document.createElement("div");
        this.pages.className = "pdf-pages";

        this.root.appendChild(this.header);
        this.root.appendChild(this.status);
        this.root.appendChild(this.pages);
    }

    public update(options: VisualUpdateOptions): void {
        const dataView = options.dataViews?.[0];
        this.settings = this.readSettings(dataView?.metadata?.objects);
        this.root.style.backgroundColor = this.settings.corFundo;
        this.header.style.display = this.settings.mostrarCabecalho ? "flex" : "none";
        this.exportBtn.style.display = this.settings.botaoExportar ? "inline-block" : "none";

        const categories = dataView?.categorical?.categories ?? [];
        const pdfCategory = categories.find(c => c.source.roles && c.source.roles["pdf"]);
        const nameCategory = categories.find(c => c.source.roles && c.source.roles["nome"]);
        const value = pdfCategory?.values?.[0];
        const name = nameCategory?.values?.[0];

        this.titleEl.textContent = name !== null && name !== undefined && name !== "" ? String(name) : "";
        this.currentName = this.titleEl.textContent || "contrato.pdf";

        if (value === null || value === undefined || value === "") {
            this.currentBytes = null;
            this.showMessage("Selecione um contrato para visualizar o PDF.");
            return;
        }

        this.renderPdf(String(value), options.viewport.width);
    }

    public enumerateObjectInstances(options: EnumerateVisualObjectInstancesOptions): VisualObjectInstanceEnumeration {
        const instances: VisualObjectInstance[] = [];

        if (options.objectName === "zoom") {
            instances.push({
                objectName: "zoom",
                selector: null as unknown as powerbi.visuals.Selector,
                properties: { escala: this.settings.zoom },
            });
        } else if (options.objectName === "paginas") {
            instances.push({
                objectName: "paginas",
                selector: null as unknown as powerbi.visuals.Selector,
                properties: {
                    espacamento: this.settings.espacamento,
                    corFundo: { solid: { color: this.settings.corFundo } },
                },
            });
        } else if (options.objectName === "cabecalho") {
            instances.push({
                objectName: "cabecalho",
                selector: null as unknown as powerbi.visuals.Selector,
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
    }

    private exportPdf(): void {
        if (!this.currentBytes) {
            return;
        }
        const buffer = new ArrayBuffer(this.currentBytes.byteLength);
        new Uint8Array(buffer).set(this.currentBytes);
        const blob = new Blob([buffer], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = this.currentName.toLowerCase().endsWith(".pdf") ? this.currentName : `${this.currentName}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    private async renderPdf(base64: string, width: number): Promise<void> {
        const renderId = ++this.currentRender;
        this.status.textContent = "Carregando PDF...";
        this.pages.textContent = "";

        try {
            const bytes = base64ToBytes(base64);
            this.currentBytes = bytes;
            const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
            if (renderId !== this.currentRender) {
                return;
            }

            this.status.textContent = `${pdf.numPages} página(s)`;
            const baseWidth = Math.max(200, width - 24);
            const targetWidth = baseWidth * (this.settings.zoom / 100);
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
                canvas.style.width = `${Math.floor(viewport.width)}px`;
                canvas.style.margin = `${this.settings.espacamento}px auto`;
                this.pages.appendChild(canvas);

                const context = canvas.getContext("2d");
                if (context) {
                    await page.render({ canvasContext: context, viewport }).promise;
                }
            }
        } catch (err) {
            if (renderId === this.currentRender) {
                this.status.textContent = "Não foi possível abrir o PDF deste contrato.";
            }
            console.error("Erro ao renderizar PDF:", err);
        }
    }
}
