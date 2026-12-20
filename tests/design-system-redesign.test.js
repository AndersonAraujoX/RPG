/**
 * @file tests/design-system-redesign.test.js
 * @description Testes unitários (AAA) do Design System unificado "Grimório de Obsidiana & Ouro Arcano"
 * (tokens WCAG 2.2 AA, integridade do theme.css e cobertura global em todas as páginas ativas).
 */

const QUnit = require('qunit');
const fs = require('fs');
const path = require('path');
const T = require('../src/core/design-system-tokens.js');

const ROOT = path.resolve(__dirname, '..');

function listHtmlFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...listHtmlFiles(full));
        } else if (entry.name.endsWith('.html')) {
            out.push(full);
        }
    }
    return out;
}

QUnit.module('Design System Unificado: Grimório de Obsidiana & Ouro Arcano (AAA)', function () {

    QUnit.test('1. Caminho Feliz: validatePaletteContrast aprova todos os pares em WCAG 2.2 AA', function (assert) {
        // Arrange & Act
        const report = T.validatePaletteContrast();

        // Assert
        assert.true(report.valid, 'Todos os pares de cor da paleta devem atingir WCAG 2.2 AA');
        assert.ok(report.pairs.length >= 10, 'Deve validar ao menos 10 pares semânticos');
        report.pairs.forEach(p => {
            assert.true(p.pass, `${p.name}: ${p.ratio}:1 >= ${p.threshold}:1 (${p.fg} em ${p.bg})`);
        });
    });

    QUnit.test('2. Caminho Feliz: parseHexColor e contrastRatio calculam valores exatos', function (assert) {
        // Arrange & Act
        const bw = T.contrastRatio('#000000', '#FFFFFF');
        const shortHex = T.parseHexColor('#fff');
        const goldVoid = T.contrastRatio(T.COLORS.secondary, T.COLORS.void);
        const parchObs = T.contrastRatio(T.COLORS.parchment, T.COLORS.obsidian);

        // Assert
        assert.strictEqual(bw, 21, 'Preto sobre branco deve ser 21:1');
        assert.deepEqual(shortHex, { r: 255, g: 255, b: 255 }, 'Hex curto #fff deve expandir para 255,255,255');
        assert.ok(goldVoid > 10, `Ouro sobre Vazio deve superar 10:1 (atual: ${goldVoid})`);
        assert.ok(parchObs > 12, `Pergaminho sobre Obsidiana deve superar 12:1 (atual: ${parchObs})`);
    });

    QUnit.test('3. Casos de Borda & Exceções: hex inválido lança Error e baixo contraste reprova AA', function (assert) {
        // Arrange, Act & Assert
        assert.throws(() => T.parseHexColor(null), /inválida/);
        assert.throws(() => T.parseHexColor(''), /inválida/);
        assert.throws(() => T.parseHexColor('azul'), /inválida/);
        assert.throws(() => T.parseHexColor('#12345'), /inválida/);
        assert.false(T.meetsWcagAA(T.COLORS.iron, T.COLORS.obsidian), 'Ferro sobre Obsidiana deve reprovar WCAG AA');
        assert.true(T.meetsWcagAA(T.COLORS.parchment, T.COLORS.void), 'Pergaminho sobre Vazio deve aprovar WCAG AA');
    });

    QUnit.test('4. Integridade do src/styles/theme.css: tokens, tipografia, foco, movimento e safe-area', function (assert) {
        // Arrange
        const css = fs.readFileSync(path.join(ROOT, 'src/styles/theme.css'), 'utf8');

        // Assert
        [
            '--kt-void',
            '--kt-obsidian',
            '--kt-bronze',
            '--kt-crimson',
            '--kt-gold',
            '--kt-primary',
            '--kt-arcane',
            '--kt-space-2',
            'Cinzel Decorative',
            'Crimson Pro',
            'IBM Plex Mono',
            'Cinzel',
            '.kt-divider',
            'body:not(.crt-terminal)',
            ':focus-visible',
            'prefers-reduced-motion',
            'safe-area-inset'
        ].forEach(token => {
            assert.ok(css.includes(token), `theme.css deve conter "${token}"`);
        });
        assert.strictEqual(T.TYPOGRAPHY.display, 'Cinzel Decorative', 'Display deve ser Cinzel Decorative');
        assert.strictEqual(T.TYPOGRAPHY.body, 'Crimson Pro', 'Corpo deve ser Crimson Pro');
    });

    QUnit.test('6. Estética de Alta Fantasia: páginas principais carregam fontes de grimório', function (assert) {
        // Arrange
        const pages = [
            'index.html',
            'public/nexo.html',
            'public/vinculos.html',
            'public/inventario_grid.html',
            'public/items.html'
        ];

        // Act & Assert
        pages.forEach(rel => {
            const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
            assert.ok(html.includes('Cinzel+Decorative'), `${rel} deve carregar Cinzel Decorative`);
            assert.ok(html.includes('Crimson+Pro'), `${rel} deve carregar Crimson Pro`);
        });
    });

    QUnit.test('5. Cobertura Global: todas as páginas ativas importam theme.css com caminho válido', function (assert) {
        // Arrange
        const publicPages = listHtmlFiles(path.join(ROOT, 'public'))
            .filter(f => path.relative(ROOT, f) !== path.join('public', 'index.html'));
        const legacyActive = [
            'legado/nexo.html',
            'legado/diario.html',
            'legado/computador_de_kuar_tor.html',
            'legado/Dados/dados.html',
            'legado/Site/siteV1.1.html'
        ].map(rel => path.join(ROOT, rel));
        const allPages = [path.join(ROOT, 'index.html'), ...publicPages, ...legacyActive];

        // Act & Assert
        allPages.forEach(file => {
            const rel = path.relative(ROOT, file);
            const html = fs.readFileSync(file, 'utf8');
            const match = html.match(/<link[^>]+href=["']([^"']*theme\.css)["']/i);
            assert.ok(match, `${rel} deve importar theme.css`);
            if (match) {
                const resolved = path.resolve(path.dirname(file), match[1]);
                assert.ok(fs.existsSync(resolved), `${rel}: caminho "${match[1]}" deve existir no disco`);
            }
        });
    });
});
