/**
 * @file nexo-vinculos.js
 * @description Motor puro do Sistema de Vínculos (híbrido: tipo/sentimento + nível 1–3 + ruptura)
 * para o Nexo do Paradoxo (Kuar-Tor +2d6).
 * @module NexoVinculos
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.NexoVinculos = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const MAX_VINCULOS = 4;
    const NIVEL_MAX = 3;
    const PONTOS_POR_NIVEL = 3;
    const STORAGE_KEY_DEFAULT = 'kuartor_vinculos';

    const TIPOS = Object.freeze({
        lealdade: Object.freeze({ nome: 'Lealdade / Proteção', foco: 'defensivo' }),
        rivalidade: Object.freeze({ nome: 'Rivalidade', foco: 'superação' }),
        divida: Object.freeze({ nome: 'Dívida / Promessa', foco: 'testes decisivos' }),
        afeto: Object.freeze({ nome: 'Afeto / Confiança', foco: 'recuperação no descanso' })
    });

    const ALVO_TIPOS = Object.freeze(['jogador', 'npc', 'faccao']);

    const NIVEIS = Object.freeze({
        1: Object.freeze({ nome: 'Laço', efeito: '1x por cena: +1 em um teste de 2d6 do vinculado' }),
        2: Object.freeze({ nome: 'Proteção', efeito: '+2 Defesa reativa ou dividir custo de PE' }),
        3: Object.freeze({ nome: 'Sintonia / Pacto', efeito: 'Ação Combinada: +2 no teste e +1d6 de efeito' })
    });

    function slugify(texto) {
        return String(texto || '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 40) || 'alvo';
    }

    function truncar(valor, limite) {
        return String(valor || '').trim().slice(0, limite);
    }

    function validarVinculoObjeto(v) {
        if (!v || typeof v !== 'object') {
            throw new Error('Vínculo inválido.');
        }
    }

    /**
     * Cria um novo vínculo imutável após validar todos os campos obrigatórios.
     */
    function criarVinculo(dados, gerarId) {
        if (!dados || typeof dados !== 'object') {
            throw new Error('Dados do vínculo são obrigatórios.');
        }

        const origemId = truncar(dados.origemId, 60);
        const alvoNome = truncar(dados.alvoNome, 60);
        const origemNome = truncar(dados.origemNome || origemId, 60);
        const alvoTipo = dados.alvoTipo !== undefined ? String(dados.alvoTipo).trim() : 'jogador';
        const tipo = String(dados.tipo || '').trim();
        const sentimento = truncar(dados.sentimento || '', 80);

        if (!origemId) throw new Error('Personagem de origem é obrigatório.');
        if (!alvoNome) throw new Error('Nome do alvo é obrigatório.');
        if (!TIPOS[tipo]) throw new Error('Tipo de vínculo inválido.');
        if (!ALVO_TIPOS.includes(alvoTipo)) throw new Error('Tipo de alvo inválido.');

        let alvoId = truncar(dados.alvoId, 60);
        if (!alvoId) {
            alvoId = `npc_${slugify(alvoNome)}`;
        }
        if (origemId === alvoId) {
            throw new Error('Não é possível criar um vínculo consigo mesmo.');
        }

        const idFn = typeof gerarId === 'function'
            ? gerarId
            : () => `vinc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        return {
            id: String(idFn()),
            origemId,
            origemNome,
            alvoId,
            alvoNome,
            alvoTipo,
            tipo,
            sentimento,
            afinidade: 0,
            nivel: 1,
            estado: 'ativo',
            criadoEm: new Date().toISOString()
        };
    }

    /**
     * Adiciona um vínculo à lista respeitando o limite de 4 não-queimados por origem e unicidade.
     */
    function adicionarVinculo(lista, vinculo) {
        if (!Array.isArray(lista)) throw new Error('Lista de vínculos inválida.');
        validarVinculoObjeto(vinculo);

        const ativosOuRompidos = lista.filter(
            v => v && v.origemId === vinculo.origemId && v.estado !== 'queimado'
        );
        if (ativosOuRompidos.length >= MAX_VINCULOS) {
            throw new Error(`Limite de ${MAX_VINCULOS} vínculos atingido para este personagem.`);
        }

        const duplicado = lista.some(
            v => v && v.origemId === vinculo.origemId && v.alvoId === vinculo.alvoId
        );
        if (duplicado) {
            throw new Error('Vínculo duplicado entre origem e alvo.');
        }

        return lista.concat([{ ...vinculo }]);
    }

    function removerVinculo(lista, id) {
        if (!Array.isArray(lista)) throw new Error('Lista de vínculos inválida.');
        return lista.filter(v => v && v.id !== id);
    }

    function vinculosDe(lista, origemId) {
        if (!Array.isArray(lista) || !origemId) return [];
        return lista.filter(v => v && v.origemId === origemId);
    }

    /**
     * Registra pontos de cena marcante (1 a 3) e recalcula o nível do vínculo.
     */
    function registrarCena(vinculo, pontos = 1) {
        validarVinculoObjeto(vinculo);
        if (vinculo.estado !== 'ativo') {
            throw new Error('Apenas vínculos ativos podem registrar cenas.');
        }
        if (!Number.isInteger(pontos) || pontos < 1 || pontos > 3) {
            throw new Error('Pontos da cena devem ser um inteiro entre 1 e 3.');
        }

        const novaAfinidade = (Number(vinculo.afinidade) || 0) + pontos;
        const novoNivel = Math.min(NIVEL_MAX, 1 + Math.floor(novaAfinidade / PONTOS_POR_NIVEL));
        const subiuNivel = novoNivel > vinculo.nivel;

        return {
            vinculo: { ...vinculo, afinidade: novaAfinidade, nivel: novoNivel },
            subiuNivel
        };
    }

    /**
     * Retorna os bônus numéricos aplicáveis ao vínculo atual.
     */
    function calcularBonus(vinculo) {
        if (!vinculo || typeof vinculo !== 'object' || vinculo.estado !== 'ativo') {
            return { bonusTeste: 0, bonusDefesa: 0, bonusDano: '' };
        }
        if (vinculo.nivel >= 3) {
            return { bonusTeste: 2, bonusDefesa: 2, bonusDano: '+1d6' };
        }
        if (vinculo.nivel === 2) {
            return { bonusTeste: 1, bonusDefesa: 2, bonusDano: '' };
        }
        return { bonusTeste: 1, bonusDefesa: 0, bonusDano: '' };
    }

    /**
     * Encontra pares mútuos (A -> B e B -> A) ambos ativos, sem duplicar pares.
     */
    function encontrarMutuos(lista) {
        if (!Array.isArray(lista)) return [];
        const pares = [];
        for (let i = 0; i < lista.length; i++) {
            const a = lista[i];
            if (!a || a.estado !== 'ativo') continue;
            for (let j = i + 1; j < lista.length; j++) {
                const b = lista[j];
                if (!b || b.estado !== 'ativo') continue;
                if (a.origemId === b.alvoId && a.alvoId === b.origemId) {
                    pares.push({ a, b });
                }
            }
        }
        return pares;
    }

    /**
     * Junta dois vínculos mútuos para calcular o resultado da Ação Combinada e sinergia.
     */
    function juntarVinculos(a, b) {
        if (!a || !b || a.estado !== 'ativo' || b.estado !== 'ativo') {
            throw new Error('Vínculos não são mútuos ou não estão ativos.');
        }
        if (a.origemId !== b.alvoId || a.alvoId !== b.origemId) {
            throw new Error('Vínculos não são mútuos.');
        }

        const nivelConjunto = Math.min(Number(a.nivel) || 1, Number(b.nivel) || 1);
        const disponivel = nivelConjunto >= 3;
        const sinergia = a.tipo === b.tipo;

        let bonusTeste = nivelConjunto >= 3 ? 2 : (nivelConjunto >= 2 ? 1 : 0);
        if (sinergia) {
            bonusTeste = Math.min(3, bonusTeste + 1);
        }
        const bonusDano = disponivel ? '+1d6' : '';

        const infoNivel = NIVEIS[nivelConjunto] || NIVEIS[1];
        const descricao = disponivel
            ? `Pacto de Sintonia pronto! Ação Combinada (+${bonusTeste} no teste, ${bonusDano} de efeito)${sinergia ? ' com Sinergia de tipo!' : '.'}`
            : `Junção em Nível ${nivelConjunto} (${infoNivel.nome}): bônus conjunto +${bonusTeste} no teste.${sinergia ? ' Sinergia de tipo (+1) aplicada!' : ''} Alcance Nível 3 em ambos para Ação Combinada (+1d6).`;

        return {
            nivelConjunto,
            disponivel,
            bonusTeste,
            bonusDano,
            sinergia,
            descricao
        };
    }

    function romperVinculo(vinculo) {
        validarVinculoObjeto(vinculo);
        if (vinculo.estado !== 'ativo') {
            throw new Error('Apenas vínculos ativos podem ser rompidos.');
        }
        return { ...vinculo, estado: 'rompido' };
    }

    function queimarVinculo(vinculo) {
        validarVinculoObjeto(vinculo);
        if (vinculo.estado !== 'rompido') {
            throw new Error('Apenas vínculos rompidos podem ser queimados.');
        }
        return {
            vinculo: { ...vinculo, estado: 'queimado' },
            sucessoAutomatico: true
        };
    }

    /**
     * Repositório injetável (localStorage no browser, mock em testes).
     */
    function createVinculosRepository(storage, key = STORAGE_KEY_DEFAULT) {
        if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
            throw new Error('Storage inválido para repositório de vínculos.');
        }
        const storageKey = String(key || STORAGE_KEY_DEFAULT);

        return {
            carregar() {
                try {
                    const raw = storage.getItem(storageKey);
                    if (!raw) return [];
                    const parsed = JSON.parse(raw);
                    return Array.isArray(parsed) ? parsed : [];
                } catch (e) {
                    return [];
                }
            },
            salvar(lista) {
                if (!Array.isArray(lista)) {
                    throw new Error('A lista de vínculos deve ser um array.');
                }
                storage.setItem(storageKey, JSON.stringify(lista));
            }
        };
    }

    return {
        MAX_VINCULOS,
        NIVEL_MAX,
        PONTOS_POR_NIVEL,
        TIPOS,
        ALVO_TIPOS,
        NIVEIS,
        criarVinculo,
        adicionarVinculo,
        removerVinculo,
        vinculosDe,
        registrarCena,
        calcularBonus,
        encontrarMutuos,
        juntarVinculos,
        romperVinculo,
        queimarVinculo,
        createVinculosRepository
    };
}));
