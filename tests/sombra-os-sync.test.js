/**
 * @file tests/sombra-os-sync.test.js
 * @description Suíte de Testes Unitários para sincronização em tempo real do
 * Computador de Kuar-Tor (SombraOsSync + SombraOsEngine.applyRemoteState + Firestore Rules).
 * Padrão obrigatório: Arrange-Act-Assert (AAA).
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');

const SombraOsEngine = require('../src/core/sombra-os-engine');
const SombraOsSync = require('../src/modules/sombra-os-sync');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_TERMINAL_PATH = path.join(ROOT_DIR, 'public/computador_de_kuar_tor.html');
const LEGACY_TERMINAL_PATH = path.join(ROOT_DIR, 'legado/computador_de_kuar_tor.html');
const RULES_PATH = path.join(ROOT_DIR, 'firestore.rules');

function createMockStorage(initialData = {}) {
    const store = Object.assign({}, initialData);
    return {
        getItem(key) {
            return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
        },
        setItem(key, value) {
            store[key] = String(value);
        },
        removeItem(key) {
            delete store[key];
        }
    };
}

function createMockFirestore() {
    const listeners = [];
    const writes = [];
    let currentDoc = null;

    const docRef = {
        onSnapshot(onNext, onErr) {
            listeners.push({ onNext, onErr });
            return () => {};
        },
        async set(payload, options) {
            writes.push({ payload, options });
            currentDoc = Object.assign({}, currentDoc || {}, payload);
        }
    };

    const db = {
        collection(name) {
            assertCollectionName(name);
            return {
                doc(docId) {
                    assertDocId(docId);
                    return docRef;
                }
            };
        },
        _emitSnapshot(exists, data) {
            const snap = {
                exists,
                data: () => data
            };
            listeners.forEach(l => l.onNext(snap));
        },
        _emitError(err) {
            listeners.forEach(l => l.onErr && l.onErr(err));
        },
        _getWrites() {
            return writes;
        }
    };

    let lastCollection = null;
    let lastDoc = null;
    function assertCollectionName(name) { lastCollection = name; }
    function assertDocId(id) { lastDoc = id; }
    db._getTarget = () => ({ collection: lastCollection, doc: lastDoc });

    return db;
}

QUnit.module('SombraOsSync — Sincronização Multiplayer em Tempo Real (AAA)', function () {

    // =========================================================================
    // CAMINHO FELIZ (FLUXOS PRINCIPAIS)
    // =========================================================================

    QUnit.test('1. Caminho Feliz: SombraOsEngine sinaliza mutatedState apenas em comandos que alteram progresso (AAA)', function (assert) {
        // Arrange
        const engine = new SombraOsEngine({ storage: createMockStorage() });

        // Act
        const lsRes = engine.executeCommand('ls');
        const statusRes = engine.executeCommand('status');
        const rollRes = engine.executeCommand('rolar 2d6');
        const wrongDecrypt = engine.executeCommand('decrypt manifesto_vazio.enc errada');
        const okDecrypt = engine.executeCommand('decrypt manifesto_vazio.enc ecos');
        const dupDecrypt = engine.executeCommand('decrypt manifesto_vazio.enc ecos');
        const okReactivate = engine.executeCommand('reactivate hunhow');
        const okRestore = engine.executeCommand('restaurar ZHAUW forja');
        const okReset = engine.executeCommand('reset');

        // Assert
        assert.notOk(lsRes.mutatedState, 'ls não deve disparar sync remoto');
        assert.notOk(statusRes.mutatedState, 'status não deve disparar sync remoto');
        assert.notOk(rollRes.mutatedState, 'rolar não deve disparar sync remoto');
        assert.notOk(wrongDecrypt.mutatedState, 'decrypt falho não deve disparar sync remoto');
        assert.strictEqual(okDecrypt.mutatedState, true, 'decrypt bem-sucedido deve marcar mutatedState');
        assert.notOk(dupDecrypt.mutatedState, 'decrypt repetido não deve disparar sync remoto');
        assert.strictEqual(okReactivate.mutatedState, true, 'reactivate bem-sucedido deve marcar mutatedState');
        assert.strictEqual(okRestore.mutatedState, true, 'restaurar novo fragmento deve marcar mutatedState');
        assert.strictEqual(okReset.mutatedState, true, 'reset deve marcar mutatedState');
    });

    QUnit.test('2. Caminho Feliz: applyRemoteState atualiza estado compartilhado, gera diff e preserva histórico local (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });
        engine.executeCommand('ls');
        engine.executeCommand('status');

        // Act
        const syncRes = engine.applyRemoteState({
            protocoloFantasmaActive: false,
            decryptedFiles: ['manifesto_vazio.enc'],
            restoredFragments: ['ZHAUW', 'YANG', 'XANG']
        });

        // Assert
        assert.ok(syncRes.changed, 'applyRemoteState deve detectar mudanças remotas');
        assert.ok(syncRes.diff.some(d => d.includes('Protocolo Fantasma DESATIVADO')), 'Diff deve informar reativação');
        assert.ok(syncRes.diff.some(d => d.includes('manifesto_vazio.txt')), 'Diff deve informar arquivo descriptografado');
        assert.ok(syncRes.diff.some(d => d.includes('100% RECONSTRUÍDO')), 'Diff deve informar reconstrução total');
        assert.strictEqual(engine.getPrompt(), 'agente@sombra-ativa:~$', 'Prompt deve refletir estado remoto');
        assert.deepEqual(engine.getState().commandHistory, ['ls', 'status'], 'Histórico local de comandos deve ser preservado');

        // Persistência local após sync remoto
        const reloaded = new SombraOsEngine({ storage });
        assert.deepEqual(reloaded.getSharedState(), {
            protocoloFantasmaActive: false,
            decryptedFiles: ['manifesto_vazio.enc'],
            restoredFragments: ['ZHAUW', 'YANG', 'XANG']
        }, 'Estado remoto aplicado deve persistir no storage local');
    });

    QUnit.test('3. Caminho Feliz: createSombraSyncRepository assina e grava no documento sombra_os/estado (AAA)', async function (assert) {
        // Arrange
        const mockDb = createMockFirestore();
        const fixedIso = '2026-12-01T21:30:00.000Z';
        const repo = SombraOsSync.createSombraSyncRepository(mockDb, () => fixedIso);
        const received = [];

        // Act: subscribe + save + remote snapshot
        repo.subscribe((state, meta) => received.push({ state, meta }));
        await repo.saveSharedState({
            protocoloFantasmaActive: false,
            decryptedFiles: ['manifesto_vazio.enc'],
            restoredFragments: ['ZHAUW']
        }, { updatedBy: 'client_1', lastEvent: 'restaurar ZHAUW forja' });

        mockDb._emitSnapshot(true, {
            protocoloFantasmaActive: false,
            decryptedFiles: ['manifesto_vazio.enc'],
            restoredFragments: ['ZHAUW'],
            updatedAt: fixedIso,
            updatedBy: 'client_1',
            lastEvent: 'restaurar ZHAUW forja'
        });

        // Assert
        assert.deepEqual(mockDb._getTarget(), { collection: 'sombra_os', doc: 'estado' }, 'Deve apontar para sombra_os/estado');
        const writes = mockDb._getWrites();
        assert.strictEqual(writes.length, 1, 'saveSharedState deve gravar no Firestore');
        assert.deepEqual(writes[0].options, { merge: true }, 'Gravação deve usar merge: true');
        assert.strictEqual(writes[0].payload.updatedAt, fixedIso, 'Deve usar clock injetado');
        assert.strictEqual(writes[0].payload.updatedBy, 'client_1', 'Deve registrar updatedBy');
        assert.strictEqual(received.length, 1, 'Listener deve receber snapshot');
        assert.strictEqual(received[0].meta.exists, true, 'Meta deve indicar existência do documento');
        assert.deepEqual(received[0].state.restoredFragments, ['ZHAUW'], 'Estado recebido deve estar sanitizado');
    });

    // =========================================================================
    // CASOS DE BORDA (EDGE CASES)
    // =========================================================================

    QUnit.test('4. Casos de Borda: applyRemoteState idempotente/nulo, doc inexistente e sanitização (AAA)', function (assert) {
        // Arrange
        const engine = new SombraOsEngine({ storage: createMockStorage() });
        const mockDb = createMockFirestore();
        const repo = SombraOsSync.createSombraSyncRepository(mockDb);
        let receivedEmpty = null;

        // Act
        const sameRes = engine.applyRemoteState(engine.getSharedState());
        const nullRes = engine.applyRemoteState(null);
        const arrayRes = engine.applyRemoteState([]);
        const sanitized = SombraOsSync.sanitizeSharedState({
            protocoloFantasmaActive: 'invalido',
            decryptedFiles: ['MANIFESTO_VAZIO.ENC', 'manifesto_vazio.enc', 'arquivo_falso.enc', 123],
            restoredFragments: ['zhauw', 'ZHAUW', 'DESCONHECIDO']
        });

        repo.subscribe((state, meta) => { receivedEmpty = { state, meta }; });
        mockDb._emitSnapshot(false, null);

        // Assert
        assert.deepEqual(sameRes, { changed: false, diff: [] }, 'Estado idêntico não deve acusar mudança');
        assert.deepEqual(nullRes, { changed: false, diff: [] }, 'Entrada null deve ser ignorada com segurança');
        assert.deepEqual(arrayRes, { changed: false, diff: [] }, 'Array inválido deve ser ignorado com segurança');
        assert.deepEqual(sanitized, {
            protocoloFantasmaActive: true,
            decryptedFiles: ['manifesto_vazio.enc'],
            restoredFragments: ['ZHAUW']
        }, 'sanitizeSharedState deve normalizar, filtrar inválidos e remover duplicatas');
        assert.strictEqual(receivedEmpty.meta.exists, false, 'Snapshot inexistente deve sinalizar exists: false');
    });

    // =========================================================================
    // TRATAMENTO DE ERROS / EXCEÇÕES
    // =========================================================================

    QUnit.test('5. Tratamento de Erros: Instância de Firestore ausente lança erro e onError propaga falha (AAA)', function (assert) {
        // Assert: Firestore nulo
        assert.throws(
            () => SombraOsSync.createSombraSyncRepository(null),
            /Firestore inválida/,
            'Deve lançar erro quando db não for fornecido'
        );

        // Arrange & Act: erro de snapshot propagado para onError
        const mockDb = createMockFirestore();
        const repo = SombraOsSync.createSombraSyncRepository(mockDb);
        let capturedErr = null;
        repo.subscribe(() => {}, err => { capturedErr = err; });
        mockDb._emitError(new Error('permission-denied'));

        // Assert
        assert.ok(capturedErr instanceof Error && capturedErr.message === 'permission-denied',
            'Callback onError deve receber o erro do Firestore');
    });

    // =========================================================================
    // INTEGRAÇÃO HTML, REGRAS FIRESTORE & SEGURANÇA XSS
    // =========================================================================

    QUnit.test('6. Integração & Segurança: Terminais e firestore.rules configurados sem innerHTML inseguro (AAA)', function (assert) {
        // Arrange
        const publicHtml = fs.readFileSync(PUBLIC_TERMINAL_PATH, 'utf-8');
        const legacyHtml = fs.readFileSync(LEGACY_TERMINAL_PATH, 'utf-8');
        const rules = fs.readFileSync(RULES_PATH, 'utf-8');

        // Assert: firestore.rules
        assert.ok(rules.includes('match /sombra_os/{docId}'), 'firestore.rules deve conter regra para /sombra_os/{docId}');

        // Assert: ambos os terminais
        [
            { name: 'public/computador_de_kuar_tor.html', html: publicHtml },
            { name: 'legado/computador_de_kuar_tor.html', html: legacyHtml }
        ].forEach(({ name, html }) => {
            assert.ok(html.includes('firebase-config.js'), `${name} deve importar firebase-config.js`);
            assert.ok(html.includes('sombra-os-sync.js'), `${name} deve importar sombra-os-sync.js`);
            assert.ok(html.includes('id="syncStatusBadge"'), `${name} deve exibir indicador #syncStatusBadge`);
            assert.ok(html.includes('applyRemoteState'), `${name} deve aplicar atualizações remotas no motor`);
            assert.ok(html.includes('saveSharedState'), `${name} deve persistir mutações no Firestore`);
            assert.notOk(/\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write/i.test(html),
                `${name} não deve usar APIs DOM inseguras`);
        });
    });
});
