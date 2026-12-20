/**
 * @file tests/arcane-library-access.test.js
 * @description Suíte de Testes Unitários para o bloqueio de acesso para jogadores
 * da Biblioteca Arcana (ArcaneLibraryAccess + public/arvore_magia.html + firestore.rules).
 * Padrão obrigatório: Arrange-Act-Assert (AAA).
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');

const ArcaneLibraryAccess = require('../src/modules/arcane-library-access');

const ROOT_DIR = path.resolve(__dirname, '..');
const ARVORE_HTML_PATH = path.join(ROOT_DIR, 'public/arvore_magia.html');
const INDEX_HTML_PATH = path.join(ROOT_DIR, 'index.html');
const RULES_PATH = path.join(ROOT_DIR, 'firestore.rules');

function createMockFirestore() {
    const listeners = [];
    const writes = [];
    let lastCollection = null;
    let lastDoc = null;

    const docRef = {
        onSnapshot(onNext, onErr) {
            listeners.push({ onNext, onErr });
            return () => {};
        },
        async set(payload, options) {
            writes.push({ payload, options });
        }
    };

    return {
        collection(name) {
            lastCollection = name;
            return {
                doc(docId) {
                    lastDoc = docId;
                    return docRef;
                }
            };
        },
        _emitSnapshot(exists, data) {
            listeners.forEach(l => l.onNext({ exists, data: () => data }));
        },
        _emitError(err) {
            listeners.forEach(l => l.onErr && l.onErr(err));
        },
        _getWrites() {
            return writes;
        },
        _getTarget() {
            return { collection: lastCollection, doc: lastDoc };
        }
    };
}

QUnit.module('ArcaneLibraryAccess — Bloqueio da Biblioteca Arcana (AAA)', function () {

    QUnit.test('1. Caminho Feliz: subscribe e setBloqueioJogadores operam em biblioteca_arcana/estado (AAA)', async function (assert) {
        // Arrange
        const mockDb = createMockFirestore();
        const fixedTime = '2026-12-20T17:10:00.000Z';
        const repo = ArcaneLibraryAccess.createArcaneLibraryAccessRepository(mockDb, () => fixedTime);
        const events = [];

        // Act
        repo.subscribe((state, meta) => events.push({ state, meta }));
        await repo.setBloqueioJogadores(false, 'mestre_uid_1');
        mockDb._emitSnapshot(true, {
            bloqueadoJogadores: false,
            updatedAt: fixedTime,
            updatedBy: 'mestre_uid_1'
        });

        // Assert
        assert.deepEqual(mockDb._getTarget(), { collection: 'biblioteca_arcana', doc: 'estado' }, 'Documento alvo correto');
        const writes = mockDb._getWrites();
        assert.strictEqual(writes.length, 1, 'Uma escrita realizada');
        assert.deepEqual(writes[0].options, { merge: true }, 'Gravação usa merge: true');
        assert.strictEqual(writes[0].payload.bloqueadoJogadores, false, 'Estado gravado como liberado');
        assert.strictEqual(writes[0].payload.updatedAt, fixedTime, 'Usa timestamp injetado');
        assert.strictEqual(writes[0].payload.updatedBy, 'mestre_uid_1', 'Registra UID do Mestre');
        assert.strictEqual(events.length, 1, 'Evento recebido pelo subscriber');
        assert.strictEqual(events[0].state.bloqueadoJogadores, false, 'Subscriber recebe estado liberado');
        assert.strictEqual(events[0].meta.exists, true, 'Meta indica existência');
    });

    QUnit.test('2. Casos de Borda: sanitizeAccessState mantém bloqueado por padrão e verifyAdminPassword valida entradas (AAA)', function (assert) {
        // Arrange & Act
        const nullState = ArcaneLibraryAccess.sanitizeAccessState(null);
        const invalidState = ArcaneLibraryAccess.sanitizeAccessState({ bloqueadoJogadores: 'nao_booleano', updatedAt: 123 });
        const arrayState = ArcaneLibraryAccess.sanitizeAccessState([]);
        const validPw = ArcaneLibraryAccess.verifyAdminPassword(' fungus ', 'fungus');
        const wrongPw = ArcaneLibraryAccess.verifyAdminPassword('errada', 'fungus');
        const emptyExpected = ArcaneLibraryAccess.verifyAdminPassword('', '');
        const nonStringPw = ArcaneLibraryAccess.verifyAdminPassword(null, 'fungus');

        // Assert
        assert.strictEqual(nullState.bloqueadoJogadores, true, 'Null mantém bloqueado para jogadores');
        assert.strictEqual(invalidState.bloqueadoJogadores, true, 'Valor inválido mantém bloqueado para jogadores');
        assert.strictEqual(invalidState.updatedAt, null, 'updatedAt não-string vira null');
        assert.strictEqual(arrayState.bloqueadoJogadores, true, 'Array inválido mantém bloqueado para jogadores');
        assert.strictEqual(validPw, true, 'Senha correta (com espaços laterais) deve autenticar');
        assert.strictEqual(wrongPw, false, 'Senha incorreta deve falhar');
        assert.strictEqual(emptyExpected, false, 'Senha esperada vazia não deve autenticar');
        assert.strictEqual(nonStringPw, false, 'Entrada null não deve autenticar');
    });

    QUnit.test('3. Tratamento de Erros: Firestore inválido, bloqueio não booleano e propagação de onError (AAA)', async function (assert) {
        // Assert: instância de Firestore inválida
        assert.throws(
            () => ArcaneLibraryAccess.createArcaneLibraryAccessRepository(null),
            /Firestore inválida/,
            'Deve lançar erro quando db é null'
        );

        // Arrange
        const mockDb = createMockFirestore();
        const repo = ArcaneLibraryAccess.createArcaneLibraryAccessRepository(mockDb);
        let capturedErr = null;
        repo.subscribe(() => {}, err => { capturedErr = err; });

        // Act
        mockDb._emitError(new Error('network-error'));

        // Assert
        assert.ok(capturedErr instanceof Error && capturedErr.message === 'network-error', 'onError recebe erro');
        await assert.rejects(
            repo.setBloqueioJogadores('true'),
            /booleano/,
            'setBloqueioJogadores rejeita valor não booleano'
        );
    });

    QUnit.test('4. Integração HTML & Regras: index.html aponta para Biblioteca Arcana e página possui tela de bloqueio (AAA)', function (assert) {
        // Arrange
        const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf-8');
        const arvoreHtml = fs.readFileSync(ARVORE_HTML_PATH, 'utf-8');
        const rules = fs.readFileSync(RULES_PATH, 'utf-8');

        // Assert: index.html leva diretamente para public/arvore_magia.html
        assert.ok(
            indexHtml.includes('id="arcane-library-btn" href="public/arvore_magia.html"'),
            'Card Biblioteca Arcana no index.html deve apontar para public/arvore_magia.html'
        );

        // Assert: regras do Firestore
        assert.ok(
            rules.includes('match /biblioteca_arcana/{docId}'),
            'firestore.rules deve conter regra para /biblioteca_arcana/{docId}'
        );

        // Assert: tela de bloqueio e painel do Mestre em public/arvore_magia.html
        assert.ok(arvoreHtml.includes('arcane-library-access.js'), 'arvore_magia.html importa arcane-library-access.js');
        assert.ok(arvoreHtml.includes('id="arcane-lock-overlay"'), 'Overlay de bloqueio para jogadores presente');
        assert.ok(arvoreHtml.includes('id="arcane-admin-bar"'), 'Barra de controle do Mestre presente');
        assert.ok(arvoreHtml.includes('id="btn-arcane-toggle-lock"'), 'Botão de liberar/bloquear jogadores presente');
        assert.ok(arvoreHtml.includes('id="arcane-password-modal"'), 'Modal de senha do Mestre presente');
    });
});
