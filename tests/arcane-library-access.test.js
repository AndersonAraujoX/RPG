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

    QUnit.test('5. Caminho Feliz (Premium): matadorgamerX@gmail.com possui acesso automático mesmo bloqueada (AAA)', function (assert) {
        // Arrange
        const userObj = { email: 'matadorgamerX@gmail.com', uid: 'premium_uid' };
        const userSpaced = '  MatadorGamerX@Gmail.com  ';

        // Act
        const isPremObj = ArcaneLibraryAccess.isPremiumAccount(userObj);
        const isPremStr = ArcaneLibraryAccess.isPremiumAccount(userSpaced);
        const decision = ArcaneLibraryAccess.canAccessLibrary({
            user: userObj,
            isMasterMode: false,
            bloqueadoJogadores: true
        });

        // Assert
        assert.strictEqual(isPremObj, true, 'Objeto user com matadorgamerX@gmail.com é reconhecido como Premium');
        assert.strictEqual(isPremStr, true, 'Comparação é case-insensitive e ignora espaços laterais');
        assert.strictEqual(decision.allowed, true, 'Conta Premium acessa mesmo com bloqueadoJogadores = true');
        assert.strictEqual(decision.reason, 'premium', 'Motivo reportado como premium');
        assert.strictEqual(decision.isPremium, true, 'Flag isPremium verdadeira');
    });

    QUnit.test('6. Casos de Borda (Premium): bloqueia outras contas, nulos e valida fallbacks (AAA)', function (assert) {
        // Arrange & Act
        const otherPlayer = ArcaneLibraryAccess.canAccessLibrary({
            user: { email: 'jogador@gmail.com' },
            isMasterMode: false,
            bloqueadoJogadores: true
        });
        const lookalike = ArcaneLibraryAccess.isPremiumAccount('matadorgamerx@outro.com');
        const nullUser = ArcaneLibraryAccess.canAccessLibrary({ user: null, bloqueadoJogadores: true });
        const emptyObj = ArcaneLibraryAccess.isPremiumAccount({});
        const masterBypass = ArcaneLibraryAccess.canAccessLibrary({ user: null, isMasterMode: true, bloqueadoJogadores: true });
        const unlocked = ArcaneLibraryAccess.canAccessLibrary({ user: { email: 'jogador@gmail.com' }, bloqueadoJogadores: false });
        const normNull = ArcaneLibraryAccess.normalizeEmail(null);
        const normValid = ArcaneLibraryAccess.normalizeEmail('  Test@Example.COM ');

        // Assert
        assert.strictEqual(otherPlayer.allowed, false, 'Outro e-mail permanece bloqueado');
        assert.strictEqual(otherPlayer.reason, 'premium_required', 'Motivo reportado como premium_required');
        assert.strictEqual(lookalike, false, 'Domínio diferente não recebe acesso Premium');
        assert.strictEqual(nullUser.allowed, false, 'Usuário não autenticado permanece bloqueado');
        assert.strictEqual(emptyObj, false, 'Objeto sem email não é Premium');
        assert.strictEqual(masterBypass.allowed, true, 'Modo Mestre continua permitindo acesso');
        assert.strictEqual(masterBypass.reason, 'master', 'Motivo reportado como master');
        assert.strictEqual(unlocked.allowed, true, 'Liberação geral permite jogadores');
        assert.strictEqual(unlocked.reason, 'unlocked', 'Motivo reportado como unlocked');
        assert.strictEqual(normNull, '', 'normalizeEmail(null) retorna string vazia');
        assert.strictEqual(normValid, 'test@example.com', 'normalizeEmail faz trim e lowercase');
    });

    QUnit.test('7. Integração HTML & Regras (Premium): login Google, status e firestore.rules restrito (AAA)', function (assert) {
        // Arrange
        const arvoreHtml = fs.readFileSync(ARVORE_HTML_PATH, 'utf-8');
        const rules = fs.readFileSync(RULES_PATH, 'utf-8');

        // Assert: interface de login Premium em arvore_magia.html
        assert.ok(arvoreHtml.includes('id="btn-arcane-google-login"'), 'Botão de login Google Premium presente');
        assert.ok(arvoreHtml.includes('id="arcane-auth-status"'), 'Indicador de conta conectada presente');
        assert.ok(arvoreHtml.includes('ArcaneLibraryAccess.canAccessLibrary'), 'Gate utiliza ArcaneLibraryAccess.canAccessLibrary');
        assert.ok(arvoreHtml.includes('onAuthStateChanged'), 'Gate escuta alterações de autenticação Firebase');

        // Assert: regras do Firestore limitam escrita à conta Premium
        assert.ok(rules.includes('matadorgamerx@gmail.com'), 'firestore.rules restringe biblioteca_arcana a matadorgamerx@gmail.com');
        assert.ok(rules.includes('request.auth.token.email.lower()'), 'firestore.rules compara o e-mail em lowercase');
    });

    QUnit.test('8. Regressão TDZ: partyManaPool e estados compartilhados são declarados antes de updateHUD() e renderTree() (AAA)', function (assert) {
        // Arrange
        const arvoreHtml = fs.readFileSync(ARVORE_HTML_PATH, 'utf-8');
        const updateHudIdx = arvoreHtml.indexOf('function updateHUD()');
        const renderCallIdx = arvoreHtml.indexOf('        resetView();\n        renderTree();');
        const fallbackRenderIdx = renderCallIdx > -1 ? renderCallIdx : arvoreHtml.indexOf('resetView();');

        const declarations = [
            { name: 'forgeSys', pattern: /const forgeSys\s*=/g },
            { name: 'coopSys', pattern: /const coopSys\s*=/g },
            { name: 'immersionSys', pattern: /const immersionSys\s*=/g },
            { name: 'partyManaPool', pattern: /let partyManaPool\s*=/g },
            { name: 'activeMasterEvent', pattern: /let activeMasterEvent\s*=/g },
            { name: 'characterAchievements', pattern: /let characterAchievements\s*=/g }
        ];

        // Act & Assert
        assert.ok(updateHudIdx > -1, 'Definição function updateHUD() encontrada em arvore_magia.html');
        assert.ok(fallbackRenderIdx > -1, 'Chamada inicial de renderTree() encontrada em arvore_magia.html');
        declarations.forEach(({ name, pattern }) => {
            const matches = [...arvoreHtml.matchAll(pattern)];
            assert.strictEqual(matches.length, 1, `${name} deve ser declarado exatamente uma vez (sem redeclaração)`);
            assert.ok(matches[0].index < updateHudIdx, `${name} deve ser declarado antes de updateHUD()`);
            assert.ok(matches[0].index < fallbackRenderIdx, `${name} deve ser declarado antes da inicialização renderTree(); (sem TDZ ReferenceError)`);
        });
    });

    QUnit.test('9. Conta Vinculada (providerData) & Gate Isolado: desbloqueia provedor Google vinculado (AAA)', function (assert) {
        // Arrange
        const linkedUserNullEmail = {
            email: null,
            providerData: [
                { providerId: 'google.com', email: 'MatadorGamerX@Gmail.com' }
            ]
        };
        const linkedUserOtherPrimary = {
            email: 'secundario@exemplo.com',
            providerData: [
                { providerId: 'password', email: 'secundario@exemplo.com' },
                { providerId: 'google.com', email: 'matadorgamerX@gmail.com' }
            ]
        };
        const nonPremiumLinked = {
            email: 'outro@gmail.com',
            providerData: [
                { providerId: 'google.com', email: 'jogador@gmail.com' }
            ]
        };

        // Act
        const emails1 = ArcaneLibraryAccess.extractUserEmails(linkedUserNullEmail);
        const res1 = ArcaneLibraryAccess.canAccessLibrary({ user: linkedUserNullEmail, bloqueadoJogadores: true });
        const res2 = ArcaneLibraryAccess.canAccessLibrary({ user: linkedUserOtherPrimary, bloqueadoJogadores: true });
        const res3 = ArcaneLibraryAccess.canAccessLibrary({ user: nonPremiumLinked, bloqueadoJogadores: true });

        // Assert
        assert.deepEqual(emails1, ['matadorgamerx@gmail.com'], 'extractUserEmails lê e normaliza providerData');
        assert.strictEqual(res1.allowed, true, 'Desbloqueia quando email primário é null mas Google vinculado é Premium');
        assert.strictEqual(res1.isPremium, true, 'Reconhece status Premium via providerData');
        assert.strictEqual(res2.allowed, true, 'Desbloqueia quando email vinculado é Premium mesmo com outro primário');
        assert.strictEqual(res3.allowed, false, 'Mantém bloqueio quando nenhum email vinculado é Premium');

        // Assert: gate isolado em script próprio com select_account
        const arvoreHtml = fs.readFileSync(ARVORE_HTML_PATH, 'utf-8');
        assert.ok(arvoreHtml.includes('</script>\n\n    <!-- Gate de Acesso Premium isolado') || arvoreHtml.includes('Gate de Acesso Premium isolado'), 'Gate está isolado em <script> próprio');
        assert.ok(arvoreHtml.includes("prompt: 'select_account'"), 'Login Google solicita seleção de conta (select_account)');
        assert.ok(arvoreHtml.includes('signInWithRedirect'), 'Possui fallback de redirect quando popup é bloqueado');
    });
});
