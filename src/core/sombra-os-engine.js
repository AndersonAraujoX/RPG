/**
 * @file src/core/sombra-os-engine.js
 * @description Motor unificado, desacoplado e persistente do sistema S.O.M.B.R.A. (Sombra OS)
 * para o Computador de Kuar-Tor (+2d6). Gerencia o sistema de arquivos virtual,
 * criptografia, Protocolo Fantasma, restauração dos Fragmentos das Famílias Fundadoras,
 * integração com fichas salvas e utilitários de mesa.
 * @module SombraOsEngine
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.SombraOsEngine = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const STATE_STORAGE_KEY = 'kuar_tor_sombra_state';
    const SHEETS_STORAGE_KEY = 'kuar_tor_saved_sheets';
    const MAX_HISTORY_ENTRIES = 50;

    const BASE_FILES = Object.freeze({
        'leia-me.txt': [
            'AVISO: As informações contidas neste sistema são confidenciais.',
            'O acesso não autorizado será rastreado.',
            'A curiosidade é uma virtude, mas a discrição é uma arte.'
        ].join(' '),

        'memoria_corrompida.log': [
            '*** ALERTA DE SISTEMA: FALHA CRÍTICA NO NÚCLEO DE MEMÓRIA ***',
            '----------------------------------------------------------------',
            'O núcleo de memória principal da S.O.M.B.R.A., contendo dados estratégicos sobre o Vazio, "Aquele que Tocou o Vazio" e contramedidas, está fragmentado.',
            '',
            'ANÁLISE: A memória foi dividida em três fragmentos de dados distintos, cada um ligado a uma das Três Famílias Fundadoras.',
            '',
            '- FRAGMENTO 1: Protocolo ZHAUW. Última localização conhecida: Furianisch, a cidade-fortaleza da família Zhauw.',
            '- FRAGMENTO 2: Protocolo YANG. Última localização conhecida: Arquivos do Templo de Elementalis, o centro de poder da família Yang.',
            '- FRAGMENTO 3: Protocolo XANG. Última localização conhecida: Nos Laboratórios do Inventor, cidade Xang.',
            '',
            'DIRETIVA: Recuperar os três fragmentos é essencial para restaurar a capacidade total da S.O.M.B.R.A. e entender como enfrentar a ameaça principal.',
            'Use o comando: restaurar <protocolo> <chave>'
        ].join('\n'),

        'sombra_protocolo.txt': [
            'PROTOCOLO DE FUNDAÇÃO - S.O.M.B.R.A.',
            '------------------------------------',
            'NOME: Sistema Operacional de Monitoramento de Brechas e Registro de Anomalias (S.O.M.B.R.A.)',
            'FUNDADOR: O Inventor (Laplace Xang)',
            'LÍDER ORIGINAL: [DADOS CORROMPIDOS — PROTOCOLO FANTASMA]',
            'DIRETIVA PRIMÁRIA: Servir como uma força-tarefa oculta, operando fora da burocracia da Aliança de Extermínio e dos interesses políticos dos reinos financiadores.',
            'OBJETIVOS:',
            '1. Executar missões de alta periculosidade e importância estratégica em Kuar-Tor.',
            '2. Investigar a origem do Vazio e da Corrupção sem interferências externas.',
            '3. Conter anomalias perigosas liberadas dos antigos laboratórios do Inventor após o cataclismo.',
            '4. Operar com total autonomia e sigilo. O fracasso não é uma opção; o anonimato é a nossa maior arma.'
        ].join('\n'),

        'dossie_anya.txt': [
            "DOSSIÊ CONFIDENCIAL - ATIVO 'ANYA'",
            '-----------------------------------------',
            'NOME: Anya, "A Estrategista de Ferro"',
            'AFILIAÇÃO: Império do Sol Poente',
            'STATUS: Candidata principal para liderança da Terceira Expedição.',
            '',
            'AVALIAÇÃO INTERNA DO IMPÉRIO (Interceptada):',
            '"Anya representa o futuro da nossa expansão. Ela tem a visão e a crueldade necessárias para domar Kuar-Tor. Os fracassos das expedições anteriores foram de liderança, não de força. Anya é a solução. Sua promoção para General e Comandante é a nossa maior prioridade estratégica. Ela não irá falhar."',
            '',
            'NOSSA RECOMENDAÇÃO (ANÁLISE S.O.M.B.R.A.):',
            'A ascensão de Anya é o cenário ideal. Sua força e ímpeto a colocarão em rota de colisão direta com a anomalia-alvo, "Aquele que Tocou o Vazio". Enquanto ela gasta seus recursos no confronto direto, nós observaremos, aprenderemos e agiremos na brecha que ela inevitavelmente criará.'
        ].join('\n'),

        'manual_hackeado.txt': [
            'SISTEMA +2D6 - GUIA RÁPIDO (VERSÃO PIRATA)',
            '------------------------------------------',
            '- TESTES: Role 2d6 e some o bônus do Atributo + Perícia. CD média padrão: 10.',
            '- CRÍTICOS: Acerto (6+6 = 12) e Falha (1+1 = 2).',
            '- ATRIBUTOS CHAVE: FOR, DES, CON, INT, SAB, CAR.',
            '>> Use "rolar 2d6" ou "regras" para acesso rápido em campo. <<'
        ].join('\n'),

        'log_missao_eco.txt': [
            'LOG DE MISSÃO FRAGMENTADO - RECUPERADO',
            '---------------------------------------',
            '...dados corrompidos...',
            'Entrada 3: A "Corrupção" não é uma praga, é uma consciência. Ela sussurra nas sombras, torce a realidade. Encontramos uma estrutura antiga, pulsando com a mesma energia sombria. Parece ser a fonte.',
            'Entrada 5: A névoa escarlate está se espalhando a partir do epicentro. Criaturas que a respiram se tornam... outras coisas. Hostis. Deformadas. Ecos do que eram antes.',
            'Entrada 7: O Guardião caiu. A energia o consumiu. Ele agora protege a fonte. Não podemos passar. O Vazio está mais perto... A equipe...',
            '...dados corrompidos...',
            'FIM DA TRANSMISSÃO'
        ].join('\n')
    });

    const ENCRYPTED_FILES = Object.freeze({
        'manifesto_vazio.enc': {
            password: 'ecos',
            placeholder: 'DADOS CRIPTOGRAFADOS - ALGORITMO SOMBRIO v.3.4',
            decryptedName: 'manifesto_vazio.txt',
            content: [
                'MANIFESTO DO VAZIO - FRAGMENTO 7',
                '---------------------------------',
                'O silêncio será a única verdade. A forma é uma ilusão. A matéria, uma mentira.',
                'Nós somos os Ecos da canção final, a entropia feita vontade. Kuar-Tor não é uma conquista, é um sacrifício.',
                'A Corrupção é a nossa bênção, a primeira nota da sinfonia do nada.',
                'Quando o último Guardião cair, a porta se abrirá e a paz do esquecimento abraçará tudo.',
                'Não temam o Vazio. Anseiem por ele.'
            ].join('\n')
        },
        'projeto_quimera.enc': {
            password: 'inventor',
            placeholder: 'DADOS CRIPTOGRAFADOS - PROTOCOLO XANG v.7.1',
            decryptedName: 'projeto_quimera.txt',
            content: [
                'PROJETO QUIMERA - LOG DE LAPLACE XANG',
                '---------------------------------------',
                'ENTRADA 1: A Corrupção... fascinante. Não é meramente biológica ou mágica. É informacional. Um código que reescreve a realidade. Os espécimes coletados demonstram uma capacidade de adaptação sem precedentes.',
                '',
                'ENTRADA 4: A fusão de tecnologia e a anomalia da Corrupção é possível. Os primeiros testes resultaram em falhas catastróficas, mas o potencial é ilimitado. Uma arma? Uma cura? Uma nova forma de vida?',
                '',
                "ENTRADA 9: Sucesso. O protótipo 'Quimera' está estável. Ele pode assimilar e replicar qualquer tecnologia ou habilidade biológica. No entanto, sua consciência é... instável. Fragmentada. Parece ouvir os sussurros do Vazio. Preciso de mais amostras do núcleo da Corrupção para aperfeiçoá-lo. Este é o meu maior trabalho. O auge da minha genialidade como Inventor. O mundo não está preparado."
            ].join('\n')
        }
    });

    const DIRECTOR_FILES = Object.freeze({
        'diretiva_diretor.txt': [
            'ARQUIVO ULTRA-SECRETO - ACESSO DE DIRETOR',
            '-----------------------------------------',
            'Bem-vindo de volta, Diretor. A reativação da rede S.O.M.B.R.A. restaurou os índices de recuperação do Núcleo de Memória.',
            '',
            'CHAVES CONHECIDAS DOS PROTOCOLOS DAS FAMÍLIAS FUNDADORAS:',
            '- Protocolo ZHAUW (Cidadela de Ferro): chaves aceitas -> "furianisch" ou "forja"',
            '- Protocolo YANG (Templo Arcano): chaves aceitas -> "elementalis" ou "eter"',
            '- Protocolo XANG (Oficina do Inventor): chaves aceitas -> "laplace" ou "paradoxo"',
            '',
            'Execute: restaurar <protocolo> <chave> para reconstruir cada setor do núcleo.'
        ].join('\n'),

        'relatorio_nexo.txt': [
            'RELATÓRIO DE CONTENÇÃO - NEXO DO PARADOXO',
            '-----------------------------------------',
            'CLASSIFICAÇÃO: ÔMEGA / SOMENTE AGENTES ATIVOS',
            'STATUS DAS CÂMARAS: 3 anomalias em estase instável; 5 brechas detectadas na ilha.',
            'CONEXÃO DE CAMPO: Terminal sincronizado com os registros locais de agentes (comando "agentes").',
            'OBSERVAÇÃO: Qualquer entidade tocada pela névoa escarlate sofre mutação informacional em até 4 horas.'
        ].join('\n')
    });

    const FRAGMENT_DEFINITIONS = Object.freeze({
        ZHAUW: {
            keys: ['furianisch', 'forja'],
            fileName: 'fragmento_zhauw.txt',
            label: 'Protocolo ZHAUW (Fortaleza Furianisch)',
            content: [
                'FRAGMENTO DE MEMÓRIA 1/3 - PROTOCOLO ZHAUW',
                '------------------------------------------',
                'REGISTRO MILITAR DA CASA ZHAUW:',
                'As ligas de aço rúnico temperadas nas forjas de Furianisch não bloqueiam apenas lâminas: elas ancoram a forma física contra a distorção do Vazio.',
                'CONTRAMEDIDA TÁTICA: Armas e selos gravados com runas de Ferro Ancestral ignoram a regeneração da névoa escarlate.'
            ].join('\n')
        },
        YANG: {
            keys: ['elementalis', 'eter'],
            fileName: 'fragmento_yang.txt',
            label: 'Protocolo YANG (Templo de Elementalis)',
            content: [
                'FRAGMENTO DE MEMÓRIA 2/3 - PROTOCOLO YANG',
                '-----------------------------------------',
                'REGISTRO ARCANO DA CASA YANG:',
                'Os 12 Caminhos da Magia formam um circuito fechado em torno do Nexo. Quando Luz, Spiritum e Éter convergem em harmonia, o ruído psíquico do Vazio é silenciado.',
                'CONTRAMEDIDA ARCANA: Um ritual cooperativo de três conjuradores desestabiliza o escudo entrópico do Arauto.'
            ].join('\n')
        },
        XANG: {
            keys: ['laplace', 'paradoxo'],
            fileName: 'fragmento_xang.txt',
            label: 'Protocolo XANG (Laboratórios do Inventor)',
            content: [
                'FRAGMENTO DE MEMÓRIA 3/3 - PROTOCOLO XANG',
                '-----------------------------------------',
                'REGISTRO CIENTÍFICO DE LAPLACE XANG:',
                '"Aquele que Tocou o Vazio" não é invencível — ele é um processo recursivo preso entre dois estados: matéria e código corrompido.',
                'CONTRAMEDIDA DE ENGENHARIA: O Núcleo de Contenção do Nexo do Paradoxo pode reverter a frequência da brecha se ativado com a chave do Diretor.'
            ].join('\n')
        }
    });

    const FINAL_DOSSIER_FILENAME = 'dossie_vazio_final.txt';
    const FINAL_DOSSIER_CONTENT = [
        '================================================================',
        'NÚCLEO DE MEMÓRIA S.O.M.B.R.A. 100% RECONSTRUÍDO',
        '================================================================',
        'ALVO ÔMEGA: "Aquele que Tocou o Vazio"',
        'ORIGEM: O primeiro guardião que tentou absorver o Núcleo da Corrupção para salvar Kuar-Tor, tendo sua consciência reescrita pelo Vazio.',
        '',
        'SÍNTESE DAS TRÊS FAMÍLIAS FUNDADORAS:',
        '1. ZHAUW fornece a Âncora Física (aço rúnico de Furianisch para ferir a casca).',
        '2. YANG fornece a Ressonância Arcana (convergência dos 12 Caminhos para romper o véu).',
        '3. XANG fornece o Colapso do Paradoxo (inversor de frequência no Nexo para selar a brecha).',
        '',
        'PROTOCOLO FINAL AUTORIZADO: Reúna os agentes listados no terminal, equipe o selo trino e avance até o epicentro de Kuar-Tor.'
    ].join('\n');

    const REACTIVATION_PASSWORD = 'hunhow';

    const BESTIARY_ENTRIES = Object.freeze([
        '1. Salteador das Catacumbas (PV 10, Defesa 8)',
        '2. Cultista do Vazio (PV 14, Defesa 8)',
        '3. Lobo Corrompido (PV 16, Defesa 9, Sangramento)',
        '4. Soldado Renegado (PV 20, Defesa 10)',
        '5. Atirador Renegado (PV 16, Defesa 10)',
        '6. Guardião Rúnico Antigo (PV 28, Defesa 11)',
        '7. Eco Perdido (PV 14, Dreno PE, Defesa 10)',
        '8. Arauto do Abismo (Chefe, PV 44, Defesa 12)'
    ]);

    const ITEM_ENTRIES = Object.freeze([
        '⚔️ Espada Longa (1d6+2), Machado de Batalha (1d6+3)',
        '🏹 Arco Longo (1d6+2), Besta Pesada (2d6)',
        '🛡️ Cota de Malha (Armadura 2), Escudo de Aço (+2 Defesa)',
        '🧪 Poção de Vida (+5 PV), Elixir de Éter (+5 PE)'
    ]);

    const RULES_ENTRIES = Object.freeze([
        'SISTEMA +2D6 — REFERÊNCIA OFICIAL DE CAMPO',
        '-----------------------------------------',
        '- Pontos de Vida (PV): (Constituição × 2) + 10',
        '- Pontos de Energia (PE): Atributo Conjurador + Constituição + 10',
        '- Defesa Passiva: 7 + Destreza + Esquiva',
        '- Dificuldade Média (CD): 10 (Teste: 2d6 + Atributo + Perícia)',
        '- Críticos: 6+6 (Acerto Crítico) | 1+1 (Falha Crítica)'
    ]);

    const COMMAND_DESCRIPTIONS = Object.freeze({
        help: 'Lista todos os comandos investigativos e utilitários (alias: ajuda).',
        ls: 'Lista os arquivos no diretório atual (alias: arquivos).',
        cat: 'Exibe o conteúdo de um arquivo. Uso: cat <arquivo> (alias: ler).',
        decrypt: 'Descriptografa um arquivo .enc. Uso: decrypt <arquivo> <senha>',
        status: 'Exibe status da S.O.M.B.R.A., núcleo de memória e telemetria local.',
        reactivate: 'Desativa o Protocolo Fantasma. Uso: reactivate <senha> (alias: reativar).',
        restaurar: 'Restaura um fragmento fundacional. Uso: restaurar <ZHAUW|YANG|XANG> <chave>',
        agentes: 'Lista os agentes/fichas salvos localmente no terminal (alias: fichas).',
        rolar: 'Rola 2d6 com modificador opcional. Uso: rolar [2d6+X] (aliases: roll, 2d6).',
        regras: 'Exibe resumo das fórmulas de PV, PE, Defesa e CD do Sistema +2d6.',
        bestiario: 'Lista as 8 ameaças/anomalias catalogadas da ilha (alias: anomalias).',
        itens: 'Lista armas, armaduras e suprimentos de sobrevivência.',
        whoami: 'Exibe o nível de acesso atual ("sombra" ou "agente").',
        date: 'Exibe data e hora atuais do terminal.',
        echo: 'Imprime texto no terminal. Uso: echo <texto>',
        reset: 'Restaura o Sombra OS para o estado inicial (alias: reiniciar).',
        clear: 'Limpa a tela do terminal (alias: limpar).'
    });

    const COMMAND_ALIASES = Object.freeze({
        ajuda: 'help',
        arquivos: 'ls',
        ler: 'cat',
        reativar: 'reactivate',
        restore: 'restaurar',
        fichas: 'agentes',
        roll: 'rolar',
        '2d6': 'rolar',
        anomalias: 'bestiario',
        reiniciar: 'reset',
        limpar: 'clear'
    });

    /**
     * Sanitiza campos compartilhados do estado do Sombra OS.
     * @param {Object} raw
     * @param {Object} [fallback]
     * @returns {{ protocoloFantasmaActive: boolean, decryptedFiles: string[], restoredFragments: string[] }}
     */
    function sanitizeSharedFields(raw, fallback) {
        const validEncryptedNames = Object.keys(ENCRYPTED_FILES);
        const validFragments = Object.keys(FRAGMENT_DEFINITIONS);
        const base = fallback || {
            protocoloFantasmaActive: true,
            decryptedFiles: [],
            restoredFragments: []
        };

        return {
            protocoloFantasmaActive: typeof raw.protocoloFantasmaActive === 'boolean'
                ? raw.protocoloFantasmaActive
                : base.protocoloFantasmaActive,
            decryptedFiles: Array.isArray(raw.decryptedFiles)
                ? [...new Set(raw.decryptedFiles.filter(f => validEncryptedNames.includes(f)))]
                : [...base.decryptedFiles],
            restoredFragments: Array.isArray(raw.restoredFragments)
                ? [...new Set(raw.restoredFragments.filter(f => validFragments.includes(f)))]
                : [...base.restoredFragments]
        };
    }

    /**
     * Calcula o maior prefixo comum de uma lista de strings.
     * @param {string[]} items
     * @returns {string}
     */
    function getCommonPrefix(items) {
        if (!Array.isArray(items) || items.length === 0) return '';
        let prefix = items[0];
        for (let i = 1; i < items.length; i++) {
            while (!items[i].startsWith(prefix) && prefix.length > 0) {
                prefix = prefix.slice(0, -1);
            }
        }
        return prefix;
    }

    /**
     * Faz parse seguro de um modificador opcional para rolagem 2d6.
     * @param {string[]} rawArgs
     * @returns {{ valid: boolean, modifier: number }}
     */
    function parseRollModifier(rawArgs) {
        if (!rawArgs || rawArgs.length === 0) {
            return { valid: true, modifier: 0 };
        }
        const joined = rawArgs.join('').trim();
        if (joined === '' || /^2d6$/i.test(joined)) {
            return { valid: true, modifier: 0 };
        }
        const diceMatch = joined.match(/^2d6([+-]\d+)$/i);
        if (diceMatch) {
            return { valid: true, modifier: parseInt(diceMatch[1], 10) };
        }
        const modMatch = joined.match(/^([+-]?\d+)$/);
        if (modMatch) {
            return { valid: true, modifier: parseInt(modMatch[1], 10) };
        }
        return { valid: false, modifier: 0 };
    }

    class SombraOsEngine {
        /**
         * @param {Object} [options={}]
         * @param {Storage|null} [options.storage] - Armazenamento compatível com getItem/setItem/removeItem.
         * @param {Function} [options.rng] - Função que retorna número no intervalo [0, 1).
         * @param {Function} [options.nowFn] - Função que retorna um objeto Date.
         */
        constructor(options = {}) {
            this.storage = options.storage !== undefined
                ? options.storage
                : (typeof localStorage !== 'undefined' ? localStorage : null);
            this.rng = typeof options.rng === 'function' ? options.rng : Math.random;
            this.nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => new Date();

            this.state = this._loadState();
            this.historyCursor = this.state.commandHistory.length;
        }

        /**
         * Retorna o estado inicial padrão do Sombra OS.
         */
        _createDefaultState() {
            return {
                protocoloFantasmaActive: true,
                decryptedFiles: [],
                restoredFragments: [],
                commandHistory: []
            };
        }

        /**
         * Carrega e sanitiza o estado salvo no storage com fallback seguro.
         */
        _loadState() {
            const defaults = this._createDefaultState();
            if (!this.storage || typeof this.storage.getItem !== 'function') {
                return defaults;
            }
            try {
                const raw = this.storage.getItem(STATE_STORAGE_KEY);
                if (!raw) return defaults;
                const parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return defaults;
                }

                const shared = sanitizeSharedFields(parsed, defaults);

                return {
                    protocoloFantasmaActive: shared.protocoloFantasmaActive,
                    decryptedFiles: shared.decryptedFiles,
                    restoredFragments: shared.restoredFragments,
                    commandHistory: Array.isArray(parsed.commandHistory)
                        ? parsed.commandHistory.filter(c => typeof c === 'string' && c.trim() !== '').slice(-MAX_HISTORY_ENTRIES)
                        : []
                };
            } catch (_err) {
                return defaults;
            }
        }

        /**
         * Persiste o estado atual no storage sem lançar exceção em falhas de cota.
         */
        _saveState() {
            if (!this.storage || typeof this.storage.setItem !== 'function') {
                return false;
            }
            try {
                this.storage.setItem(STATE_STORAGE_KEY, JSON.stringify(this.state));
                return true;
            } catch (_err) {
                return false;
            }
        }

        /**
         * Lê e normaliza as fichas salvas em kuar_tor_saved_sheets.
         * @returns {Array<{id: string, name: string, charClass: string, hp: string|null, pe: string|null}>}
         */
        _loadSavedAgents() {
            if (!this.storage || typeof this.storage.getItem !== 'function') {
                return [];
            }
            try {
                const raw = this.storage.getItem(SHEETS_STORAGE_KEY);
                if (!raw) return [];
                const parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return [];
                }
                return Object.entries(parsed)
                    .filter(([, entry]) => entry && typeof entry === 'object')
                    .map(([key, entry]) => {
                        const sheet = (entry.sheetData && typeof entry.sheetData === 'object') ? entry.sheetData : entry;
                        const name = entry.name || sheet.charName || sheet.nome || key;
                        const charClass = sheet.charClass || sheet.className || sheet.classe || 'Agente de Campo';
                        const hp = sheet.currentHp !== undefined && sheet.maxHp !== undefined
                            ? `${sheet.currentHp}/${sheet.maxHp}`
                            : (sheet.pv !== undefined ? String(sheet.pv) : null);
                        const pe = sheet.currentPe !== undefined && sheet.maxPe !== undefined
                            ? `${sheet.currentPe}/${sheet.maxPe}`
                            : (sheet.pe !== undefined ? String(sheet.pe) : null);
                        return { id: String(entry.id || key), name: String(name), charClass: String(charClass), hp, pe };
                    });
            } catch (_err) {
                return [];
            }
        }

        /**
         * Retorna apenas os campos compartilhados entre todos os jogadores.
         */
        getSharedState() {
            return {
                protocoloFantasmaActive: this.state.protocoloFantasmaActive,
                decryptedFiles: [...this.state.decryptedFiles],
                restoredFragments: [...this.state.restoredFragments]
            };
        }

        /**
         * Aplica uma atualização remota recebida de outro jogador, preservando
         * o histórico local de comandos. Retorna resumo legível das mudanças.
         * @param {Object} remoteState
         * @returns {{ changed: boolean, diff: string[] }}
         */
        applyRemoteState(remoteState) {
            if (!remoteState || typeof remoteState !== 'object' || Array.isArray(remoteState)) {
                return { changed: false, diff: [] };
            }

            const prev = this.getSharedState();
            const next = sanitizeSharedFields(remoteState, prev);
            const diff = [];

            if (next.protocoloFantasmaActive !== prev.protocoloFantasmaActive) {
                diff.push(
                    next.protocoloFantasmaActive
                        ? 'Protocolo Fantasma reativado (acesso restrito).'
                        : 'Protocolo Fantasma DESATIVADO remotamente — Rede S.O.M.B.R.A. ativa!'
                );
            }

            next.decryptedFiles.forEach(fileKey => {
                if (!prev.decryptedFiles.includes(fileKey)) {
                    diff.push(`Arquivo descriptografado: ${ENCRYPTED_FILES[fileKey].decryptedName}`);
                }
            });
            if (prev.decryptedFiles.some(fileKey => !next.decryptedFiles.includes(fileKey))) {
                diff.push('Arquivos criptografados restaurados ao estado inicial.');
            }

            next.restoredFragments.forEach(fragKey => {
                if (!prev.restoredFragments.includes(fragKey)) {
                    diff.push(`Fragmento restaurado: ${FRAGMENT_DEFINITIONS[fragKey].label}`);
                }
            });
            if (next.restoredFragments.length === Object.keys(FRAGMENT_DEFINITIONS).length
                && prev.restoredFragments.length < Object.keys(FRAGMENT_DEFINITIONS).length) {
                diff.push(`>>> NÚCLEO DE MEMÓRIA 100% RECONSTRUÍDO! (${FINAL_DOSSIER_FILENAME} disponível) <<<`);
            }
            if (prev.restoredFragments.some(fragKey => !next.restoredFragments.includes(fragKey))) {
                diff.push('Fragmentos do núcleo reiniciados.');
            }

            if (diff.length === 0) {
                return { changed: false, diff: [] };
            }

            this.state.protocoloFantasmaActive = next.protocoloFantasmaActive;
            this.state.decryptedFiles = next.decryptedFiles;
            this.state.restoredFragments = next.restoredFragments;
            this._saveState();

            return { changed: true, diff };
        }

        /**
         * Retorna uma cópia imutável do estado atual.
         */
        getState() {
            return {
                protocoloFantasmaActive: this.state.protocoloFantasmaActive,
                decryptedFiles: [...this.state.decryptedFiles],
                restoredFragments: [...this.state.restoredFragments],
                commandHistory: [...this.state.commandHistory]
            };
        }

        /**
         * Retorna o prompt atual de acordo com o nível de acesso.
         */
        getPrompt() {
            return this.state.protocoloFantasmaActive
                ? 'sombra@kuar-tor:~$'
                : 'agente@sombra-ativa:~$';
        }

        /**
         * Retorna as linhas de boot refletindo o estado atual do sistema.
         * @returns {string[]}
         */
        getBootSequence() {
            const restoredCount = this.state.restoredFragments.length;
            const totalFragments = Object.keys(FRAGMENT_DEFINITIONS).length;
            const lines = [
                'S.O.M.B.R.A. — Sistema Operacional de Monitoramento de Brechas e Registro de Anomalias',
                'Inicializando Sombra OS v2.4 (Kernel Nexo-Unificado)...',
                'Montando sistema de arquivos virtual... OK',
                `Conectado à eco-frequência 432 MHz // Protocolo +2d6 ATIVO.`
            ];

            if (restoredCount === totalFragments) {
                lines.push('Núcleo de memória: ÍNTEGRO (3/3 fragmentos reconstruídos).');
            } else {
                lines.push(`Núcleo de memória: FRAGMENTADO (${restoredCount}/${totalFragments} protocolos restaurados).`);
            }

            if (this.state.protocoloFantasmaActive) {
                lines.push('ALERTA: Protocolo Fantasma ATIVO. Acesso restrito.');
            } else {
                lines.push('ACESSO DE DIRETOR CONFIRMADO: S.O.M.B.R.A. operacional.');
            }

            lines.push('Digite "ajuda" ou "ls" para iniciar a exploração.');
            return lines;
        }

        /**
         * Monta dinamicamente o sistema de arquivos virtual com base no progresso salvo.
         * @returns {Object<string, string>}
         */
        getFilesystem() {
            const fs = Object.assign({}, BASE_FILES);

            Object.entries(ENCRYPTED_FILES).forEach(([encName, meta]) => {
                if (this.state.decryptedFiles.includes(encName)) {
                    fs[meta.decryptedName] = meta.content;
                } else {
                    fs[encName] = meta.placeholder;
                }
            });

            if (!this.state.protocoloFantasmaActive) {
                Object.assign(fs, DIRECTOR_FILES);
            }

            this.state.restoredFragments.forEach(fragmentKey => {
                const def = FRAGMENT_DEFINITIONS[fragmentKey];
                if (def) {
                    fs[def.fileName] = def.content;
                }
            });

            if (this.state.restoredFragments.length === Object.keys(FRAGMENT_DEFINITIONS).length) {
                fs[FINAL_DOSSIER_FILENAME] = FINAL_DOSSIER_CONTENT;
            }

            return fs;
        }

        /**
         * Lista os comandos rápidos sugeridos para a barra de atalhos da interface.
         * @returns {string[]}
         */
        getQuickCommands() {
            return ['ajuda', 'ls', 'status', 'agentes', 'rolar 2d6', 'bestiario', 'regras', 'itens', 'limpar'];
        }

        /**
         * Navega no histórico de comandos ('up' ou 'down').
         * @param {'up'|'down'} direction
         * @returns {string}
         */
        getHistoryEntry(direction) {
            const history = this.state.commandHistory;
            if (history.length === 0) return '';

            if (direction === 'up') {
                this.historyCursor = Math.max(0, this.historyCursor - 1);
                return history[this.historyCursor] || '';
            }

            if (direction === 'down') {
                if (this.historyCursor >= history.length - 1) {
                    this.historyCursor = history.length;
                    return '';
                }
                this.historyCursor += 1;
                return history[this.historyCursor] || '';
            }

            return '';
        }

        /**
         * Autocompleta nomes de comandos ou arquivos para o texto parcial digitado.
         * @param {string} partialInput
         * @returns {{ completed: string, matches: string[] }}
         */
        autocomplete(partialInput) {
            const raw = String(partialInput || '');
            const trimmed = raw.trim();
            const hasTrailingSpace = /\s$/.test(raw);

            if (!trimmed) {
                return { completed: '', matches: Object.keys(COMMAND_DESCRIPTIONS) };
            }

            const parts = trimmed.split(/\s+/);

            if (parts.length === 1 && !hasTrailingSpace) {
                const prefix = parts[0].toLowerCase();
                const allCandidates = [...new Set([
                    ...Object.keys(COMMAND_DESCRIPTIONS),
                    ...Object.keys(COMMAND_ALIASES)
                ])];
                const matches = allCandidates.filter(cmd => cmd.startsWith(prefix));
                if (matches.length === 0) return { completed: raw, matches: [] };
                const completed = matches.length === 1 ? matches[0] : getCommonPrefix(matches);
                return { completed, matches };
            }

            const cmdName = COMMAND_ALIASES[parts[0].toLowerCase()] || parts[0].toLowerCase();
            if (cmdName === 'cat' || cmdName === 'decrypt') {
                if (parts.length > 2 || (parts.length === 2 && hasTrailingSpace)) {
                    return { completed: raw, matches: [] };
                }

                const argPrefix = hasTrailingSpace ? '' : parts[1].toLowerCase();
                const fsFiles = Object.keys(this.getFilesystem());
                const candidateFiles = cmdName === 'decrypt'
                    ? fsFiles.filter(f => f.endsWith('.enc'))
                    : fsFiles;
                const matches = candidateFiles.filter(f => f.toLowerCase().startsWith(argPrefix));
                if (matches.length === 0) return { completed: raw, matches: [] };

                const common = matches.length === 1 ? matches[0] : getCommonPrefix(matches);
                return { completed: `${parts[0]} ${common}`, matches };
            }

            return { completed: raw, matches: [] };
        }

        /**
         * Executa um comando digitado no terminal e atualiza histórico/estado.
         * @param {string} rawInput
         * @returns {{ ok: boolean, command: string, text: string, tone: string, action: string|null, meta?: Object }}
         */
        executeCommand(rawInput) {
            const trimmed = String(rawInput || '').trim();
            if (!trimmed) {
                return { ok: true, command: '', text: '', tone: 'info', action: null };
            }

            const tokens = trimmed.split(/\s+/);
            const rawCmd = tokens[0].toLowerCase();
            const canonicalCmd = COMMAND_ALIASES[rawCmd] || rawCmd;
            const rawArgs = tokens.slice(1);

            if (canonicalCmd !== 'reset') {
                this.state.commandHistory.push(trimmed);
                if (this.state.commandHistory.length > MAX_HISTORY_ENTRIES) {
                    this.state.commandHistory = this.state.commandHistory.slice(-MAX_HISTORY_ENTRIES);
                }
                this.historyCursor = this.state.commandHistory.length;
                this._saveState();
            }

            const handlers = {
                help: () => this._cmdHelp(),
                ls: () => this._cmdLs(),
                cat: () => this._cmdCat(rawArgs),
                decrypt: () => this._cmdDecrypt(rawArgs),
                status: () => this._cmdStatus(),
                reactivate: () => this._cmdReactivate(rawArgs),
                restaurar: () => this._cmdRestaurar(rawArgs),
                agentes: () => this._cmdAgentes(),
                rolar: () => this._cmdRoll(rawArgs, rawCmd),
                regras: () => this._cmdStaticList(RULES_ENTRIES, 'regras'),
                bestiario: () => this._cmdStaticList(['AMEAÇAS CATALOGADAS DE KUAR-TOR:', ...BESTIARY_ENTRIES], 'bestiario'),
                itens: () => this._cmdStaticList(['ARSENAL & SUPRIMENTOS DE CAMPO:', ...ITEM_ENTRIES], 'itens'),
                whoami: () => ({
                    ok: true,
                    command: 'whoami',
                    text: this.state.protocoloFantasmaActive ? 'sombra' : 'agente',
                    tone: 'info',
                    action: null
                }),
                date: () => ({
                    ok: true,
                    command: 'date',
                    text: this.nowFn().toLocaleString('pt-BR'),
                    tone: 'info',
                    action: null
                }),
                echo: () => ({
                    ok: true,
                    command: 'echo',
                    text: rawArgs.join(' '),
                    tone: 'info',
                    action: null
                }),
                reset: () => this._cmdReset(),
                clear: () => ({
                    ok: true,
                    command: 'clear',
                    text: '',
                    tone: 'info',
                    action: 'clear'
                })
            };

            const handler = handlers[canonicalCmd];
            if (!handler) {
                return {
                    ok: false,
                    command: canonicalCmd,
                    text: `Sombra: comando não encontrado: ${tokens[0]}. Digite "ajuda" para listar os comandos.`,
                    tone: 'error',
                    action: null
                };
            }

            return handler();
        }

        _cmdHelp() {
            const lines = Object.entries(COMMAND_DESCRIPTIONS)
                .map(([cmd, desc]) => `  ${cmd.padEnd(12)} - ${desc}`);
            return {
                ok: true,
                command: 'help',
                text: `Comandos disponíveis no Sombra OS:\n${lines.join('\n')}`,
                tone: 'info',
                action: null
            };
        }

        _cmdLs() {
            const files = Object.keys(this.getFilesystem());
            return {
                ok: true,
                command: 'ls',
                text: files.join('   '),
                tone: 'info',
                action: null
            };
        }

        _cmdCat(rawArgs) {
            const requested = rawArgs[0];
            if (!requested) {
                return { ok: false, command: 'cat', text: 'Uso: cat <arquivo>', tone: 'warning', action: null };
            }

            const fs = this.getFilesystem();
            const normalized = requested.toLowerCase();
            const matchedKey = Object.keys(fs).find(k => k.toLowerCase() === normalized);

            if (!matchedKey) {
                return {
                    ok: false,
                    command: 'cat',
                    text: `cat: ${requested}: Arquivo ou diretório não encontrado`,
                    tone: 'error',
                    action: null
                };
            }

            if (matchedKey.endsWith('.enc')) {
                return {
                    ok: false,
                    command: 'cat',
                    text: `ERRO: Arquivo criptografado. Use 'decrypt ${matchedKey} <senha>' para acessar.`,
                    tone: 'error',
                    action: null
                };
            }

            return {
                ok: true,
                command: 'cat',
                text: fs[matchedKey],
                tone: 'info',
                action: null
            };
        }

        _cmdDecrypt(rawArgs) {
            const requestedFile = rawArgs[0];
            const password = rawArgs[1];

            if (!requestedFile || !password) {
                return { ok: false, command: 'decrypt', text: 'Uso: decrypt <arquivo> <senha>', tone: 'warning', action: null };
            }

            const fileKey = requestedFile.toLowerCase();
            const encryptedMeta = ENCRYPTED_FILES[fileKey];
            if (!encryptedMeta) {
                return {
                    ok: false,
                    command: 'decrypt',
                    text: `Falha na descriptografia: arquivo '${requestedFile}' não encontrado ou não criptografado.`,
                    tone: 'error',
                    action: null
                };
            }

            if (this.state.decryptedFiles.includes(fileKey)) {
                return {
                    ok: true,
                    command: 'decrypt',
                    text: `Arquivo '${fileKey}' já foi descriptografado como '${encryptedMeta.decryptedName}'.`,
                    tone: 'warning',
                    action: null
                };
            }

            if (password.toLowerCase() !== encryptedMeta.password) {
                return {
                    ok: false,
                    command: 'decrypt',
                    text: 'Falha na descriptografia. Senha incorreta.',
                    tone: 'error',
                    action: null
                };
            }

            this.state.decryptedFiles.push(fileKey);
            this._saveState();

            return {
                ok: true,
                command: 'decrypt',
                text: `Arquivo '${fileKey}' descriptografado com sucesso como '${encryptedMeta.decryptedName}'.`,
                tone: 'success',
                action: null,
                mutatedState: true
            };
        }

        _cmdStatus() {
            const restoredCount = this.state.restoredFragments.length;
            const totalFragments = Object.keys(FRAGMENT_DEFINITIONS).length;
            const decryptedCount = this.state.decryptedFiles.length;
            const totalEncrypted = Object.keys(ENCRYPTED_FILES).length;
            const agentsCount = this._loadSavedAgents().length;
            const orgStatus = this.state.protocoloFantasmaActive
                ? 'Inativa (Protocolo Fantasma ATIVO)'
                : 'ATIVA (Modo Diretor Operacional)';
            const restoredLabels = restoredCount > 0 ? this.state.restoredFragments.join(', ') : 'Nenhum';

            const text = [
                '-- RELATÓRIO DE STATUS DA S.O.M.B.R.A --',
                '--------------------------------------------------',
                `STATUS DA ORGANIZAÇÃO: ${orgStatus}`,
                `INTEGRIDADE DO NÚCLEO: ${restoredCount}/${totalFragments} fragmentos (${restoredLabels})`,
                `ARQUIVOS DESCRIPTOGRAFADOS: ${decryptedCount}/${totalEncrypted}`,
                `FICHAS DE AGENTES NO TERMINAL: ${agentsCount}`,
                'EVENTO CRÍTICO: Líder anterior morto em combate contra "Aquele que Tocou o Vazio".',
                this.state.protocoloFantasmaActive
                    ? 'DIRETIVA ATUAL: Sobrevivência e pesquisa. Reative a rede com "reactivate <senha>".'
                    : 'DIRETIVA ATUAL: Reconstruir os protocolos ZHAUW, YANG e XANG e conter anomalias no Nexo.'
            ].join('\n');

            return {
                ok: true,
                command: 'status',
                text,
                tone: this.state.protocoloFantasmaActive ? 'warning' : 'success',
                action: null
            };
        }

        _cmdReactivate(rawArgs) {
            const password = rawArgs[0];
            if (!password) {
                return { ok: false, command: 'reactivate', text: 'Uso: reactivate <senha>', tone: 'warning', action: null };
            }

            if (password.toLowerCase() !== REACTIVATION_PASSWORD) {
                return {
                    ok: false,
                    command: 'reactivate',
                    text: 'ERRO: Senha de reativação incorreta.',
                    tone: 'error',
                    action: null
                };
            }

            if (!this.state.protocoloFantasmaActive) {
                return {
                    ok: true,
                    command: 'reactivate',
                    text: 'S.O.M.B.R.A. já está ativa.',
                    tone: 'warning',
                    action: null
                };
            }

            this.state.protocoloFantasmaActive = false;
            this._saveState();

            return {
                ok: true,
                command: 'reactivate',
                text: [
                    'SENHA ACEITA. PROTOCOLO FANTASMA DESATIVADO.',
                    '',
                    'A S.O.M.B.R.A. ESTÁ DE VOLTA. BEM-VINDO, DIRETOR.',
                    'Novos arquivos desbloqueados: diretiva_diretor.txt, relatorio_nexo.txt'
                ].join('\n'),
                tone: 'success',
                action: null,
                mutatedState: true
            };
        }

        _cmdRestaurar(rawArgs) {
            const protocolRaw = rawArgs[0];
            const keyRaw = rawArgs[1];

            if (!protocolRaw || !keyRaw) {
                return {
                    ok: false,
                    command: 'restaurar',
                    text: 'Uso: restaurar <ZHAUW|YANG|XANG> <chave>',
                    tone: 'warning',
                    action: null
                };
            }

            const protocol = protocolRaw.toUpperCase();
            const fragmentDef = FRAGMENT_DEFINITIONS[protocol];
            if (!fragmentDef) {
                return {
                    ok: false,
                    command: 'restaurar',
                    text: `Protocolo desconhecido: ${protocolRaw}. Válidos: ZHAUW, YANG, XANG.`,
                    tone: 'error',
                    action: null
                };
            }

            if (this.state.restoredFragments.includes(protocol)) {
                return {
                    ok: true,
                    command: 'restaurar',
                    text: `${fragmentDef.label} já foi restaurado. Leia '${fragmentDef.fileName}'.`,
                    tone: 'warning',
                    action: null
                };
            }

            if (!fragmentDef.keys.includes(keyRaw.toLowerCase())) {
                return {
                    ok: false,
                    command: 'restaurar',
                    text: `Chave de restauração inválida para o Protocolo ${protocol}.`,
                    tone: 'error',
                    action: null
                };
            }

            this.state.restoredFragments.push(protocol);
            this._saveState();

            const total = Object.keys(FRAGMENT_DEFINITIONS).length;
            const current = this.state.restoredFragments.length;
            const lines = [
                `${fragmentDef.label} restaurado com sucesso (${current}/${total}).`,
                `Arquivo desbloqueado: ${fragmentDef.fileName}`
            ];

            if (current === total) {
                lines.push('', '>>> NÚCLEO DE MEMÓRIA 100% RECONSTRUÍDO! <<<', `Arquivo final desbloqueado: ${FINAL_DOSSIER_FILENAME}`);
            }

            return {
                ok: true,
                command: 'restaurar',
                text: lines.join('\n'),
                tone: 'success',
                action: null,
                mutatedState: true
            };
        }

        _cmdAgentes() {
            const agents = this._loadSavedAgents();
            if (agents.length === 0) {
                return {
                    ok: true,
                    command: 'agentes',
                    text: 'Nenhuma ficha de agente salva localmente no terminal. Crie uma ficha em "Gerador de Fichas".',
                    tone: 'warning',
                    action: null
                };
            }

            const lines = agents.map((a, idx) => {
                const stats = [];
                if (a.hp) stats.push(`PV ${a.hp}`);
                if (a.pe) stats.push(`PE ${a.pe}`);
                const suffix = stats.length > 0 ? ` [${stats.join(' | ')}]` : '';
                return `${idx + 1}. ${a.name} — ${a.charClass}${suffix}`;
            });

            return {
                ok: true,
                command: 'agentes',
                text: `AGENTES EM CAMPO REGISTRADOS (${agents.length}):\n${lines.join('\n')}`,
                tone: 'info',
                action: null
            };
        }

        _cmdRoll(rawArgs, rawCmd) {
            const parsedMod = parseRollModifier(
                rawCmd === '2d6' && rawArgs.length === 0 ? [] : rawArgs
            );
            if (!parsedMod.valid) {
                return {
                    ok: false,
                    command: 'rolar',
                    text: 'Uso: rolar [2d6|2d6+X|2d6-X]',
                    tone: 'warning',
                    action: null
                };
            }

            const rollDie = () => {
                const r = Number(this.rng());
                const safeR = Number.isFinite(r) ? Math.min(0.999999999, Math.max(0, r)) : 0;
                return Math.floor(safeR * 6) + 1;
            };

            const d1 = rollDie();
            const d2 = rollDie();
            const mod = parsedMod.modifier;
            const total = d1 + d2 + mod;
            const isCrit = d1 === 6 && d2 === 6;
            const isFumble = d1 === 1 && d2 === 1;

            let badge = '✓ Rolagem Padrão';
            let tone = 'info';
            if (isCrit) {
                badge = '★ ACERTO CRÍTICO (6+6)!';
                tone = 'success';
            } else if (isFumble) {
                badge = '☠ FALHA CRÍTICA (1+1)!';
                tone = 'error';
            }

            const modStr = mod === 0 ? '' : (mod > 0 ? ` + ${mod}` : ` - ${Math.abs(mod)}`);
            return {
                ok: true,
                command: 'rolar',
                text: `🎲 Rolagem +2d6: [${d1}] + [${d2}]${modStr} = ${total} — ${badge}`,
                tone,
                action: null,
                meta: { d1, d2, modifier: mod, total, isCrit, isFumble }
            };
        }

        _cmdStaticList(lines, commandName) {
            return {
                ok: true,
                command: commandName,
                text: lines.join('\n'),
                tone: 'info',
                action: null
            };
        }

        _cmdReset() {
            this.state = this._createDefaultState();
            this.historyCursor = 0;
            this._saveState();
            return {
                ok: true,
                command: 'reset',
                text: 'Sombra OS reiniciado para o estado inicial. Protocolo Fantasma reativado.',
                tone: 'warning',
                action: 'reset',
                mutatedState: true
            };
        }
    }

    return SombraOsEngine;
}));
