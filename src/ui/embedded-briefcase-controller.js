/**
 * @file src/ui/embedded-briefcase-controller.js
 * @description Controlador desacoplado e testável para a Maleta Tática embutida
 * no Gerador de Ficha (formV6.html). Gerencia estado, persistência por personagem,
 * redimensionamento por FOR/CON, itens customizados 1x1 e importação da ficha.
 * @module EmbeddedBriefcaseController
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.EmbeddedBriefcaseController = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const CUSTOM_ITEMS_STORAGE_KEY = 'kuartor_grid_custom_items';

    function normalizeSearch(str) {
        return String(str || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    }

    function clampAttr(val, fallback) {
        const parsed = parseInt(val, 10);
        if (Number.isNaN(parsed)) return fallback;
        return Math.max(0, Math.min(4, parsed));
    }

    class EmbeddedBriefcaseController {
        /**
         * @param {Object} options
         * @param {Object} options.gridEngine - Instância de GridInventoryEngine (obrigatório).
         * @param {Object} [options.catalogEngine] - Instância de ItemCatalogEngine.
         * @param {Storage|null} [options.storage] - Armazenamento compatível com getItem/setItem.
         * @param {Object|null} [options.sfx] - Motor de efeitos sonoros opcional.
         * @param {string} [options.characterId=''] - ID da ficha ativa.
         * @param {number} [options.forVal=2] - Valor de Força (0..4).
         * @param {number} [options.conVal=2] - Valor de Constituição (0..4).
         */
        constructor(options = {}) {
            if (!options || !options.gridEngine) {
                throw new Error('GridInventoryEngine é obrigatório para EmbeddedBriefcaseController.');
            }

            this.gridEngine = options.gridEngine;
            this.catalogEngine = options.catalogEngine || null;
            this.storage = options.storage !== undefined
                ? options.storage
                : (typeof localStorage !== 'undefined' ? localStorage : null);
            this.sfx = options.sfx || null;

            this.characterId = String(options.characterId || '').trim();
            this.forVal = clampAttr(options.forVal, 2);
            this.conVal = clampAttr(options.conVal, 2);
            this.selectedUid = null;

            this.customItems = this._loadCustomItems();
            this.inv = this._loadInventory();
        }

        _loadCustomItems() {
            if (!this.storage || typeof this.storage.getItem !== 'function') {
                return [];
            }
            try {
                const raw = this.storage.getItem(CUSTOM_ITEMS_STORAGE_KEY);
                if (!raw) return [];
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed) ? parsed.filter(i => i && typeof i === 'object' && i.id) : [];
            } catch (_err) {
                return [];
            }
        }

        _saveCustomItems() {
            if (!this.storage || typeof this.storage.setItem !== 'function') {
                return false;
            }
            try {
                this.storage.setItem(CUSTOM_ITEMS_STORAGE_KEY, JSON.stringify(this.customItems));
                return true;
            } catch (_err) {
                return false;
            }
        }

        _currentStorageKey() {
            return this.gridEngine.getStorageKeyForCharacter(this.characterId);
        }

        _loadInventory() {
            const cap = this.gridEngine.capacityFromAttributes(this.forVal, this.conVal);
            if (!this.storage || typeof this.storage.getItem !== 'function') {
                return this.gridEngine.createInventory(cap.cols, cap.rows);
            }
            try {
                const rawStr = this.storage.getItem(this._currentStorageKey());
                if (!rawStr) {
                    return this.gridEngine.createInventory(cap.cols, cap.rows);
                }
                const parsed = JSON.parse(rawStr);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return this.gridEngine.createInventory(cap.cols, cap.rows);
                }
                return this.gridEngine.restoreInventory(
                    Object.assign({}, parsed, { cols: cap.cols, rows: cap.rows }),
                    id => this.resolveItem(id)
                );
            } catch (_err) {
                return this.gridEngine.createInventory(cap.cols, cap.rows);
            }
        }

        _saveInventory() {
            if (!this.storage || typeof this.storage.setItem !== 'function') {
                return false;
            }
            try {
                this.storage.setItem(this._currentStorageKey(), JSON.stringify(this.inv));
                return true;
            } catch (_err) {
                return false;
            }
        }

        _playSfx(methodName) {
            if (!this.sfx || typeof this.sfx[methodName] !== 'function') return;
            try {
                this.sfx[methodName]();
            } catch (_err) {
                // Fallback silencioso
            }
        }

        _cloneInventory() {
            return {
                cols: this.inv.cols,
                rows: this.inv.rows,
                items: this.inv.items.map(entry => Object.assign({}, entry))
            };
        }

        /**
         * Retorna uma cópia segura do estado atual da maleta.
         */
        getInventory() {
            return this._cloneInventory();
        }

        /**
         * Retorna estatísticas de ocupação da maleta atual.
         */
        getStats() {
            const stats = this.gridEngine.getStats(this.inv, id => this.resolveItem(id));
            return Object.assign({
                cols: this.inv.cols,
                rows: this.inv.rows,
                itemCount: this.inv.items.length
            }, stats);
        }

        getSelectedUid() {
            return this.selectedUid;
        }

        selectItem(uid) {
            if (!uid) {
                this.selectedUid = null;
                return null;
            }
            const exists = this.inv.items.some(e => e.uid === uid);
            this.selectedUid = exists ? uid : null;
            return this.selectedUid;
        }

        /**
         * Resolve um item pelo ID nos itens customizados ou catálogo oficial.
         */
        resolveItem(id) {
            if (!id) return null;
            const custom = this.customItems.find(item => item && item.id === id);
            if (custom) return custom;
            if (this.catalogEngine && typeof this.catalogEngine.getItemById === 'function') {
                return this.catalogEngine.getItemById(id) || null;
            }
            return null;
        }

        /**
         * Lista todos os itens disponíveis (customizados + catálogo), filtrados por termo.
         */
        getAllDisplayItems(searchTerm = '') {
            const catalogItems = (this.catalogEngine && typeof this.catalogEngine.getAllItems === 'function')
                ? this.catalogEngine.getAllItems()
                : [];
            const combined = this.customItems.concat(catalogItems);
            const term = normalizeSearch(searchTerm);
            if (!term) return combined;

            return combined.filter(item => {
                if (!item) return false;
                const haystack = normalizeSearch(
                    `${item.name || ''} ${item.category || ''} ${item.type || ''} ${item.desc || item.description || ''}`
                );
                return haystack.includes(term);
            });
        }

        /**
         * Troca a maleta ativa para outro personagem/ficha.
         */
        switchCharacter(characterId, forVal, conVal) {
            this.characterId = String(characterId || '').trim();
            if (forVal !== undefined) this.forVal = clampAttr(forVal, this.forVal);
            if (conVal !== undefined) this.conVal = clampAttr(conVal, this.conVal);
            this.selectedUid = null;
            this.inv = this._loadInventory();
            return this._cloneInventory();
        }

        /**
         * Atualiza dimensões da maleta quando FOR ou CON da ficha mudam.
         */
        syncDimensions(forVal, conVal) {
            const nextFor = clampAttr(forVal, this.forVal);
            const nextCon = clampAttr(conVal, this.conVal);
            const cap = this.gridEngine.capacityFromAttributes(nextFor, nextCon);
            this.forVal = nextFor;
            this.conVal = nextCon;

            if (this.inv.cols === cap.cols && this.inv.rows === cap.rows) {
                return this._cloneInventory();
            }

            this.inv = this.gridEngine.restoreInventory(
                Object.assign({}, this.inv, { cols: cap.cols, rows: cap.rows }),
                id => this.resolveItem(id)
            );
            if (this.selectedUid && !this.inv.items.some(e => e.uid === this.selectedUid)) {
                this.selectedUid = null;
            }
            this._saveInventory();
            return this._cloneInventory();
        }

        /**
         * Posiciona um item em coordenadas específicas (x, y).
         */
        placeNewItem(itemId, x, y, rotated = false) {
            const item = this.resolveItem(itemId);
            if (!item) {
                throw new Error(`Item não encontrado: ${itemId}`);
            }
            this.inv = this.gridEngine.placeItem(
                this.inv,
                item,
                x,
                y,
                Boolean(rotated),
                id => this.resolveItem(id)
            );
            const placedEntry = this.inv.items[this.inv.items.length - 1];
            this.selectedUid = placedEntry ? placedEntry.uid : null;
            this._saveInventory();
            this._playSfx('playConditionToggle');
            return this._cloneInventory();
        }

        /**
         * Posiciona um item automaticamente no primeiro espaço disponível da grade.
         */
        autoPlaceItem(itemOrId) {
            let item = null;
            if (typeof itemOrId === 'string') {
                item = this.resolveItem(itemOrId);
            } else if (itemOrId && typeof itemOrId === 'object') {
                item = itemOrId;
            }

            if (!item || !item.id) {
                return {
                    ok: false,
                    message: 'Item inválido ou não encontrado no catálogo.',
                    inv: this._cloneInventory()
                };
            }

            const resolver = id => (id === item.id ? item : this.resolveItem(id));

            // Garante que itens ad-hoc não presentes no catálogo sejam persistidos na paleta customizada
            if (!this.resolveItem(item.id)) {
                this.customItems.unshift(item);
                this._saveCustomItems();
            }

            try {
                this.inv = this.gridEngine.autoPlace(this.inv, item, resolver);
                const placedEntry = this.inv.items[this.inv.items.length - 1];
                this.selectedUid = placedEntry ? placedEntry.uid : null;
                this._saveInventory();
                this._playSfx('playConditionToggle');
                return {
                    ok: true,
                    message: `Item "${item.name}" guardado na maleta!`,
                    inv: this._cloneInventory()
                };
            } catch (err) {
                return {
                    ok: false,
                    message: err.message || 'Maleta cheia.',
                    inv: this._cloneInventory()
                };
            }
        }

        /**
         * Move um item existente para novas coordenadas.
         */
        moveItem(uid, x, y, rotated) {
            this.inv = this.gridEngine.moveItem(
                this.inv,
                uid,
                x,
                y,
                id => this.resolveItem(id),
                rotated
            );
            this.selectedUid = uid;
            this._saveInventory();
            this._playSfx('playConditionToggle');
            return this._cloneInventory();
        }

        /**
         * Gira o item selecionado em 90 graus.
         */
        rotateSelected() {
            if (!this.selectedUid) {
                return {
                    ok: false,
                    message: 'Selecione um item na maleta para girar.',
                    inv: this._cloneInventory()
                };
            }
            try {
                this.inv = this.gridEngine.rotateItem(
                    this.inv,
                    this.selectedUid,
                    id => this.resolveItem(id)
                );
                this._saveInventory();
                this._playSfx('playConditionToggle');
                return {
                    ok: true,
                    message: 'Item rotacionado.',
                    inv: this._cloneInventory()
                };
            } catch (err) {
                return {
                    ok: false,
                    message: err.message || 'Não há espaço para girar este item.',
                    inv: this._cloneInventory()
                };
            }
        }

        /**
         * Remove o item selecionado da maleta.
         */
        removeSelected() {
            if (!this.selectedUid) {
                return {
                    ok: false,
                    message: 'Selecione um item na maleta para descartar.',
                    inv: this._cloneInventory()
                };
            }
            this.inv = this.gridEngine.removeItem(this.inv, this.selectedUid);
            this.selectedUid = null;
            this._saveInventory();
            this._playSfx('playConditionToggle');
            return {
                ok: true,
                message: 'Item descartado da maleta.',
                inv: this._cloneInventory()
            };
        }

        /**
         * Remove todos os itens da maleta mantendo suas dimensões atuais.
         */
        clearAll() {
            this.inv = this.gridEngine.createInventory(this.inv.cols, this.inv.rows);
            this.selectedUid = null;
            this._saveInventory();
            this._playSfx('playConditionToggle');
            return this._cloneInventory();
        }

        /**
         * Importa itens do inventário estruturado da ficha para a maleta.
         */
        importFromSheetInventory(sheetInventory) {
            const res = this.gridEngine.importItemsFromSheetInventory(
                this.inv,
                sheetInventory,
                id => this.resolveItem(id)
            );
            this.inv = res.inv;
            if (res.importedCount > 0) {
                this._saveInventory();
                this._playSfx('playConditionToggle');
            }
            return {
                importedCount: res.importedCount,
                skippedCount: res.skippedCount,
                inv: this._cloneInventory()
            };
        }

        /**
         * Cria um item customizado (ex.: consumível 1x1) e opcionalmente guarda na maleta.
         */
        createAndPlaceCustomItem(data, placeInGrid = true) {
            const newItem = this.gridEngine.createCustomItem(data);
            this.customItems.unshift(newItem);
            this._saveCustomItems();

            if (!placeInGrid) {
                return {
                    item: newItem,
                    placed: false,
                    message: `Item "${newItem.name}" (${newItem.w}×${newItem.h}) adicionado à paleta.`,
                    inv: this._cloneInventory()
                };
            }

            const placedRes = this.autoPlaceItem(newItem);
            return {
                item: newItem,
                placed: placedRes.ok,
                message: placedRes.ok
                    ? `Item "${newItem.name}" (${newItem.w}×${newItem.h}) criado e guardado na maleta!`
                    : `Item "${newItem.name}" (${newItem.w}×${newItem.h}) salvo na paleta, mas não coube na maleta: ${placedRes.message}`,
                inv: placedRes.inv
            };
        }
    }

    return EmbeddedBriefcaseController;
}));
