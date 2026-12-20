/**
 * @file src/core/firebase-resilience.js
 * @description Camada pura e desacoplada de resiliência para Firebase (Firestore, Auth e Storage):
 * cálculo de tamanho UTF-8, sanitização contra campos undefined / base64 gigante,
 * classificação amigável de erros, retry com backoff exponencial e fila de escrita offline.
 * @module KuarTorFirebaseResilience
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.KuarTorFirebaseResilience = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const MAX_DOC_BYTES = 950000;
    const MAX_FIELD_BYTES = 900000;
    const DEFAULT_QUEUE_KEY = 'kuartor_firebase_sync_queue';

    const ERROR_MAP = Object.freeze({
        'permission-denied': {
            category: 'permission',
            retryable: false,
            userMessage: 'Sem permissão para acessar este recurso na nuvem. Verifique seu login ou as regras do Firestore.'
        },
        'unauthenticated': {
            category: 'auth',
            retryable: false,
            userMessage: 'Sessão não autenticada. Faça login novamente para sincronizar.'
        },
        'invalid-argument': {
            category: 'validation',
            retryable: false,
            userMessage: 'Dados inválidos enviados ao Firebase. Verifique os campos preenchidos.'
        },
        'not-found': {
            category: 'validation',
            retryable: false,
            userMessage: 'Documento não encontrado no banco de dados.'
        },
        'already-exists': {
            category: 'validation',
            retryable: false,
            userMessage: 'Este registro já existe na nuvem.'
        },
        'unavailable': {
            category: 'network',
            retryable: true,
            userMessage: 'Serviço do Firebase temporariamente indisponível. Tentando reconectar...'
        },
        'deadline-exceeded': {
            category: 'network',
            retryable: true,
            userMessage: 'Tempo limite excedido ao falar com o Firebase. Suas alterações serão reenviadas.'
        },
        'aborted': {
            category: 'network',
            retryable: true,
            userMessage: 'Operação interrompida por conflito de sincronização. Tentando novamente...'
        },
        'internal': {
            category: 'network',
            retryable: true,
            userMessage: 'Erro interno temporário do Firebase. Tentando novamente...'
        },
        'resource-exhausted': {
            category: 'quota',
            retryable: true,
            userMessage: 'Limite de uso ou tamanho do Firebase atingido. Tente novamente em instantes.'
        },
        'failed-precondition': {
            category: 'state',
            retryable: false,
            userMessage: 'Pré-condição do Firestore não atendida (ex.: múltiplas abas abertas para persistência offline).'
        },
        'unimplemented': {
            category: 'state',
            retryable: false,
            userMessage: 'Este navegador não suporta persistência offline completa do Firestore.'
        },
        'ERR_BLOCKED_BY_CLIENT': {
            category: 'network',
            retryable: false,
            userMessage: 'Conexão bloqueada pelo navegador ou bloqueador de anúncios. Operando em Modo Local.'
        },
        'auth/popup-blocked': {
            category: 'auth',
            retryable: false,
            userMessage: 'O pop-up de login foi bloqueado pelo navegador. Redirecionando para login direto...'
        },
        'auth/popup-closed-by-user': {
            category: 'auth',
            retryable: false,
            userMessage: 'A janela de login foi fechada antes de concluir.'
        },
        'auth/cancelled-popup-request': {
            category: 'auth',
            retryable: false,
            userMessage: 'Solicitação de login cancelada.'
        },
        'auth/network-request-failed': {
            category: 'network',
            retryable: true,
            userMessage: 'Falha de rede na autenticação. Verifique sua conexão com a internet.'
        }
    });

    /**
     * Calcula o tamanho aproximado em bytes UTF-8 de um valor serializado em JSON.
     * @param {*} value
     * @returns {number}
     */
    function estimateByteSize(value) {
        if (value === null || value === undefined) return 0;
        const text = typeof value === 'string' ? value : JSON.stringify(value);
        if (typeof text !== 'string') return 0;
        if (typeof TextEncoder !== 'undefined') {
            return new TextEncoder().encode(text).length;
        }
        if (typeof Buffer !== 'undefined' && typeof Buffer.byteLength === 'function') {
            return Buffer.byteLength(text, 'utf8');
        }
        return text.length;
    }

    function isPlainObject(val) {
        return val !== null && typeof val === 'object' && !Array.isArray(val)
            && Object.prototype.toString.call(val) === '[object Object]';
    }

    /**
     * Clona e sanitiza um payload para gravação segura no Firestore:
     * remove chaves `undefined`, converte `NaN`/`Infinity` em `null` e substitui
     * strings acima de `maxFieldBytes` (como base64 gigante) por string vazia.
     * @param {Object} payload
     * @param {number} [maxFieldBytes=MAX_FIELD_BYTES]
     * @returns {{ payload: Object, warnings: string[], byteSize: number }}
     */
    function sanitizePayloadForFirestore(payload, maxFieldBytes = MAX_FIELD_BYTES) {
        if (!isPlainObject(payload)) {
            throw new Error('Payload inválido para o Firestore: esperado objeto plano.');
        }

        const warnings = [];
        const limit = (typeof maxFieldBytes === 'number' && maxFieldBytes > 0) ? maxFieldBytes : MAX_FIELD_BYTES;

        function cleanValue(val, path) {
            if (val === undefined) return undefined;
            if (val === null) return null;
            if (typeof val === 'number') {
                if (!Number.isFinite(val)) {
                    warnings.push(`Campo "${path}" continha número não finito e foi convertido para null.`);
                    return null;
                }
                return val;
            }
            if (typeof val === 'string') {
                const bytes = estimateByteSize(val);
                if (bytes > limit) {
                    warnings.push(`Campo "${path}" excede o limite de ${limit} bytes (${bytes} bytes) e foi limpo.`);
                    return '';
                }
                return val;
            }
            if (Array.isArray(val)) {
                return val
                    .map((item, idx) => cleanValue(item, `${path}[${idx}]`))
                    .filter(item => item !== undefined);
            }
            if (isPlainObject(val)) {
                const out = {};
                Object.keys(val).forEach(k => {
                    const cleaned = cleanValue(val[k], path ? `${path}.${k}` : k);
                    if (cleaned !== undefined) {
                        out[k] = cleaned;
                    }
                });
                return out;
            }
            return val;
        }

        const sanitized = cleanValue(payload, '');
        const byteSize = estimateByteSize(sanitized);
        if (byteSize > MAX_DOC_BYTES) {
            warnings.push(`Documento sanitizado possui ${byteSize} bytes (próximo ou acima do limite do Firestore).`);
        }

        return { payload: sanitized, warnings, byteSize };
    }

    /**
     * Classifica erros do Firebase/rede em categoria, se permite retry e mensagem amigável.
     * @param {*} err
     * @returns {{ code: string, category: string, retryable: boolean, userMessage: string }}
     */
    function classifyFirebaseError(err) {
        if (!err) {
            return {
                code: 'unknown',
                category: 'unknown',
                retryable: false,
                userMessage: 'Erro desconhecido ao comunicar com o Firebase.'
            };
        }

        const rawCode = String(err.code || '').trim();
        const rawMsg = String(err.message || err || '');

        if (rawCode && ERROR_MAP[rawCode]) {
            return Object.assign({ code: rawCode }, ERROR_MAP[rawCode]);
        }

        if (/ERR_BLOCKED_BY_CLIENT/i.test(rawMsg)) {
            return Object.assign({ code: 'ERR_BLOCKED_BY_CLIENT' }, ERROR_MAP.ERR_BLOCKED_BY_CLIENT);
        }
        if (/permission[-_ ]denied|missing or insufficient permissions/i.test(rawMsg)) {
            return Object.assign({ code: 'permission-denied' }, ERROR_MAP['permission-denied']);
        }
        if (/offline|network|failed to fetch/i.test(rawMsg)) {
            return Object.assign({ code: 'unavailable' }, ERROR_MAP.unavailable);
        }
        if (/longer than 1048487|exceeds the maximum allowed size/i.test(rawMsg)) {
            return {
                code: 'resource-exhausted',
                category: 'quota',
                retryable: false,
                userMessage: 'O documento excedeu o limite de 1 MB do Firestore. Reduza imagens ou anexos.'
            };
        }

        return {
            code: rawCode || 'unknown',
            category: 'unknown',
            retryable: false,
            userMessage: rawMsg || 'Falha ao sincronizar com o Firebase.'
        };
    }

    function defaultSleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Executa uma função assíncrona com retry e backoff exponencial somente em erros transitórios.
     * @param {Function} fn - recebe o número da tentativa (1..maxAttempts)
     * @param {{ maxAttempts?: number, baseDelayMs?: number, sleep?: Function }} [options]
     * @returns {Promise<*>}
     */
    async function withRetry(fn, options = {}) {
        if (typeof fn !== 'function') {
            throw new Error('withRetry requer uma função válida.');
        }
        const maxAttempts = Math.max(1, parseInt(options.maxAttempts, 10) || 3);
        const baseDelayMs = Math.max(0, Number(options.baseDelayMs) || 200);
        const sleepFn = typeof options.sleep === 'function' ? options.sleep : defaultSleep;

        let lastError = null;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                return await fn(attempt);
            } catch (err) {
                lastError = err;
                const info = classifyFirebaseError(err);
                if (!info.retryable || attempt >= maxAttempts) {
                    throw err;
                }
                const delay = baseDelayMs * Math.pow(2, attempt - 1);
                await sleepFn(delay);
            }
        }
        throw lastError;
    }

    /**
     * Cria uma fila persistente de escritas offline com deduplicação por collection/docId.
     * @param {Storage} storage
     * @param {string} [key=DEFAULT_QUEUE_KEY]
     */
    function createOfflineWriteQueue(storage, key = DEFAULT_QUEUE_KEY) {
        if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
            throw new Error('Storage inválido para fila offline do Firebase.');
        }
        const storageKey = String(key || DEFAULT_QUEUE_KEY);

        function read() {
            try {
                const raw = storage.getItem(storageKey);
                if (!raw) return [];
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                return [];
            }
        }

        function write(items) {
            storage.setItem(storageKey, JSON.stringify(items));
        }

        return {
            enqueue(entry) {
                if (!entry || typeof entry !== 'object') {
                    throw new Error('Entrada inválida para fila offline.');
                }
                const collection = String(entry.collection || '').trim();
                const docId = String(entry.docId || '').trim();
                if (!collection || !docId) {
                    throw new Error('collection e docId são obrigatórios para enfileirar escrita.');
                }

                const items = read().filter(
                    item => !(item.collection === collection && item.docId === docId)
                );
                const record = {
                    collection,
                    docId,
                    data: entry.data,
                    merge: entry.merge !== false,
                    enqueuedAt: new Date().toISOString()
                };
                items.push(record);
                write(items);
                return record;
            },

            list() {
                return read();
            },

            size() {
                return read().length;
            },

            clear() {
                write([]);
            },

            async flush(writer) {
                if (typeof writer !== 'function') {
                    throw new Error('flush requer uma função writer.');
                }
                const pending = read();
                const remaining = [];
                const failed = [];
                let flushed = 0;

                for (const item of pending) {
                    try {
                        await writer(item);
                        flushed++;
                    } catch (err) {
                        const info = classifyFirebaseError(err);
                        if (info.retryable) {
                            remaining.push(item);
                        } else {
                            failed.push({ item, error: info });
                        }
                    }
                }

                write(remaining);
                return { flushed, remaining: remaining.length, failed };
            }
        };
    }

    return {
        MAX_DOC_BYTES,
        MAX_FIELD_BYTES,
        DEFAULT_QUEUE_KEY,
        estimateByteSize,
        sanitizePayloadForFirestore,
        classifyFirebaseError,
        withRetry,
        createOfflineWriteQueue
    };
}));
