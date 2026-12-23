/**
 * @file arcane-vinculos-controller.js
 * @description Controlador desacoplado do Sistema de Vínculos & Afinidade
 * embutido na Biblioteca Arcana (public/arvore_magia.html).
 * Sincroniza `kuartor_vinculos` (localStorage) com `vinculos/mesa` (Firestore).
 * @module ArcaneVinculosController
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ArcaneVinculosController = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const COLLECTION = 'vinculos';
    const DOCUMENT = 'mesa';

    function createMemoryStorage() {
        const map = new Map();
        return {
            getItem: (k) => (map.has(k) ? map.get(k) : null),
            setItem: (k, v) => { map.set(k, String(v)); },
            removeItem: (k) => { map.delete(k); }
        };
    }

    function slugify(texto) {
        return String(texto || '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 40) || 'heroi';
    }

    class ArcaneVinculosController {
        /**
         * @param {Object} options
         * @param {Object} options.nexoVinculos - Módulo NexoVinculos (obrigatório).
         * @param {Storage|null} [options.storage] - Storage compatível (padrão: localStorage ou memória).
         * @param {Object|null} [options.firestoreDb] - Instância firebase.firestore() opcional.
         * @param {string} [options.storageKey] - Chave de persistência local.
         */
        constructor(options = {}) {
            if (!options || !options.nexoVinculos) {
                throw new Error('NexoVinculos é obrigatório para ArcaneVinculosController.');
            }
            this.nv = options.nexoVinculos;
            this.storage = options.storage !== undefined && options.storage !== null
                ? options.storage
                : (typeof localStorage !== 'undefined' ? localStorage : createMemoryStorage());
            this.storageKey = options.storageKey || this.nv.STORAGE_KEY_DEFAULT || 'kuartor_vinculos';
            this.repo = this.nv.createVinculosRepository(this.storage, this.storageKey);
            this.firestoreDb = options.firestoreDb || null;
            this._ignoreNextSnapshot = false;
            this.vinculos = this.repo.carregar();
        }

        getVinculos() {
            return this.vinculos.map(v => Object.assign({}, v));
        }

        getMutuos() {
            const pares = this.nv.encontrarMutuos(this.vinculos);
            return pares.map(par => ({
                a: Object.assign({}, par.a),
                b: Object.assign({}, par.b),
                info: this.nv.juntarVinculos(par.a, par.b)
            }));
        }

        _persistLocal(nextLista) {
            this.vinculos = Array.isArray(nextLista) ? nextLista : [];
            this.repo.salvar(this.vinculos);
        }

        criarEAdicionar(dados) {
            const novo = this.nv.criarVinculo(dados);
            const atualizada = this.nv.adicionarVinculo(this.vinculos, novo);
            this._persistLocal(atualizada);
            this.syncToCloud();
            return {
                ok: true,
                vinculo: Object.assign({}, novo),
                vinculos: this.getVinculos()
            };
        }

        registrarCena(id, pontos = 1) {
            const idx = this.vinculos.findIndex(v => v && v.id === id);
            if (idx === -1) {
                throw new Error('Vínculo não encontrado.');
            }
            const res = this.nv.registrarCena(this.vinculos[idx], pontos);
            const atualizada = this.vinculos.map((v, i) => (i === idx ? res.vinculo : v));
            this._persistLocal(atualizada);
            this.syncToCloud();
            return {
                ok: true,
                vinculo: Object.assign({}, res.vinculo),
                subiuNivel: res.subiuNivel,
                vinculos: this.getVinculos()
            };
        }

        romper(id) {
            const idx = this.vinculos.findIndex(v => v && v.id === id);
            if (idx === -1) {
                throw new Error('Vínculo não encontrado.');
            }
            const rompido = this.nv.romperVinculo(this.vinculos[idx]);
            const atualizada = this.vinculos.map((v, i) => (i === idx ? rompido : v));
            this._persistLocal(atualizada);
            this.syncToCloud();
            return {
                ok: true,
                vinculo: Object.assign({}, rompido),
                vinculos: this.getVinculos()
            };
        }

        queimar(id) {
            const idx = this.vinculos.findIndex(v => v && v.id === id);
            if (idx === -1) {
                throw new Error('Vínculo não encontrado.');
            }
            const res = this.nv.queimarVinculo(this.vinculos[idx]);
            const atualizada = this.vinculos.map((v, i) => (i === idx ? res.vinculo : v));
            this._persistLocal(atualizada);
            this.syncToCloud();
            return {
                ok: true,
                vinculo: Object.assign({}, res.vinculo),
                sucessoAutomatico: res.sucessoAutomatico,
                vinculos: this.getVinculos()
            };
        }

        remover(id) {
            const atualizada = this.nv.removerVinculo(this.vinculos, id);
            this._persistLocal(atualizada);
            this.syncToCloud();
            return {
                ok: true,
                vinculos: this.getVinculos()
            };
        }

        async syncToCloud() {
            if (!this.firestoreDb || typeof this.firestoreDb.collection !== 'function') {
                return { synced: false, reason: 'local_only' };
            }
            try {
                this._ignoreNextSnapshot = true;
                await this.firestoreDb.collection(COLLECTION).doc(DOCUMENT).set({
                    vinculos: this.vinculos,
                    updatedAt: new Date().toISOString()
                }, { merge: true });
                return { synced: true };
            } catch (err) {
                this._ignoreNextSnapshot = false;
                return {
                    synced: false,
                    error: err && err.message ? err.message : String(err)
                };
            }
        }

        subscribeCloud(onChange, onError) {
            if (!this.firestoreDb || typeof this.firestoreDb.collection !== 'function') {
                return () => {};
            }
            return this.firestoreDb.collection(COLLECTION).doc(DOCUMENT).onSnapshot(
                snap => {
                    if (this._ignoreNextSnapshot) {
                        this._ignoreNextSnapshot = false;
                        return;
                    }
                    if (snap && snap.exists) {
                        const data = snap.data();
                        if (data && Array.isArray(data.vinculos)) {
                            this._persistLocal(data.vinculos);
                            if (typeof onChange === 'function') {
                                onChange(this.getVinculos());
                            }
                        }
                    }
                },
                err => {
                    if (typeof onError === 'function') {
                        onError(err);
                    }
                }
            );
        }

        static extractHeroOptions(storage) {
            const list = [];
            const seen = new Set();
            const safeStorage = storage !== undefined
                ? storage
                : (typeof localStorage !== 'undefined' ? localStorage : null);

            function addHero(id, name) {
                const cleanId = String(id || '').trim();
                const cleanName = String(name || cleanId).trim();
                if (!cleanId || seen.has(cleanId)) return;
                seen.add(cleanId);
                list.push({ id: cleanId, name: cleanName || cleanId });
            }

            if (safeStorage && typeof safeStorage.getItem === 'function') {
                try {
                    const savedRaw = safeStorage.getItem('kuar_tor_saved_sheets');
                    const saved = savedRaw ? JSON.parse(savedRaw) : null;
                    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
                        Object.keys(saved).forEach(key => {
                            const entry = saved[key];
                            if (!entry || typeof entry !== 'object') return;
                            const id = entry.id || key;
                            const name = entry.name || (entry.sheetData && (entry.sheetData.charName || entry.sheetData.nome)) || id;
                            addHero(id, name);
                        });
                    }
                } catch (_err) {}

                try {
                    const vttRaw = safeStorage.getItem('kuartor_active_vtt_character');
                    const vtt = vttRaw ? JSON.parse(vttRaw) : null;
                    if (vtt && typeof vtt === 'object' && !Array.isArray(vtt)) {
                        const id = vtt.id || 'vtt_ativo';
                        const name = vtt.name || vtt.charName || vtt.nome || 'Herói Ativo (VTT)';
                        addHero(id, name);
                    }
                } catch (_err) {}
            }

            return list;
        }

        static slugify(texto) {
            return slugify(texto);
        }
    }

    ArcaneVinculosController.COLLECTION = COLLECTION;
    ArcaneVinculosController.DOCUMENT = DOCUMENT;

    return ArcaneVinculosController;
}));
