"""Run from the repository root. Pass --capture to refresh documentation images."""
import http.server
import shutil
import sys
import threading
from playwright.sync_api import sync_playwright

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    chrome = shutil.which('google-chrome') or shutil.which('chromium')
    browser = pw.chromium.launch(executable_path=chrome)
    page = browser.new_page(viewport={'width': 1440, 'height': 1060})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
    page.set_default_timeout(5000)

    def section(name):
        page.click(f'nav a[href="#{name}"]')
        page.wait_for_selector('#' + name)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name

    def capture(name):
        if '--capture' in sys.argv:
            page.mouse.move(0, 0)
            page.evaluate('window.scrollTo(0,0)')
            page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
            page.screenshot(path='docs/' + name + '.png')

    def download(name):
        page.click('#exports summary')
        with page.expect_download() as pending:
            page.click('#' + name)
        return pending.value.path()

    assert page.locator('#overall tr').count() == 3, errors
    assert page.locator('#phaseStats .bar').count() == 12
    assert 'LFU leads' in page.inner_text('#winner')
    capture('desktop')
    page.select_option('#metric', 'cost')
    assert '1,499' in page.inner_text('#winner')
    page.select_option('#metric', 'rate')
    page.locator('#evidence button').first.click()
    page.wait_for_selector('#replay')
    assert '#14 of 320' in page.inner_text('#request')
    page.press('#graph', 'Home')
    page.press('#graph', 'ArrowRight')
    assert '#2 of 320' in page.inner_text('#request')
    assert page.is_visible('#tooltip')
    page.click('#nextDiff')
    assert '#20 of 320' in page.inner_text('#request')
    page.click('#next')
    assert '#21 of 320' in page.inner_text('#request')
    page.click('#prev')
    capture('decisions')
    section('studio')
    capture('studio')
    page.click('#example')
    section('overview')
    assert page.locator('#overall tr td:nth-child(2)').all_text_contents() == ['20.0%', '40.0%', '20.0%']
    config = download('configJSON')
    results = download('resultsJSON')
    assert 'LFU,2,3,1,40,32' in download('csv').read_text()
    page.select_option('#preset', 'Popularity shift')
    assert page.locator('#phaseStats .bar').count() == 9
    page.set_input_files('#file', dict(name='bad.json', mimeType='application/json', buffer=b'{}'))
    page.wait_for_selector('#feedback:text("Import failed")')
    assert page.inner_text('#name') == 'Popularity shift'
    for path in [config, results]:
        page.select_option('#preset', 'Capacity pressure')
        page.set_input_files('#file', dict(name='run.json', mimeType='application/json', buffer=path.read_bytes()))
        page.wait_for_selector('#name:text("Imported workload")')
        assert '5 requests' in page.inner_text('#meta')
        page.click('#rerun')
    section('replay')
    assert '#5 of 5' in page.inner_text('#request')
    assert 'A was evicted at #4' in page.inner_text('#events')
    page.locator('#events button').first.click()
    assert 'Evicted B' in page.inner_text('#events')
    page.locator('#events button').first.click()
    assert '#5 of 5' in page.inner_text('#request')
    page.click('#prev')
    page.click('#nextDiff')
    assert '#5 of 5' in page.inner_text('#request')
    section('studio')
    page.fill('#phases textarea', 'A ' * 5001)
    page.click('#run')
    assert '5,000' in page.inner_text('#labStatus')
    page.fill('#phases textarea', 'A ' * 5000)
    page.uncheck('input[value="LFU"]')
    page.click('#run')
    page.wait_for_selector('#overview')
    assert page.locator('#overall tr').count() == 2
    assert '4999' in page.inner_text('#overall')
    section('studio')
    page.click('#addPhase')
    page.locator('#phases select').last.select_option('burst')
    page.fill('#phases textarea', 'B A')
    page.fill('#capacity', '1')
    page.click('#run')
    assert page.locator('#phaseStats .bar').count() == 4
    section('studio')
    for _ in range(2):
        page.locator('#phases button').last.click()
    assert 'Add a phase' in page.inner_text('#labStatus')
    section('visualizer')
    page.fill('#seq', 'A ' * 5001)
    page.click('#analyzeBtn')
    assert '5,000' in page.inner_text('#perfMsg') and not page.inner_text('#perfBody')
    page.click('#runDemo')
    assert page.is_disabled('#putBtn') and page.is_disabled('#getBtn')
    page.wait_for_function("!document.getElementById('runDemo').disabled", timeout=20000)
    assert page.locator('.stat strong').all_text_contents() == ['3','3','3','2','2','60.0%']
    page.fill('#capInput', '0')
    page.locator('.reset-btn').first.click()
    assert page.inner_text('#sSize') == '3'
    page.set_viewport_size({'width': 390, 'height': 844})
    section('overview')
    page.select_option('#preset', 'Mixed workload')
    capture('mobile')
    section('studio')
    page.click('#run')
    page.wait_for_selector('#overview')
    page.click('#graph', position={'x': 160, 'y': 90})
    assert page.is_visible('#tooltip')
    selected = page.get_attribute('#graph', 'aria-valuenow')
    page.click('#inspect')
    assert '#' + selected + ' of 320' in page.inner_text('#request')
    for name in ['replay','visualizer','overview']:
        section(name)
    assert not errors, errors
    browser.close()
    print('Desktop and mobile browser checks passed')
