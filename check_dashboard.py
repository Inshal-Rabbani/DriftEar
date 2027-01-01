"""Exercise the local site with Playwright and installed Chrome. Never opens external pages."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def test_page(browser, origin, data, width):
    page = browser.new_page(viewport={'width': width, 'height': 990}, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda error: errors.append(error))
    page.goto(origin)
    page.wait_for_function("document.querySelector('#eventname').textContent.includes('Event')")
    fits = 'document.documentElement.scrollWidth <= window.innerWidth'
    assert page.evaluate(fits), ('lab layout', width)
    page.get_by_role('link', name='Results', exact=True).click()
    page.locator('#dashboard').wait_for()
    assert page.evaluate(fits), ('report layout', width)
    if width == 1400:
        for key, row in data.items():
            for field, option in zip(['group', 'ref', 'detector'], key.split('/'), strict=True):
                page.select_option('#' + field, option)
            counts = [int(x.replace(',', '')) for x in page.locator('td b').all_text_contents()]
            assert counts == [row[x] for x in ('tp', 'fn', 'fp', 'tn')], key
            accuracy = float(page.locator('#acc').inner_text().rstrip('%'))
            assert abs(accuracy - row['accuracy']*100) <= .05001, key
        print('Checked all 72 dashboard combinations')
    page.locator('#row-fan').click()
    assert page.locator('#group').input_value() == 'fan'
    page.get_by_text('Reset', exact=True).click()
    assert [page.locator('#'+k).input_value() for k in ('group','ref','detector')] == [
        'all', 'opening', 'hybrid']
    assert int(page.locator('#tp').text_content().replace(',', '')) == data['all/opening/hybrid']['tp']
    assert not errors, errors
    print(f'{width}px layout, row selection and reset passed')
    page.close()


if __name__ == '__main__':
    data = json.loads((ROOT/'evaluation.json').read_text())
    handler = partial(QuietHandler, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as p:
        Thread(target=server.serve_forever, daemon=True).start()
        chrome = shutil.which('google-chrome') or shutil.which('chromium')
        browser = p.chromium.launch(executable_path=chrome, headless=True)
        try:
            for width in (1400, 390, 320):
                test_page(browser, f'http://127.0.0.1:{server.server_port}/', data, width)
        finally:
            browser.close()
            server.shutdown()
