/**
 * @file nexo-vinculos.test.js
 * @description Testes unitários (AAA) do Sistema de Vínculos do Nexo do Paradoxo.
 * Cobre: caminho feliz, casos de borda, tratamento de erros e integração HTML.
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');
const NV = require('../src/modules/nexo-vinculos.js');

function criarStorageMock(inicial = {}) {
    const store = Object.assign({}, inicial);
    return {
        getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
        setItem(k, v) { store[k] = String(v); },
        _store: store
    };
}

QUnit.module('Nexo do Paradoxo: Sistema de Vínculos (AAA)', function () {

    QUnit.test('1. Caminho Feliz: criarVinculo cria vínculo com padrões esperados e slug para NPC', function (assert) {
        // Arrange
        const dados = {
            origemId: 'heroi_1',
            origemNome: 'Kaelen',
            alvoNome: 'Rayluum, a Bibliotecária',
            alvoTipo: 'npc',
            tipo: 'afeto',
            sentimento: 'Confiança silenciosa'
        };

        // Act
        const v = NV.criarVinculo(dados, () => 'v_fixed');

        // Assert
        assert.equal(v.id, 'v_fixed');
        assert.equal(v.origemId, 'heroi_1');
        assert.equal(v.alvoId, 'npc_rayluum_a_bibliotecaria');
        assert.equal(v.nivel, 1);
        assert.equal(v.afinidade, 0);
        assert.equal(v.estado, 'ativo');
    });

    QUnit.test('2. Tratamento de Exceções: criarVinculo valida nulos, tipo inválido, nome vazio e auto-vínculo', function (assert) {
        // Arrange, Act & Assert
        assert.throws(() => NV.criarVinculo(null), /obrigatórios/);
        assert.throws(() => NV.criarVinculo({ origemId: '', alvoNome: 'Alvo', tipo: 'lealdade' }), /origem/);
        assert.throws(() => NV.criarVinculo({ origemId: 'h1', alvoNome: '   ', tipo: 'lealdade' }), /alvo/);
        assert.throws(() => NV.criarVinculo({ origemId: 'h1', alvoNome: 'B', tipo: 'invalido' }), /Tipo de vínculo/);
        assert.throws(() => NV.criarVinculo({ origemId: 'h1', alvoId: 'h1', alvoNome: 'Kaelen', tipo: 'lealdade' }), /consigo mesmo/);
    });

    QUnit.test('3. Casos de Borda: adicionarVinculo aplica limite de 4 vínculos e impede duplicado', function (assert) {
        // Arrange
        let lista = [];
        for (let i = 1; i <= 4; i++) {
            lista = NV.adicionarVinculo(lista, NV.criarVinculo({
                origemId: 'h1', alvoId: `a${i}`, alvoNome: `Aliado ${i}`, tipo: 'lealdade'
            }, () => `id_${i}`));
        }
        const quinto = NV.criarVinculo({ origemId: 'h1', alvoId: 'a5', alvoNome: 'Aliado 5', tipo: 'afeto' }, () => 'id_5');
        const dup = NV.criarVinculo({ origemId: 'h1', alvoId: 'a1', alvoNome: 'Aliado 1', tipo: 'rivalidade' }, () => 'id_dup');

        // Act & Assert
        assert.equal(lista.length, 4, '4 vínculos adicionados');
        assert.throws(() => NV.adicionarVinculo(lista, quinto), /Limite de 4 vínculos/);

        const parcial = lista.slice(0, 2);
        assert.throws(() => NV.adicionarVinculo(parcial, dup), /Vínculo duplicado/);
    });

    QUnit.test('4. Caminho Feliz e Bordas: registrarCena evolui níveis em 3 e 6 pontos e respeita teto 3', function (assert) {
        // Arrange
        let v = NV.criarVinculo({ origemId: 'h1', alvoId: 'h2', alvoNome: 'Lyra', tipo: 'lealdade' });

        // Act & Assert
        let r = NV.registrarCena(v, 2);
        assert.false(r.subiuNivel, '2 pontos ainda é nível 1');
        assert.equal(r.vinculo.nivel, 1);

        r = NV.registrarCena(r.vinculo, 1); // total 3
        assert.true(r.subiuNivel, '3 pontos sobe para nível 2');
        assert.equal(r.vinculo.nivel, 2);

        r = NV.registrarCena(r.vinculo, 3); // total 6
        assert.true(r.subiuNivel, '6 pontos sobe para nível 3');
        assert.equal(r.vinculo.nivel, 3);

        r = NV.registrarCena(r.vinculo, 3); // total 9 (teto 3)
        assert.false(r.subiuNivel, 'Não ultrapassa nível 3');
        assert.equal(r.vinculo.nivel, 3);

        assert.throws(() => NV.registrarCena(v, 0), /entre 1 e 3/);
        assert.throws(() => NV.registrarCena(v, 4), /entre 1 e 3/);
        assert.throws(() => NV.registrarCena(NV.romperVinculo(v), 1), /ativos/);
    });

    QUnit.test('5. Caminho Feliz: calcularBonus por nível e vínculo rompido zerado', function (assert) {
        // Arrange
        const v1 = NV.criarVinculo({ origemId: 'h1', alvoId: 'h2', alvoNome: 'Lyra', tipo: 'divida' });
        const v2 = NV.registrarCena(v1, 3).vinculo;
        const v3 = NV.registrarCena(v2, 3).vinculo;
        const vRompido = NV.romperVinculo(v3);

        // Act & Assert
        assert.deepEqual(NV.calcularBonus(v1), { bonusTeste: 1, bonusDefesa: 0, bonusDano: '' });
        assert.deepEqual(NV.calcularBonus(v2), { bonusTeste: 1, bonusDefesa: 2, bonusDano: '' });
        assert.deepEqual(NV.calcularBonus(v3), { bonusTeste: 2, bonusDefesa: 2, bonusDano: '+1d6' });
        assert.deepEqual(NV.calcularBonus(vRompido), { bonusTeste: 0, bonusDefesa: 0, bonusDano: '' });
    });

    QUnit.test('6. Caminho Feliz: encontrarMutuos detecta pares ativos sem repetição', function (assert) {
        // Arrange
        const ab = NV.criarVinculo({ origemId: 'h1', alvoId: 'h2', alvoNome: 'H2', tipo: 'lealdade' }, () => '1');
        const ba = NV.criarVinculo({ origemId: 'h2', alvoId: 'h1', alvoNome: 'H1', tipo: 'afeto' }, () => '2');
        const so = NV.criarVinculo({ origemId: 'h1', alvoId: 'h3', alvoNome: 'H3', tipo: 'rivalidade' }, () => '3');
        const rompA = NV.criarVinculo({ origemId: 'h4', alvoId: 'h5', alvoNome: 'H5', tipo: 'lealdade' }, () => '4');
        const rompB = NV.romperVinculo(NV.criarVinculo({ origemId: 'h5', alvoId: 'h4', alvoNome: 'H4', tipo: 'lealdade' }, () => '5'));

        // Act
        const pares = NV.encontrarMutuos([ab, ba, so, rompA, rompB]);

        // Assert
        assert.equal(pares.length, 1, 'Apenas 1 par mútuo ativo encontrado');
        assert.equal(pares[0].a.id, '1');
        assert.equal(pares[0].b.id, '2');
    });

    QUnit.test('7. Caminho Feliz e Erro: juntarVinculos calcula níveis 1/2/3, sinergia e rejeita não mútuos', function (assert) {
        // Arrange
        let a = NV.criarVinculo({ origemId: 'h1', origemNome: 'H1', alvoId: 'h2', alvoNome: 'H2', tipo: 'lealdade' }, () => 'a');
        let b = NV.criarVinculo({ origemId: 'h2', origemNome: 'H2', alvoId: 'h1', alvoNome: 'H1', tipo: 'lealdade' }, () => 'b');
        const outro = NV.criarVinculo({ origemId: 'h1', alvoId: 'h3', alvoNome: 'H3', tipo: 'lealdade' }, () => 'c');

        // Nível 1 + Sinergia
        const res1 = NV.juntarVinculos(a, b);
        assert.equal(res1.nivelConjunto, 1);
        assert.false(res1.disponivel);
        assert.true(res1.sinergia);
        assert.equal(res1.bonusTeste, 1, 'Sinergia garante +1 no nível 1');

        // Nível 2
        a = NV.registrarCena(a, 3).vinculo;
        b = NV.registrarCena(b, 3).vinculo;
        const res2 = NV.juntarVinculos(a, b);
        assert.equal(res2.nivelConjunto, 2);
        assert.equal(res2.bonusTeste, 2, 'Nível 2 (+1) + Sinergia (+1) = +2');

        // Nível 3
        a = NV.registrarCena(a, 3).vinculo;
        b = NV.registrarCena(b, 3).vinculo;
        const res3 = NV.juntarVinculos(a, b);
        assert.equal(res3.nivelConjunto, 3);
        assert.true(res3.disponivel);
        assert.equal(res3.bonusTeste, 3, 'Nível 3 (+2) + Sinergia (+1) = +3 (máx)');
        assert.equal(res3.bonusDano, '+1d6');

        // Erro não mútuos
        assert.throws(() => NV.juntarVinculos(a, outro), /Vínculos não são mútuos/);
    });

    QUnit.test('8. Caminho Feliz e Erro: romperVinculo e queimarVinculo', function (assert) {
        // Arrange
        const ativo = NV.criarVinculo({ origemId: 'h1', alvoId: 'h2', alvoNome: 'H2', tipo: 'divida' });

        // Act & Assert
        assert.throws(() => NV.queimarVinculo(ativo), /rompidos/);
        const rompido = NV.romperVinculo(ativo);
        assert.equal(rompido.estado, 'rompido');
        assert.throws(() => NV.romperVinculo(rompido), /ativos/);

        const queimado = NV.queimarVinculo(rompido);
        assert.equal(queimado.vinculo.estado, 'queimado');
        assert.true(queimado.sucessoAutomatico);
    });

    QUnit.test('9. Repositório com storage mock: salvar, carregar e JSON corrompido', function (assert) {
        // Arrange
        const mock = criarStorageMock();
        const repo = NV.createVinculosRepository(mock);
        const v = NV.criarVinculo({ origemId: 'h1', alvoId: 'h2', alvoNome: 'H2', tipo: 'afeto' }, () => 'x');

        // Act & Assert
        assert.deepEqual(repo.carregar(), [], 'Vazio inicialmente');
        repo.salvar([v]);
        assert.equal(repo.carregar().length, 1, 'Salva e carrega corretamente');
        assert.throws(() => repo.salvar('nao-array'), /array/);

        const mockCorrompido = criarStorageMock({ kuartor_vinculos: '{json-quebrado' });
        assert.deepEqual(NV.createVinculosRepository(mockCorrompido).carregar(), [], 'JSON corrompido retorna []');
    });

    QUnit.test('10. Integração HTML: vinculos.html e links no Nexo sem innerHTML', function (assert) {
        // Arrange
        const vinculosHtml = fs.readFileSync(path.join(__dirname, '../public/vinculos.html'), 'utf8');
        const publicNexo = fs.readFileSync(path.join(__dirname, '../public/nexo.html'), 'utf8');
        const legadoNexo = fs.readFileSync(path.join(__dirname, '../legado/nexo.html'), 'utf8');

        // Assert
        assert.ok(vinculosHtml.includes('nexo-vinculos.js'), 'Importa motor nexo-vinculos.js');
        assert.ok(vinculosHtml.includes('id="form-vinculo"'), 'Formulário de vínculo presente');
        assert.ok(vinculosHtml.includes('id="painel-juntar"'), 'Painel de juntar vínculos presente');
        assert.ok(vinculosHtml.includes('id="lista-mutuos"'), 'Lista de vínculos mútuos presente');
        assert.notOk(vinculosHtml.includes('innerHTML'), 'Sem innerHTML em vinculos.html (construção segura via DOM)');
        assert.ok(publicNexo.includes('vinculos.html'), 'public/nexo.html aponta para vinculos.html');
        assert.ok(legadoNexo.includes('vinculos.html'), 'legado/nexo.html aponta para vinculos.html');
    });
});
