/**
 * @file tests/embedded-briefcase.test.js
 * @description Suíte de Testes Unitários para o EmbeddedBriefcaseController e
 * integração da Maleta Tática dentro do Gerador de Ficha (public/formV6.html).
 * Padrão obrigatório: Arrange-Act-Assert (AAA).
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');

const GridInventoryEngine = require('../src/core/grid-inventory-engine');
const ItemCatalogEngine = require('../src/core/item-catalog-engine');
const EmbeddedBriefcaseController = require('../src/ui/embedded-briefcase-controller');

const ROOT_DIR = path.resolve(__dirname, '..');
const FORM_V6_PATH = path.join(ROOT_DIR, 'public/formV6.html');
const CONTROLLER_PATH = path.join(ROOT_DIR, 'src/ui/embedded-briefcase-controller.js');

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

QUnit.module('EmbeddedBriefcaseController — Maleta Tática na Ficha (AAA)', function () {

    // =========================================================================
    // CAMINHO FELIZ (FLUXOS PRINCIPAIS)
    // =========================================================================

    QUnit.test('1. Caminho Feliz: Inicialização calcula dimensões da maleta com FOR e CON (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();

        // Act
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'hero_1',
            forVal: 3,
            conVal: 2
        });
        const inv = ctrl.getInventory();
        const stats = ctrl.getStats();

        // Assert
        assert.strictEqual(inv.cols, 8, 'Colunas devem ser 6 + CON (2) = 8');
        assert.strictEqual(inv.rows, 7, 'Linhas devem ser 4 + FOR (3) = 7');
        assert.strictEqual(stats.totalCells, 56, 'Capacidade total deve ser 56 células');
        assert.strictEqual(stats.freeCells, 56, 'Maleta inicial deve ter todas as células livres');
    });

    QUnit.test('2. Caminho Feliz: Posicionamento, movimentação, rotação, descarte e limpeza (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            forVal: 2,
            conVal: 2
        });

        // Act: placeNewItem, moveItem, rotateSelected, removeSelected, autoPlaceItem, clearAll
        ctrl.placeNewItem('espada_longa', 0, 0, false); // 1x4
        const uid = ctrl.getInventory().items[0].uid;
        ctrl.moveItem(uid, 2, 0, false);
        const rotateRes = ctrl.rotateSelected();
        const afterRotate = ctrl.getInventory().items[0];
        const removeRes = ctrl.removeSelected();
        const autoRes = ctrl.autoPlaceItem('pocao_cura');
        const clearedInv = ctrl.clearAll();

        // Assert
        assert.ok(rotateRes.ok, 'rotateSelected deve girar item selecionado quando houver espaço');
        assert.strictEqual(afterRotate.rotated, true, 'Item deve ficar rotacionado (4x1)');
        assert.strictEqual(afterRotate.x, 2, 'Item deve permanecer na coluna 2 após mover');
        assert.ok(removeRes.ok, 'removeSelected deve remover o item selecionado');
        assert.strictEqual(ctrl.getSelectedUid(), null, 'Seleção deve ser limpa após remover');
        assert.ok(autoRes.ok && autoRes.inv.items.length === 1, 'autoPlaceItem deve posicionar poção');
        assert.strictEqual(clearedInv.items.length, 0, 'clearAll deve esvaziar a maleta mantendo dimensões');
    });

    QUnit.test('3. Caminho Feliz: Criação de item customizado 1x1 e 2x2 com persistência (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'heroi_custom'
        });

        // Act
        const ervaRes = ctrl.createAndPlaceCustomItem({
            name: 'Erva Verde Medicinal',
            category: 'Consumíveis',
            w: 1,
            h: 1
        }, true);
        const reliquiaRes = ctrl.createAndPlaceCustomItem({
            name: 'Orbe do Nexo',
            category: 'Aventura',
            w: 2,
            h: 2
        }, true);
        const filtered = ctrl.getAllDisplayItems('erva verde');

        // Assert
        assert.ok(ervaRes.placed && ervaRes.item.w === 1 && ervaRes.item.h === 1, 'Consumível 1x1 criado e alocado');
        assert.ok(reliquiaRes.placed && reliquiaRes.item.w === 2 && reliquiaRes.item.h === 2, 'Item 2x2 criado e alocado');
        assert.strictEqual(filtered.length, 1, 'Busca deve encontrar o item customizado criado');

        // Recarrega do storage para garantir persistência
        const reloaded = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'heroi_custom'
        });
        assert.strictEqual(reloaded.getInventory().items.length, 2, 'Itens guardados devem persistir por personagem');
    });

    QUnit.test('4. Caminho Feliz: Troca de ficha isola maletas e syncDimensions redimensiona ao alterar FOR/CON (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'ficha_a',
            forVal: 1,
            conVal: 1
        });
        ctrl.autoPlaceItem('espada_longa');

        // Act: troca para ficha_b, coloca poção, volta para ficha_a e aumenta FOR/CON
        ctrl.switchCharacter('ficha_b', 0, 0);
        const invB = ctrl.getInventory();
        ctrl.autoPlaceItem('pocao_cura');
        ctrl.switchCharacter('ficha_a', 1, 1);
        const invAReloaded = ctrl.getInventory();
        const resizedA = ctrl.syncDimensions(4, 3);

        // Assert
        assert.strictEqual(invB.items.length, 0, 'Ficha B deve iniciar com sua própria maleta vazia');
        assert.strictEqual(invAReloaded.items.length, 1, 'Ficha A deve manter sua espada ao retornar');
        assert.strictEqual(resizedA.cols, 9, 'Colunas da Ficha A ajustadas para 6 + CON (3) = 9');
        assert.strictEqual(resizedA.rows, 8, 'Linhas da Ficha A ajustadas para 4 + FOR (4) = 8');
    });

    QUnit.test('5. Caminho Feliz: importFromSheetInventory importa itens com quantidades da ficha (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            forVal: 2,
            conVal: 2
        });
        const sheetItems = [
            { id: 'espada_curta', quantity: 1 },
            { id: 'pocao_cura', quantity: 2 }
        ];

        // Act
        const res = ctrl.importFromSheetInventory(sheetItems);

        // Assert
        assert.strictEqual(res.importedCount, 3, 'Deve importar 1 espada curta + 2 poções');
        assert.strictEqual(res.skippedCount, 0, 'Nenhum item válido deve ser ignorado');
        assert.strictEqual(res.inv.items.length, 3, 'Grade deve conter os 3 itens importados');
    });

    // =========================================================================
    // CASOS DE BORDA (EDGE CASES)
    // =========================================================================

    QUnit.test('6. Casos de Borda: Maleta cheia, encolhimento de atributos e seleção nula (AAA)', function (assert) {
        // Arrange: maleta mínima 6x4 (FOR 0 / CON 0) preenchida com 3 armaduras de placas? 3x4 cada -> cabem 2 (2x3=6 cols)
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            forVal: 0,
            conVal: 0
        });
        ctrl.autoPlaceItem('armadura_placas'); // 3x4
        ctrl.autoPlaceItem('armadura_placas'); // 3x4 -> ocupa toda 6x4

        // Act: tentar guardar mais um item na maleta cheia e selecionar nulo
        ctrl.selectItem(null);
        const fullPlaceRes = ctrl.autoPlaceItem('pocao_cura');
        const fullCustomRes = ctrl.createAndPlaceCustomItem({ name: 'Erva Extra', category: 'Consumíveis', w: 1, h: 1 }, true);
        const noSelRotate = ctrl.rotateSelected();
        const noSelRemove = ctrl.removeSelected();
        const nullImport = ctrl.importFromSheetInventory(null);

        // Assert
        assert.strictEqual(fullPlaceRes.ok, false, 'autoPlaceItem em maleta cheia deve retornar ok: false sem lançar');
        assert.strictEqual(fullCustomRes.placed, false, 'createAndPlaceCustomItem em maleta cheia salva na paleta com placed: false');
        assert.strictEqual(noSelRotate.ok, false, 'rotateSelected sem seleção deve retornar ok: false');
        assert.strictEqual(noSelRemove.ok, false, 'removeSelected sem seleção deve retornar ok: false');
        assert.strictEqual(nullImport.importedCount, 0, 'importFromSheetInventory com null retorna 0');

        // Act: Encolhimento descarta item fora dos limites
        const shrinkCtrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: createMockStorage(),
            forVal: 4,
            conVal: 4
        });
        shrinkCtrl.placeNewItem('pocao_cura', 0, 0, false);
        shrinkCtrl.placeNewItem('pocao_cura', 9, 7, false); // fora de 6x4
        const shrunk = shrinkCtrl.syncDimensions(0, 0);

        // Assert
        assert.strictEqual(shrunk.cols, 6);
        assert.strictEqual(shrunk.rows, 4);
        assert.strictEqual(shrunk.items.length, 1, 'Item fora dos novos limites foi descartado com segurança');
    });

    // =========================================================================
    // TRATAMENTO DE ERROS / EXCEÇÕES
    // =========================================================================

    QUnit.test('7. Tratamento de Erros: Dependência ausente, nome vazio e storage com erro/corrupção (AAA)', function (assert) {
        // Assert: construtor sem gridEngine lança erro
        assert.throws(
            () => new EmbeddedBriefcaseController({}),
            /GridInventoryEngine é obrigatório/,
            'Deve lançar erro quando GridInventoryEngine não for injetado'
        );

        // Arrange: storage corrompido e com falha de escrita
        const brokenStorage = {
            getItem() {
                return '{json_invalido';
            },
            setItem() {
                throw new Error('QuotaExceededError');
            }
        };
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: brokenStorage,
            forVal: 2,
            conVal: 2
        });

        // Assert: nome vazio em custom item lança erro
        assert.throws(
            () => ctrl.createAndPlaceCustomItem({ name: '   ', category: 'Consumíveis' }, true),
            /Nome do item é obrigatório/,
            'Deve exigir nome do item customizado'
        );

        // Act: operações em memória continuam funcionando mesmo com QuotaExceededError
        const placed = ctrl.autoPlaceItem('pocao_cura');
        assert.ok(placed.ok && placed.inv.items.length === 1, 'Falha de escrita no storage não deve quebrar operação em memória');
    });

    // =========================================================================
    // INTEGRAÇÃO & SEGURANÇA XSS (formV6.html)
    // =========================================================================

    QUnit.test('8. Integração e Segurança: formV6.html embute a Maleta Tática sem innerHTML inseguro (AAA)', function (assert) {
        // Arrange
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        const ctrlSource = fs.readFileSync(CONTROLLER_PATH, 'utf-8');

        // Assert: scripts e elementos da maleta embutida presentes no formV6.html
        assert.ok(formHtml.includes('grid-inventory-engine.js'), 'formV6.html deve importar grid-inventory-engine.js');
        assert.ok(formHtml.includes('embedded-briefcase-controller.js'), 'formV6.html deve importar embedded-briefcase-controller.js');
        assert.ok(formHtml.includes('id="embeddedBriefcaseSection"'), 'Seção embutida no Modo Edição deve existir');
        assert.ok(formHtml.includes('id="sheet-case-grid"'), 'Grade interativa no Modo Edição deve existir');
        assert.ok(formHtml.includes('id="sheetBriefcaseStats"'), 'Indicador de espaço da maleta deve existir');
        assert.ok(formHtml.includes('id="liveBriefcaseSection"'), 'Seção embutida no Modo Live deve existir');
        assert.ok(formHtml.includes('id="live-case-grid"'), 'Grade sincronizada no Modo Live deve existir');
        assert.ok(formHtml.includes('window.syncEmbeddedBriefcase'), 'Hook de sincronização automática deve estar definido');

        // Assert: controlador não manipula DOM inseguramente
        assert.notOk(/\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write/i.test(ctrlSource),
            'embedded-briefcase-controller.js não deve usar APIs DOM inseguras');
    });

    QUnit.test('9. Regressão: formV6.html invoca initEmbeddedBriefcaseUI após definição e protege Enter nos inputs (AAA)', function (assert) {
        // Arrange
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        const moduleStartIdx = formHtml.indexOf('function initEmbeddedBriefcaseModule()');
        const moduleSection = moduleStartIdx >= 0 ? formHtml.slice(moduleStartIdx) : '';

        // Act
        const hasInitCall = /window\.initEmbeddedBriefcaseUI\s*=\s*function[\s\S]*?window\.initEmbeddedBriefcaseUI\(\)\s*;/.test(moduleSection);
        const hasActionBindings = [
            'btnSheetCreateBriefcaseItem',
            'btnSheetBriefcaseRotate',
            'btnSheetBriefcaseRemove',
            'btnSheetBriefcaseClear',
            'btnSheetBriefcaseImport'
        ].every(id => moduleSection.includes(id));
        const hasEnterProtection = /sheetCustomItemName[\s\S]*?keydown[\s\S]*?Enter[\s\S]*?preventDefault\(\)/.test(moduleSection);

        // Assert
        assert.ok(hasInitCall, 'Módulo da maleta deve invocar window.initEmbeddedBriefcaseUI() após defini-la');
        assert.ok(hasActionBindings, 'Todos os botões de ação da maleta devem ter listeners registrados');
        assert.ok(hasEnterProtection, '#sheetCustomItemName deve interceptar Enter com preventDefault()');
    });
});
