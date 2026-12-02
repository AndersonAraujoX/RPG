/**
 * @file src/modules/sombra-os-sync.js
 * @description Repositório de sincronização em tempo real do Computador de Kuar-Tor (Sombra OS)
 * via Cloud Firestore. Documento compartilhado: sombra_os/estado.
 * @module SombraOsSync
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.SombraOsSync = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const COLLECTION = 'sombra_os';
    const DOCUMENT = 'estado';
    const VALID_ENCRYPTED_FILES = Object.freeze(['manifesto_vazio.enc', 'projeto_quimera.enc']);
    const VALID_FRAGMENTS = Object.freeze(['ZHAUW', 'YANG', 'XANG']);

    /**
     * Normaliza e valida os campos compartilhados do Sombra OS.
     * @param {Object|null} raw
     * @returns {{ protocoloFantasmaActive: boolean, decryptedFiles: string[], restoredFragments: string[] }}
     */
    function sanitizeSharedState(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return {
                protocoloFantasmaActive: true,
                decryptedFiles: [],
                restoredFragments: []
            };
        }

        const decryptedFiles = Array.isArray(raw.decryptedFiles)
            ? [...new Set(raw.decryptedFiles
                .filter(f => typeof f === 'string')
                .map(f => f.trim().toLowerCase())
                .filter(f => VALID_ENCRYPTED_FILES.includes(f)))]
            : [];

        const restoredFragments = Array.isArray(raw.restoredFragments)
            ? [...new Set(raw.restoredFragments
                .filter(f => typeof f === 'string')
                .map(f => f.trim().toUpperCase())
                .filter(f => VALID_FRAGMENTS.includes(f)))]
            : [];

        return {
            protocoloFantasmaActive: typeof raw.protocoloFantasmaActive === 'boolean'
                ? raw.protocoloFantasmaActive
                : true,
            decryptedFiles,
            restoredFragments
        };
    }

    /**
     * Cria o repositório Firestore do Sombra OS (SDK v8/compat).
     * @param {Object} db - instância de firebase.firestore()
     * @param {Function} [now] - fornecedor de timestamp (injetável em testes)
     */
    function createSombraSyncRepository(db, now) {
        if (!db || typeof db.collection !== 'function') {
            throw new Error('Instância do Firestore inválida para SombraOsSync.');
        }

        const clock = typeof now === 'function' ? now : () => new Date().toISOString();
        const ref = () => db.collection(COLLECTION).doc(DOCUMENT);

        return {
            /**
             * Assina em tempo real o estado compartilhado da S.O.M.B.R.A.
             * @param {Function} onChange - recebe (sharedState, meta)
             * @param {Function} [onError]
             * @returns {Function} função para cancelar a assinatura
             */
            subscribe(onChange, onError) {
                return ref().onSnapshot(
                    snap => {
                        const exists = Boolean(snap && snap.exists);
                        const data = exists ? (snap.data() || {}) : {};
                        const sharedState = sanitizeSharedState(exists ? data : null);
                        const meta = {
                            exists,
                            updatedAt: data.updatedAt || null,
                            updatedBy: data.updatedBy || null,
                            lastEvent: data.lastEvent || null
                        };
                        onChange(sharedState, meta);
                    },
                    err => {
                        if (typeof onError === 'function') onError(err);
                    }
                );
            },

            /**
             * Grava o estado compartilhado da S.O.M.B.R.A. no Firestore.
             * @param {Object} sharedState
             * @param {Object} [meta]
             */
            async saveSharedState(sharedState, meta = {}) {
                const sanitized = sanitizeSharedState(sharedState);
                await ref().set({
                    protocoloFantasmaActive: sanitized.protocoloFantasmaActive,
                    decryptedFiles: sanitized.decryptedFiles,
                    restoredFragments: sanitized.restoredFragments,
                    updatedAt: clock(),
                    updatedBy: (meta && meta.updatedBy) || null,
                    lastEvent: (meta && meta.lastEvent) || null
                }, { merge: true });
            }
        };
    }

    return {
        COLLECTION,
        DOCUMENT,
        VALID_ENCRYPTED_FILES,
        VALID_FRAGMENTS,
        sanitizeSharedState,
        createSombraSyncRepository
    };
}));
