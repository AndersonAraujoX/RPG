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

    // =========================================================================
    // VÍNCULO MALETA TÁTICA <-> SLOTS EQUIPÁVEIS DO PERSONAGEM
    // =========================================================================

    QUnit.test('10. Caminho Feliz: Equipar arma, escudo, armadura e acessórios remove da maleta e vincula aos slots (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'heroi_equip',
            forVal: 3,
            conVal: 3
        });

        ctrl.autoPlaceItem('espada_longa');
        const eqSword = ctrl.equipSelected();
        ctrl.autoPlaceItem('escudo_aco');
        const eqShield = ctrl.equipSelected();
        ctrl.autoPlaceItem('cota_malha');
        const eqArmor = ctrl.equipSelected();

        const anelRes = ctrl.createAndPlaceCustomItem({ name: 'Anel do Éter', category: 'Acessórios', w: 1, h: 1 }, true);
        const eqAcc1 = ctrl.equipSelected();
        const capaRes = ctrl.createAndPlaceCustomItem({ name: 'Capa Sombria', category: 'Acessórios', w: 1, h: 1 }, true);
        const eqAcc2 = ctrl.equipSelected();

        const slots = ctrl.getEquippedSlots();
        const flatList = ctrl.toFlatInventoryList();

        // Assert
        assert.ok(eqSword.ok && eqSword.slot === 'mainHand', 'Arma deve ir para mainHand');
        assert.ok(eqShield.ok && eqShield.slot === 'offHand', 'Escudo deve ir para offHand');
        assert.ok(eqArmor.ok && eqArmor.slot === 'armor', 'Armadura deve ir para armor');
        assert.ok(anelRes.placed && eqAcc1.ok && eqAcc1.slot === 'accessory1', '1º acessório vai para accessory1');
        assert.ok(capaRes.placed && eqAcc2.ok && eqAcc2.slot === 'accessory2', '2º acessório vai para accessory2');
        assert.strictEqual(ctrl.getInventory().items.length, 0, 'Todos os itens equipados devem sair da Maleta Tática');
        assert.strictEqual(slots.mainHand.name, 'Espada Longa', 'mainHand preenchido');
        assert.strictEqual(slots.offHand.name, 'Escudo de Aço Forjado', 'offHand preenchido');
        assert.strictEqual(slots.armor.name, 'Cota de Malha de Ferro', 'armor preenchido');
        assert.strictEqual(slots.accessory1.name, 'Anel do Éter', 'accessory1 preenchido');
        assert.strictEqual(slots.accessory2.name, 'Capa Sombria', 'accessory2 preenchido');
        assert.strictEqual(flatList.filter(i => i.isEquipped).length, 5, 'toFlatInventoryList deve listar os 5 equipados');

        // Persistência ao recarregar
        const reloaded = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'heroi_equip',
            forVal: 3,
            conVal: 3
        });
        assert.strictEqual(reloaded.getEquippedSlots().mainHand.name, 'Espada Longa', 'Equipados devem persistir por personagem');
    });

    QUnit.test('11. Caminho Feliz & Borda: Desequipar devolve para a maleta, swap automático e bloqueio de consumíveis (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            forVal: 2,
            conVal: 2
        });

        // Act & Assert: tenta equipar consumível (proibido)
        ctrl.autoPlaceItem('pocao_cura');
        const potionFail = ctrl.equipSelected();
        assert.strictEqual(potionFail.ok, false, 'Consumíveis não podem ser equipados nos slots corporais');
        assert.strictEqual(ctrl.getInventory().items.length, 1, 'Poção deve permanecer na maleta');

        // Act & Assert: equipa Espada Longa e depois faz swap por Machado de Batalha
        ctrl.autoPlaceItem('espada_longa');
        ctrl.equipSelected();
        ctrl.autoPlaceItem('machado_batalha');
        const swapRes = ctrl.equipSelected();
        assert.ok(swapRes.ok && swapRes.swappedItem.name === 'Espada Longa', 'Troca de arma devolve a anterior para a maleta');
        assert.strictEqual(ctrl.getEquippedSlots().mainHand.name, 'Machado de Batalha', 'Nova arma fica equipada');

        // Act & Assert: desequipa mainHand de volta para a maleta
        const unequipRes = ctrl.unequipSlot('mainHand');
        assert.ok(unequipRes.ok && ctrl.getEquippedSlots().mainHand === null, 'Desequipar libera o slot corporal');
        assert.strictEqual(ctrl.getInventory().items.length, 3, 'Poção + Espada Longa + Machado ficam na maleta');
    });

    QUnit.test('12. Casos de Borda & Integração HTML: Desequipar/Swap com maleta cheia e unificação no formV6.html (AAA)', function (assert) {
        // Arrange: maleta mínima 6x4 (24 células)
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            forVal: 0,
            conVal: 0
        });
        ctrl.autoPlaceItem('armadura_placas'); // 3x4
        ctrl.equipSelected();
        // Preenche 100% da maleta 6x4 com duas armaduras de placas (3x4 + 3x4 = 6x4)
        ctrl.autoPlaceItem('armadura_placas');
        ctrl.autoPlaceItem('armadura_placas');

        // Act: tentar desequipar a armadura equipada com a maleta cheia
        const unequipFull = ctrl.unequipSlot('armor');

        // Assert
        assert.strictEqual(unequipFull.ok, false, 'Desequipar com maleta cheia deve ser recusado com segurança');
        assert.strictEqual(ctrl.getEquippedSlots().armor.name, 'Armadura Completa de Placas', 'Armadura permanece equipada sem perda');

        // Assert: rollback atômico quando item anterior não cabe na maleta
        const tightCtrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: createMockStorage(),
            forVal: 0,
            conVal: 0
        });
        tightCtrl.autoPlaceItem('armadura_placas'); // 3x4
        tightCtrl.equipSelected();
        tightCtrl.autoPlaceItem('armadura_placas');
        tightCtrl.autoPlaceItem('escudo_aco');
        const daggerRes = tightCtrl.createAndPlaceCustomItem({ name: 'Anel Fino', category: 'Acessórios', w: 1, h: 1 }, true);
        const tinyArmorRes = tightCtrl.createAndPlaceCustomItem({ name: 'Manto Leve', category: 'Armaduras', w: 1, h: 1 }, true);
        const swapBlocked = tightCtrl.equipSelected();
        assert.ok(daggerRes.placed && tinyArmorRes.placed, 'Itens 1x1 cabem nas últimas células');
        assert.strictEqual(swapBlocked.ok, false, 'Swap deve cancelar atomicamente se o item anterior (3x4) não couber de volta');
        assert.strictEqual(tightCtrl.getEquippedSlots().armor.name, 'Armadura Completa de Placas', 'Rollback manteve a armadura original equipada');

        // Integração no formV6.html
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        assert.ok(formHtml.includes('id="btnSheetBriefcaseEquip"'), 'Botão Equipar no Modo Edição deve existir');
        assert.ok(formHtml.includes('id="btnLiveBriefcaseEquip"'), 'Botão Equipar no Modo Live deve existir');
        assert.ok(formHtml.includes('value="Acessórios"'), 'Categoria Acessórios deve existir no criador de itens');
        assert.ok(formHtml.includes('id="editWeightContainer" class="hidden'), 'Barra de carga em kg antiga deve ficar oculta');
    });

    QUnit.test('13. Regressão & Drop por Slot: equipItemByUid direciona slot preferencial e formV6.html não chama métodos inexistentes (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            forVal: 3,
            conVal: 3
        });

        const ringRes = ctrl.createAndPlaceCustomItem({ name: 'Anel Arcano', category: 'Acessórios', w: 1, h: 1 }, true);
        const ringUid = ringRes.inv.items[0].uid;

        ctrl.autoPlaceItem('adaga_aco');
        const daggerUid = ctrl.getSelectedUid();

        ctrl.autoPlaceItem('cota_malha');
        const armorUid = ctrl.getSelectedUid();

        ctrl.autoPlaceItem('pocao_cura');
        const potionUid = ctrl.getSelectedUid();

        // Act
        const eqRingAcc2 = ctrl.equipItemByUid(ringUid, 'accessory2');
        const eqDaggerOffHand = ctrl.equipItemByUid(daggerUid, 'offHand');
        const badArmorInAcc1 = ctrl.equipItemByUid(armorUid, 'accessory1');
        const badPotionInMain = ctrl.equipItemByUid(potionUid, 'mainHand');

        // Assert
        assert.ok(eqRingAcc2.ok && eqRingAcc2.slot === 'accessory2', 'Acessório solto em accessory2 vai direto para accessory2');
        assert.ok(eqDaggerOffHand.ok && eqDaggerOffHand.slot === 'offHand', 'Arma solta em offHand vai para mão secundária');
        assert.strictEqual(badArmorInAcc1.ok, false, 'Armadura não pode ser solta no slot de acessório');
        assert.strictEqual(badPotionInMain.ok, false, 'Consumível não pode ser equipado por drag-and-drop');

        // Assert: regressão em formV6.html
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        assert.notOk(formHtml.includes('CharacterSheetRules.calcDanoForca'), 'Não deve chamar método inexistente calcDanoForca');
        assert.notOk(/CharacterSheetRules\.calcDefense\(des\)\s*;/.test(formHtml), 'Não deve chamar calcDefense sem guarda de existência');
        assert.ok(formHtml.includes('ctrl.equipItemByUid'), 'formV6.html deve suportar equipItemByUid (drop nos slots e duplo clique)');
    });

    QUnit.test('14. Regressão Drag-and-Drop Paleta -> Slot: equipNewItem equipa direto e faz swap/rollback atômico (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            forVal: 0,
            conVal: 0
        });

        // Act & Assert: equipar direto da paleta nos slots desejados
        const directSword = ctrl.equipNewItem('espada_longa', 'mainHand');
        const directShield = ctrl.equipNewItem('escudo_aco', 'offHand');
        const badDirectPotion = ctrl.equipNewItem('pocao_cura', 'mainHand');
        const badDirectSlot = ctrl.equipNewItem('cota_malha', 'accessory1');

        assert.ok(directSword.ok && directSword.slot === 'mainHand', 'equipNewItem deve equipar arma direto da paleta');
        assert.ok(directShield.ok && directShield.slot === 'offHand', 'equipNewItem deve equipar escudo direto da paleta');
        assert.strictEqual(badDirectPotion.ok, false, 'Consumível da paleta não pode ser equipado no slot');
        assert.strictEqual(badDirectSlot.ok, false, 'Armadura da paleta não pode ir em slot de acessório');

        // Act & Assert: swap direto da paleta devolve arma anterior para a maleta
        const swapSword = ctrl.equipNewItem('machado_batalha', 'mainHand');
        assert.ok(swapSword.ok && swapSword.swappedItem.name === 'Espada Longa', 'Swap devolve arma anterior para a maleta');
        assert.strictEqual(ctrl.getInventory().items.length, 1, 'Espada Longa anterior voltou para a maleta');

        // Act & Assert: rollback quando maleta está cheia no swap de equipNewItem
        ctrl.autoPlaceItem('armadura_placas'); // 3x4 = 12
        const filler = ctrl.createAndPlaceCustomItem({ name: 'Cota Extra', category: 'Armaduras', w: 3, h: 3 }, true); // 3x3 = 9 (21 + 4 da espada = 25? Não: 6x4=24, espada 1x4=4 -> restam 20; 12+9=21, só cabe 3x2/1x4).
        // Preencher os 20 espaços restantes: armadura_placas (12) + escudo (não, 2x espada_longa 1x4=8 => 4+12+8=24 células lotadas!)
        ctrl.autoPlaceItem('espada_longa');
        ctrl.autoPlaceItem('espada_longa');
        assert.strictEqual(filler.placed, false, 'Maleta 6x4 lotada com Espada + Armadura + 2 Espadas');
        const blockedSwap = ctrl.equipNewItem('adaga_aco', 'mainHand');
        assert.strictEqual(blockedSwap.ok, false, 'equipNewItem cancela swap se arma anterior não couber na maleta');
        assert.strictEqual(ctrl.getEquippedSlots().mainHand.name, 'Machado de Batalha', 'Arma original mantida após rollback');

        // Assert: drag-and-drop robusto no formV6.html
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        assert.ok(formHtml.includes("card.addEventListener('dragenter'"), 'Slots corporais devem escutar dragenter');
        assert.ok(formHtml.includes("dropEffect = 'move'"), 'Slots corporais devem definir dropEffect = move');
        assert.ok(formHtml.includes('ctrl.equipNewItem'), 'Slots corporais devem aceitar itens arrastados direto da paleta');
    });

    QUnit.test('14. Migração Automática de Itens Legados para a Maleta Tática (AAA)', function (assert) {
        // Arrange
        const Bridge = require('../src/core/character-inventory-bridge');
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'hero_legado',
            forVal: 2,
            conVal: 2
        });

        const legacyItems = [
            { id: 'legacy_111', name: 'Espada Longa', category: 'Armas', isEquipped: true, slot: 'mainHand', quantity: 1 },
            { id: 'legacy_222', name: 'Cota de Malha', category: 'Armaduras', isEquipped: true, slot: 'armor', quantity: 1 },
            { id: 'legacy_333', name: 'Poção de Sangue', category: 'Consumíveis', isEquipped: false, quantity: 2 },
            { id: 'legacy_444', name: 'Bússola de Latão do Avô', category: 'Aventura', isEquipped: false, quantity: 1 }
        ];

        // Act: primeira migração
        const mig1 = ctrl.migrateLegacyInventory(legacyItems);

        // Assert: todos os itens preservados (equipados em slots + demais na maleta)
        assert.true(mig1.migrated, 'Primeira migração deve sinalizar migrated = true');
        assert.strictEqual(mig1.equippedCount, 2, 'Deve equipar Espada Longa e Cota de Malha nos slots');
        assert.strictEqual(mig1.placedCount, 3, 'Deve guardar 2 poções e 1 item customizado na grade');
        assert.strictEqual(mig1.skippedCount, 0, 'Nenhum item deve ser perdido');
        assert.strictEqual(ctrl.getEquippedSlots().mainHand.name, 'Espada Longa', 'Espada Longa equipada na mão principal');
        assert.strictEqual(ctrl.getEquippedSlots().armor.name, 'Cota de Malha', 'Cota de Malha equipada na armadura');
        assert.ok(ctrl.getAllDisplayItems('Bússola de Latão do Avô').length >= 1, 'Item customizado legado registrado');

        // Act: segunda chamada (idempotência)
        const mig2 = ctrl.migrateLegacyInventory(legacyItems);
        assert.false(mig2.migrated, 'Segunda migração não deve duplicar itens');
        assert.strictEqual(ctrl.getInventory().items.length, 3, 'Quantidade de itens na grade permanece inalterada');

        // Act & Assert: parser de texto legado limpa prefixo "Mochila: " e ignora cabeçalhos vazios
        const parsed = Bridge.parseEquipmentTextToInventory('Espada Longa\nMochila: Tocha (2x), Nenhum');
        assert.ok(parsed.some(i => i.name.includes('Espada Longa')), 'Parser identifica Espada Longa');
        assert.ok(parsed.some(i => !/^mochila:/i.test(i.name) && i.quantity === 2), 'Parser remove prefixo "Mochila:" e extrai quantidade');
        assert.notOk(parsed.some(i => /^nenhum$/i.test(i.name)), 'Parser ignora placeholder "Nenhum"');

        // Act & Assert: casos de borda (nulo, vazio, quantidade extrema)
        const emptyCtrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: createMockStorage(),
            characterId: 'hero_edge',
            forVal: 0,
            conVal: 0 // 6x4 = 24 células
        });
        assert.false(emptyCtrl.migrateLegacyInventory(null).migrated, 'Entrada null retorna migrated = false');
        assert.false(emptyCtrl.migrateLegacyInventory([]).migrated, 'Lista vazia retorna migrated = false');
        const flood = emptyCtrl.migrateLegacyInventory([{ id: 'legacy_999', name: 'Erva Cura', category: 'Consumíveis', quantity: 999 }]);
        assert.strictEqual(flood.placedCount, 24, 'Preenche exatamente as 24 células disponíveis');
        assert.strictEqual(flood.skippedCount, 0, 'Teto seguro evita loop infinito em quantidades gigantes');

        // Assert: formV6.html migra antes de sobrescrever window._currentInventory
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        assert.ok(formHtml.includes('ctrl.migrateLegacyInventory(legacyList)'), 'formV6.html executa migração automática ao carregar ficha');
        assert.ok(formHtml.includes('if (ctrl.hasAnyItems() || legacyList.length === 0)'), 'formV6.html não apaga itens antigos quando a maleta estiver vazia');
    });

    QUnit.test('15. Migração em Lote (Caminho Feliz): migrateAllSavedSheets converte todas as fichas e personagem ativo (AAA)', function (assert) {
        // Arrange
        const Bridge = require('../src/core/character-inventory-bridge');
        const storage = createMockStorage();
        const syncedCalls = [];

        const savedSheets = {
            hero_alpha: {
                id: 'hero_alpha',
                sheetData: {
                    charName: 'Alpha',
                    for: 3,
                    con: 2,
                    inventory: [
                        { id: 'a1', name: 'Espada Longa', category: 'Armas', isEquipped: true, slot: 'mainHand', quantity: 1 },
                        { id: 'a2', name: 'Poção de Sangue', category: 'Consumíveis', isEquipped: false, quantity: 2 }
                    ]
                }
            },
            hero_beta: {
                id: 'hero_beta',
                charName: 'Beta',
                for: 2,
                con: 2,
                equipment: 'Escudo de Aço\nMochila: Tocha (2x)'
            }
        };

        const activeVtt = {
            id: 'hero_gamma',
            charName: 'Gamma',
            for: 1,
            con: 1,
            inventory: [
                { id: 'g1', name: 'Adaga de Aço', category: 'Armas', isEquipped: false, quantity: 1 }
            ]
        };

        storage.setItem('kuar_tor_saved_sheets', JSON.stringify(savedSheets));
        storage.setItem('kuartor_active_vtt_character', JSON.stringify(activeVtt));

        // Act
        const result = EmbeddedBriefcaseController.migrateAllSavedSheets({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            parseEquipmentText: Bridge.parseEquipmentTextToInventory,
            syncSheetFn: (sheetObj, flatList) => syncedCalls.push({ name: sheetObj.charName, count: flatList.length })
        });

        // Assert: resumo geral
        assert.strictEqual(result.sheetsChecked, 3, 'Deve verificar as 2 fichas salvas + 1 personagem ativo distinto');
        assert.strictEqual(result.sheetsMigrated, 3, 'Deve migrar todas as 3 fichas com itens legados');
        assert.strictEqual(result.totalEquipped, 1, 'Espada Longa de Alpha equipada em mainHand');
        assert.ok(result.totalPlaced >= 4, 'Deve guardar poções, itens de Beta e adaga de Gamma nas grades');
        assert.strictEqual(result.totalSkipped, 0, 'Nenhum item deve ser ignorado/perdido');
        assert.strictEqual(result.details.length, 3, 'Detalhes incluem os 3 personagens migrados');
        assert.strictEqual(syncedCalls.length, 3, 'syncSheetFn deve ser chamado para cada ficha migrada');

        // Assert: persistência individual por personagem
        const alphaEquipped = JSON.parse(storage.getItem('kuartor_grid_equipped_hero_alpha'));
        const alphaInv = JSON.parse(storage.getItem('kuartor_grid_inventory_hero_alpha'));
        const gammaInv = JSON.parse(storage.getItem('kuartor_grid_inventory_hero_gamma'));
        const updatedSheets = JSON.parse(storage.getItem('kuar_tor_saved_sheets'));
        const updatedVtt = JSON.parse(storage.getItem('kuartor_active_vtt_character'));

        assert.strictEqual(alphaEquipped.mainHand.name, 'Espada Longa', 'Alpha mantém Espada Longa equipada');
        assert.strictEqual(alphaInv.items.length, 2, 'Alpha mantém 2 poções na maleta');
        assert.strictEqual(gammaInv.items.length, 1, 'Gamma mantém Adaga de Aço na maleta');
        assert.ok(Array.isArray(updatedSheets.hero_alpha.sheetData.inventory), 'Ficha salva de Alpha atualizada com inventory achatado');
        assert.ok(Array.isArray(updatedSheets.hero_beta.inventory) && updatedSheets.hero_beta.inventory.length >= 1, 'Ficha salva de Beta ganhou inventory achatado');
        assert.ok(Array.isArray(updatedVtt.inventory) && updatedVtt.inventory.length === 1, 'Personagem ativo VTT atualizado');
    });

    QUnit.test('16. Migração em Lote (Idempotência e Casos de Borda): duplicatas, storage vazio e JSON corrompido (AAA)', function (assert) {
        // Arrange: storage nulo e vazio
        const nullRes = EmbeddedBriefcaseController.migrateAllSavedSheets({
            gridEngine: GridInventoryEngine,
            storage: null
        });
        assert.strictEqual(nullRes.sheetsChecked, 0, 'Storage nulo retorna zero verificações');
        assert.strictEqual(nullRes.sheetsMigrated, 0, 'Storage nulo retorna zero migrações');

        // Arrange: JSON corrompido
        const corruptStorage = createMockStorage();
        corruptStorage.setItem('kuar_tor_saved_sheets', '{json_invalido');
        corruptStorage.setItem('kuartor_active_vtt_character', 'nao-e-json');

        // Act
        const corruptRes = EmbeddedBriefcaseController.migrateAllSavedSheets({
            gridEngine: GridInventoryEngine,
            storage: corruptStorage
        });

        // Assert
        assert.strictEqual(corruptRes.sheetsChecked, 0, 'JSON corrompido não quebra e retorna zero verificações');
        assert.strictEqual(corruptRes.sheetsMigrated, 0, 'JSON corrompido retorna zero migrações');

        // Arrange: mesmo ID em savedSheets e activeVtt (não deve contar/migrar em dobro)
        const dupStorage = createMockStorage();
        const sharedHero = {
            id: 'same_hero',
            charName: 'Duplicado',
            for: 2,
            con: 2,
            inventory: [{ id: 'd1', name: 'Erva Cura', category: 'Consumíveis', quantity: 1 }]
        };
        dupStorage.setItem('kuar_tor_saved_sheets', JSON.stringify({ same_hero: sharedHero }));
        dupStorage.setItem('kuartor_active_vtt_character', JSON.stringify(sharedHero));

        // Act: primeira e segunda execuções
        const firstRun = EmbeddedBriefcaseController.migrateAllSavedSheets({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: dupStorage
        });
        const secondRun = EmbeddedBriefcaseController.migrateAllSavedSheets({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: dupStorage
        });

        // Assert
        assert.strictEqual(firstRun.sheetsChecked, 1, 'ID presente nas duas chaves deve ser verificado apenas uma vez');
        assert.strictEqual(firstRun.sheetsMigrated, 1, 'Primeira execução migra a ficha');
        assert.strictEqual(secondRun.sheetsMigrated, 0, 'Segunda execução é idempotente e não duplica itens');
    });

    QUnit.test('17. Migração em Lote (Erros e Integração HTML): exceção obrigatória, QuotaExceededError e wiring nas páginas (AAA)', function (assert) {
        // Arrange & Act & Assert: gridEngine obrigatório
        assert.throws(() => {
            EmbeddedBriefcaseController.migrateAllSavedSheets({});
        }, /GridInventoryEngine é obrigatório/, 'Deve lançar erro explícito quando gridEngine não é fornecido');

        // Arrange: storage que lança QuotaExceededError no setItem
        const rawMap = {
            kuar_tor_saved_sheets: JSON.stringify({
                hero_quota: {
                    id: 'hero_quota',
                    charName: 'Quota',
                    for: 2,
                    con: 2,
                    inventory: [{ id: 'q1', name: 'Erva Cura', category: 'Consumíveis', quantity: 1 }]
                }
            })
        };
        const quotaStorage = {
            getItem: (k) => (Object.prototype.hasOwnProperty.call(rawMap, k) ? rawMap[k] : null),
            setItem: () => {
                const err = new Error('Storage full');
                err.name = 'QuotaExceededError';
                throw err;
            },
            removeItem: () => {}
        };

        // Act
        const quotaRes = EmbeddedBriefcaseController.migrateAllSavedSheets({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: quotaStorage
        });

        // Assert: não deve propagar exceção de quota
        assert.strictEqual(quotaRes.sheetsChecked, 1, 'Execução conclui mesmo com QuotaExceededError');
        assert.strictEqual(quotaRes.sheetsMigrated, 1, 'Fluxo conclui sem lançar exceção não tratada');

        // Assert: integração em formV6.html e inventario_grid.html
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        const invGridPath = path.join(__dirname, '..', 'public', 'inventario_grid.html');
        const invGridHtml = fs.readFileSync(invGridPath, 'utf-8');

        assert.ok(formHtml.includes('EmbeddedBriefcaseController.migrateAllSavedSheets'), 'formV6.html deve chamar migrateAllSavedSheets');
        assert.ok(invGridHtml.includes('embedded-briefcase-controller.js'), 'inventario_grid.html deve carregar embedded-briefcase-controller.js');
        assert.ok(invGridHtml.includes('EmbeddedBriefcaseController.migrateAllSavedSheets'), 'inventario_grid.html deve chamar migrateAllSavedSheets');
    });

    QUnit.test('18. Estado v2 (exportState / importState): serialização compacta, itens customizados e bordas (AAA)', function (assert) {
        // Arrange
        const sourceStorage = createMockStorage();
        const targetStorage = createMockStorage();
        const sourceCtrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: sourceStorage,
            characterId: 'hero_export',
            forVal: 3,
            conVal: 2
        });

        const ring = sourceCtrl.createAndPlaceCustomItem({ name: 'Anel Astral', category: 'Acessórios', w: 1, h: 1 }, true);
        sourceCtrl.equipSelected();
        sourceCtrl.createAndPlaceCustomItem({ name: 'Frasco Raro', category: 'Consumíveis', w: 1, h: 1 }, true);
        sourceCtrl.createAndPlaceCustomItem({ name: 'Item Solto Fora', category: 'Aventura', w: 1, h: 1 }, false);

        // Act
        const exported = sourceCtrl.exportState();
        const targetCtrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: targetStorage,
            characterId: 'hero_export',
            forVal: 3,
            conVal: 2
        });
        const imported = targetCtrl.importState(exported);
        const invalidNull = targetCtrl.importState(null);
        const invalidEmpty = targetCtrl.importState({});

        // Assert
        assert.ok(ring.placed, 'Anel criado e posicionado');
        assert.strictEqual(exported.inventorySchemaVersion, 2, 'Versão do schema deve ser 2');
        assert.strictEqual(exported.customItems.length, 2, 'Exporta apenas itens customizados referenciados na maleta ou slots');
        assert.ok(imported.imported, 'importState deve sinalizar sucesso');
        assert.strictEqual(imported.equippedCount, 1, '1 item equipado restaurado');
        assert.strictEqual(imported.placedCount, 1, '1 item na grade restaurado');
        assert.strictEqual(targetCtrl.getEquippedSlots().accessory1.name, 'Anel Astral', 'Acessório customizado restaurado no slot');
        assert.strictEqual(targetCtrl.getInventory().items.length, 1, 'Grade restaurada no storage de destino');
        assert.strictEqual(invalidNull.imported, false, 'importState(null) retorna imported = false');
        assert.strictEqual(invalidEmpty.imported, false, 'importState({}) retorna imported = false');
    });

    QUnit.test('19. Migração em Nuvem (Caminho Feliz): migrateCloudSheets converte fichas legadas e salva estado v2 (AAA)', async function (assert) {
        // Arrange
        const Bridge = require('../src/core/character-inventory-bridge');
        const storage = createMockStorage();
        const savedCloud = [];

        const cloudSheets = [
            {
                id: 'cloud_alpha',
                sheetData: {
                    charName: 'Cloud Alpha',
                    for: 3,
                    con: 2,
                    inventory: [
                        { id: 'c1', name: 'Espada Longa', category: 'Armas', isEquipped: true, slot: 'mainHand', quantity: 1 },
                        { id: 'c2', name: 'Poção de Sangue', category: 'Consumíveis', isEquipped: false, quantity: 2 }
                    ]
                }
            },
            {
                id: 'cloud_beta',
                sheetData: {
                    charName: 'Cloud Beta',
                    for: 2,
                    con: 2,
                    equipment: 'Escudo de Aço\nMochila: Tocha (2x)'
                }
            }
        ];

        // Act
        const result = await EmbeddedBriefcaseController.migrateCloudSheets({
            sheets: cloudSheets,
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            parseEquipmentText: Bridge.parseEquipmentTextToInventory,
            syncSheetFn: Bridge.syncSheetWithInventory,
            saveSheetFn: async (charId, sheetObj, exported) => {
                savedCloud.push({ charId, sheetObj, exported });
            }
        });

        // Assert
        assert.strictEqual(result.sheetsChecked, 2, 'Deve verificar as 2 fichas da nuvem');
        assert.strictEqual(result.sheetsMigrated, 2, 'Deve migrar as 2 fichas legadas');
        assert.strictEqual(result.errors.length, 0, 'Sem erros na migração');
        assert.strictEqual(savedCloud.length, 2, 'saveSheetFn chamado para cada ficha migrada');
        assert.strictEqual(savedCloud[0].sheetObj.inventorySchemaVersion, 2, 'Schema v2 anexado em Cloud Alpha');
        assert.strictEqual(savedCloud[0].sheetObj.equippedSlots.mainHand.name, 'Espada Longa', 'Espada Longa equipada em Cloud Alpha');
        assert.ok(savedCloud[1].sheetObj.gridInventory.items.length >= 2, 'Cloud Beta recebeu itens na grade');
    });

    QUnit.test('20. Migração em Nuvem (Idempotência, Hidratação e Erros): v2 não regrava e erros são isolados (AAA)', async function (assert) {
        // Arrange: exceção obrigatória sem gridEngine
        await assert.rejects(
            EmbeddedBriefcaseController.migrateCloudSheets({ sheets: [] }),
            /GridInventoryEngine é obrigatório/,
            'Deve rejeitar quando gridEngine não é fornecido'
        );

        // Arrange: lista nula/vazia
        const emptyRes = await EmbeddedBriefcaseController.migrateCloudSheets({
            sheets: null,
            gridEngine: GridInventoryEngine,
            storage: createMockStorage()
        });
        assert.strictEqual(emptyRes.sheetsChecked, 0, 'Lista nula retorna zero verificações');

        // Arrange: ficha já em v2 na nuvem hidrata storage local vazio sem chamar saveSheetFn
        const hydStorage = createMockStorage();
        const saveCalls = [];
        const v2State = {
            inventorySchemaVersion: 2,
            gridInventory: { cols: 8, rows: 6, items: [{ uid: 'u1', itemId: 'pocao_cura', x: 0, y: 0, w: 1, h: 1, rotated: false }] },
            equippedSlots: { mainHand: null, offHand: null, armor: null, accessory1: null, accessory2: null },
            customGridItems: []
        };
        const hydRes = await EmbeddedBriefcaseController.migrateCloudSheets({
            sheets: [{ id: 'cloud_v2', sheetData: Object.assign({ charName: 'V2', for: 2, con: 2 }, v2State) }],
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: hydStorage,
            saveSheetFn: async (charId) => { saveCalls.push(charId); }
        });

        assert.strictEqual(hydRes.sheetsHydrated, 1, 'Ficha v2 hidrata storage local vazio');
        assert.strictEqual(hydRes.sheetsMigrated, 0, 'Ficha v2 não é re-migrada');
        assert.strictEqual(saveCalls.length, 0, 'Não deve regravar ficha já em v2 no Firestore');
        assert.ok(hydStorage.getItem('kuartor_grid_inventory_cloud_v2'), 'Maleta hidratada persistida localmente');

        // Arrange: erro em saveSheetFn de uma ficha não interrompe a migração das demais
        const errStorage = createMockStorage();
        const okSaves = [];
        const errRes = await EmbeddedBriefcaseController.migrateCloudSheets({
            sheets: [
                { id: 'fail_one', sheetData: { charName: 'Fail', for: 2, con: 2, inventory: [{ id: 'e1', name: 'Erva Cura', category: 'Consumíveis', quantity: 1 }] } },
                { id: 'ok_one', sheetData: { charName: 'OK', for: 2, con: 2, inventory: [{ id: 'e2', name: 'Erva Cura', category: 'Consumíveis', quantity: 1 }] } }
            ],
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage: errStorage,
            saveSheetFn: async (charId) => {
                if (charId === 'fail_one') throw new Error('Permissão negada');
                okSaves.push(charId);
            }
        });

        assert.strictEqual(errRes.errors.length, 1, 'Erro de gravação registrado em summary.errors');
        assert.strictEqual(errRes.errors[0].id, 'fail_one', 'ID da ficha com erro preservado');
        assert.strictEqual(errRes.sheetsMigrated, 1, 'Segunda ficha migrada normalmente');
        assert.deepEqual(okSaves, ['ok_one'], 'Apenas a ficha salva com sucesso contabilizada');
    });

    QUnit.test('21. Integração HTML/JS Completa: formV6, items e inventario_grid ligados à migração v2 (AAA)', function (assert) {
        // Arrange
        const formHtml = fs.readFileSync(FORM_V6_PATH, 'utf-8');
        const itemsHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'items.html'), 'utf-8');
        const itemsJs = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'pages', 'items.js'), 'utf-8');
        const invGridHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'inventario_grid.html'), 'utf-8');

        // Assert: formV6.html
        assert.ok(formHtml.includes('window.getEmbeddedBriefcaseState'), 'formV6.html expõe getEmbeddedBriefcaseState');
        assert.ok(formHtml.includes('EmbeddedBriefcaseController.migrateCloudSheets'), 'formV6.html migra fichas da nuvem automaticamente');
        assert.ok(formHtml.includes('window._pendingCloudBriefcaseState'), 'formV6.html hidrata estado v2 vindo da nuvem');

        // Assert: items.html e items.js
        assert.ok(itemsHtml.includes('embedded-briefcase-controller.js'), 'items.html carrega embedded-briefcase-controller.js');
        assert.ok(itemsJs.includes('EmbeddedBriefcaseController.migrateAllSavedSheets'), 'items.js migra fichas locais ao carregar');
        assert.ok(itemsJs.includes('EmbeddedBriefcaseController.migrateCloudSheets'), 'items.js migra fichas da nuvem ao carregar');
        assert.ok(itemsJs.includes('inventorySchemaVersion = 2'), 'items.js mantém schema v2 sincronizado ao salvar');

        // Assert: ordem de inicialização em inventario_grid.html
        const idxMigrate = invGridHtml.indexOf('EmbeddedBriefcaseController.migrateAllSavedSheets');
        const idxLoadChars = invGridHtml.indexOf('loadCharacters();');
        assert.ok(idxMigrate > -1 && idxLoadChars > -1 && idxMigrate < idxLoadChars, 'inventario_grid.html executa migrateAllSavedSheets antes de loadCharacters()');
    });

    QUnit.test('22. Classificação Inteligente & Auto-Equip: infere categoria/RD/dano e equipa automaticamente (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const ctrl = new EmbeddedBriefcaseController({
            gridEngine: GridInventoryEngine,
            catalogEngine: ItemCatalogEngine,
            storage,
            characterId: 'hero_auto_equip',
            forVal: 2,
            conVal: 3
        });

        const legacyItems = [
            { id: 'leg_1', name: 'Armadura de couro 2 RD Corte/Perfuração/Contusão', category: 'Aventura', isEquipped: false, quantity: 1 },
            { id: 'leg_2', name: 'Faca de Arremesso(1d6+1)', category: 'Aventura', isEquipped: false, quantity: 1 },
            { id: 'leg_3', name: 'Shuriken(1d6)', category: 'Aventura', isEquipped: false, quantity: 1 },
            { id: 'leg_4', name: 'Relógio de bolso', category: 'Aventura', isEquipped: false, quantity: 1 }
        ];

        // Act: helpers puros
        const catArmor = EmbeddedBriefcaseController.inferLegacyCategory('Armadura de couro 2 RD', 'Aventura');
        const catPlate = EmbeddedBriefcaseController.inferLegacyCategory('Placa de Peito de Bronze (redução de dano 4)', 'Aventura');
        const catKnife = EmbeddedBriefcaseController.inferLegacyCategory('Faca de Arremesso(1d6+1)', 'Aventura');
        const catShuriken = EmbeddedBriefcaseController.inferLegacyCategory('Shuriken(1d6)', 'Aventura');

        const rd2 = EmbeddedBriefcaseController.extractArmorReductionFromText('Armadura de couro 2 RD');
        const rd3 = EmbeddedBriefcaseController.extractArmorReductionFromText('Armadra simples (3 de RD)');
        const rd4 = EmbeddedBriefcaseController.extractArmorReductionFromText('Placa de Peito de Bronze (redução de dano 4)');
        const rdNull = EmbeddedBriefcaseController.extractArmorReductionFromText(null);

        const dmg1 = EmbeddedBriefcaseController.extractDamageFromText('Faca de Arremesso(1d6+1)');
        const dmg2 = EmbeddedBriefcaseController.extractDamageFromText('Shuriken(1d6)');
        const dmgNull = EmbeddedBriefcaseController.extractDamageFromText('');

        // Act: migração com autoEquip
        const mig = ctrl.migrateLegacyInventory(legacyItems, { autoEquip: true });
        const slots = ctrl.getEquippedSlots();

        // Assert: helpers puros
        assert.strictEqual(catArmor, 'Armaduras', 'Classifica armadura de couro');
        assert.strictEqual(catPlate, 'Armaduras', 'Classifica placa de peito');
        assert.strictEqual(catKnife, 'Armas', 'Classifica faca de arremesso');
        assert.strictEqual(catShuriken, 'Armas', 'Classifica shuriken');
        assert.strictEqual(rd2, 2, 'Extrai 2 RD');
        assert.strictEqual(rd3, 3, 'Extrai 3 de RD');
        assert.strictEqual(rd4, 4, 'Extrai redução de dano 4');
        assert.strictEqual(rdNull, 0, 'RD null retorna 0');
        assert.strictEqual(dmg1, '1d6+1', 'Extrai 1d6+1');
        assert.strictEqual(dmg2, '1d6', 'Extrai 1d6');
        assert.strictEqual(dmgNull, null, 'Dano vazio retorna null');

        // Assert: auto-equip
        assert.strictEqual(mig.equippedCount, 3, 'Armadura + 2 armas equipadas automaticamente');
        assert.strictEqual(mig.placedCount, 1, 'Relógio permanece na maleta');
        assert.strictEqual(slots.armor.armorReduction, 2, 'RD 2 preservado na armadura equipada');
        assert.strictEqual(slots.mainHand.damage, '1d6+1', 'Dano 1d6+1 preservado na mão principal');
        assert.strictEqual(slots.offHand.damage, '1d6', 'Dano 1d6 preservado na mão secundária');
    });
});
