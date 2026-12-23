/**
 * @file src/ui/embedded-briefcase-controller.js
 * @description Controlador desacoplado e testável para a Maleta Tática embutida
 * no Gerador de Ficha (formV6.html). Gerencia estado da grade, slots corporais
 * equipáveis (armas, armaduras, escudos e acessórios) com vínculo bidirecional
 * com a maleta, persistência por personagem, redimensionamento por FOR/CON
 * e criação de itens customizados.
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
    const EQUIPPED_SLOTS = Object.freeze(['mainHand', 'offHand', 'armor', 'accessory1', 'accessory2']);

    function normalizeText(str) {
        return String(str || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    }

    const KNOWN_EQUIP_CATEGORIES = Object.freeze(['armas', 'armaduras', 'escudos', 'acessorios', 'consumiveis']);

    /**
     * Infere a categoria correta de um item legado com base no nome quando a categoria atual
     * é ausente ou genérica (ex.: "Aventura").
     * @param {string} name
     * @param {string} [currentCategory]
     * @returns {string}
     */
    function inferLegacyCategory(name, currentCategory) {
        const curNorm = normalizeText(currentCategory);
        if (curNorm && KNOWN_EQUIP_CATEGORIES.includes(curNorm)) {
            if (curNorm === 'armas') return 'Armas';
            if (curNorm === 'armaduras') return 'Armaduras';
            if (curNorm === 'escudos') return 'Escudos';
            if (curNorm === 'acessorios') return 'Acessórios';
            if (curNorm === 'consumiveis') return 'Consumíveis';
        }
        const n = normalizeText(name);
        if (!n) return currentCategory || 'Aventura';
        if (/\b(armadura|armadra|cota|placa de peito|peitoral|couraca|brunea|elmo)\b/.test(n)) {
            return 'Armaduras';
        }
        if (/\b(escudo|broquel|paves)\b/.test(n)) {
            return 'Escudos';
        }
        if (/\b(espada|adaga|faca|shuriken|lamina|machado|arco|besta|lanca|martelo|zarabatana|cajado|bordao|clava|katana|sabre|punhal)\b/.test(n)) {
            return 'Armas';
        }
        if (/\b(anel|colar|amuleto|capa|manto|bracelete|talism|roupas de frio)\b/.test(n)) {
            return 'Acessórios';
        }
        return currentCategory || 'Aventura';
    }

    /**
     * Extrai valor de Redução de Dano (RD) de textos livres de armadura.
     * @param {string} text
     * @returns {number}
     */
    function extractArmorReductionFromText(text) {
        if (typeof text !== 'string' || !text.trim()) return 0;
        const m1 = text.match(/(\d+)\s*(?:de\s*)?rd\b/i);
        if (m1) return Math.max(0, parseInt(m1[1], 10) || 0);
        const m2 = text.match(/redu[cç][aã]o\s+de\s+dano\s*[:=]?\s*(\d+)/i);
        if (m2) return Math.max(0, parseInt(m2[1], 10) || 0);
        return 0;
    }

    /**
     * Extrai expressão de dano (ex.: "1d6+1", "1d6") de textos livres de arma.
     * @param {string} text
     * @returns {string|null}
     */
    function extractDamageFromText(text) {
        if (typeof text !== 'string' || !text.trim()) return null;
        const m = text.match(/(\d+d\d+(?:\s*[+-]\s*\d+)?)/i);
        return m ? m[1].replace(/\s+/g, '') : null;
    }

    function clampAttr(val, fallback) {
        const parsed = parseInt(val, 10);
        if (Number.isNaN(parsed)) return fallback;
        return Math.max(0, Math.min(4, parsed));
    }

    function createEmptyEquippedMap() {
        return {
            mainHand: null,
            offHand: null,
            armor: null,
            accessory1: null,
            accessory2: null
        };
    }

    /**
     * Determina se um item pode ser equipado nos slots corporais do personagem.
     * Apenas armas, armaduras, escudos e acessórios são equipáveis.
     * @param {Object} item
     * @returns {boolean}
     */
    function isItemEquippable(item) {
        if (!item || typeof item !== 'object') return false;
        const cat = normalizeText(`${item.category || ''} ${item.type || ''}`);
        const name = normalizeText(item.name || '');

        if (cat.includes('consum') || /\b(pocao|elixir|erva|antidoto|racao|flecha|municao)\b/.test(name)) {
            return false;
        }
        if (EQUIPPED_SLOTS.includes(item.slot)) {
            return true;
        }
        if (/arma|armadura|escudo|acessorio/.test(cat)) {
            return true;
        }
        if (item.damage || (parseInt(item.armorReduction || item.armorValue, 10) || 0) > 0 || (parseInt(item.defenseBonus, 10) || 0) > 0) {
            return true;
        }
        return /anel|amuleto|capa|reliquia|colar|bracelete|pingente|talisma|coroa|broche/.test(name);
    }

    /**
     * Retorna a lista de slots corporais compatíveis com um item equipável.
     * @param {Object} item
     * @returns {string[]}
     */
    function getCompatibleSlots(item) {
        if (!isItemEquippable(item)) return [];
        const cat = normalizeText(`${item?.category || ''} ${item?.type || ''}`);
        const name = normalizeText(item?.name || '');

        if (cat.includes('escudo') || name.includes('escudo') || name.includes('broquel')) {
            return ['offHand'];
        }
        if (cat.includes('armadura') || (parseInt(item?.armorReduction || item?.armorValue, 10) || 0) > 0) {
            return ['armor'];
        }
        if (cat.includes('acessorio') || /anel|amuleto|capa|reliquia|colar|bracelete|pingente|talisma|coroa|broche/.test(name)) {
            return ['accessory1', 'accessory2'];
        }
        return ['mainHand', 'offHand'];
    }

    /**
     * Resolve o slot corporal adequado para um item equipável.
     * @param {Object} item
     * @param {Object} equippedSlots
     * @returns {string}
     */
    function resolveSlotForItem(item, equippedSlots = {}) {
        if (item && EQUIPPED_SLOTS.includes(item.slot)) {
            return item.slot;
        }
        const compatible = getCompatibleSlots(item);
        if (compatible.length === 0) return 'mainHand';
        if (compatible.includes('accessory1')) {
            if (!equippedSlots.accessory1) return 'accessory1';
            if (!equippedSlots.accessory2) return 'accessory2';
            return 'accessory1';
        }
        return compatible[0];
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
            this.equipped = this._loadEquipped();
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

        _currentEquippedKey() {
            const cleanId = String(this.characterId || '').trim();
            return cleanId ? `kuartor_grid_equipped_${cleanId}` : 'kuartor_grid_equipped';
        }

        _currentMigrationKey() {
            const cleanId = String(this.characterId || '').trim();
            return cleanId ? `kuartor_grid_migrated_${cleanId}` : 'kuartor_grid_migrated';
        }

        _isMigrated() {
            if (!this.storage || typeof this.storage.getItem !== 'function') return false;
            try {
                return this.storage.getItem(this._currentMigrationKey()) === '1';
            } catch (_err) {
                return false;
            }
        }

        _markMigrated() {
            if (!this.storage || typeof this.storage.setItem !== 'function') return false;
            try {
                this.storage.setItem(this._currentMigrationKey(), '1');
                return true;
            } catch (_err) {
                return false;
            }
        }

        hasAnyItems() {
            if (this.inv.items.length > 0) return true;
            return EQUIPPED_SLOTS.some(slot => Boolean(this.equipped[slot]));
        }

        _findItemByNormalizedName(name) {
            const target = normalizeText(name);
            if (!target) return null;
            const customMatch = this.customItems.find(it => it && normalizeText(it.name) === target);
            if (customMatch) return customMatch;
            if (this.catalogEngine && typeof this.catalogEngine.getAllItems === 'function') {
                const catalog = this.catalogEngine.getAllItems();
                if (Array.isArray(catalog)) {
                    const exact = catalog.find(it => it && normalizeText(it.name) === target);
                    if (exact) return exact;
                }
            }
            return null;
        }

        /**
         * Migra itens legados (fichas antigas com texto livre ou IDs `legacy_*`) para a Maleta Tática
         * e os 5 slots corporais. Idempotente: não sobrescreve maletas já preenchidas nem duplica itens.
         * @param {Array<Object>} legacyItems
         * @param {Object} [options]
         * @param {boolean} [options.force=false] - Se true, ignora a flag de migração e importa mesmo em maleta não vazia.
         * @returns {{ migrated: boolean, equippedCount: number, placedCount: number, skippedCount: number, skippedItems: string[], inv: Object, equipped: Object }}
         */
        migrateLegacyInventory(legacyItems, options = {}) {
            const force = Boolean(options && options.force);
            const autoEquip = Boolean(options && options.autoEquip);
            const result = {
                migrated: false,
                equippedCount: 0,
                placedCount: 0,
                skippedCount: 0,
                skippedItems: [],
                inv: this._cloneInventory(),
                equipped: this.getEquippedSlots()
            };

            if (!Array.isArray(legacyItems) || legacyItems.length === 0) {
                return result;
            }

            if (!force && (this._isMigrated() || this.hasAnyItems())) {
                return result;
            }

            const maxUnits = Math.max(1, this.inv.cols * this.inv.rows);
            let customItemsChanged = false;

            for (const raw of legacyItems) {
                if (!raw || typeof raw !== 'object') continue;
                const rawName = String(raw.name || '').trim();
                const rawId = String(raw.id || raw.itemId || '').trim();
                if (!rawName && !rawId) continue;

                // 1) Tenta por ID exato; 2) Por nome normalizado no catálogo/custom; 3) Cria item customizado
                const combinedText = `${rawName} ${raw.description || raw.desc || ''}`.trim();
                const inferredCategory = inferLegacyCategory(rawName, raw.category);
                const inferredRD = extractArmorReductionFromText(combinedText);
                const inferredDamage = extractDamageFromText(combinedText);

                let resolved = rawId ? this.resolveItem(rawId) : null;
                if (!resolved && rawName) {
                    resolved = this._findItemByNormalizedName(rawName);
                }
                if (!resolved && rawName) {
                    try {
                        resolved = this.gridEngine.createCustomItem({
                            id: rawId && !rawId.startsWith('legacy_') ? rawId : undefined,
                            name: rawName,
                            category: inferredCategory,
                            type: raw.type || 'Item Geral',
                            w: raw.w,
                            h: raw.h,
                            weight: raw.weight,
                            desc: raw.description || raw.desc || '',
                            damage: raw.damage || inferredDamage || null,
                            defenseBonus: raw.defenseBonus || 0,
                            armorReduction: raw.armorValue || raw.armorReduction || inferredRD || 0
                        });
                        this.customItems.unshift(resolved);
                        customItemsChanged = true;
                    } catch (_err) {
                        result.skippedCount++;
                        result.skippedItems.push(rawName || rawId);
                        continue;
                    }
                } else if (resolved) {
                    // Enriquece metadados ausentes em itens já existentes quando inferidos do nome/descrição
                    const needsCatUpdate = (inferredCategory !== (resolved.category || '')) && !KNOWN_EQUIP_CATEGORIES.includes(normalizeText(resolved.category));
                    const needsRdUpdate = inferredRD > 0 && !(Number(resolved.armorReduction || resolved.armorValue) > 0);
                    const needsDmgUpdate = Boolean(inferredDamage) && !resolved.damage;
                    if (needsCatUpdate || needsRdUpdate || needsDmgUpdate) {
                        resolved = Object.assign({}, resolved, {
                            category: needsCatUpdate ? inferredCategory : resolved.category,
                            armorReduction: needsRdUpdate ? inferredRD : (resolved.armorReduction || 0),
                            damage: needsDmgUpdate ? inferredDamage : (resolved.damage || null)
                        });
                        const ciIdx = this.customItems.findIndex(ci => ci && ci.id === resolved.id);
                        if (ciIdx >= 0) {
                            this.customItems[ciIdx] = resolved;
                            customItemsChanged = true;
                        }
                    }
                }
                if (!resolved) {
                    result.skippedCount++;
                    result.skippedItems.push(rawName || rawId);
                    continue;
                }

                const qty = Math.min(maxUnits, Math.max(1, parseInt(raw.quantity || raw.qtd || 1, 10) || 1));
                let remaining = qty;

                // Se veio marcado como equipado (ou autoEquip ativo) e é equipável, tenta equipar direto em slot livre compatível
                if ((raw.isEquipped || autoEquip) && isItemEquippable(resolved)) {
                    const preferred = EQUIPPED_SLOTS.includes(raw.slot) ? raw.slot : null;
                    const compatible = getCompatibleSlots(resolved);
                    const candidateSlot = (preferred && compatible.includes(preferred) && !this.equipped[preferred])
                        ? preferred
                        : compatible.find(s => !this.equipped[s]);

                    if (candidateSlot) {
                        this.equipped[candidateSlot] = Object.assign({}, resolved, {
                            slot: candidateSlot,
                            isEquipped: true
                        });
                        result.equippedCount++;
                        remaining--;
                    }
                }

                // Guarda o restante (ou todos os não-equipáveis) na grade da maleta
                const resolver = id => (id === resolved.id ? resolved : this.resolveItem(id));
                for (let i = 0; i < remaining; i++) {
                    try {
                        this.inv = this.gridEngine.autoPlace(this.inv, resolved, resolver);
                        result.placedCount++;
                    } catch (_err) {
                        result.skippedCount++;
                        result.skippedItems.push(resolved.name);
                    }
                }
            }

            if (customItemsChanged) this._saveCustomItems();
            if (result.equippedCount > 0) this._saveEquipped();
            if (result.placedCount > 0) this._saveInventory();
            if (!force) this._markMigrated();

            result.migrated = (result.equippedCount > 0 || result.placedCount > 0);
            result.inv = this._cloneInventory();
            result.equipped = this.getEquippedSlots();
            return result;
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

        _loadEquipped() {
            const base = createEmptyEquippedMap();
            if (!this.storage || typeof this.storage.getItem !== 'function') {
                return base;
            }
            try {
                const rawStr = this.storage.getItem(this._currentEquippedKey());
                if (!rawStr) return base;
                const parsed = JSON.parse(rawStr);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return base;
                }
                EQUIPPED_SLOTS.forEach(slot => {
                    const entry = parsed[slot];
                    if (entry && typeof entry === 'object' && entry.id && entry.name) {
                        base[slot] = Object.assign({}, entry, { slot, isEquipped: true });
                    }
                });
                return base;
            } catch (_err) {
                return base;
            }
        }

        _saveEquipped() {
            if (!this.storage || typeof this.storage.setItem !== 'function') {
                return false;
            }
            try {
                this.storage.setItem(this._currentEquippedKey(), JSON.stringify(this.equipped));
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
         * Retorna uma cópia segura dos 5 slots corporais equipados.
         */
        getEquippedSlots() {
            const copy = createEmptyEquippedMap();
            EQUIPPED_SLOTS.forEach(slot => {
                if (this.equipped[slot]) {
                    copy[slot] = Object.assign({}, this.equipped[slot]);
                }
            });
            return copy;
        }

        /**
         * Retorna true se um item (ou o item atualmente selecionado) for equipável.
         */
        isItemEquippable(item) {
            return isItemEquippable(item);
        }

        isSelectedEquippable() {
            if (!this.selectedUid) return false;
            const entry = this.inv.items.find(e => e.uid === this.selectedUid);
            if (!entry) return false;
            return isItemEquippable(this.resolveItem(entry.itemId));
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
            const term = normalizeText(searchTerm);
            if (!term) return combined;

            return combined.filter(item => {
                if (!item) return false;
                const haystack = normalizeText(
                    `${item.name || ''} ${item.category || ''} ${item.type || ''} ${item.desc || item.description || ''}`
                );
                return haystack.includes(term);
            });
        }

        /**
         * Troca a maleta e os slots equipados para outro personagem/ficha.
         */
        switchCharacter(characterId, forVal, conVal) {
            this.characterId = String(characterId || '').trim();
            if (forVal !== undefined) this.forVal = clampAttr(forVal, this.forVal);
            if (conVal !== undefined) this.conVal = clampAttr(conVal, this.conVal);
            this.selectedUid = null;
            this.inv = this._loadInventory();
            this.equipped = this._loadEquipped();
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
         * Helper interno atômico para equipar um item já resolvido em um slot corporal.
         * @private
         */
        _equipResolvedItem(item, preferredSlot, baseInv) {
            if (!isItemEquippable(item)) {
                return {
                    ok: false,
                    message: `"${item.name}" não pode ser equipado (apenas armas, armaduras, escudos e acessórios).`,
                    inv: this._cloneInventory(),
                    equipped: this.getEquippedSlots()
                };
            }

            const compatibleSlots = getCompatibleSlots(item);
            let targetSlot = resolveSlotForItem(item, this.equipped);
            if (preferredSlot) {
                if (!EQUIPPED_SLOTS.includes(preferredSlot) || !compatibleSlots.includes(preferredSlot)) {
                    return {
                        ok: false,
                        message: `"${item.name}" não é compatível com este slot corporal.`,
                        inv: this._cloneInventory(),
                        equipped: this.getEquippedSlots()
                    };
                }
                targetSlot = preferredSlot;
            }

            let nextInv = baseInv;
            const previousItem = this.equipped[targetSlot] || null;

            if (previousItem) {
                const prevResolver = id => (id === previousItem.id ? previousItem : this.resolveItem(id));
                if (!this.resolveItem(previousItem.id)) {
                    this.customItems.unshift(Object.assign({}, previousItem, { isEquipped: false }));
                    this._saveCustomItems();
                }
                try {
                    nextInv = this.gridEngine.autoPlace(nextInv, previousItem, prevResolver);
                } catch (_err) {
                    return {
                        ok: false,
                        message: `Sem espaço na maleta para guardar "${previousItem.name}" ao substituir.`,
                        inv: this._cloneInventory(),
                        equipped: this.getEquippedSlots()
                    };
                }
            }

            this.inv = nextInv;
            this.equipped[targetSlot] = Object.assign({}, item, {
                slot: targetSlot,
                isEquipped: true
            });
            this.selectedUid = null;
            this._saveInventory();
            this._saveEquipped();
            this._playSfx('playConditionToggle');

            return {
                ok: true,
                slot: targetSlot,
                item: Object.assign({}, this.equipped[targetSlot]),
                swappedItem: previousItem ? Object.assign({}, previousItem) : null,
                message: previousItem
                    ? `"${item.name}" equipado! "${previousItem.name}" voltou para a maleta.`
                    : `"${item.name}" equipado no personagem!`,
                inv: this._cloneInventory(),
                equipped: this.getEquippedSlots()
            };
        }

        /**
         * Equipa um item específico da maleta (por uid) no slot preferencial informado
         * ou no slot corporal padrão compatível, removendo-o da grade da maleta.
         * @param {number|string} uid
         * @param {string|null} [preferredSlot=null]
         */
        equipItemByUid(uid, preferredSlot = null) {
            if (!uid) {
                return {
                    ok: false,
                    message: 'Selecione uma arma, armadura, escudo ou acessório na maleta para equipar.',
                    inv: this._cloneInventory(),
                    equipped: this.getEquippedSlots()
                };
            }

            const entry = this.inv.items.find(e => e.uid === uid);
            const item = entry ? this.resolveItem(entry.itemId) : null;
            if (!entry || !item) {
                return {
                    ok: false,
                    message: 'Item selecionado não encontrado na maleta.',
                    inv: this._cloneInventory(),
                    equipped: this.getEquippedSlots()
                };
            }

            const nextInv = this.gridEngine.removeItem(this.inv, entry.uid);
            return this._equipResolvedItem(item, preferredSlot, nextInv);
        }

        /**
         * Equipa diretamente um item do catálogo/paleta (sem passar antes pela grade)
         * no slot preferencial informado ou padrão compatível.
         * @param {string} itemId
         * @param {string|null} [preferredSlot=null]
         */
        equipNewItem(itemId, preferredSlot = null) {
            const item = this.resolveItem(itemId);
            if (!item) {
                return {
                    ok: false,
                    message: 'Item não encontrado para equipar.',
                    inv: this._cloneInventory(),
                    equipped: this.getEquippedSlots()
                };
            }
            return this._equipResolvedItem(item, preferredSlot, this.inv);
        }

        /**
         * Equipa o item selecionado da maleta no slot corporal correspondente,
         * removendo-o da grade da maleta. Faz swap atômico caso o slot esteja ocupado.
         */
        equipSelected() {
            return this.equipItemByUid(this.selectedUid, null);
        }

        /**
         * Desequipa o item de um slot corporal e o devolve para a Maleta Tática.
         */
        unequipSlot(slotId) {
            if (!EQUIPPED_SLOTS.includes(slotId) || !this.equipped[slotId]) {
                return {
                    ok: false,
                    message: 'Nenhum item equipado neste slot.',
                    inv: this._cloneInventory(),
                    equipped: this.getEquippedSlots()
                };
            }

            const item = Object.assign({}, this.equipped[slotId], { isEquipped: false });
            if (!this.resolveItem(item.id)) {
                this.customItems.unshift(item);
                this._saveCustomItems();
            }

            const resolver = id => (id === item.id ? item : this.resolveItem(id));
            try {
                this.inv = this.gridEngine.autoPlace(this.inv, item, resolver);
            } catch (_err) {
                return {
                    ok: false,
                    message: 'Maleta cheia: libere espaço antes de desequipar este item.',
                    inv: this._cloneInventory(),
                    equipped: this.getEquippedSlots()
                };
            }

            this.equipped[slotId] = null;
            this._saveInventory();
            this._saveEquipped();
            this._playSfx('playConditionToggle');

            return {
                ok: true,
                slot: slotId,
                item,
                message: `"${item.name}" devolvido para a maleta.`,
                inv: this._cloneInventory(),
                equipped: this.getEquippedSlots()
            };
        }

        /**
         * Exporta lista linear combinando slots equipados + itens na maleta
         * para compatibilidade com fichas, ataques e texto de equipamentos.
         */
        toFlatInventoryList() {
            const list = [];

            EQUIPPED_SLOTS.forEach(slot => {
                const eq = this.equipped[slot];
                if (!eq) return;
                list.push(Object.assign({}, eq, {
                    slot,
                    isEquipped: true,
                    quantity: 1,
                    armorValue: parseInt(eq.armorValue || eq.armorReduction, 10) || 0,
                    defenseBonus: parseInt(eq.defenseBonus, 10) || 0
                }));
            });

            this.inv.items.forEach(entry => {
                const item = this.resolveItem(entry.itemId);
                if (!item) return;
                list.push(Object.assign({}, item, {
                    slot: 'backpack',
                    isEquipped: false,
                    quantity: 1,
                    armorValue: parseInt(item.armorValue || item.armorReduction, 10) || 0,
                    defenseBonus: parseInt(item.defenseBonus, 10) || 0
                }));
            });

            return list;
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
         * Cria um item customizado (ex.: consumível 1x1 ou acessório) e opcionalmente guarda na maleta.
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

        /**
         * Exporta o estado completo da Maleta Tática (v2) para persistência em nuvem.
         * Inclui apenas itens customizados referenciados pela grade ou pelos slots equipados.
         */
        exportState() {
            const referencedIds = new Set();
            if (this.inv && Array.isArray(this.inv.items)) {
                this.inv.items.forEach(it => {
                    if (it && it.itemId) referencedIds.add(String(it.itemId));
                });
            }
            const equippedSlots = this.getEquippedSlots();
            EQUIPPED_SLOTS.forEach(slot => {
                const eq = equippedSlots[slot];
                if (eq && eq.id) referencedIds.add(String(eq.id));
            });

            const referencedCustomItems = Array.isArray(this.customItems)
                ? this.customItems
                    .filter(ci => ci && ci.id && referencedIds.has(String(ci.id)))
                    .map(ci => Object.assign({}, ci))
                : [];

            return {
                inventorySchemaVersion: 2,
                gridInventory: this._cloneInventory(),
                equippedSlots,
                customItems: referencedCustomItems
            };
        }

        /**
         * Importa um estado v2 da Maleta Tática (ex.: vindo do Firestore) para o personagem ativo.
         */
        importState(state) {
            if (!state || typeof state !== 'object') {
                return { imported: false, equippedCount: 0, placedCount: 0 };
            }
            const hasGrid = Boolean(state.gridInventory && typeof state.gridInventory === 'object' && Array.isArray(state.gridInventory.items));
            const hasEquipped = Boolean(state.equippedSlots && typeof state.equippedSlots === 'object');
            if (!hasGrid && !hasEquipped) {
                return { imported: false, equippedCount: 0, placedCount: 0 };
            }

            if (Array.isArray(state.customItems) && state.customItems.length > 0) {
                let customChanged = false;
                state.customItems.forEach(ci => {
                    if (!ci || typeof ci !== 'object' || !ci.id) return;
                    const exists = this.customItems.some(existing => existing && existing.id === ci.id);
                    if (!exists) {
                        this.customItems.unshift(Object.assign({}, ci));
                        customChanged = true;
                    }
                });
                if (customChanged) this._saveCustomItems();
            }

            let placedCount = 0;
            if (hasGrid) {
                const cols = Math.max(1, parseInt(state.gridInventory.cols, 10) || this.inv.cols || 6);
                const rows = Math.max(1, parseInt(state.gridInventory.rows, 10) || this.inv.rows || 4);
                const items = state.gridInventory.items
                    .filter(it => it && typeof it === 'object')
                    .map(it => Object.assign({}, it));
                this.inv = { cols, rows, items };
                placedCount = items.length;
                this._saveInventory();
            }

            let equippedCount = 0;
            if (hasEquipped) {
                const nextEquipped = {};
                EQUIPPED_SLOTS.forEach(slot => {
                    const entry = state.equippedSlots[slot];
                    if (entry && typeof entry === 'object') {
                        nextEquipped[slot] = Object.assign({}, entry, { slot, isEquipped: true });
                        equippedCount += 1;
                    } else {
                        nextEquipped[slot] = null;
                    }
                });
                this.equipped = nextEquipped;
                this._saveEquipped();
            }

            this._markMigrated();
            return { imported: true, equippedCount, placedCount };
        }
    }

    /**
     * Migra em lote TODAS as fichas salvas em localStorage (kuar_tor_saved_sheets e
     * kuartor_active_vtt_character) para a Maleta Tática e os 5 slots corporais.
     * Idempotente: ignora fichas já migradas ou sem itens antigos, salvo se `force: true`.
     * @param {Object} options
     * @param {Object} options.gridEngine - GridInventoryEngine (obrigatório).
     * @param {Object} [options.catalogEngine] - ItemCatalogEngine.
     * @param {Storage|null} [options.storage] - Storage compatível (padrão: localStorage).
     * @param {Function} [options.parseEquipmentText] - Parser de texto legado de equipamentos.
     * @param {Function} [options.syncSheetFn] - Sincronizador opcional (sheetObj, flatList).
     * @param {boolean} [options.force=false] - Se true, força migração mesmo se já marcada.
     * @returns {{ sheetsChecked: number, sheetsMigrated: number, totalEquipped: number, totalPlaced: number, totalSkipped: number, details: Array<Object> }}
     */
    function migrateAllSavedSheets(options = {}) {
        if (!options || !options.gridEngine) {
            throw new Error('GridInventoryEngine é obrigatório para migrateAllSavedSheets.');
        }

        const gridEngine = options.gridEngine;
        const catalogEngine = options.catalogEngine || null;
        const storage = options.storage !== undefined
            ? options.storage
            : (typeof localStorage !== 'undefined' ? localStorage : null);
        const parseEquipmentText = typeof options.parseEquipmentText === 'function'
            ? options.parseEquipmentText
            : null;
        const syncSheetFn = typeof options.syncSheetFn === 'function'
            ? options.syncSheetFn
            : null;
        const force = Boolean(options.force);
        const sheetsKey = options.sheetsKey || 'kuar_tor_saved_sheets';
        const activeVttKey = options.activeVttKey || 'kuartor_active_vtt_character';

        const summary = {
            sheetsChecked: 0,
            sheetsMigrated: 0,
            totalEquipped: 0,
            totalPlaced: 0,
            totalSkipped: 0,
            details: []
        };

        if (!storage || typeof storage.getItem !== 'function') {
            return summary;
        }

        const processedIds = new Set();

        function extractLegacyItems(sheetObj) {
            if (!sheetObj || typeof sheetObj !== 'object') return [];
            if (Array.isArray(sheetObj.inventory) && sheetObj.inventory.length > 0) {
                return sheetObj.inventory.slice();
            }
            const eqText = sheetObj.equipment || sheetObj.equipamento || '';
            if (eqText && parseEquipmentText) {
                try {
                    const parsed = parseEquipmentText(eqText);
                    return Array.isArray(parsed) ? parsed : [];
                } catch (_err) {
                    return [];
                }
            }
            return [];
        }

        function migrateOne(charId, sheetObj) {
            if (!sheetObj || typeof sheetObj !== 'object') return false;
            const legacyItems = extractLegacyItems(sheetObj);
            if (legacyItems.length === 0) return false;

            const attrs = typeof gridEngine.extractAttributesFromSheet === 'function'
                ? gridEngine.extractAttributesFromSheet(sheetObj)
                : { forVal: clampAttr(sheetObj.for, 2), conVal: clampAttr(sheetObj.con, 2) };

            const tempCtrl = new EmbeddedBriefcaseController({
                gridEngine,
                catalogEngine,
                storage,
                characterId: charId,
                forVal: attrs.forVal,
                conVal: attrs.conVal
            });

            const mig = tempCtrl.migrateLegacyInventory(legacyItems, { force });
            if (!mig.migrated) return false;

            const flatList = tempCtrl.toFlatInventoryList();
            const exported = tempCtrl.exportState();
            sheetObj.inventory = flatList;
            sheetObj.gridInventory = exported.gridInventory;
            sheetObj.equippedSlots = exported.equippedSlots;
            sheetObj.customGridItems = exported.customItems;
            sheetObj.inventorySchemaVersion = 2;
            if (syncSheetFn) {
                try {
                    syncSheetFn(sheetObj, flatList);
                } catch (_err) {}
            }

            summary.sheetsMigrated += 1;
            summary.totalEquipped += mig.equippedCount;
            summary.totalPlaced += mig.placedCount;
            summary.totalSkipped += mig.skippedCount;
            summary.details.push({
                id: String(charId),
                name: String(sheetObj.charName || sheetObj.name || charId),
                equippedCount: mig.equippedCount,
                placedCount: mig.placedCount,
                skippedCount: mig.skippedCount
            });
            return true;
        }

        // 1) Migra todas as fichas em kuar_tor_saved_sheets
        let savedSheets = null;
        try {
            const rawSheets = storage.getItem(sheetsKey);
            if (rawSheets) {
                const parsed = JSON.parse(rawSheets);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    savedSheets = parsed;
                }
            }
        } catch (_err) {
            savedSheets = null;
        }

        if (savedSheets) {
            let dirty = false;
            Object.entries(savedSheets).forEach(([key, entry]) => {
                if (!entry || typeof entry !== 'object') return;
                const charId = String(entry.id || key).trim();
                if (!charId) return;
                const sheetObj = (entry.sheetData && typeof entry.sheetData === 'object') ? entry.sheetData : entry;
                summary.sheetsChecked += 1;
                processedIds.add(charId);
                if (migrateOne(charId, sheetObj)) {
                    dirty = true;
                }
            });

            if (dirty && typeof storage.setItem === 'function') {
                try {
                    storage.setItem(sheetsKey, JSON.stringify(savedSheets));
                } catch (_err) {}
            }
        }

        // 2) Migra personagem ativo do VTT se ainda não estiver na lista acima
        let activeVtt = null;
        try {
            const rawVtt = storage.getItem(activeVttKey);
            if (rawVtt) {
                const parsedVtt = JSON.parse(rawVtt);
                if (parsedVtt && typeof parsedVtt === 'object' && !Array.isArray(parsedVtt)) {
                    activeVtt = parsedVtt;
                }
            }
        } catch (_err) {
            activeVtt = null;
        }

        if (activeVtt) {
            const vttId = String(activeVtt.id || 'active_vtt_char').trim();
            if (vttId && !processedIds.has(vttId)) {
                summary.sheetsChecked += 1;
                if (migrateOne(vttId, activeVtt) && typeof storage.setItem === 'function') {
                    try {
                        storage.setItem(activeVttKey, JSON.stringify(activeVtt));
                    } catch (_err) {}
                }
            }
        }

        return summary;
    }

    /**
     * Migra em lote fichas vindas da nuvem (Firestore) para o formato v2 da Maleta Tática.
     * - Fichas já em v2 apenas hidratam o storage local se ele estiver vazio (sem regravar na nuvem).
     * - Fichas legadas são convertidas (ou promovidas do estado local já existente) e salvas via `saveSheetFn`.
     * @param {Object} options
     * @returns {Promise<{ sheetsChecked: number, sheetsMigrated: number, sheetsHydrated: number, totalEquipped: number, totalPlaced: number, totalSkipped: number, errors: Array<Object>, details: Array<Object> }>}
     */
    async function migrateCloudSheets(options = {}) {
        if (!options || !options.gridEngine) {
            throw new Error('GridInventoryEngine é obrigatório para migrateCloudSheets.');
        }

        const sheets = options.sheets;
        const gridEngine = options.gridEngine;
        const catalogEngine = options.catalogEngine || null;
        const storage = options.storage !== undefined
            ? options.storage
            : (typeof localStorage !== 'undefined' ? localStorage : null);
        const parseEquipmentText = typeof options.parseEquipmentText === 'function'
            ? options.parseEquipmentText
            : null;
        const syncSheetFn = typeof options.syncSheetFn === 'function'
            ? options.syncSheetFn
            : null;
        const saveSheetFn = typeof options.saveSheetFn === 'function'
            ? options.saveSheetFn
            : null;
        const force = Boolean(options.force);

        const summary = {
            sheetsChecked: 0,
            sheetsMigrated: 0,
            sheetsHydrated: 0,
            totalEquipped: 0,
            totalPlaced: 0,
            totalSkipped: 0,
            errors: [],
            details: []
        };

        if (!Array.isArray(sheets) || sheets.length === 0) {
            return summary;
        }

        function extractLegacyItems(sheetObj) {
            if (!sheetObj || typeof sheetObj !== 'object') return [];
            if (Array.isArray(sheetObj.inventory) && sheetObj.inventory.length > 0) {
                return sheetObj.inventory.slice();
            }
            const eqText = sheetObj.equipment || sheetObj.equipamento || '';
            if (eqText && parseEquipmentText) {
                try {
                    const parsed = parseEquipmentText(eqText);
                    return Array.isArray(parsed) ? parsed : [];
                } catch (_err) {
                    return [];
                }
            }
            return [];
        }

        for (const entry of sheets) {
            if (!entry || typeof entry !== 'object') continue;
            const charId = String(entry.id || '').trim();
            if (!charId) continue;
            const sheetObj = (entry.sheetData && typeof entry.sheetData === 'object') ? entry.sheetData : entry;

            summary.sheetsChecked += 1;

            const attrs = typeof gridEngine.extractAttributesFromSheet === 'function'
                ? gridEngine.extractAttributesFromSheet(sheetObj)
                : { forVal: clampAttr(sheetObj.for, 2), conVal: clampAttr(sheetObj.con, 2) };

            const tempCtrl = new EmbeddedBriefcaseController({
                gridEngine,
                catalogEngine,
                storage,
                characterId: charId,
                forVal: attrs.forVal,
                conVal: attrs.conVal
            });

            // Ficha já está em v2 na nuvem: apenas hidrata o localStorage se vazio (idempotente)
            if (!force && Number(sheetObj.inventorySchemaVersion) >= 2 && (sheetObj.gridInventory || sheetObj.equippedSlots)) {
                if (!tempCtrl.hasAnyItems()) {
                    const hyd = tempCtrl.importState({
                        gridInventory: sheetObj.gridInventory,
                        equippedSlots: sheetObj.equippedSlots,
                        customItems: sheetObj.customGridItems
                    });
                    if (hyd.imported) {
                        summary.sheetsHydrated += 1;
                    }
                }
                continue;
            }

            // Ficha legada na nuvem: promove estado local existente ou converte itens legados
            const legacyItems = extractLegacyItems(sheetObj);
            let equippedCount = 0;
            let placedCount = 0;
            let skippedCount = 0;
            let didMigrate = false;

            if (!force && tempCtrl.hasAnyItems()) {
                const eqSlots = tempCtrl.getEquippedSlots();
                equippedCount = EQUIPPED_SLOTS.filter(s => Boolean(eqSlots[s])).length;
                placedCount = tempCtrl.getInventory().items.length;
                didMigrate = true;
            } else if (legacyItems.length > 0) {
                const mig = tempCtrl.migrateLegacyInventory(legacyItems, {
                    force: true,
                    autoEquip: Boolean(options.autoEquip)
                });
                didMigrate = mig.migrated;
                equippedCount = mig.equippedCount;
                placedCount = mig.placedCount;
                skippedCount = mig.skippedCount;
            }

            if (!didMigrate) continue;

            const exported = tempCtrl.exportState();
            const flatList = tempCtrl.toFlatInventoryList();
            sheetObj.inventory = flatList;
            sheetObj.gridInventory = exported.gridInventory;
            sheetObj.equippedSlots = exported.equippedSlots;
            sheetObj.customGridItems = exported.customItems;
            sheetObj.inventorySchemaVersion = 2;

            if (syncSheetFn) {
                try {
                    syncSheetFn(sheetObj, flatList);
                } catch (_err) {}
            }

            if (saveSheetFn) {
                try {
                    await saveSheetFn(charId, sheetObj, exported);
                } catch (err) {
                    summary.errors.push({
                        id: charId,
                        message: err && err.message ? err.message : String(err)
                    });
                    continue;
                }
            }

            summary.sheetsMigrated += 1;
            summary.totalEquipped += equippedCount;
            summary.totalPlaced += placedCount;
            summary.totalSkipped += skippedCount;
            summary.details.push({
                id: charId,
                name: String(sheetObj.charName || sheetObj.name || charId),
                equippedCount,
                placedCount,
                skippedCount
            });
        }

        return summary;
    }

    EmbeddedBriefcaseController.EQUIPPED_SLOTS = EQUIPPED_SLOTS;
    EmbeddedBriefcaseController.isItemEquippable = isItemEquippable;
    EmbeddedBriefcaseController.getCompatibleSlots = getCompatibleSlots;
    EmbeddedBriefcaseController.resolveSlotForItem = resolveSlotForItem;
    EmbeddedBriefcaseController.inferLegacyCategory = inferLegacyCategory;
    EmbeddedBriefcaseController.extractArmorReductionFromText = extractArmorReductionFromText;
    EmbeddedBriefcaseController.extractDamageFromText = extractDamageFromText;
    EmbeddedBriefcaseController.migrateAllSavedSheets = migrateAllSavedSheets;
    EmbeddedBriefcaseController.migrateCloudSheets = migrateCloudSheets;

    return EmbeddedBriefcaseController;
}));
