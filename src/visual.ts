"use strict";

import powerbi from "powerbi-visuals-api";
import * as pdfjsLib from "pdfjs-dist";
import "../style/visual.less";

import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;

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
    private status: HTMLDivElement;
    private pages: HTMLDivElement;
    private currentRender: number = 0;

    constructor(options?: VisualConstructorOptions) {
        // O plugin gerado pode chamar o construtor sem opções (apenas tipagem); o Power BI sempre as envia.
        if (!options) {
            throw new Error("Visualizador de PDF: opções do construtor ausentes");
        }
        this.root = options.element;
        this.root.classList.add("pdf-root");

        this.status = document.createElement("div");
        this.status.className = "pdf-status";
        this.pages = document.createElement("div");
        this.pages.className = "pdf-pages";

        this.root.appendChild(this.status);
        this.root.appendChild(this.pages);
    }

    public update(options: VisualUpdateOptions): void {
        const categories = options.dataViews?.[0]?.categorical?.categories?.[0];
        const value = categories?.values?.[0];

        if (value === null || value === undefined || value === "") {
            this.showMessage("Selecione um contrato para visualizar o PDF.");
            return;
        }

        this.renderPdf(String(value), options.viewport.width);
    }

    private showMessage(text: string): void {
        this.currentRender++; // cancela renderizações anteriores
        this.status.textContent = text;
        this.pages.textContent = "";
    }

    private async renderPdf(base64: string, width: number): Promise<void> {
        const renderId = ++this.currentRender;
        this.status.textContent = "Carregando PDF...";
        this.pages.textContent = "";

        try {
            const pdf = await pdfjsLib.getDocument({ data: base64ToBytes(base64) }).promise;
            if (renderId !== this.currentRender) {
                return;
            }

            this.status.textContent = `${pdf.numPages} página(s)`;
            const targetWidth = Math.max(200, width - 24);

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
