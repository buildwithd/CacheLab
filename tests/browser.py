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
    page = browser.new_page(viewport={'width': 1280, 'height': 1050})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
    page.set_default_timeout(5000)
    assert page.locator('#overall tr').count() == 3, page.inner_text('#labStatus')
    assert page.locator('#phaseStats meter').count() == 9
    if '--capture' in sys.argv:
        page.locator('#lab').screenshot(path='docs/phases.png')
    page.click('#example')
    assert page.locator('#overall tr td:nth-child(5)').all_text_contents() == ['20.0%', '40.0%', '20.0%']
    assert '#5 of 5' in page.inner_text('#request')
    assert 'A was evicted at #4' in page.inner_text('#events')
    if '--capture' in sys.argv:
        page.locator('#lab').screenshot(path='docs/replay.png')
    page.locator('#events button').first.click()
    assert 'Evicted B' in page.inner_text('#events')
    page.click('#nextDiff')
    assert '#5 of 5' in page.inner_text('#request')
    page.fill('#phases textarea', 'A ' * 5001)
    assert page.is_hidden('#results')
    page.click('#run')
    assert '5,000' in page.inner_text('#labStatus')
    page.fill('#phases textarea', 'A ' * 5000)
    page.uncheck('input[value="LFU"]')
    page.click('#run')
    assert page.locator('#overall tr').count() == 2
    assert '4999' in page.inner_text('#overall')
    page.click('#addPhase')
    page.locator('#phases select').last.select_option('burst')
    page.fill('#phases textarea', 'B A')
    page.fill('#capacity', '1')
    page.click('#run')
    assert page.locator('#phaseStats meter').count() == 4
    page.locator('#phases button').last.click()
    assert page.is_hidden('#results')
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
    assert not errors, errors
    browser.close()
    print('Browser regression checks passed')
