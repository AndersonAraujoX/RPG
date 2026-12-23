/**
 * @file tests/arcane-vinculos-controller.test.js
 * @description Suíte de Testes Unitários para ArcaneVinculosController e
 * integração do Sistema de Vínculos dentro de public/arvore_magia.html.
 * Padrão obrigatório: Arrange-Act-Assert (AAA).
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const NexoVinculos = require('../src/modules/nexo-vinculos');
const ArcaneVinculosController = require('../src/ui/arcane-vinculos-controller');

const ARVORE_HTML_PATH = path.resolve(__dirname, '../public/arvore_magia.html');

function createMockStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); }
    };
}

function createMockFirestore(shouldFailWrite = false) {
    const writes = [];
    const listeners = [];
    let lastTarget = null;

    return {
        collection(col) {
            return {
                doc(docId) {
                    lastTarget = { col, docId };
                    return {
                        async set(payload, options) {
                            if (shouldFailWrite) throw new Error('firestore-write-error');
                            writes.push({ col, docId, payload, options });
                        },
                        onSnapshot(onNext, onErr) {
                            listeners.push({ onNext, onErr });
                            return () => {};
                        }
                    };
                }
            };
        },
        _emit(exists, data) {
            listeners.forEach(l => l.onNext({ exists, data: () => data }));
        },
        _getWrites: () => writes,
        _getTarget: () => lastTarget
    };
}

QUnit.module('ArcaneVinculosController — Vínculos na Biblioteca Arcana (AAA)', function () {

    QUnit.test('1. Caminho Feliz: criar mútuos, evoluir até Nível 3, romper, queimar e remover (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new ArcaneVinculosController({ nexoVinculos: NexoVinculos, storage });

        // Act: cria par mútuo A <-> B do mesmo tipo (sinergia)
        const vA = ctrl.criarEAdicionar({
            origemId: 'arthur', origemNome: 'Arthur',
            alvoId: 'lyra', alvoNome: 'Lyra', alvoTipo: 'jogador',
            tipo: 'lealdade', sentimento: 'Proteger no ritual'
        }).vinculo;
        const vB = ctrl.criarEAdicionar({
            origemId: 'lyra', origemNome: 'Lyra',
            alvoId: 'arthur', alvoNome: 'Arthur', alvoTipo: 'jogador',
            tipo: 'lealdade', sentimento: 'Confiança arcana'
        }).vinculo;

        // Act: evolui ambos para Nível 3 (6 pontos de afinidade)
        ctrl.registrarCena(vA.id, 3);
        ctrl.registrarCena(vA.id, 3);
        ctrl.registrarCena(vB.id, 3);
        const upB = ctrl.registrarCena(vB.id, 3);
        const mutuos = ctrl.getMutuos();

        // Assert
        assert.ok(upB.subiuNivel && upB.vinculo.nivel === 3, 'Segundo vínculo atingiu Nível 3');
        assert.strictEqual(mutuos.length, 1, 'Um par mútuo detectado');
        assert.strictEqual(mutuos[0].info.nivelConjunto, 3, 'Nível conjunto é 3');
        assert.strictEqual(mutuos[0].info.sinergia, true, 'Sinergia de tipo ativa');
        assert.strictEqual(mutuos[0].info.bonusDano, '+1d6', 'Pacto de Sintonia libera +1d6');

        // Act & Assert: romper, queimar e remover
        const rompido = ctrl.romper(vA.id).vinculo;
        assert.strictEqual(rompido.estado, 'rompido', 'Vínculo marcado como rompido');
        const queimadoRes = ctrl.queimar(vA.id);
        assert.strictEqual(queimadoRes.vinculo.estado, 'queimado', 'Vínculo marcado como queimado');
        assert.strictEqual(queimadoRes.sucessoAutomatico, true, 'Queimar concede sucesso automático');
        const remaining = ctrl.remover(vB.id).vinculos;
        assert.strictEqual(remaining.length, 1, 'Remover exclui vínculo da lista');
    });

    QUnit.test('2. Sincronização Firestore: syncToCloud grava em vinculos/mesa e subscribeCloud atualiza local (AAA)', async function (assert) {
        // Arrange
        const storage = createMockStorage();
        const db = createMockFirestore();
        const ctrl = new ArcaneVinculosController({ nexoVinculos: NexoVinculos, storage, firestoreDb: db });
        const remoteUpdates = [];

        ctrl.subscribeCloud(list => remoteUpdates.push(list));

        // Act: gravação manual (e eco local do Firestore)
        ctrl.criarEAdicionar({
            origemId: 'p1', origemNome: 'P1',
            alvoId: 'p2', alvoNome: 'P2', alvoTipo: 'jogador',
            tipo: 'afeto'
        });
        const syncRes = await ctrl.syncToCloud();
        db._emit(true, { vinculos: ctrl.getVinculos() }); // eco da própria escrita (ignorado)

        // Act: snapshot remoto vindo de outro jogador
        const remoteBond = NexoVinculos.criarVinculo({
            origemId: 'p2', origemNome: 'P2',
            alvoId: 'p1', alvoNome: 'P1', alvoTipo: 'jogador',
            tipo: 'afeto'
        }, () => 'remote_1');
        db._emit(true, { vinculos: [remoteBond] });

        // Assert
        assert.strictEqual(syncRes.synced, true, 'syncToCloud retorna synced = true');
        assert.deepEqual(db._getTarget(), { col: 'vinculos', docId: 'mesa' }, 'Documento alvo é vinculos/mesa');
        assert.deepEqual(db._getWrites()[0].options, { merge: true }, 'Escrita usa merge: true');
        assert.strictEqual(remoteUpdates.length, 1, 'subscribeCloud notifica mudança remota');
        assert.strictEqual(ctrl.getVinculos()[0].id, 'remote_1', 'Estado local atualizado pelo snapshot remoto');
    });

    QUnit.test('3. Casos de Borda & Erros: dependências, IDs inexistentes, limite, storage corrompido e falha Firestore (AAA)', async function (assert) {
        // Assert: dependência obrigatória
        assert.throws(
            () => new ArcaneVinculosController({}),
            /NexoVinculos é obrigatório/,
            'Lança erro quando NexoVinculos não é fornecido'
        );

        // Arrange
        const storage = createMockStorage();
        const failingDb = createMockFirestore(true);
        const ctrl = new ArcaneVinculosController({ nexoVinculos: NexoVinculos, storage, firestoreDb: failingDb });

        // Assert: ID inexistente lança erro explícito
        assert.throws(() => ctrl.registrarCena('inexistente', 1), /não encontrado/);
        assert.throws(() => ctrl.romper('inexistente'), /não encontrado/);
        assert.throws(() => ctrl.queimar('inexistente'), /não encontrado/);

        // Assert: limite de 4 vínculos por origem
        for (let i = 1; i <= 4; i++) {
            ctrl.criarEAdicionar({
                origemId: 'hero', origemNome: 'Hero',
                alvoId: `ally_${i}`, alvoNome: `Ally ${i}`, alvoTipo: 'jogador',
                tipo: 'lealdade'
            });
        }
        assert.throws(() => {
            ctrl.criarEAdicionar({
                origemId: 'hero', origemNome: 'Hero',
                alvoId: 'ally_5', alvoNome: 'Ally 5', alvoTipo: 'jogador',
                tipo: 'lealdade'
            });
        }, /Limite de 4/);

        // Assert: falha no Firestore degrada com segurança
        const failSync = await ctrl.syncToCloud();
        assert.strictEqual(failSync.synced, false, 'Erro no Firestore não propaga exceção');

        // Assert: extractHeroOptions ignora JSON corrompido e deduplica IDs
        const heroStorage = createMockStorage();
        heroStorage.setItem('kuar_tor_saved_sheets', JSON.stringify({
            h1: { id: 'h1', name: 'Arthur' }
        }));
        heroStorage.setItem('kuartor_active_vtt_character', JSON.stringify({ id: 'h1', name: 'Arthur VTT' }));
        const heroes = ArcaneVinculosController.extractHeroOptions(heroStorage);
        assert.strictEqual(heroes.length, 1, 'Deduplica herói com mesmo ID');
        assert.strictEqual(heroes[0].name, 'Arthur', 'Mantém primeiro registro');

        const corruptStorage = createMockStorage();
        corruptStorage.setItem('kuar_tor_saved_sheets', '{invalido');
        assert.deepEqual(ArcaneVinculosController.extractHeroOptions(corruptStorage), [], 'JSON corrompido retorna array vazio');
    });

    QUnit.test('4. Integração HTML & Sintaxe: Biblioteca Arcana embute modal e scripts válidos (AAA)', function (assert) {
        // Arrange
        const html = fs.readFileSync(ARVORE_HTML_PATH, 'utf-8');
        const inlineScripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)];

        // Assert: elementos e script
        assert.ok(html.includes('arcane-vinculos-controller.js'), 'Carrega arcane-vinculos-controller.js');
        assert.ok(html.includes('id="btn-open-vinculos-modal"'), 'Botão Vínculos presente no header');
        assert.ok(html.includes('id="hud-vinculos-count"'), 'Contador de vínculos presente no HUD');
        assert.ok(html.includes('id="modal-vinculos-overlay"'), 'Modal de vínculos presente');
        assert.ok(html.includes('id="arcane-vinculo-form"'), 'Formulário de criação presente');
        assert.ok(html.includes('id="arcane-vinculos-mutuos-list"'), 'Seção de pares mútuos presente');
        assert.ok(html.includes('id="arcane-vinculos-list"'), 'Lista de vínculos presente');

        // Assert: sintaxe de todos os scripts inline
        inlineScripts.forEach((m, i) => {
            new vm.Script(m[1], { filename: `arvore_magia_inline_${i}.js` });
        });
        assert.ok(inlineScripts.length >= 3, 'Scripts inline isolados (principal, gate Premium e Vínculos)');
    });
});
