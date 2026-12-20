/**
 * @file tests/firebase-resilience.test.js
 * @description Testes unitários (AAA) da camada de resiliência Firebase:
 * sanitização de payloads, classificação de erros, retry com backoff exponencial,
 * fila de escrita offline, payloads estendidos do FirestoreService e integridade de config/auth/rules.
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');
const R = require('../src/core/firebase-resilience.js');
const FirestoreService = require('../src/modules/firestore-service.js');

const ROOT = path.resolve(__dirname, '..');

function criarStorageMock(inicial = {}) {
    const store = Object.assign({}, inicial);
    return {
        getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
        setItem(k, v) { store[k] = String(v); },
        _store: store
    };
}

QUnit.module('Firebase Resilience, Offline Queue & Rules (AAA)', function () {

    QUnit.test('1. Caminho Feliz: sanitizePayloadForFirestore remove undefined, normaliza NaN e limpa base64 gigante', function (assert) {
        // Arrange
        const huge = 'data:image/png;base64,' + 'A'.repeat(1200);
        const raw = {
            name: 'Sala Norte',
            unused: undefined,
            badNum: NaN,
            infNum: Infinity,
            mapUrl: huge,
            nested: { ok: true, dropMe: undefined },
            list: [1, undefined, { x: 2, y: undefined }]
        };

        // Act
        const res = R.sanitizePayloadForFirestore(raw, 500);

        // Assert
        assert.notOk('unused' in res.payload, 'Chave undefined removida');
        assert.strictEqual(res.payload.badNum, null, 'NaN convertido para null');
        assert.strictEqual(res.payload.infNum, null, 'Infinity convertido para null');
        assert.strictEqual(res.payload.mapUrl, '', 'String acima do limite limpa');
        assert.deepEqual(res.payload.nested, { ok: true }, 'Objeto aninhado limpo');
        assert.deepEqual(res.payload.list, [1, { x: 2 }], 'Array sem undefined');
        assert.ok(res.warnings.length >= 3, 'Avisos registrados para cada ajuste');
        assert.ok(raw.mapUrl.length > 1000, 'Objeto original não foi mutado');
        assert.throws(() => R.sanitizePayloadForFirestore(null), /inválido/);
        assert.throws(() => R.sanitizePayloadForFirestore(['arr']), /inválido/);
    });

    QUnit.test('2. Caminho Feliz: classifyFirebaseError categoriza erros conhecidos e desconhecidos', function (assert) {
        // Arrange & Act
        const perm = R.classifyFirebaseError({ code: 'permission-denied', message: 'denied' });
        const unavail = R.classifyFirebaseError({ code: 'unavailable', message: 'offline' });
        const quota = R.classifyFirebaseError({ code: 'resource-exhausted', message: 'quota' });
        const adblock = R.classifyFirebaseError({ message: 'Failed ERR_BLOCKED_BY_CLIENT' });
        const popup = R.classifyFirebaseError({ code: 'auth/popup-blocked' });
        const empty = R.classifyFirebaseError(null);

        // Assert
        assert.strictEqual(perm.retryable, false);
        assert.strictEqual(perm.category, 'permission');
        assert.strictEqual(unavail.retryable, true);
        assert.strictEqual(unavail.category, 'network');
        assert.strictEqual(quota.category, 'quota');
        assert.strictEqual(adblock.code, 'ERR_BLOCKED_BY_CLIENT');
        assert.strictEqual(adblock.retryable, false);
        assert.strictEqual(popup.category, 'auth');
        assert.strictEqual(empty.code, 'unknown');
    });

    QUnit.test('3. Caminho Feliz & Exceções: withRetry aplica backoff exponencial apenas em erros transitórios', async function (assert) {
        // Arrange
        const delays = [];
        const sleepMock = async ms => { delays.push(ms); };
        let attempts = 0;

        // Act: sucesso na 3ª tentativa após 2 erros unavailable
        const result = await R.withRetry(async () => {
            attempts++;
            if (attempts < 3) {
                const e = new Error('temp offline');
                e.code = 'unavailable';
                throw e;
            }
            return 'ok';
        }, { maxAttempts: 3, baseDelayMs: 100, sleep: sleepMock });

        // Assert
        assert.strictEqual(result, 'ok');
        assert.strictEqual(attempts, 3, 'Executou 3 tentativas');
        assert.deepEqual(delays, [100, 200], 'Backoff exponencial 100ms -> 200ms');

        // Act & Assert: falha imediata (sem retry) em permission-denied
        let permAttempts = 0;
        let caughtPerm = null;
        try {
            await R.withRetry(async () => {
                permAttempts++;
                const e = new Error('denied');
                e.code = 'permission-denied';
                throw e;
            }, { maxAttempts: 3, sleep: sleepMock });
        } catch (err) {
            caughtPerm = err;
        }
        assert.ok(caughtPerm, 'Deve relançar erro permanente');
        assert.strictEqual(permAttempts, 1, 'Não deve fazer retry em permission-denied');

        // Erro se fn não for função
        let fnErr = null;
        try { await R.withRetry(null); } catch (e) { fnErr = e; }
        assert.ok(fnErr, 'withRetry rejeita entrada não função');
    });

    QUnit.test('4. Caminho Feliz & Bordas: createOfflineWriteQueue deduplica e faz flush parcial', async function (assert) {
        // Arrange
        const storage = criarStorageMock();
        const queue = R.createOfflineWriteQueue(storage);

        // Act: enfileira com deduplicação em vinculos/mesa
        queue.enqueue({ collection: 'vinculos', docId: 'mesa', data: { v: 1 } });
        queue.enqueue({ collection: 'vinculos', docId: 'mesa', data: { v: 2 } });
        queue.enqueue({ collection: 'rooms', docId: 'r1', data: { ok: true } });
        queue.enqueue({ collection: 'bad', docId: 'b1', data: { x: 1 } });

        assert.strictEqual(queue.size(), 3, 'Duplicata de vinculos/mesa foi sobrescrita');
        assert.strictEqual(queue.list().find(i => i.docId === 'mesa').data.v, 2, 'Manteve versão mais recente');

        const report = await queue.flush(async item => {
            if (item.collection === 'rooms') {
                const e = new Error('offline');
                e.code = 'unavailable';
                throw e;
            }
            if (item.collection === 'bad') {
                const e = new Error('denied');
                e.code = 'permission-denied';
                throw e;
            }
        });

        // Assert
        assert.strictEqual(report.flushed, 1, '1 item sincronizado (vinculos/mesa)');
        assert.strictEqual(report.remaining, 1, '1 item transitório mantido na fila (rooms/r1)');
        assert.strictEqual(report.failed.length, 1, '1 item permanente descartado e reportado');
        assert.strictEqual(queue.list()[0].docId, 'r1');

        // JSON corrompido -> []
        const broken = criarStorageMock({ kuartor_firebase_sync_queue: '{broken' });
        assert.deepEqual(R.createOfflineWriteQueue(broken).list(), []);
        assert.throws(() => R.createOfflineWriteQueue(null), /Storage inválido/);
    });

    QUnit.test('5. FirestoreService: buildVinculosPayload e buildGridInventoryPayload', function (assert) {
        // Arrange & Act
        const vinc = FirestoreService.buildVinculosPayload('uid_1', [{ id: 'v1' }]);
        const vincNull = FirestoreService.buildVinculosPayload(null, null);
        const grid = FirestoreService.buildGridInventoryPayload('uid_1', 'hero_1', { cols: 8, rows: 6, items: [{ uid: 1 }] });

        // Assert
        assert.strictEqual(vinc.ownerUid, 'uid_1');
        assert.strictEqual(vinc.vinculos.length, 1);
        assert.deepEqual(vincNull.vinculos, []);
        assert.strictEqual(grid.characterId, 'hero_1');
        assert.strictEqual(grid.rows, 6);
        assert.strictEqual(grid.items.length, 1);
        assert.throws(() => FirestoreService.buildGridInventoryPayload('uid_1', '', {}), /characterId/);
    });

    QUnit.test('6. Integridade: firebase-config, auth, firestore.rules, indexes e vinculos.html', function (assert) {
        // Arrange
        const configJs = fs.readFileSync(path.join(ROOT, 'src/core/firebase-config.js'), 'utf8');
        const authJs = fs.readFileSync(path.join(ROOT, 'src/core/auth.js'), 'utf8');
        const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
        const indexes = JSON.parse(fs.readFileSync(path.join(ROOT, 'firestore.indexes.json'), 'utf8'));
        const vinculosHtml = fs.readFileSync(path.join(ROOT, 'public/vinculos.html'), 'utf8');

        // Assert
        assert.notOk(configJs.includes('measurementId'), 'firebase-config sem measurementId (evita AdBlock)');
        assert.ok(configJs.includes('enablePersistence'), 'firebase-config habilita persistência offline');
        assert.ok(configJs.includes('typeof firebase'), 'firebase-config protege contra SDK ausente');
        assert.ok(authJs.includes('function translateAuthError'), 'auth.js traduz erros para português');
        assert.ok(authJs.includes('signInWithRedirect'), 'auth.js faz fallback redirect em popup bloqueado');
        assert.ok(rules.includes('match /vinculos/{docId}'), 'Regra para vínculos presente');
        assert.ok(rules.includes('match /grid_inventories/{charId}'), 'Regra para Maleta Tática presente');
        assert.ok(rules.includes('isOwner(resource.data.userId)'), 'mission_signups corrigido para exigir dono');
        assert.ok(Array.isArray(indexes.indexes) && indexes.indexes.length >= 1, 'firestore.indexes.json válido com índices');
        assert.ok(vinculosHtml.includes('firebase-resilience.js'), 'vinculos.html carrega camada de resiliência');
        assert.notOk(vinculosHtml.includes('innerHTML'), 'vinculos.html mantém construção DOM segura sem innerHTML');
    });
});
