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
});
