# SPDX-License-Identifier: Apache-2.0
"""Exercise delivered documentation; never claim to execute the catalog's robot scenarios."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urlsplit

import pytest
from playwright.sync_api import expect

ROOT = Path(__file__).resolve().parents[2]

class Document(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.links, self.ids, self.text = [], set(), []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            self.ids.add(attrs['id'])
        self.links.extend(attrs[key] for key in ('href', 'src') if key in attrs)

    def handle_data(self, value):
        self.text.append(value)


def test_sources(output):
    build = json.loads((output / 'html/build.json').read_text())
    assert build['revision'] == subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    assert build['generator'] == 'zensical==0.0.73'
    assert len(build['sources']) >= 15
    paths = {item['path'] for item in build['sources']}
    # One Apache-2.0 LICENSE is the only license source (collaboration-guidelines#162).
    assert 'LICENSE' in paths
    assert not any(p == 'LICENSE.md' or p.startswith('LICENSES/') for p in paths)
    def without_links(text):
        return re.sub(r'\]\([^)]*\)', ']', text)
    for item in build['sources']:
        original = (ROOT / item['path']).read_text()
        assert hashlib.sha256(original.encode()).hexdigest() == item['sha256']
        staged = (output / 'source' / item['page']).read_text()
        if item['path'].endswith('.feature'):
            assert original in staged
            assert (output / 'html' / item['path']).read_text() == original
        elif item['path'] == 'LICENSE':
            # The plain-text Apache-2.0 LICENSE is wrapped verbatim in a code
            # block under the legacy #license-scope anchor.
            assert item['page'] == 'LICENSE.md'
            assert original.rstrip() in staged
            assert '<a id="license-scope"></a>' in staged
        else:
            assert without_links(original) == without_links(staged)


def test_links(output):
    root = (output / 'html').resolve()
    docs = {path.resolve(): Document(path.read_text()) for path in root.rglob('*.html')}
    problems = []
    for path, doc in docs.items():
        for link in doc.links:
            parts = urlsplit(link)
            if parts.scheme or parts.netloc:
                continue
            if parts.path.startswith('/'):
                assert parts.path.startswith('/robot-capability-specs/'), link
                target = root / unquote(parts.path.removeprefix('/robot-capability-specs/'))
            else:
                target = path.parent / unquote(parts.path) if parts.path else path
            target = target.resolve()
            assert target.is_relative_to(root), link
            if target.is_dir():
                target /= 'index.html'
            if not target.exists():
                problems.append(f'{path.relative_to(root)}: missing {link}')
            elif parts.fragment and target in docs and unquote(parts.fragment) not in docs[target].ids:
                problems.append(f'{path.relative_to(root)}: missing fragment {link}')
    assert not problems, '\n'.join(problems)


def test_version(output):
    html = (output / 'html/index.html').read_text()
    assert 'href="https://docs.livingprooflabs.com/robot-capability-specs/index.html"' in html
    build = json.loads((output / 'html/build.json').read_text())
    page = Document((output / 'html/version.html').read_text())
    version = ' '.join(' '.join(page.text).split())
    # The commit stays reachable as a link target, never as visible text (#118).
    assert f'https://github.com/Living-Proof-Labs/robot-capability-specs/commit/{build["revision"]}' in page.links
    shown = ' '.join(VisibleText((output / 'html/version.html').read_text()).text)
    assert not re.search(r'(?<![0-9a-f])[0-9a-f]{7,40}(?![0-9a-f])', shown), shown
    label = 'Development documentation' if build['version'] == 'development' else f'Documentation version {build["version"]}'
    assert label in version
    assert ('with local changes' in version) == build['dirty']
    assert 'Historical rendered manuals are unavailable' in version


@pytest.mark.parametrize('width', [1280, 390], ids=['desktop', 'mobile'])
def test_navigation(browser, server, output, width):
    context = browser.new_context(viewport={'width': width, 'height': 844})
    context.set_default_timeout(5000)
    page = context.new_page()
    failures = []
    page.on('pageerror', lambda error: failures.append(str(error)))
    page.on('response', lambda r: failures.append(f'HTTP {r.status}: {r.url}') if r.status >= 400 else None)
    page.on('requestfailed', lambda r: failures.append(f'{r.failure}: {r.url} on {page.url}'))
    # Let each document finish its worker and asset requests before navigating away.
    page.goto(server + '/', wait_until='networkidle')
    if width == 390:
        page.locator('label.md-header__button[for="__drawer"]:visible').first.click()
    page.locator('label.md-nav__link').filter(has_text='Reference').first.click()
    page.locator('label.md-nav__link').filter(has_text='Contracts').first.click()
    page.get_by_role('link', name='Revision 1', exact=True).first.click()
    article = page.locator('article')
    expect(article).to_contain_text('Reference contracts, revision 1.0.0')
    page.wait_for_load_state('networkidle')
    page.goto(server + '/specs/v1/index.html#pause-100', wait_until='networkidle')
    expect(page.locator('#pause-100')).to_be_visible()
    page.goto(server + '/specs/v2/index.html', wait_until='networkidle')
    expect(article).to_contain_text('250 milliseconds')
    page.goto(server + '/specs/matrix/reference.feature.html', wait_until='networkidle')
    expect(article).to_contain_text('INCOMPATIBLE')
    response = context.request.get(server + '/specs/matrix/reference.feature')
    assert response.status == 200
    assert response.text() == (ROOT / 'specs/matrix/reference.feature').read_text()
    page.goto(server + '/version.html', wait_until='networkidle')
    identity = json.loads((output / 'html/build.json').read_text())
    label = 'Development documentation' if identity['version'] == 'development' else identity['version']
    expect(article).to_contain_text(label)
    (output / 'screenshots').mkdir(exist_ok=True)
    page.screenshot(path=str(output / f'screenshots/navigation-{width}.png'))
    assert not failures, '\n'.join(failures)
    context.close()


@pytest.mark.parametrize('width', [1280, 390], ids=['desktop', 'mobile'])
def test_search(browser, server, width):
    context = browser.new_context(viewport={'width': width, 'height': 844})
    context.set_default_timeout(5000)
    page = context.new_page()
    page.goto(server + '/')
    if width == 390:
        page.locator('label[for="__search"]:visible').first.click()
    else:
        page.get_by_role('button', name='Search', exact=False).first.click()
    page.get_by_placeholder('Search', exact=True).fill('inhibition')
    result = page.locator('dialog a[href*="specs/v1/index.html"]').first
    expect(result).to_be_visible(timeout=15000)
    result.click()
    expect(page).to_have_url(re.compile('/specs/v1/index.html'))
    expect(page.locator('article')).to_contain_text('inhibition')
    context.close()


@pytest.mark.parametrize('mode', ['light', 'dark'])
def test_themes(browser, server, output, mode):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, color_scheme=mode)
    context.set_default_timeout(5000)
    page = context.new_page()
    page.goto(server + '/specs/v1/reference.feature.html')
    background = lambda: page.evaluate('getComputedStyle(document.body).backgroundColor')
    page.wait_for_timeout(300)
    first = background()
    assert (sum(map(int, re.findall(r'\d+', first)[:3])) < 384) == (mode == 'dark')
    page.emulate_media(color_scheme='light' if mode == 'dark' else 'dark')
    page.wait_for_function('(old) => getComputedStyle(document.body).backgroundColor !== old', arg=first)
    seen = set()
    for _ in range(3):
        page.locator('[data-md-component="palette"] label:visible').first.click()
        page.wait_for_timeout(150)
        seen.add(background())
        expect(page.locator('article pre').first).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert len(seen) >= 2
    (output / 'screenshots').mkdir(exist_ok=True)
    page.screenshot(path=str(output / f'screenshots/theme-{mode}.png'))
    context.close()


def test_historical_content_anchors(output):
    baseline = json.loads((ROOT / 'test/docs/legacy-headings.json').read_text())
    for path, anchors in baseline.items():
        document = Document((output / 'html' / path).read_text())
        assert set(anchors) <= document.ids, (path, set(anchors) - document.ids)


# Any 7-40 character lowercase hex run counts as a commit SHA in visible text (#118, #120).
COMMIT_SHA = re.compile(r'(?<![0-9a-f])[0-9a-f]{7,40}(?![0-9a-f])')
# Visible values that match COMMIT_SHA but are not commits. Each entry must still be shown somewhere.
NOT_COMMITS = {
    '40452444868': 'GitHub Actions run id in .github/PAGES.md',
}


def test_no_page_or_search_result_shows_a_commit_sha(output):
    """#120: authored pages showed provenance SHAs; keep them as link targets with descriptive labels."""
    root = output / 'html'
    shown = {str(path.relative_to(root)): ' '.join(VisibleText(path.read_text()).text)
             for path in root.rglob('*.html')}
    assert len(shown) > 10
    for item in json.loads((root / 'search.json').read_text())['items']:
        shown[f'search.json {item["location"]}'] = ' '.join(
            [item['title'], *VisibleText(item['text']).text])
    found = {where: hits for where, text in shown.items()
             if (hits := [hit for hit in COMMIT_SHA.findall(text) if hit not in NOT_COMMITS])}
    assert found == {}
    every = ' '.join(shown.values())
    assert [value for value in NOT_COMMITS if value not in every] == []
    # Provenance stays reachable as a link: a SHA in an href is fine.
    assert f'/commit/{world_source_commit("walk-corner-left")}' in (
        root / 'specs/scenarios/walk-corner-left/index.html').read_text()


def world_source_commit(scenario):
    """The worlds release commit a scenario records in its world-source.json."""
    source = json.loads((ROOT / 'specs/scenarios' / scenario / 'world-source.json').read_text())
    return source['commit']


# Authored provenance that #120 moved from visible SHAs into link targets: page -> (repository, commit).
AUTHORED_COMMIT_LINKS = {
    'docs/adr/0002-shared-release-workflow.html': [
        ('collaboration-guidelines', 'a1b3425b9bce95252de9ba516b5008b1bfbeb78f'),
        ('robot-capability-specs', '4902238ff9817c5aa130964c87cfa4bab36854e7'),
        ('robot-capability-specs', '411b8e2752dad592d7ae6493aad66156d650135e'),
        ('robot-capability-specs', '7c9b82b2dd2207efd019ff0ac16fc4a02a7d4e3b'),
        ('collaboration-guidelines', '5dfe37c3707a76498157c6ba3320ec1bf4f5d93d'),
    ],
    'docs/verification.html': [
        ('collaboration-guidelines', 'dd4b0391a9a66fa7944f6655aac57c67d3f8c002'),
        ('collaboration-guidelines', '52a2f274576dab20e96ee1152b6c8d187cfbf377'),
        ('robot-capability-specs', '814764b1bbf8f17a33b248e56fef8381bbd05648'),
    ],
    'github/PAGES.html': [('robot-capability-specs', '323ebcec62b68633987a2c44f87230639a4cb3c8')],
    'specs/matrix/index.html': [('capability-verifier', 'b5bab777978c81e03f52ab98c082158816a72975')],
    'specs/scenarios/walk-hallway/index.html': [('livingproof-worlds', world_source_commit('walk-hallway'))],
    'specs/scenarios/walk-corner-left/index.html': [('livingproof-worlds', world_source_commit('walk-corner-left'))],
    'specs/scenarios/walk-corner-right/index.html': [('livingproof-worlds', world_source_commit('walk-corner-right'))],
}


def test_authored_provenance_commits_stay_link_targets(output):
    """#120: each SHA removed from visible text is still linked, with a non-SHA label."""
    for page, commits in AUTHORED_COMMIT_LINKS.items():
        source = (output / 'html' / page).read_text()
        for repository, commit in commits:
            href = f'https://github.com/Living-Proof-Labs/{repository}/commit/{commit}'
            labels = re.findall(rf'<a href="{re.escape(href)}"[^>]*>(.*?)</a>', source, re.S)
            assert labels, (page, href)
            for label in labels:
                shown = ' '.join(VisibleText(label).text).strip()
                assert shown and not COMMIT_SHA.search(shown), (page, href, shown)


def test_native_task_reference_is_fresh(output):
    records = json.loads((output / 'html/task-reference.json').read_text())
    build = json.loads((output / 'html/build.json').read_text())
    assert {record['path'] for record in records} == {'Taskfile.yml', 'Taskfile.runtime.yml'}
    assert build['task_sources'] == [{'path': r['path'], 'sha256': r['sha256']} for r in records]
    rendered = ' '.join(Document((output / 'html/tasks.html').read_text()).text)
    for record in records:
        assert hashlib.sha256((ROOT / record['path']).read_bytes()).hexdigest() == record['sha256']
        listing = json.loads(subprocess.check_output(
            ['task', '-t', record['path'], '--list', '--json'], cwd=ROOT, text=True))
        assert {t['name'] for t in record['tasks']} == {t['name'] for t in listing['tasks']}
        for task in record['tasks']:
            actual = subprocess.check_output(['task', '-t', record['path'], task['name'], '--summary'],
                                             cwd=ROOT, text=True).replace(str(ROOT), '<repository>')
            assert task['summary'] == actual
            assert task['description'] in rendered
            assert ' '.join(actual.split()) in ' '.join(rendered.split())


def test_all_pages_expose_exact_identity_and_root(output):
    build = json.loads((output / 'html/build.json').read_text())
    for path in (output / 'html').rglob('*.html'):
        if path.name == '404.html':
            continue
        doc = Document(path.read_text())
        text = ' '.join(doc.text)
        assert 'https://docs.livingprooflabs.com/' in doc.links, path
        assert f'https://github.com/Living-Proof-Labs/robot-capability-specs/commit/{build["revision"]}' in doc.links
        assert f'Docs: {build["version"]}' in text
        assert 'Catalog releases' in text
        assert 'https://github.com/Living-Proof-Labs/robot-capability-specs/issues' in doc.links


@pytest.mark.parametrize('javascript', [True, False], ids=['scripts', 'no-scripts'])
def test_keyboard_task_navigation_and_deep_reload(browser, server, javascript):
    context = browser.new_context(java_script_enabled=javascript)
    page = context.new_page()
    page.goto(server + '/specs/v2/index.html')
    root_link = page.get_by_role('link', name='Documentation home', exact=True).first
    root_link.focus()
    expect(root_link).to_be_focused()
    assert root_link.get_attribute('href') == 'https://docs.livingprooflabs.com/'
    task_link = page.get_by_role('link', name='Tasks', exact=True).first
    task_link.focus()
    page.keyboard.press('Enter')
    expect(page).to_have_url(re.compile('/tasks.html$'))
    expect(page.locator('article')).to_contain_text('Prepared environment')
    page.goto(server + '/tasks.html#prepared-environment')
    page.reload()
    expect(page.locator('#prepared-environment')).to_be_visible()
    # Navigation and identity are ordinary anchors, not dependent on badge scripts.
    assert page.locator('footer a').count() >= 5
    context.close()


def test_shared_brand_provenance_and_render(output):
    # Check the published provenance against the immutable upstream release,
    # not against the builder's own metadata constants.
    expected = {
        'repository': 'Living-Proof-Labs/living-proof-labs.github.io',
        'version': 'v2.14.7',
        'commit': '06340f28edfc6f942a9fc1c914748e2560208f28',
        'path': 'brand/docs/brand.css',
        'sha256': '3d90ad5fce00d84efb6018a20ae18e23955d9185363713108d007fc7a7709fa8',
    }
    brand = json.loads((output / 'html/build.json').read_text())['docs_brand']
    assert brand == expected
    assert hashlib.sha256((output / 'html/assets/brand.css').read_bytes()).hexdigest() == expected['sha256']
    for path in (output / 'html').rglob('*.html'):
        html = path.read_text()
        assert any(link.endswith('assets/brand.css') for link in Document(html).links), path
        assert 'data-md-color-primary="indigo"' not in html, path
        assert 'data-md-color-primary="custom"' in html, path


@pytest.mark.parametrize('mode,accent', [('light', 'rgb(15, 118, 110)'),
                                         ('dark', 'rgb(45, 212, 191)')])
def test_shared_brand_computed_styles(browser, server, mode, accent):
    context = browser.new_context(color_scheme=mode)
    page = context.new_page()
    page.goto(server + '/specs/v1/index.html')
    link = page.locator('article a:not(.headerlink)').first
    expect(link).to_have_css('color', accent)
    assert 'Instrument Serif' in page.locator('article h1').evaluate('(el) => getComputedStyle(el).fontFamily')
    assert 'DM Sans' in page.locator('article').evaluate('(el) => getComputedStyle(el).fontFamily')
    context.close()


class VisibleText(HTMLParser):
    """Rendered text only: link targets, attributes, scripts and styles are not shown."""

    def __init__(self, source):
        super().__init__()
        self.hidden, self.text = 0, []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        self.hidden += tag in ('script', 'style')

    def handle_endtag(self, tag):
        self.hidden -= tag in ('script', 'style')

    def handle_data(self, value):
        if not self.hidden:
            self.text.append(value)


def test_no_page_shows_the_build_commit_as_visible_text(output):
    """#118: the footer read "Docs: 3.1.29 · c5babf60d4f6" and version.html the full SHA."""
    revision = json.loads((output / 'html/build.json').read_text())['revision']
    assert re.fullmatch(r'[0-9a-f]{40}', revision)
    pages = [path for path in (output / 'html').rglob('*.html')]
    assert len(pages) > 10
    for path in pages:
        source = path.read_text()
        text = ' '.join(VisibleText(source).text)
        shown = [
            token for token in re.findall(r'(?<![0-9a-f])[0-9a-f]{7,40}(?![0-9a-f])', text)
            if revision.startswith(token)
        ]
        assert shown == [], (path.relative_to(output), shown)
        if path.name != '404.html':
            assert f'/commit/{revision}"' in source, path
