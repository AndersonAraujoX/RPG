/**
 * @file tests/site-audit-bugfixes.test.js
 * @description Testes unitários (AAA) da auditoria de bugs e consistência de Alta Fantasia em todas as páginas ativas:
 * overrides de variáveis Tailwind, proteção offline/AdBlock do Firebase, prevenção de Stored XSS no diário,
 * sintaxe de todos os scripts inline e verificação de referências locais.
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function listActivePages() {
    const puzzles = fs.readdirSync(path.join(ROOT, 'public/puzzles'))
        .filter(f => f.endsWith('.html'))
        .map(f => path.join('public/puzzles', f));
    return [
        'index.html',
        'legado/Site/siteV1.1.html',
        'public/formV6.html',
        'public/arvore_magia.html',
        'legado/Dados/dados.html',
        'public/inventario_grid.html',
        'public/items.html',
        'legado/nexo.html',
        'public/nexo.html',
        'public/vinculos.html',
        'legado/diario.html',
        'public/diario.html',
        'public/cofre.html',
        'legado/computador_de_kuar_tor.html',
        'public/computador_de_kuar_tor.html',
        'public/login.html',
        'public/main.html',
        'public/mesa_virtual.html',
        'public/circulos_magia.html',
        ...puzzles
    ];
}

QUnit.module('Auditoria Geral do Site: Bugs & Paleta Fantasia (AAA)', function () {

    QUnit.test('1. theme.css sobrescreve variáveis Tailwind --color-rpg-* para paleta quente de fantasia', function (assert) {
        // Arrange
        const css = fs.readFileSync(path.join(ROOT, 'src/styles/theme.css'), 'utf8');

        // Act & Assert
        assert.ok(css.includes('--color-rpg-black:'), 'Sobrescreve --color-rpg-black');
        assert.ok(css.includes('--color-rpg-cyan:'), 'Sobrescreve --color-rpg-cyan');
        assert.ok(css.includes('--color-rpg-slate:'), 'Sobrescreve --color-rpg-slate');
        assert.ok(css.includes('--color-rpg-silver:'), 'Sobrescreve --color-rpg-silver');
    });

    QUnit.test('2. legado/firebase-config.js remove Analytics e protege contra Firebase ausente', function (assert) {
        // Arrange
        const cfg = fs.readFileSync(path.join(ROOT, 'legado/firebase-config.js'), 'utf8');

        // Assert
        assert.notOk(cfg.includes('measurementId'), 'Sem measurementId (evita ERR_BLOCKED_BY_CLIENT)');
        assert.ok(cfg.includes("typeof firebase !== 'undefined'"), 'Protege inicialização quando SDK estiver bloqueado');
    });

    QUnit.test('3. legado/diario.html corrige Stored XSS, loading infinito, null currentUser e fallback offline', function (assert) {
        // Arrange
        const html = fs.readFileSync(path.join(ROOT, 'legado/diario.html'), 'utf8');

        // Assert
        assert.notOk(html.includes('logDiv.innerHTML'), 'Sem innerHTML com dados vindos do Firestore (prevenção XSS)');
        assert.ok(html.includes("typeof firebase !== 'undefined'"), 'Guarda contra Firebase offline/bloqueado');
        assert.ok(html.includes('!auth.currentUser'), 'Valida auth.currentUser antes de gravar');
        assert.ok(html.includes('Não foi possível carregar os pergaminhos'), 'Error handler no onSnapshot presente');
        assert.ok(html.includes('Cinzel+Decorative') && html.includes('Crimson+Pro'), 'Fontes de grimório carregadas');
    });

    QUnit.test('4. public/nexo.html, legado/nexo.html, siteV1.1.html e dados.html toleram modo offline e usam paleta quente', function (assert) {
        // Arrange
        const pubNexo = fs.readFileSync(path.join(ROOT, 'public/nexo.html'), 'utf8');
        const legNexo = fs.readFileSync(path.join(ROOT, 'legado/nexo.html'), 'utf8');
        const site = fs.readFileSync(path.join(ROOT, 'legado/Site/siteV1.1.html'), 'utf8');
        const dados = fs.readFileSync(path.join(ROOT, 'legado/Dados/dados.html'), 'utf8');

        // Assert
        assert.ok(pubNexo.includes("typeof firebase !== 'undefined'"), 'public/nexo.html protege inicialização Firebase');
        assert.ok(legNexo.includes("typeof firebase !== 'undefined'"), 'legado/nexo.html protege inicialização Firebase');
        assert.ok(legNexo.includes('#D4A553'), 'legado/nexo.html usa bronze quente');
        assert.ok(site.includes('#D4A553') && site.includes('Cinzel+Decorative'), 'siteV1.1.html usa paleta e fontes de fantasia');
        assert.ok(dados.includes('#D4A553') && dados.includes('#100B08'), 'dados.html usa couro escuro e bronze');
    });

    QUnit.test('5. Integridade Global: todos os scripts inline têm sintaxe JS válida e sem referências locais quebradas', function (assert) {
        // Arrange
        const pages = listActivePages();
        const syntaxErrors = [];
        const brokenRefs = [];

        // Act
        for (const rel of pages) {
            const fullPath = path.join(ROOT, rel);
            const dir = path.dirname(fullPath);
            const rawHtml = fs.readFileSync(fullPath, 'utf8');
            const withoutComments = rawHtml.replace(/<!--[\s\S]*?-->/g, '');

            for (const m of withoutComments.matchAll(/(?:src|href)=["']([^"'#]+)["']/g)) {
                const ref = m[1].split('?')[0];
                if (!ref || /^(https?:|mailto:|data:|javascript:|blob:|\$|\{)/i.test(ref)) continue;
                if (!fs.existsSync(path.resolve(dir, ref))) {
                    brokenRefs.push(`${rel} -> ${ref}`);
                }
            }

            let idx = 0;
            for (const m of withoutComments.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
                const attrs = m[1] || '';
                const code = m[2] || '';
                if (/\bsrc=/.test(attrs) || /type=["']module["']/i.test(attrs) || /application\/ld\+json/i.test(attrs)) continue;
                if (!code.trim()) continue;
                idx++;
                try {
                    new vm.Script(code, { filename: `${rel}#script${idx}` });
                } catch (err) {
                    syntaxErrors.push(`${rel}#script${idx}: ${err.message}`);
                }
            }
        }

        // Assert
        assert.deepEqual(syntaxErrors, [], `Scripts com erro de sintaxe: ${syntaxErrors.join('; ')}`);
        assert.deepEqual(brokenRefs, [], `Referências locais quebradas: ${brokenRefs.join('; ')}`);
    });

    QUnit.test('6. Expurgo Global de Azul: theme.css remapeia escalas Tailwind frias e sombras arbitrárias', function (assert) {
        // Arrange
        const css = fs.readFileSync(path.join(ROOT, 'src/styles/theme.css'), 'utf8');
        const expectedOverrides = [
            '--color-slate-900:',
            '--color-slate-950:',
            '--color-cyan-400:',
            '--color-cyan-500:',
            '--color-blue-600:',
            '--color-indigo-600:',
            '--color-gray-800:',
            'box-shadow: 0 0 16px rgba(212, 165, 83, 0.28) !important;',
            'filter: drop-shadow(0 0 12px rgba(212, 165, 83, 0.65)) !important;'
        ];

        // Act & Assert
        expectedOverrides.forEach(token => {
            assert.ok(css.includes(token), `theme.css deve conter override quente "${token}"`);
        });
        assert.notOk(/--kt-primary:\s*#0250CC/i.test(css), '--kt-primary não deve mais usar cobalto');
        assert.notOk(/--kt-arcane:\s*#38E8DF/i.test(css), '--kt-arcane não deve mais usar ciano');
    });

    QUnit.test('7. Expurgo Global de Azul: zero hexes/rgba ciano ou azul legado de UI nas 30 páginas ativas', function (assert) {
        // Arrange
        const pages = listActivePages();
        const bannedHex = /#(?:66fcf1|45ebe0|0250cc|38e8df|06b6d4|67e8f9|22d3ee|0b1426|1f2833|0b0c10|0f172a|030712|020617|1e293b|111827|3b82f6|60a5fa|4f46e5|0e7490|a5f3fc|0b1220|07090e|050d1a|091326|0c1524)\b/i;
        const bannedRgba = /rgba\(\s*(?:102\s*,\s*252\s*,\s*241|6\s*,\s*182\s*,\s*212|31\s*,\s*40\s*,\s*51|15\s*,\s*23\s*,\s*42|11\s*,\s*12\s*,\s*16|11\s*,\s*15\s*,\s*25|30\s*,\s*41\s*,\s*59|8\s*,\s*51\s*,\s*68|14\s*,\s*116\s*,\s*144|59\s*,\s*130\s*,\s*246|2\s*,\s*80\s*,\s*204|0\s*,\s*0\s*,\s*255)\b/i;
        const violations = [];

        // Act
        for (const rel of pages) {
            const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
            lines.forEach((line, idx) => {
                // Exceções semânticas intencionais de gameplay/lore
                if (rel === 'public/arvore_magia.html' && /"agua":|"ar":|"trevas":|"metamagia":/.test(line)) return;
                if (rel === path.join('public/puzzles', 'lanternas.html') && /\.color-blue\b/.test(line)) return;
                if (rel === path.join('public/puzzles', 'macanetas.html') && /\.knob-blue\b/.test(line)) return;
                if (bannedHex.test(line) || bannedRgba.test(line)) {
                    violations.push(`${rel}:${idx + 1}`);
                }
            });
        }

        // Assert
        assert.strictEqual(pages.length, 30, 'Deve auditar exatamente as 30 páginas ativas');
        assert.deepEqual(violations, [], `Cores azuis/cianos legadas de UI encontradas: ${violations.join(', ')}`);
    });

    QUnit.test('8. Regressão & Edge Cases: tokens WCAG AA após troca quente e peças azuis dos puzzles preservadas', function (assert) {
        // Arrange
        const Tokens = require('../src/core/design-system-tokens.js');
        const lanternas = fs.readFileSync(path.join(ROOT, 'public/puzzles/lanternas.html'), 'utf8');
        const macanetas = fs.readFileSync(path.join(ROOT, 'public/puzzles/macanetas.html'), 'utf8');

        // Act
        const report = Tokens.validatePaletteContrast();

        // Assert
        assert.true(report.valid, 'Paleta quente deve manter 100% WCAG 2.2 AA');
        assert.strictEqual(Tokens.COLORS.primary, '#8B1E1E', 'Token primary atualizado para Rubi Real');
        assert.strictEqual(Tokens.COLORS.arcane, '#F5C451', 'Token arcane atualizado para Âmbar Arcano');
        assert.ok(lanternas.includes('.color-blue { --lantern-color: #3b82f6; }'), 'Lanterna azul preservada no enigma');
        assert.ok(macanetas.includes('.knob-blue { background: #3b82f6; }'), 'Maçaneta azul preservada no enigma');
        assert.ok(macanetas.includes("solution: ['blue', 'yellow']"), 'Lógica de solução de maçanetas preservada');
    });
});
