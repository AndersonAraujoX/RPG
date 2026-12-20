/**
 * @file src/core/design-system-tokens.js
 * @description Tokens semânticos do Design System unificado "Códice de Obsidiana, Bronze & Lacre Carmesim"
 * do Portal de Kuar-Tor, com utilitários puros de cálculo e validação de contraste WCAG 2.2 AA.
 * @module KuarTorDesignTokens
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.KuarTorDesignTokens = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const COLORS = Object.freeze({
        void: '#04070D',
        obsidian: '#16110D',
        iron: '#241B14',
        primary: '#0250CC',
        crimson: '#991B1B',
        secondary: '#FDC800',
        bronze: '#D4A553',
        arcane: '#38E8DF',
        parchment: '#F1E6D0',
        muted: '#C2B39B',
        success: '#16A34A',
        warning: '#D97706',
        danger: '#DC2626',
        white: '#FFFFFF'
    });

    const TYPOGRAPHY = Object.freeze({
        display: 'Cinzel Decorative',
        heading: 'Cinzel',
        body: 'Crimson Pro',
        mono: 'IBM Plex Mono',
        scale: Object.freeze([12, 14, 16, 20, 24, 32])
    });

    const SPACING = Object.freeze({
        base: 8,
        xs: 4,
        sm: 8,
        md: 16,
        lg: 24,
        xl: 32
    });

    /**
     * Converte uma cor hexadecimal (#RGB ou #RRGGBB) em componentes RGB (0..255).
     * @param {string} hex
     * @returns {{ r: number, g: number, b: number }}
     */
    function parseHexColor(hex) {
        if (typeof hex !== 'string') {
            throw new Error('Cor hexadecimal inválida: esperado string.');
        }
        const cleaned = hex.trim().replace(/^#/, '');
        if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
            return {
                r: parseInt(cleaned[0] + cleaned[0], 16),
                g: parseInt(cleaned[1] + cleaned[1], 16),
                b: parseInt(cleaned[2] + cleaned[2], 16)
            };
        }
        if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
            return {
                r: parseInt(cleaned.slice(0, 2), 16),
                g: parseInt(cleaned.slice(2, 4), 16),
                b: parseInt(cleaned.slice(4, 6), 16)
            };
        }
        throw new Error(`Cor hexadecimal inválida: "${hex}".`);
    }

    function channelToLinear(value) {
        const srgb = value / 255;
        return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
    }

    /**
     * Calcula a luminância relativa WCAG 2.2 (0..1) de uma cor hexadecimal.
     * @param {string} hex
     * @returns {number}
     */
    function relativeLuminance(hex) {
        const { r, g, b } = parseHexColor(hex);
        return (0.2126 * channelToLinear(r))
            + (0.7152 * channelToLinear(g))
            + (0.0722 * channelToLinear(b));
    }

    /**
     * Calcula a razão de contraste WCAG 2.2 (1..21) entre foreground e background.
     * @param {string} fgHex
     * @param {string} bgHex
     * @returns {number}
     */
    function contrastRatio(fgHex, bgHex) {
        const l1 = relativeLuminance(fgHex);
        const l2 = relativeLuminance(bgHex);
        const lighter = Math.max(l1, l2);
        const darker = Math.min(l1, l2);
        return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
    }

    /**
     * Verifica se um par de cores atende ao nível WCAG 2.2 AA.
     * @param {string} fgHex
     * @param {string} bgHex
     * @param {boolean} [isLargeText=false]
     * @returns {boolean}
     */
    function meetsWcagAA(fgHex, bgHex, isLargeText = false) {
        const threshold = isLargeText ? 3.0 : 4.5;
        return contrastRatio(fgHex, bgHex) >= threshold;
    }

    /**
     * Valida os principais pares de texto/superfície da paleta de Alta Fantasia Sombria.
     * @returns {{ valid: boolean, pairs: Array<{ name: string, fg: string, bg: string, ratio: number, threshold: number, pass: boolean }> }}
     */
    function validatePaletteContrast() {
        const checks = [
            { name: 'Pergaminho sobre Vazio', fg: COLORS.parchment, bg: COLORS.void, isLargeText: false },
            { name: 'Pergaminho sobre Obsidiana Quente', fg: COLORS.parchment, bg: COLORS.obsidian, isLargeText: false },
            { name: 'Pergaminho sobre Bronze/Ferro', fg: COLORS.parchment, bg: COLORS.iron, isLargeText: false },
            { name: 'Secundário sobre Vazio', fg: COLORS.muted, bg: COLORS.void, isLargeText: false },
            { name: 'Secundário sobre Obsidiana Quente', fg: COLORS.muted, bg: COLORS.obsidian, isLargeText: false },
            { name: 'Secundário sobre Bronze/Ferro', fg: COLORS.muted, bg: COLORS.iron, isLargeText: false },
            { name: 'Ouro sobre Vazio', fg: COLORS.secondary, bg: COLORS.void, isLargeText: false },
            { name: 'Ouro sobre Obsidiana Quente', fg: COLORS.secondary, bg: COLORS.obsidian, isLargeText: false },
            { name: 'Bronze sobre Vazio', fg: COLORS.bronze, bg: COLORS.void, isLargeText: false },
            { name: 'Bronze sobre Obsidiana Quente', fg: COLORS.bronze, bg: COLORS.obsidian, isLargeText: false },
            { name: 'Éter Arcano sobre Obsidiana Quente', fg: COLORS.arcane, bg: COLORS.obsidian, isLargeText: false },
            { name: 'Branco sobre Lacre Carmesim', fg: COLORS.white, bg: COLORS.crimson, isLargeText: false },
            { name: 'Branco sobre Cobalto Real', fg: COLORS.white, bg: COLORS.primary, isLargeText: false },
            { name: 'Vazio sobre Ouro', fg: COLORS.void, bg: COLORS.secondary, isLargeText: false },
            { name: 'Branco sobre Perigo', fg: COLORS.white, bg: COLORS.danger, isLargeText: false },
            { name: 'Sucesso sobre Obsidiana Quente', fg: COLORS.success, bg: COLORS.obsidian, isLargeText: false },
            { name: 'Aviso sobre Obsidiana Quente', fg: COLORS.warning, bg: COLORS.obsidian, isLargeText: false }
        ];

        const pairs = checks.map(c => {
            const threshold = c.isLargeText ? 3.0 : 4.5;
            const ratio = contrastRatio(c.fg, c.bg);
            return {
                name: c.name,
                fg: c.fg,
                bg: c.bg,
                ratio,
                threshold,
                pass: ratio >= threshold
            };
        });

        return {
            valid: pairs.every(p => p.pass),
            pairs
        };
    }

    return {
        COLORS,
        TYPOGRAPHY,
        SPACING,
        parseHexColor,
        relativeLuminance,
        contrastRatio,
        meetsWcagAA,
        validatePaletteContrast
    };
}));
