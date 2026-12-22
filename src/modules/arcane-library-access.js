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
    const PREMIUM_EMAILS = Object.freeze(['matadorgamerx@gmail.com']);

    /**
     * Normaliza um endereço de e-mail (trim + lowercase).
     * @param {string} email
     * @returns {string}
     */
    function normalizeEmail(email) {
        return typeof email === 'string' ? email.trim().toLowerCase() : '';
    }

    /**
     * Extrai todos os e-mails normalizados de uma string ou objeto de usuário Firebase
     * (incluindo provedores vinculados em `user.providerData`).
     * @param {string|Object|null} userOrEmail
     * @returns {string[]}
     */
    function extractUserEmails(userOrEmail) {
        if (typeof userOrEmail === 'string') {
            const single = normalizeEmail(userOrEmail);
            return single ? [single] : [];
        }
        if (!userOrEmail || typeof userOrEmail !== 'object') {
            return [];
        }
        const emails = new Set();
        const primary = normalizeEmail(userOrEmail.email);
        if (primary) emails.add(primary);
        if (Array.isArray(userOrEmail.providerData)) {
            userOrEmail.providerData.forEach(provider => {
                const provEmail = provider && typeof provider === 'object' ? normalizeEmail(provider.email) : '';
                if (provEmail) emails.add(provEmail);
            });
        }
        return Array.from(emails);
    }

    /**
     * Verifica se o usuário ou e-mail informado pertence às contas Premium autorizadas.
     * @param {string|Object|null} userOrEmail
     * @param {string[]} [allowedEmails=PREMIUM_EMAILS]
     * @returns {boolean}
     */
    function isPremiumAccount(userOrEmail, allowedEmails = PREMIUM_EMAILS) {
        const userEmails = extractUserEmails(userOrEmail);
        if (userEmails.length === 0) return false;
        const allowList = Array.isArray(allowedEmails) ? allowedEmails : PREMIUM_EMAILS;
        const normalizedAllowed = allowList.map(normalizeEmail).filter(Boolean);
        return userEmails.some(email => normalizedAllowed.includes(email));
    }

    /**
     * Decide se o usuário pode acessar a Biblioteca Arcana.
     * @param {Object} [params]
     * @param {Object|string|null} [params.user]
     * @param {boolean} [params.isMasterMode=false]
     * @param {boolean} [params.bloqueadoJogadores=true]
     * @param {string[]} [params.allowedEmails=PREMIUM_EMAILS]
     * @returns {{ allowed: boolean, reason: string, isPremium: boolean }}
     */
    function canAccessLibrary(params = {}) {
        const opts = params && typeof params === 'object' ? params : {};
        const allowedEmails = Array.isArray(opts.allowedEmails) ? opts.allowedEmails : PREMIUM_EMAILS;
        if (isPremiumAccount(opts.user || null, allowedEmails)) {
            return { allowed: true, reason: 'premium', isPremium: true };
        }
        if (Boolean(opts.isMasterMode)) {
            return { allowed: true, reason: 'master', isPremium: false };
        }
        if (opts.bloqueadoJogadores === false) {
            return { allowed: true, reason: 'unlocked', isPremium: false };
        }
        return { allowed: false, reason: 'premium_required', isPremium: false };
    }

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
        PREMIUM_EMAILS,
        normalizeEmail,
        extractUserEmails,
        isPremiumAccount,
        canAccessLibrary,
        verifyAdminPassword,
        sanitizeAccessState,
        createArcaneLibraryAccessRepository
    };
}));
