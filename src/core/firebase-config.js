/**
 * @file src/core/firebase-config.js
 * @description Configuração central e bootstrap resiliente do Firebase (sem rastreamento Analytics para evitar
 * bloqueios ERR_BLOCKED_BY_CLIENT por AdBlockers, com persistência offline segura e guardas nulos).
 */

const firebaseConfig = {
    apiKey: "AIzaSyDzdmWbibdIDwd1VkgOzne1Nd8l4WVBDXw",
    authDomain: "rpg---mesa.firebaseapp.com",
    projectId: "rpg---mesa",
    storageBucket: "rpg---mesa.firebasestorage.app",
    messagingSenderId: "724621847047",
    appId: "1:724621847047:web:cb561e9792b26b80ab98a2"
};

(function (root) {
    'use strict';

    let persistenceStatus = 'idle';

    function isSdkAvailable() {
        return typeof firebase !== 'undefined' && firebase !== null && typeof firebase.initializeApp === 'function';
    }

    function init() {
        if (!isSdkAvailable()) {
            return false;
        }
        try {
            if (!firebase.apps || !firebase.apps.length) {
                firebase.initializeApp(firebaseConfig);
            }
            if (persistenceStatus === 'idle' && typeof firebase.firestore === 'function') {
                persistenceStatus = 'pending';
                const db = firebase.firestore();
                if (db && typeof db.enablePersistence === 'function') {
                    db.enablePersistence({ synchronizeTabs: true })
                        .then(() => { persistenceStatus = 'enabled'; })
                        .catch(err => {
                            const code = err && err.code;
                            if (code === 'failed-precondition' || code === 'unimplemented') {
                                persistenceStatus = code;
                            } else {
                                persistenceStatus = 'unavailable';
                            }
                        });
                } else {
                    persistenceStatus = 'unimplemented';
                }
            }
            return true;
        } catch (err) {
            console.warn('[KuarTorFirebase] Falha ao inicializar Firebase. Operando em Modo Local.', err && err.message ? err.message : err);
            return false;
        }
    }

    function isReady() {
        return isSdkAvailable() && Array.isArray(firebase.apps) && firebase.apps.length > 0;
    }

    const KuarTorFirebase = {
        config: firebaseConfig,
        init,
        isReady,
        getFirestore: () => (isReady() && typeof firebase.firestore === 'function' ? firebase.firestore() : null),
        getAuth: () => (isReady() && typeof firebase.auth === 'function' ? firebase.auth() : null),
        getRealtimeDb: () => (isReady() && typeof firebase.database === 'function' ? firebase.database() : null),
        getPersistenceStatus: () => persistenceStatus
    };

    if (root) {
        root.KuarTorFirebase = KuarTorFirebase;
    }

    init();
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
