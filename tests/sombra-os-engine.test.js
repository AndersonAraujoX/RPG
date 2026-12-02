/**
 * @file tests/sombra-os-engine.test.js
 * @description Suíte de Testes Unitários para o motor unificado SombraOsEngine
 * e para a segurança/integração dos terminais HTML da S.O.M.B.R.A.
 * Padrão obrigatório: Arrange-Act-Assert (AAA).
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');
const SombraOsEngine = require('../src/core/sombra-os-engine');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_TERMINAL_PATH = path.join(ROOT_DIR, 'public/computador_de_kuar_tor.html');
const LEGACY_TERMINAL_PATH = path.join(ROOT_DIR, 'legado/computador_de_kuar_tor.html');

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
        },
        _dump() {
            return Object.assign({}, store);
        }
    };
}

QUnit.module('SombraOsEngine — Motor Unificado S.O.M.B.R.A. (AAA)', function () {

    // =========================================================================
    // CAMINHO FELIZ (FLUXOS PRINCIPAIS)
    // =========================================================================

    QUnit.test('1. Caminho Feliz: Inicialização padrão com Protocolo Fantasma ativo e arquivos base (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });

        // Act
        const prompt = engine.getPrompt();
        const whoami = engine.executeCommand('whoami');
        const ls = engine.executeCommand('ls');
        const boot = engine.getBootSequence();

        // Assert
        assert.strictEqual(prompt, 'sombra@kuar-tor:~$', 'Prompt inicial deve indicar Protocolo Fantasma');
        assert.strictEqual(whoami.text, 'sombra', 'Usuário inicial deve ser sombra');
        assert.ok(ls.text.includes('memoria_corrompida.log'), 'ls deve incluir memoria_corrompida.log');
        assert.ok(ls.text.includes('manifesto_vazio.enc'), 'ls deve incluir manifesto_vazio.enc');
        assert.ok(ls.text.includes('projeto_quimera.enc'), 'ls deve incluir projeto_quimera.enc');
        assert.notOk(ls.text.includes('diretiva_diretor.txt'), 'Arquivos de diretor devem estar ocultos inicialmente');
        assert.ok(boot.some(line => line.includes('Protocolo Fantasma ATIVO')), 'Sequência de boot deve refletir Protocolo Fantasma');
    });

    QUnit.test('2. Caminho Feliz: Leitura de arquivos e descriptografia com persistência (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });

        // Act
        const readLog = engine.executeCommand('cat memoria_corrompida.log');
        const decManifesto = engine.executeCommand('decrypt manifesto_vazio.enc ecos');
        const decQuimera = engine.executeCommand('decrypt projeto_quimera.enc inventor');
        const readManifesto = engine.executeCommand('ler manifesto_vazio.txt');
        const lsAfter = engine.executeCommand('arquivos');

        // Assert
        assert.ok(readLog.ok, 'cat memoria_corrompida.log deve ter sucesso');
        assert.ok(readLog.text.includes('Protocolo ZHAUW'), 'Conteúdo do log deve mencionar ZHAUW');
        assert.ok(decManifesto.ok && decManifesto.text.includes('manifesto_vazio.txt'), 'Manifesto deve ser descriptografado');
        assert.ok(decQuimera.ok && decQuimera.text.includes('projeto_quimera.txt'), 'Projeto Quimera deve ser descriptografado');
        assert.ok(readManifesto.ok && readManifesto.text.includes('MANIFESTO DO VAZIO'), 'Arquivo descriptografado deve ser legível com alias ler');
        assert.notOk(lsAfter.text.includes('manifesto_vazio.enc'), 'Arquivo .enc descriptografado não deve mais aparecer no ls');

        // Persistência em nova instância
        const reloadedEngine = new SombraOsEngine({ storage });
        const lsReloaded = reloadedEngine.executeCommand('ls');
        assert.ok(lsReloaded.text.includes('manifesto_vazio.txt'), 'Estado descriptografado deve persistir no storage');
        assert.ok(lsReloaded.text.includes('projeto_quimera.txt'), 'Projeto Quimera descriptografado deve persistir no storage');
    });

    QUnit.test('3. Caminho Feliz: Reativação da S.O.M.B.R.A. e desbloqueio de arquivos do Diretor (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });

        // Act
        const reactivateRes = engine.executeCommand('reactivate hunhow');
        const promptAfter = engine.getPrompt();
        const whoamiAfter = engine.executeCommand('whoami');
        const lsAfter = engine.executeCommand('ls');
        const dirFile = engine.executeCommand('cat diretiva_diretor.txt');

        // Assert
        assert.ok(reactivateRes.ok, 'Reativação com senha correta deve ter sucesso');
        assert.strictEqual(reactivateRes.tone, 'success', 'Tom da resposta deve ser success');
        assert.strictEqual(promptAfter, 'agente@sombra-ativa:~$', 'Prompt deve mudar para agente@sombra-ativa:~$');
        assert.strictEqual(whoamiAfter.text, 'agente', 'whoami deve retornar agente após reativação');
        assert.ok(lsAfter.text.includes('diretiva_diretor.txt'), 'diretiva_diretor.txt deve ser desbloqueado');
        assert.ok(lsAfter.text.includes('relatorio_nexo.txt'), 'relatorio_nexo.txt deve ser desbloqueado');
        assert.ok(dirFile.ok && dirFile.text.includes('ZHAUW'), 'Diretiva deve conter pistas dos protocolos');
    });

    QUnit.test('4. Caminho Feliz: Restauração dos 3 Fragmentos Fundacionais libera dossiê final (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });

        // Act
        const r1 = engine.executeCommand('restaurar ZHAUW furianisch');
        const r2 = engine.executeCommand('restaurar yang elementalis');
        const r3 = engine.executeCommand('restore XANG paradoxo');
        const lsFinal = engine.executeCommand('ls');
        const finalDossier = engine.executeCommand('cat dossie_vazio_final.txt');
        const statusRes = engine.executeCommand('status');

        // Assert
        assert.ok(r1.ok && r1.text.includes('1/3'), 'Primeiro fragmento deve marcar progresso 1/3');
        assert.ok(r2.ok && r2.text.includes('2/3'), 'Segundo fragmento deve marcar progresso 2/3');
        assert.ok(r3.ok && r3.text.includes('100% RECONSTRUÍDO'), 'Terceiro fragmento deve anunciar reconstrução completa');
        assert.ok(lsFinal.text.includes('fragmento_zhauw.txt'), 'Arquivo de Zhauw deve estar disponível');
        assert.ok(lsFinal.text.includes('fragmento_yang.txt'), 'Arquivo de Yang deve estar disponível');
        assert.ok(lsFinal.text.includes('fragmento_xang.txt'), 'Arquivo de Xang deve estar disponível');
        assert.ok(lsFinal.text.includes('dossie_vazio_final.txt'), 'Dossiê final do Vazio deve ser desbloqueado');
        assert.ok(finalDossier.ok && finalDossier.text.includes('SÍNTESE DAS TRÊS FAMÍLIAS FUNDADORAS'), 'Dossiê final deve ser legível');
        assert.ok(statusRes.text.includes('3/3 fragmentos'), 'Status deve reportar 3/3 fragmentos restaurados');
    });

    QUnit.test('5. Caminho Feliz: Integração com fichas locais (agentes), rolagens, utilitários e reset (AAA)', function (assert) {
        // Arrange
        const savedSheets = {
            hero_1: { id: 'hero_1', name: 'Kaelen Zhauw', sheetData: { charName: 'Kaelen Zhauw', charClass: 'Guardião Rúnico', currentHp: 18, maxHp: 20, currentPe: 12, maxPe: 14 } },
            hero_2: { id: 'hero_2', sheetData: { charName: 'Lyra Yang', charClass: 'Arcanista', pv: 14, pe: 18 } }
        };
        const storage = createMockStorage({
            kuar_tor_saved_sheets: JSON.stringify(savedSheets)
        });
        const fixedDate = new Date('2026-11-15T10:30:00-03:00');
        // rng returns 0.4 -> Math.floor(0.4 * 6) + 1 = 3
        const engine = new SombraOsEngine({
            storage,
            rng: () => 0.4,
            nowFn: () => fixedDate
        });

        // Act
        const agentesRes = engine.executeCommand('agentes');
        const rollRes = engine.executeCommand('rolar 2d6+3');
        const regrasRes = engine.executeCommand('regras');
        const bestiarioRes = engine.executeCommand('bestiario');
        const itensRes = engine.executeCommand('itens');
        const echoRes = engine.executeCommand('echo   Sinal   Recebido  ');
        const dateRes = engine.executeCommand('date');
        const helpRes = engine.executeCommand('ajuda');
        const clearRes = engine.executeCommand('limpar');

        // Assert
        assert.ok(agentesRes.ok && agentesRes.text.includes('Kaelen Zhauw') && agentesRes.text.includes('PV 18/20'), 'agentes deve listar fichas salvas com PV');
        assert.ok(agentesRes.text.includes('Lyra Yang') && agentesRes.text.includes('Arcanista'), 'agentes deve extrair dados de sheetData');
        assert.strictEqual(rollRes.meta.d1, 3, 'd1 determinístico deve ser 3');
        assert.strictEqual(rollRes.meta.total, 9, '3 + 3 + 3 deve totalizar 9');
        assert.ok(regrasRes.text.includes('Defesa Passiva'), 'regras deve listar fórmulas do Sistema +2d6');
        assert.ok(bestiarioRes.text.includes('Arauto do Abismo'), 'bestiario deve listar ameaças da ilha');
        assert.ok(itensRes.text.includes('Espada Longa'), 'itens deve listar arsenal de campo');
        assert.strictEqual(echoRes.text, 'Sinal Recebido', 'echo deve preservar capitalização dos argumentos');
        assert.ok(dateRes.text.length > 0, 'date deve retornar data formatada');
        assert.ok(helpRes.text.includes('restaurar'), 'ajuda deve documentar comando restaurar');
        assert.strictEqual(clearRes.action, 'clear', 'limpar deve retornar action clear');

        // Act: Reset
        engine.executeCommand('reactivate hunhow');
        const resetRes = engine.executeCommand('reset');

        // Assert
        assert.strictEqual(resetRes.action, 'reset', 'reset deve sinalizar reinício');
        assert.strictEqual(engine.getPrompt(), 'sombra@kuar-tor:~$', 'reset deve restaurar Protocolo Fantasma');
        assert.strictEqual(engine.getState().commandHistory.length, 0, 'reset deve limpar histórico de comandos');
    });

    QUnit.test('6. Caminho Feliz: Histórico de comandos (setas) e autocomplete (Tab) (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });
        engine.executeCommand('status');
        engine.executeCommand('ls');

        // Act
        const up1 = engine.getHistoryEntry('up');
        const up2 = engine.getHistoryEntry('up');
        const down1 = engine.getHistoryEntry('down');
        const down2 = engine.getHistoryEntry('down');
        const autoCmd = engine.autocomplete('reac');
        const autoFile = engine.autocomplete('cat mem');
        const autoEnc = engine.autocomplete('decrypt proj');

        // Assert
        assert.strictEqual(up1, 'ls', 'Primeira seta para cima deve retornar último comando');
        assert.strictEqual(up2, 'status', 'Segunda seta para cima deve retornar penúltimo comando');
        assert.strictEqual(down1, 'ls', 'Seta para baixo deve avançar no histórico');
        assert.strictEqual(down2, '', 'Seta para baixo além do fim deve limpar entrada');
        assert.strictEqual(autoCmd.completed, 'reactivate', 'Autocomplete deve completar comando único');
        assert.strictEqual(autoFile.completed, 'cat memoria_corrompida.log', 'Autocomplete deve completar arquivo após cat');
        assert.strictEqual(autoEnc.completed, 'decrypt projeto_quimera.enc', 'Autocomplete deve completar arquivo .enc após decrypt');
    });

    // =========================================================================
    // CASOS DE BORDA (EDGE CASES)
    // =========================================================================

    QUnit.test('7. Casos de Borda: Entradas vazias, nulas, múltiplos espaços e case-insensitivity (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });

        // Act
        const emptyRes = engine.executeCommand('');
        const nullRes = engine.executeCommand(null);
        const spaceRes = engine.executeCommand('     ');
        const messyDecrypt = engine.executeCommand('   DECRYPT    manifesto_vazio.enc   ECOS   ');
        const catLocked = engine.executeCommand('cat projeto_quimera.enc');

        // Assert
        assert.ok(emptyRes.ok && emptyRes.text === '', 'String vazia não deve gerar erro');
        assert.ok(nullRes.ok && nullRes.text === '', 'Entrada null deve ser tratada com segurança');
        assert.ok(spaceRes.ok && spaceRes.text === '', 'Espaços puros não devem entrar no histórico');
        assert.strictEqual(engine.getState().commandHistory.length, 2, 'Apenas comandos reais devem entrar no histórico');
        assert.ok(messyDecrypt.ok, 'Parser deve tolerar espaços extras e senha em maiúsculas');
        assert.notOk(catLocked.ok, 'cat em arquivo .enc ainda criptografado deve bloquear leitura');
        assert.ok(catLocked.text.includes('criptografado'), 'Mensagem deve instruir uso do decrypt');
    });

    QUnit.test('8. Casos de Borda: Idempotência de operações já concluídas e extremos de rolagem 2d6 (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        let nextRng = 0.99; // (0.99 * 6) -> 6
        const engine = new SombraOsEngine({ storage, rng: () => nextRng });

        // Act: Crítico 6+6 e Falha Crítica 1+1
        const critRoll = engine.executeCommand('2d6');
        nextRng = 0.0; // (0.0 * 6) -> 1
        const fumbleRoll = engine.executeCommand('rolar');

        // Act: Re-operações
        engine.executeCommand('reactivate hunhow');
        const secondReactivate = engine.executeCommand('reactivate hunhow');
        engine.executeCommand('decrypt manifesto_vazio.enc ecos');
        const secondDecrypt = engine.executeCommand('decrypt manifesto_vazio.enc ecos');
        engine.executeCommand('restaurar ZHAUW forja');
        const secondRestore = engine.executeCommand('restaurar ZHAUW forja');

        // Assert
        assert.ok(critRoll.meta.isCrit && critRoll.meta.total === 12, '6+6 deve sinalizar acerto crítico');
        assert.ok(fumbleRoll.meta.isFumble && fumbleRoll.meta.total === 2, '1+1 deve sinalizar falha crítica');
        assert.ok(secondReactivate.text.includes('já está ativa'), 'Segunda reativação deve informar estado ativo');
        assert.ok(secondDecrypt.text.includes('já foi descriptografado'), 'Segunda descriptografia não deve falhar nem duplicar');
        assert.ok(secondRestore.text.includes('já foi restaurado'), 'Segunda restauração não deve duplicar fragmento');
        assert.strictEqual(engine.getState().restoredFragments.length, 1, 'Lista de fragmentos não deve conter duplicatas');
    });

    QUnit.test('9. Casos de Borda: Autocomplete em estados limítrofes e lista vazia de agentes (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });

        // Act
        const emptyAuto = engine.autocomplete('');
        const noMatchAuto = engine.autocomplete('xyz_inexistente');
        const catBlankAuto = engine.autocomplete('cat ');
        const trailingArgAuto = engine.autocomplete('cat memoria_corrompida.log ');
        const emptyAgents = engine.executeCommand('agentes');

        // Assert
        assert.ok(emptyAuto.matches.length > 5, 'Autocomplete vazio deve sugerir lista de comandos');
        assert.deepEqual(noMatchAuto.matches, [], 'Autocomplete sem correspondência deve retornar lista vazia');
        assert.ok(catBlankAuto.matches.includes('leia-me.txt'), 'Autocomplete após "cat " deve listar arquivos');
        assert.deepEqual(trailingArgAuto.matches, [], 'Autocomplete após 2º argumento completo deve encerrar');
        assert.ok(emptyAgents.ok && emptyAgents.text.includes('Nenhuma ficha'), 'Sem fichas salvas, agentes deve exibir mensagem clara');
    });

    // =========================================================================
    // TRATAMENTO DE ERROS, EXCEÇÕES E SEGURANÇA
    // =========================================================================

    QUnit.test('10. Tratamento de Erros: Senhas incorretas, argumentos ausentes e comandos inválidos (AAA)', function (assert) {
        // Arrange
        const storage = createMockStorage();
        const engine = new SombraOsEngine({ storage });

        // Act
        const wrongDecrypt = engine.executeCommand('decrypt manifesto_vazio.enc errada');
        const wrongReactivate = engine.executeCommand('reactivate senha_falsa');
        const wrongProtocol = engine.executeCommand('restaurar DESCONHECIDO chave');
        const wrongKey = engine.executeCommand('restaurar YANG chave_errada');
        const missingCat = engine.executeCommand('cat nao_existe.txt');
        const missingArgs = engine.executeCommand('decrypt');
        const invalidRoll = engine.executeCommand('rolar abc');
        const unknownCmd = engine.executeCommand('comando_invalido');

        // Assert
        assert.notOk(wrongDecrypt.ok && wrongDecrypt.tone === 'error', 'Senha incorreta no decrypt deve falhar');
        assert.notOk(wrongReactivate.ok && wrongReactivate.tone === 'error', 'Senha incorreta no reactivate deve falhar');
        assert.notOk(wrongProtocol.ok && wrongProtocol.tone === 'error', 'Protocolo desconhecido deve falhar');
        assert.notOk(wrongKey.ok && wrongKey.tone === 'error', 'Chave errada no restaurar deve falhar');
        assert.notOk(missingCat.ok && missingCat.tone === 'error', 'cat de arquivo inexistente deve falhar');
        assert.notOk(missingArgs.ok, 'decrypt sem argumentos deve orientar uso');
        assert.notOk(invalidRoll.ok, 'rolar com modificador inválido deve retornar erro de uso');
        assert.notOk(unknownCmd.ok, 'Comando desconhecido deve retornar ok: false');
    });

    QUnit.test('11. Tratamento de Exceções: Storage com erro de cota e JSON corrompido (AAA)', function (assert) {
        // Arrange
        const brokenStorage = {
            getItem(key) {
                if (key === 'kuar_tor_sombra_state') return '{json_corrompido!!!';
                if (key === 'kuar_tor_saved_sheets') return '[1, 2, 3]';
                return null;
            },
            setItem() {
                throw new Error('QuotaExceededError');
            }
        };

        // Act
        const engine = new SombraOsEngine({ storage: brokenStorage });
        const lsRes = engine.executeCommand('ls');
        const agentsRes = engine.executeCommand('agentes');
        const decRes = engine.executeCommand('decrypt manifesto_vazio.enc ecos');

        // Assert
        assert.ok(lsRes.ok, 'Engine deve inicializar com estado padrão quando JSON salvo estiver corrompido');
        assert.ok(agentsRes.ok && agentsRes.text.includes('Nenhuma ficha'), 'Array inválido em saved_sheets não deve quebrar comando agentes');
        assert.ok(decRes.ok, 'Erro ao gravar no storage (QuotaExceededError) não deve impedir funcionamento em memória');
    });

    QUnit.test('12. Segurança XSS e Integridade dos Terminais HTML (public/ e legado/) (AAA)', function (assert) {
        // Arrange
        const engine = new SombraOsEngine({ storage: createMockStorage() });
        const xssPayload = '<script>alert("xss")</script>';
        const publicHtml = fs.readFileSync(PUBLIC_TERMINAL_PATH, 'utf-8');
        const legacyHtml = fs.readFileSync(LEGACY_TERMINAL_PATH, 'utf-8');

        // Act
        const echoXss = engine.executeCommand(`echo ${xssPayload}`);
        const cmdXss = engine.executeCommand(xssPayload);

        // Assert: Motor preserva texto puro sem interpretação HTML
        assert.strictEqual(echoXss.text, xssPayload, 'Motor deve retornar texto literal sem execução');
        assert.ok(cmdXss.text.includes(xssPayload), 'Comando inválido deve reportar texto literal');

        // Assert: Ambos os HTMLs seguem diretrizes de segurança e unificação
        [
            { name: 'public/computador_de_kuar_tor.html', html: publicHtml },
            { name: 'legado/computador_de_kuar_tor.html', html: legacyHtml }
        ].forEach(({ name, html }) => {
            assert.ok(html.includes('sombra-os-engine.js'), `${name} deve importar sombra-os-engine.js`);
            assert.ok(html.includes('audio-sfx-engine.js'), `${name} deve importar audio-sfx-engine.js`);
            assert.ok(html.includes('tailwind.css'), `${name} deve referenciar tailwind.css local`);
            assert.ok(html.includes('submitInput'), `${name} deve manter submitInput`);
            assert.notOk(html.includes('Tone.js'), `${name} não deve depender do CDN bloqueante Tone.js`);
            assert.notOk(html.includes('cdn.tailwindcss.com'), `${name} não deve usar cdn.tailwindcss.com`);
            assert.notOk(/\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write/i.test(html),
                `${name} não deve usar propriedades DOM inseguras (innerHTML/outerHTML/insertAdjacentHTML/document.write)`);
        });
    });

    QUnit.test('13. Sigla Oficial da S.O.M.B.R.A. no boot, protocolo e cabeçalho HTML (AAA)', function (assert) {
        // Arrange
        const sigla = 'Sistema Operacional de Monitoramento de Brechas e Registro de Anomalias';
        const engine = new SombraOsEngine({ storage: createMockStorage() });
        const publicHtml = fs.readFileSync(PUBLIC_TERMINAL_PATH, 'utf-8');
        const legacyHtml = fs.readFileSync(LEGACY_TERMINAL_PATH, 'utf-8');

        // Act
        const boot = engine.getBootSequence().join('\n');
        const fsVirtual = engine.getFilesystem();

        // Assert
        assert.ok(boot.includes(sigla), 'Boot da engine exibe a sigla oficial da S.O.M.B.R.A.');
        assert.ok(fsVirtual['sombra_protocolo.txt'].includes(sigla), 'sombra_protocolo.txt exibe a sigla oficial');
        assert.ok(publicHtml.includes(sigla), 'public/computador_de_kuar_tor.html exibe a sigla oficial no cabeçalho');
        assert.ok(legacyHtml.includes(sigla), 'legado/computador_de_kuar_tor.html exibe a sigla oficial no cabeçalho');
    });
});
