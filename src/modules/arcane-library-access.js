/**
 * @file arcane-library-access.js
 * @description Controle de acesso (bloqueio para jogadores vs liberação pelo Mestre)
 * da Biblioteca Arcana (public/arvore_magia.html) persistido no Cloud Firestore.
 * Documento: biblioteca_arcana/estado -> { bloqueadoJogadores: boolean, updatedAt, updatedBy }
 * @module ArcaneLibraryAccess
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ArcaneLibraryAccess = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const COLLECTION = 'biblioteca_arcana';
    const DOCUMENT = 'estado';

    /**
     * Valida a palavra-passe do Mestre (comparação segura de strings não vazias).
     * @param {string} input
     * @param {string} expected
     * @returns {boolean}
     */
    function verifyAdminPassword(input, expected) {
        if (typeof input !== 'string' || typeof expected !== 'string') return false;
        const cleanExpected = expected.trim();
        if (!cleanExpected) return false;
        return input.trim() === cleanExpected;
    }

    /**
     * Normaliza o documento de acesso recebido do Firestore ou localStorage.
     * Por padrão (quando ausente ou inválido), mantém bloqueado para jogadores.
     * @param {Object|null} raw
     * @returns {{ bloqueadoJogadores: boolean, updatedAt: string|null, updatedBy: string|null }}
     */
    function sanitizeAccessState(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return {
                bloqueadoJogadores: true,
                updatedAt: null,
                updatedBy: null
            };
        }

        return {
            bloqueadoJogadores: typeof raw.bloqueadoJogadores === 'boolean'
                ? raw.bloqueadoJogadores
                : true,
            updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
            updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : null
        };
    }

    /**
     * Repositório de controle de acesso da Biblioteca Arcana no Firestore (SDK v8/compat).
     * @param {Object} db - instância de firebase.firestore()
     * @param {Function} [now] - fornecedor de timestamp (injetável em testes)
     */
    function createArcaneLibraryAccessRepository(db, now) {
        if (!db || typeof db.collection !== 'function') {
            throw new Error('Instância do Firestore inválida para ArcaneLibraryAccess.');
        }

        const clock = typeof now === 'function' ? now : () => new Date().toISOString();
        const ref = () => db.collection(COLLECTION).doc(DOCUMENT);

        return {
            /**
             * Assina o estado de bloqueio em tempo real.
             * @param {Function} onChange - recebe ({ bloqueadoJogadores, updatedAt, updatedBy }, meta)
             * @param {Function} [onError]
             * @returns {Function} função para cancelar a assinatura
             */
            subscribe(onChange, onError) {
                return ref().onSnapshot(
                    snap => {
                        const exists = Boolean(snap && snap.exists);
                        const data = exists ? (snap.data() || {}) : null;
                        const state = sanitizeAccessState(data);
                        onChange(state, { exists });
                    },
                    err => {
                        if (typeof onError === 'function') onError(err);
                    }
                );
            },

            /**
             * Atualiza o bloqueio geral da Biblioteca Arcana para jogadores.
             * @param {boolean} bloqueado
             * @param {string|null} [userId]
             */
            async setBloqueioJogadores(bloqueado, userId = null) {
                if (typeof bloqueado !== 'boolean') {
                    throw new Error('Bloqueio deve ser booleano.');
                }
                await ref().set({
                    bloqueadoJogadores: bloqueado,
                    updatedAt: clock(),
                    updatedBy: userId || null
                }, { merge: true });
            }
        };
    }

    return {
        COLLECTION,
        DOCUMENT,
        verifyAdminPassword,
        sanitizeAccessState,
        createArcaneLibraryAccessRepository
    };
}));
